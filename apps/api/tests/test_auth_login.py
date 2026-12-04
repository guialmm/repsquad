"""Integração: POST /auth/login (entrar com e-mail e senha)."""

from datetime import UTC, datetime

import pytest
from pwdlib import PasswordHash
from pwdlib.hashers.argon2 import Argon2Hasher

import app.auth.router as auth_router
from app.security import decode_access_token
from tests.factories import TEST_PASSWORD

EMAIL = "gui@exemplo.com"
PASSWORD = TEST_PASSWORD
WRONG_CREDENTIALS = "E-mail ou senha incorretos."


def login(client, email=EMAIL, password=PASSWORD):
    return client.post("/auth/login", json={"email": email, "password": password})


def test_login_returns_a_working_token_and_the_user(client, user):
    response = login(client)

    assert response.status_code == 200, response.text
    body = response.json()
    assert body["token_type"] == "bearer"
    assert body["user"] == {"id": user.id, "name": "Gui", "email": EMAIL}
    assert decode_access_token(body["access_token"]) == user.id


def test_email_is_matched_ignoring_case_and_spaces(client, user):
    assert login(client, email="  GUI@Exemplo.com ").status_code == 200


@pytest.mark.parametrize(
    ("email", "password"),
    [
        (EMAIL, "senha-errada-123"),
        (EMAIL, PASSWORD.upper()),  # a senha diferencia maiúsculas
        ("ninguem@exemplo.com", PASSWORD),
        ("nao-e-um-email", PASSWORD),
    ],
    ids=["senha-errada", "senha-maiuscula", "email-inexistente", "email-mal-formado"],
)
def test_wrong_credentials_return_401_without_saying_which_part_is_wrong(
    client, user, email, password
):
    response = login(client, email=email, password=password)

    assert response.status_code == 401
    assert response.json()["detail"] == WRONG_CREDENTIALS
    assert response.headers["www-authenticate"] == "Bearer"


def test_deleted_account_cannot_log_in(client, db, user):
    user.deleted_at = datetime.now(UTC)
    db.flush()

    response = login(client)

    assert response.status_code == 401
    assert response.json()["detail"] == WRONG_CREDENTIALS


def test_unknown_email_still_checks_a_password(client, user, monkeypatch):
    """Sem isso, "e-mail não existe" responde bem mais rápido que "senha errada", e o
    tempo de resposta contaria quem tem conta. O Argon2 roda nos dois casos."""
    calls = []
    original = auth_router.verify_password_and_update
    monkeypatch.setattr(
        auth_router,
        "verify_password_and_update",
        lambda *args: calls.append(args) or original(*args),
    )

    login(client, email="ninguem@exemplo.com")
    login(client, password="senha-errada-123")

    assert len(calls) == 2


@pytest.mark.parametrize(
    "body",
    [
        {"password": PASSWORD},
        {"email": EMAIL},
        {"email": "", "password": PASSWORD},
        {"email": EMAIL, "password": ""},
        {"email": EMAIL, "password": "x" * 129},
    ],
    ids=["sem-email", "sem-senha", "email-vazio", "senha-vazia", "senha-longa-demais"],
)
def test_invalid_body_returns_422(client, body):
    assert client.post("/auth/login", json=body).status_code == 422


@pytest.mark.parametrize(
    "login_email",
    ["gui@xn--exmplo-qta.com", "gui@exámplo.com", "GUI@EXÁMPLO.COM"],
    ids=["punycode", "unicode", "unicode-maiusculo"],
)
def test_login_uses_the_same_email_normalization_as_register(client, login_email):
    """Domínio internacional: o cadastro guarda "exámplo.com" mesmo recebendo a grafia
    Punycode ("xn--exmplo-qta.com"). O login precisa chegar no mesmo e-mail."""
    registered = client.post(
        "/auth/register",
        json={"name": "Gui", "email": "gui@xn--exmplo-qta.com", "password": PASSWORD},
    )
    assert registered.status_code == 201, registered.text

    assert login(client, email=login_email).status_code == 200


def test_login_moves_an_old_hash_to_the_current_parameters(client, db, user):
    """ADR 0022: quem tinha o hash antigo ganha o novo no primeiro login certo."""
    user.password_hash = PasswordHash((Argon2Hasher(),)).hash(PASSWORD)
    db.flush()
    old_hash = user.password_hash

    assert login(client, password="senha-errada-123").status_code == 401
    db.refresh(user)
    assert user.password_hash == old_hash

    assert login(client).status_code == 200
    db.refresh(user)
    assert user.password_hash.startswith("$argon2id$v=19$m=19456,t=2,p=1$")
    assert login(client).status_code == 200
