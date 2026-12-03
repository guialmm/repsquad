import json
from contextlib import nullcontext
from datetime import UTC, datetime, timedelta
from urllib.error import HTTPError

import pytest

from app.auth import password_reset
from app.models import PasswordReset
from app.security import create_access_token
from tests.factories import TEST_PASSWORD

NEW_PASSWORD = "nova-senha-de-teste"  # noqa: S105


def test_code_format_and_expiry():
    now = datetime.now(UTC)
    code = password_reset.generate_code()
    assert len(code) == 6 and code.isascii() and code.isdigit()
    assert password_reset.expires_at(now) == now + timedelta(minutes=15)
    assert password_reset.code_digest(1, code) != password_reset.code_digest(2, code)


def test_resend_request_contains_the_code_and_recipient(monkeypatch):
    monkeypatch.setattr(password_reset.settings, "resend_api_key", "test-key")
    monkeypatch.setattr(password_reset.settings, "password_reset_from_email", "from@example.com")
    requests = []

    def capture(request, timeout):
        requests.append((request, timeout))
        return nullcontext()

    monkeypatch.setattr(password_reset, "urlopen", capture)
    password_reset.send_code("to@example.com", "012345")
    request, timeout = requests[0]
    body = json.loads(request.data)
    assert request.full_url == "https://api.resend.com/emails"
    assert request.method == "POST"
    assert timeout == 5
    assert body["from"] == "from@example.com"
    assert body["to"] == ["to@example.com"]
    assert "012345" in body["text"]


@pytest.fixture
def delivery(monkeypatch):
    sent = []

    def accept(email, code):
        sent.append((email, code))
        return True

    monkeypatch.setattr(password_reset, "send_code", accept)
    return sent


def request_code(client, user):
    return client.post("/auth/forgot-password", json={"email": user.email})


def reset(client, user, code):
    return client.post(
        "/auth/reset-password",
        json={"email": user.email, "code": code, "password": NEW_PASSWORD},
    )


def test_reset_changes_password_consumes_code_and_revokes_sessions(client, db, user, delivery):
    old_headers = {"Authorization": f"Bearer {create_access_token(user.id)}"}
    assert request_code(client, user).status_code == 202
    email, code = delivery[0]
    assert email == user.email
    assert db.get(PasswordReset, user.id).code_hash == password_reset.code_digest(user.id, code)
    assert reset(client, user, code).status_code == 204
    assert reset(client, user, code).status_code == 400
    assert client.get("/me", headers=old_headers).status_code == 401
    assert (
        client.post("/auth/login", json={"email": email, "password": TEST_PASSWORD}).status_code
        == 401
    )
    login = client.post("/auth/login", json={"email": email, "password": NEW_PASSWORD})
    assert login.status_code == 200
    assert (
        client.get(
            "/me", headers={"Authorization": f"Bearer {login.json()['access_token']}"}
        ).status_code
        == 200
    )


def test_forgot_response_is_same_for_unknown_email(client, user, delivery):
    known = request_code(client, user)
    unknown = client.post("/auth/forgot-password", json={"email": "missing@example.com"})
    assert unknown.status_code == known.status_code == 202
    assert unknown.content == known.content
    assert len(delivery) == 1


def test_rejected_resend_keeps_the_previous_code(client, db, user, monkeypatch):
    monkeypatch.setattr(password_reset.settings, "resend_api_key", "test-key")
    monkeypatch.setattr(password_reset.settings, "password_reset_from_email", "from@example.com")
    codes = iter(("012345", "654321"))
    monkeypatch.setattr(password_reset, "generate_code", lambda: next(codes))
    replies = iter((nullcontext(), HTTPError("https://api.resend.com/emails", 429, "", {}, None)))

    def deliver(request, timeout):
        reply = next(replies)
        if isinstance(reply, HTTPError):
            raise reply
        return reply

    monkeypatch.setattr(password_reset, "urlopen", deliver)
    first = request_code(client, user)
    previous = db.get(PasswordReset, user.id)
    previous_digest, previous_expiry = previous.code_hash, previous.expires_at

    second = request_code(client, user)

    assert second.status_code == first.status_code == 202
    assert second.content == first.content
    db.refresh(previous)
    assert (previous.code_hash, previous.expires_at) == (previous_digest, previous_expiry)
    assert reset(client, user, "654321").status_code == 400
    assert reset(client, user, "012345").status_code == 204


def test_expired_code_is_rejected(client, db, user, delivery):
    request_code(client, user)
    db.get(PasswordReset, user.id).expires_at = datetime.now(UTC) - timedelta(seconds=1)
    db.commit()
    assert reset(client, user, delivery[0][1]).status_code == 400


def test_request_limit_uses_the_same_response(client, user, delivery):
    for _ in range(6):
        assert request_code(client, user).status_code == 202
    assert len(delivery) == 5


def test_wrong_codes_block_further_guesses(client, user, delivery):
    request_code(client, user)
    correct = delivery[0][1]
    wrong = "000000" if correct != "000000" else "000001"
    for _ in range(5):
        assert reset(client, user, wrong).status_code == 400
    assert reset(client, user, correct).status_code == 400


@pytest.mark.parametrize("endpoint", ["forgot-password", "reset-password"])
def test_missing_fields_are_rejected(client, endpoint):
    assert client.post(f"/auth/{endpoint}", json={}).status_code == 422
