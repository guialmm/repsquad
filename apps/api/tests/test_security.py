"""Hash de senha e token JWT: testes unitários, sem banco."""

from datetime import UTC, datetime, timedelta

import jwt
import pytest
from hypothesis import given, settings
from hypothesis import strategies as st

from app.config import settings as app_settings
from app.security import (
    InvalidTokenError,
    create_access_token,
    decode_access_token,
    hash_password,
    verify_password,
)

# --- Senha ---------------------------------------------------------------


def test_hash_is_argon2_and_never_the_password():
    hashed = hash_password("senha-forte-123")

    assert hashed.startswith("$argon2")
    assert "senha-forte-123" not in hashed


def test_verify_accepts_the_right_password_and_refuses_a_wrong_one():
    hashed = hash_password("senha-forte-123")

    assert verify_password("senha-forte-123", hashed) is True
    assert verify_password("senha-forte-124", hashed) is False


def test_same_password_gives_different_hashes():
    """Cada hash tem o próprio sal: dois usuários com a mesma senha não ficam iguais."""
    assert hash_password("mesma-senha") != hash_password("mesma-senha")


def test_verify_refuses_a_hash_that_is_not_a_hash():
    assert verify_password("qualquer", "isso-nao-e-um-hash") is False


# Argon2 é lento de propósito: poucos exemplos bastam para provar a regra.
@settings(max_examples=15, deadline=None)
@given(st.text(min_size=1, max_size=100))
def test_any_password_verifies_against_its_own_hash(password):
    assert verify_password(password, hash_password(password)) is True


# --- Token ---------------------------------------------------------------


def test_token_carries_only_user_id_session_version_and_timestamps():
    token = create_access_token(42, session_version=2)

    assert decode_access_token(token) == 42
    payload = jwt.decode(token, options={"verify_signature": False})
    assert set(payload) == {"sub", "iat", "exp", "sv"}
    assert payload["sv"] == 2


def test_token_expires_after_the_configured_days():
    issued = datetime(2026, 1, 1, tzinfo=UTC)
    token = create_access_token(42, now=issued)

    payload = jwt.decode(token, options={"verify_signature": False})
    expected = issued + timedelta(days=app_settings.jwt_expire_days)
    assert payload["exp"] == int(expected.timestamp())


def test_expired_token_is_refused():
    long_ago = datetime.now(UTC) - timedelta(days=app_settings.jwt_expire_days + 1)

    with pytest.raises(InvalidTokenError):
        decode_access_token(create_access_token(42, now=long_ago))


def test_tampered_token_is_refused():
    header, payload, signature = create_access_token(42).split(".")
    other_payload = create_access_token(1).split(".")[1]

    with pytest.raises(InvalidTokenError):
        decode_access_token(f"{header}.{other_payload}.{signature}")


def test_token_signed_with_another_secret_is_refused():
    other_secret = "outro-segredo-com-mais-de-32-caracteres-de-tamanho"
    forged = jwt.encode({"sub": "42"}, other_secret, algorithm="HS256")

    with pytest.raises(InvalidTokenError):
        decode_access_token(forged)


def test_unsigned_token_is_refused():
    """O ataque clássico: token com algoritmo 'none', sem assinatura."""
    unsigned = jwt.encode({"sub": "42"}, None, algorithm="none")

    with pytest.raises(InvalidTokenError):
        decode_access_token(unsigned)


@pytest.mark.parametrize("payload", [{}, {"sub": "abc"}, {"sub": ""}])
def test_token_without_a_valid_user_id_is_refused(payload):
    payload = {**payload, "exp": datetime.now(UTC) + timedelta(days=1)}
    token = jwt.encode(payload, app_settings.jwt_secret, algorithm="HS256")

    with pytest.raises(InvalidTokenError):
        decode_access_token(token)


@pytest.mark.parametrize("garbage", ["", "abc", "a.b.c"])
def test_garbage_is_refused(garbage):
    with pytest.raises(InvalidTokenError):
        decode_access_token(garbage)
