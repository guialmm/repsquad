"""Contrato de autenticação das rotas montadas no app, inclusive sem OpenAPI."""

import logging
import re
from datetime import UTC, datetime, timedelta

import pytest
from fastapi.routing import iter_route_contexts

from app.config import settings
from app.main import app
from app.models import User
from app.security import create_access_token, verify_password

PUBLIC_ROUTES = {
    ("GET", "/health"),
    ("GET", "/ready"),
    ("GET", "/docs"),
    ("GET", "/docs/oauth2-redirect"),
    ("GET", "/redoc"),
    ("GET", "/openapi.json"),
    ("HEAD", "/docs"),
    ("HEAD", "/docs/oauth2-redirect"),
    ("HEAD", "/redoc"),
    ("HEAD", "/openapi.json"),
    ("GET", "/exercises"),
    ("GET", "/exercises/filters"),
    ("GET", "/exercises/{exercise_id}"),
    ("POST", "/auth/login"),
    ("POST", "/auth/register"),
    ("POST", "/auth/forgot-password"),
    ("POST", "/auth/reset-password"),
}


def mounted_routes() -> list[tuple[str, str]]:
    return sorted(
        (method, route.path_format)
        for route in iter_route_contexts(app.routes)
        if route.path_format
        for method in route.methods or ()
    )


ROUTES = mounted_routes()
PRIVATE_ROUTES = [route for route in ROUTES if route not in PUBLIC_ROUTES]


def test_route_inventory():
    assert len(ROUTES) == len(set(ROUTES)), "Há rotas com o mesmo método e caminho."
    assert PUBLIC_ROUTES <= set(ROUTES), "Atualize as exceções públicas após mudar as rotas."
    assert ("GET", "/me") in PRIVATE_ROUTES
    assert ("POST", "/workouts") in PRIVATE_ROUTES


@pytest.mark.parametrize(
    ("method", "pattern"),
    PRIVATE_ROUTES,
    ids=[f"{method} {path}" for method, path in PRIVATE_ROUTES],
)
@pytest.mark.parametrize("credential", ["missing", "invalid", "expired"])
def test_private_route_requires_a_valid_token(client, user, method, pattern, credential):
    path = re.sub(r"\{[^}]+\}", "1", pattern)
    headers = {}
    if credential == "invalid":
        headers["Authorization"] = "Bearer invalid"
    elif credential == "expired":
        expired_at = datetime.now(UTC) - timedelta(days=settings.jwt_expire_days + 1)
        headers["Authorization"] = f"Bearer {create_access_token(user.id, now=expired_at)}"

    response = client.request(method, path, headers=headers, json={})

    assert response.status_code == 401
    assert response.headers["WWW-Authenticate"] == "Bearer"


def test_credentials_stay_out_of_responses_and_logs(client, db, caplog, capsys):
    password = "senha-privada-do-teste-31"  # noqa: S105
    email = "seguranca@example.com"
    credentials = {"email": email, "password": password}

    with caplog.at_level(logging.INFO):
        registered = client.post("/auth/register", json={"name": "Pessoa de teste", **credentials})
        logged_in = client.post("/auth/login", json=credentials)
        rejected = client.post("/auth/register", json={"name": "", **credentials})
        profile = client.get(
            "/me", headers={"Authorization": f"Bearer {logged_in.json()['access_token']}"}
        )

    assert [result.status_code for result in (registered, logged_in, rejected, profile)] == [
        201,
        200,
        422,
        200,
    ]
    user = db.get(User, registered.json()["user"]["id"])
    assert user.password_hash != password
    assert verify_password(password, user.password_hash)
    assert any(record.name == "app.requests" for record in caplog.records)
    output = capsys.readouterr()
    channels = [output.out, output.err, caplog.text]
    channels.extend(result.text for result in (registered, logged_in, rejected, profile))
    for channel in channels:
        assert password not in channel
        assert user.password_hash not in channel


def test_wrong_password_and_unknown_account_return_the_same_error(client, user):
    wrong = {"password": "senha-errada-de-teste"}
    known = client.post("/auth/login", json=wrong | {"email": user.email})
    unknown = client.post("/auth/login", json=wrong | {"email": "missing@example.com"})

    assert known.status_code == unknown.status_code == 401
    assert known.json() == unknown.json()
    assert known.headers["WWW-Authenticate"] == unknown.headers["WWW-Authenticate"] == "Bearer"
