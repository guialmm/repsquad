"""Login com transações reais (#165): a verificação da senha não segura os contadores.

O Argon2 é lento de propósito. Se o contador de tentativas do IP ficasse travado
enquanto a senha é verificada, os logins do mesmo IP (uma academia, uma rede de celular)
entrariam numa fila, um esperando o outro. Os outros testes rodam numa transação só, que
nunca disputa trava com ninguém: aqui cada login tem a sua sessão e o seu commit, como em
produção, e os dados são apagados no final.
"""

from collections.abc import Iterator
from datetime import UTC, datetime
from hashlib import sha256

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import Engine, delete, select
from sqlalchemy.exc import OperationalError
from sqlalchemy.orm import Session

import app.auth.router as auth_router
from app.db import get_session
from app.main import app
from app.models import LoginAttempt, User
from tests.factories import TEST_PASSWORD, make_user

IP = "testclient"  # o endereço que o TestClient informa


def key(scope: str, value: str) -> str:
    return f"{scope}:{sha256(value.encode()).hexdigest()}"


@pytest.fixture
def account(pg_engine: Engine) -> Iterator[str]:
    """Uma conta gravada de verdade (commit). Ela e os contadores são apagados no final."""
    with Session(pg_engine) as session:
        email = make_user(session).email
        keys = [key("ip", IP), key("email", email)]
        # Contadores que já existem (de logins anteriores): a outra conexão os enxerga.
        session.add_all(LoginAttempt(key=k, failures=0, expires_at=datetime.now(UTC)) for k in keys)
        session.commit()
    try:
        yield email
    finally:
        with Session(pg_engine) as session, session.begin():
            session.execute(delete(LoginAttempt).where(LoginAttempt.key.in_(keys)))
            session.execute(delete(User).where(User.email == email))


@pytest.fixture
def http(pg_engine: Engine) -> Iterator[TestClient]:
    def own_session() -> Iterator[Session]:
        with Session(pg_engine, expire_on_commit=False) as session:
            yield session

    app.dependency_overrides[get_session] = own_session
    try:
        with TestClient(app) as client:
            yield client
    finally:
        app.dependency_overrides.pop(get_session, None)


def counters_while_checking_password(pg_engine, monkeypatch, email) -> list[bool]:
    """Troca a verificação da senha por uma que, no meio dela, tenta travar os dois
    contadores por outra conexão, sem esperar (NOWAIT). Devolve se conseguiu."""
    real_verify = auth_router.verify_password_and_update
    free: list[bool] = []

    def verify(*args):
        for counter in (key("ip", IP), key("email", email)):
            with pg_engine.connect() as other, other.begin():
                try:
                    other.execute(
                        select(LoginAttempt.key)
                        .where(LoginAttempt.key == counter)
                        .with_for_update(nowait=True)
                    )
                    free.append(True)
                except OperationalError:  # a trava estava com o login
                    free.append(False)
        return real_verify(*args)

    monkeypatch.setattr(auth_router, "verify_password_and_update", verify)
    return free


def failures(pg_engine, scope: str, value: str) -> int:
    with Session(pg_engine) as session:
        return session.scalar(
            select(LoginAttempt.failures).where(LoginAttempt.key == key(scope, value))
        )


def test_password_check_does_not_hold_the_counters(pg_engine, monkeypatch, account, http):
    free = counters_while_checking_password(pg_engine, monkeypatch, account)

    response = http.post("/auth/login", json={"email": account, "password": TEST_PASSWORD})

    assert response.status_code == 200, response.text
    assert free == [True, True]
    # Login certo não conta como tentativa: os dois contadores voltam a zero.
    assert failures(pg_engine, "ip", IP) == 0
    assert failures(pg_engine, "email", account) == 0


def test_wrong_password_is_counted_without_holding_the_counters(
    pg_engine, monkeypatch, account, http
):
    free = counters_while_checking_password(pg_engine, monkeypatch, account)

    response = http.post("/auth/login", json={"email": account, "password": "senha-errada"})

    assert response.status_code == 401, response.text
    assert free == [True, True]
    assert failures(pg_engine, "ip", IP) == 1
    assert failures(pg_engine, "email", account) == 1
