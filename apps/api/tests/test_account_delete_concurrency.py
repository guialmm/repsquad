from collections.abc import Iterator
from concurrent.futures import ThreadPoolExecutor
from threading import Barrier, Event

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import delete, text
from sqlalchemy.orm import Session

from app.auth import account_delete, password_reset, rate_limit
from app.db import get_session
from app.main import app
from app.models import Group, GroupMember, User
from app.security import create_access_token
from tests.factories import TEST_PASSWORD, make_group, make_user


@pytest.fixture
def concurrent_client(pg_engine, monkeypatch):
    def own_session() -> Iterator[Session]:
        with Session(pg_engine, autoflush=False, expire_on_commit=False) as session:
            session.execute(text("SET LOCAL lock_timeout = '5s'"))
            yield session

    monkeypatch.setitem(app.dependency_overrides, get_session, own_session)
    with TestClient(app, raise_server_exceptions=False) as client:
        yield client


def _delete_account(client, user_id):
    return client.request(
        "DELETE",
        "/me",
        headers={"Authorization": f"Bearer {create_access_token(user_id)}"},
        json={"password": TEST_PASSWORD},
    ).status_code


def test_delete_waits_for_password_reset_counter(pg_engine, concurrent_client, monkeypatch):
    with Session(pg_engine, expire_on_commit=False) as session:
        user = make_user(session)
        rate_limit.lock_counters(session, "testclient", user.email, scope="reset:")
        session.commit()

    reset_holds_counter = Event()
    delete_reached_lock = Event()
    lock_user = password_reset._lock_user
    lock_email_counters = rate_limit.lock_account_email_counters
    verify = account_delete.verify_password

    def pause_reset(session, email):
        reset_holds_counter.set()
        assert delete_reached_lock.wait(timeout=5)
        return lock_user(session, email)

    def lock_before_user(session, email):
        delete_reached_lock.set()
        return lock_email_counters(session, email)

    def signal_if_user_was_locked_first(*args):
        delete_reached_lock.set()
        return verify(*args)

    monkeypatch.setattr(password_reset, "_lock_user", pause_reset)
    monkeypatch.setattr(rate_limit, "lock_account_email_counters", lock_before_user)
    monkeypatch.setattr(account_delete, "verify_password", signal_if_user_was_locked_first)

    try:
        with ThreadPoolExecutor(max_workers=2) as pool:
            reset = pool.submit(
                concurrent_client.post,
                "/auth/reset-password",
                json={"email": user.email, "code": "123456", "password": TEST_PASSWORD},
            )
            assert reset_holds_counter.wait(timeout=5)
            removal = pool.submit(_delete_account, concurrent_client, user.id)
            assert reset.result(timeout=10).status_code == 400  # nenhum código foi emitido
            assert removal.result(timeout=10) == 204
    finally:
        with Session(pg_engine) as session, session.begin():
            rate_limit.clear_account_email(session, user.email)
            session.execute(delete(User).where(User.id == user.id))


def test_two_members_can_delete_accounts_at_the_same_time(
    pg_engine, concurrent_client, monkeypatch
):
    with Session(pg_engine, expire_on_commit=False) as session:
        creator, successor = make_user(session), make_user(session)
        group = make_group(session, creator)
        session.add(GroupMember(group_id=group.id, user_id=successor.id))
        session.commit()

    both_accounts_locked = Barrier(2, timeout=5)
    transfer_prepared = Event()
    remove_memberships = account_delete._remove_memberships

    def start_group_work_together(session, user_id):
        both_accounts_locked.wait()
        if user_id == creator.id:
            remove_memberships(session, user_id)
            transfer_prepared.set()
        else:
            assert transfer_prepared.wait(timeout=5)
            remove_memberships(session, user_id)

    monkeypatch.setattr(account_delete, "_remove_memberships", start_group_work_together)
    # Cada requisição usa um IP próprio para que o contador por IP não as serialize.
    with TestClient(app, raise_server_exceptions=False, client=("other-member", 50001)) as other:
        try:
            with ThreadPoolExecutor(max_workers=2) as pool:
                creator_result = pool.submit(_delete_account, concurrent_client, creator.id)
                successor_result = pool.submit(_delete_account, other, successor.id)
                assert [creator_result.result(timeout=10), successor_result.result(timeout=10)] == [
                    204,
                    204,
                ]
            with Session(pg_engine) as session:
                assert session.get(Group, group.id) is None
        finally:
            with Session(pg_engine) as session, session.begin():
                session.execute(delete(GroupMember).where(GroupMember.group_id == group.id))
                session.execute(delete(Group).where(Group.id == group.id))
                for user in (creator, successor):
                    rate_limit.clear_account_email(session, user.email)
                    session.execute(delete(User).where(User.id == user.id))
