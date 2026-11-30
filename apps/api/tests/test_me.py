"""Integração: GET /me (o usuário dono do token)."""

from datetime import UTC, datetime, timedelta

import jwt
import pytest

from app.security import create_access_token
from tests.factories import TEST_PASSWORD

NOT_AUTHENTICATED = "Faça login para continuar."


def get_me(client, token: str | None = None, scheme: str = "Bearer"):
    headers = {"Authorization": f"{scheme} {token}"} if token is not None else {}
    return client.get("/me", headers=headers)


def assert_401(response):
    assert response.status_code == 401, response.text
    assert response.json()["detail"] == NOT_AUTHENTICATED
    assert response.headers["www-authenticate"] == "Bearer"


def test_me_returns_the_logged_in_user(auth_client, user):
    response = auth_client.get("/me")

    assert response.status_code == 200, response.text
    assert response.json() == {"id": user.id, "name": user.name, "email": user.email}


def test_token_from_login_works_on_me(client, user):
    token = client.post(
        "/auth/login", json={"email": user.email, "password": TEST_PASSWORD}
    ).json()["access_token"]

    assert get_me(client, token).json()["id"] == user.id


def test_auth_client_does_not_log_in_the_plain_client(auth_client, client):
    """Os dois convivem no mesmo teste: um logado, o outro não (para conferir o 401)."""
    assert auth_client.get("/me").status_code == 200
    assert_401(client.get("/me"))


def test_without_token_returns_401(client):
    assert_401(get_me(client))


def test_expired_token_returns_401(client, user):
    long_ago = datetime.now(UTC) - timedelta(days=365)

    assert_401(get_me(client, create_access_token(user.id, now=long_ago)))


def test_token_signed_with_another_secret_returns_401(client, user):
    forged = jwt.encode(
        {"sub": str(user.id), "exp": datetime.now(UTC) + timedelta(days=1)},
        "outro-segredo-qualquer-com-mais-de-32-bytes",
        algorithm="HS256",
    )

    assert_401(get_me(client, forged))


@pytest.mark.parametrize("token", ["lixo", "a.b.c", ""], ids=["lixo", "tres-partes", "vazio"])
def test_malformed_token_returns_401(client, token):
    assert_401(get_me(client, token))


def test_other_authorization_scheme_returns_401(client, user):
    assert_401(get_me(client, create_access_token(user.id), scheme="Basic"))


def test_token_of_a_user_that_does_not_exist_returns_401(client):
    assert_401(get_me(client, create_access_token(999_999)))


def test_token_of_a_deleted_user_returns_401(client, db, user):
    token = create_access_token(user.id)
    user.deleted_at = datetime.now(UTC)
    db.flush()

    assert_401(get_me(client, token))
