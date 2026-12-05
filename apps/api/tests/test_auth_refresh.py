"""Integração: POST /auth/refresh (trocar um token ainda válido por um novo, #203)."""

from datetime import UTC, datetime, timedelta

import jwt
import pytest

from app.config import settings
from app.security import create_access_token, decode_access_token

URL = "/auth/refresh"
NOT_AUTHENTICATED = {"detail": "Faça login para continuar."}
OTHER_SECRET = "outro-segredo-com-32-caracteres!"  # noqa: S105


def bearer(token: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {token}"}


def expires_at(token: str) -> datetime:
    payload = jwt.decode(token, options={"verify_signature": False})
    return datetime.fromtimestamp(payload["exp"], UTC)


def test_valid_token_becomes_a_new_one_with_a_full_term(client, user):
    """Faltando 5 dias para vencer, o token novo volta a valer o prazo inteiro."""
    old = create_access_token(user.id, datetime.now(UTC) - timedelta(days=25))

    response = client.post(URL, headers=bearer(old))

    assert response.status_code == 200, response.text
    body = response.json()
    assert body["token_type"] == "bearer"
    assert body["user"] == {"id": user.id, "name": "Gui", "email": "gui@exemplo.com"}
    new = body["access_token"]
    assert decode_access_token(new) == user.id
    full_term = datetime.now(UTC) + timedelta(days=settings.jwt_expire_days)
    assert abs(expires_at(new) - full_term) < timedelta(minutes=1)
    assert client.get("/me", headers=bearer(new)).status_code == 200


def test_new_token_keeps_the_session_version(client, db, user):
    """O token novo continua na mesma sessão: "sair de todos os aparelhos" também o derruba."""
    user.session_version = 2
    db.flush()

    response = client.post(URL, headers=bearer(create_access_token(user.id, session_version=2)))
    assert response.status_code == 200, response.text
    new = response.json()["access_token"]

    user.session_version = 3
    db.flush()
    assert client.post(URL, headers=bearer(new)).status_code == 401


def test_expired_token_is_refused(client, user):
    expired = create_access_token(
        user.id, datetime.now(UTC) - timedelta(days=settings.jwt_expire_days, minutes=1)
    )

    response = client.post(URL, headers=bearer(expired))

    assert response.status_code == 401
    assert response.json() == NOT_AUTHENTICATED


def test_token_of_a_deleted_account_is_refused(client, db, user):
    token = create_access_token(user.id)
    user.deleted_at = datetime.now(UTC)
    db.flush()

    assert client.post(URL, headers=bearer(token)).status_code == 401


def test_token_of_an_ended_session_is_refused(client, db, user):
    """Depois de trocar a senha (ou sair de todos os aparelhos), o token antigo não renova."""
    token = create_access_token(user.id, session_version=0)
    user.session_version = 1
    db.flush()

    assert client.post(URL, headers=bearer(token)).status_code == 401


@pytest.mark.parametrize(
    "headers",
    [
        {},
        bearer("nao-e-um-token"),
        bearer(jwt.encode({"sub": "1", "exp": 4102444800}, OTHER_SECRET, algorithm="HS256")),
    ],
    ids=["sem-token", "token-invalido", "assinado-com-outro-segredo"],
)
def test_missing_or_invalid_token_is_refused(client, user, headers):
    response = client.post(URL, headers=headers)

    assert response.status_code == 401
    assert response.headers["www-authenticate"] == "Bearer"
