from datetime import UTC, datetime, timedelta

import pytest

from app.auth import rate_limit
from tests.factories import TEST_PASSWORD

URL = "/auth/login"
WRONG = "senha-incorreta"


def login(client, email, password=WRONG):
    return client.post(URL, json={"email": email, "password": password})


@pytest.fixture
def clock(monkeypatch):
    current = [datetime(2026, 11, 30, 12, tzinfo=UTC)]
    monkeypatch.setattr(rate_limit, "login_now", lambda: current[0])
    return current


@pytest.mark.parametrize("registered", [True, False])
def test_sixth_attempt_is_limited_and_window_expires(client, user, clock, registered):
    email = user.email if registered else "unknown@example.com"
    for _ in range(5):
        assert login(client, email).status_code == 401
    response = login(client, email.upper())
    assert response.status_code == 429
    assert response.json() == {"detail": "Muitas tentativas. Tente de novo em alguns minutos."}
    assert response.headers["Retry-After"] == "900"

    clock[0] += timedelta(minutes=15)
    response = login(client, email, TEST_PASSWORD if registered else WRONG)
    assert response.status_code == (200 if registered else 401)


def test_success_resets_email_counter(client, user, clock):
    for _ in range(4):
        assert login(client, user.email).status_code == 401
    assert login(client, user.email, TEST_PASSWORD).status_code == 200
    for _ in range(5):
        assert login(client, user.email).status_code == 401
    assert login(client, user.email).status_code == 429


def test_ip_limit_is_shared_across_emails(client, db, clock):
    ip_counter, _ = rate_limit.lock_counters(db, "testclient", "first@example.com")
    for _ in range(rate_limit.IP_LIMIT - 1):
        rate_limit.record_failure(ip_counter, clock[0])
    db.flush()

    assert login(client, "first@example.com").status_code == 401
    assert login(client, "second@example.com").status_code == 429
    clock[0] += timedelta(minutes=15)
    assert login(client, "second@example.com").status_code == 401


def test_blocked_attempt_is_not_counted_anywhere(client, db, user, clock):
    """O 429 não soma no IP: a conta bloqueada não gasta as tentativas dos outros e-mails."""
    for _ in range(5):
        assert login(client, user.email).status_code == 401
    ip_counter, email_counter = rate_limit.lock_counters(db, "testclient", user.email)
    assert (ip_counter.failures, email_counter.failures) == (5, 5)

    assert login(client, user.email).status_code == 429

    ip_counter, email_counter = rate_limit.lock_counters(db, "testclient", user.email)
    assert (ip_counter.failures, email_counter.failures) == (5, 5)
