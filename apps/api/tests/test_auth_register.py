"""Integração: POST /auth/register (cadastro com e-mail e senha)."""

import pytest
from sqlalchemy import select

from app.models import User
from app.security import decode_access_token, verify_password

VALID = {"name": "Gui", "email": "gui@exemplo.com", "password": "senha-forte-123"}


def register(client, **changes):
    return client.post("/auth/register", json=VALID | changes)


def test_register_creates_user_and_returns_a_working_token(client, db):
    response = register(client, name="  Gui  ", email="  Gui@Exemplo.COM ")

    assert response.status_code == 201, response.text
    body = response.json()
    assert body["token_type"] == "bearer"
    assert body["user"] == {"id": body["user"]["id"], "name": "Gui", "email": "gui@exemplo.com"}
    assert decode_access_token(body["access_token"]) == body["user"]["id"]

    user = db.scalar(select(User).where(User.id == body["user"]["id"]))
    assert user.email == "gui@exemplo.com"
    assert user.password_hash != VALID["password"]  # nunca em texto puro
    assert verify_password(VALID["password"], user.password_hash)


def test_response_never_contains_the_password_or_its_hash(client):
    response = register(client)
    text = response.text

    assert response.status_code == 201, text
    assert VALID["password"] not in text
    assert "password" not in text
    assert "argon2" not in text


@pytest.mark.parametrize("email", ["gui@exemplo.com", "GUI@exemplo.com", " gui@EXEMPLO.com "])
def test_repeated_email_returns_409(client, email):
    assert register(client).status_code == 201

    response = register(client, email=email, name="Outra pessoa")

    assert response.status_code == 409
    assert response.json()["detail"] == "Já existe uma conta com este e-mail."


def test_simultaneous_registration_with_same_email_returns_409(client, db, monkeypatch):
    """Outro cadastro grava o mesmo e-mail entre a checagem e o commit: o banco barra."""
    db.add(User(name="Primeiro", email=VALID["email"], password_hash="hash"))
    db.flush()
    monkeypatch.setattr(db, "scalar", lambda *args, **kwargs: None)  # a checagem não vê ninguém

    response = register(client)

    assert response.status_code == 409
    assert response.json()["detail"] == "Já existe uma conta com este e-mail."


@pytest.mark.parametrize(
    "changes",
    [
        {"email": "sem-arroba"},
        {"email": "gui@"},
        {"email": ""},
        {"password": "1234567"},  # 7 caracteres: o mínimo combinado é 8
        {"password": "x" * 129},
        {"name": ""},
        {"name": "   "},
        {"name": "x" * 101},
        # O Postgres não aceita o caractere NUL num texto: o contrato achou um 500 aqui.
        {"name": "Gui\x00"},
        {"email": "gui\x00@exemplo.com"},
    ],
    ids=[
        "email-sem-arroba",
        "email-sem-dominio",
        "email-vazio",
        "senha-7-caracteres",
        "senha-longa-demais",
        "nome-vazio",
        "nome-so-espacos",
        "nome-longo-demais",
        "nome-com-nul",
        "email-com-nul",
    ],
)
def test_invalid_data_returns_422(client, db, changes):
    response = register(client, **changes)

    assert response.status_code == 422
    assert db.scalar(select(User)) is None


@pytest.mark.parametrize("missing", ["name", "email", "password"])
def test_missing_field_returns_422(client, missing):
    body = {k: v for k, v in VALID.items() if k != missing}

    assert client.post("/auth/register", json=body).status_code == 422


def test_password_with_exactly_8_characters_is_accepted(client):
    assert register(client, password="12345678").status_code == 201
