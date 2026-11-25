"""Hash de senha (Argon2) e token de acesso (JWT).

- Senha: só o hash é guardado. O Argon2 é lento de propósito, o que torna caro
  testar senhas em massa se o banco vazar, e cada hash traz o próprio sal.
- Token: JWT assinado com o JWT_SECRET (HS256). Leva só o id do usuário (`sub`),
  a hora de criação (`iat`) e a validade (`exp`). O conteúdo de um JWT pode ser
  lido por qualquer um: nunca coloque e-mail, nome ou outro dado pessoal nele.
"""

from datetime import UTC, datetime, timedelta

import jwt
from pwdlib import PasswordHash

from app.config import settings

ALGORITHM = "HS256"

_password_hash = PasswordHash.recommended()


class InvalidTokenError(Exception):
    """Token vencido, adulterado, mal formado ou sem um id de usuário válido."""


def hash_password(password: str) -> str:
    return _password_hash.hash(password)


def verify_password(password: str, hashed: str) -> bool:
    try:
        return _password_hash.verify(password, hashed)
    except Exception:  # hash corrompido ou de outro formato: trata como senha errada
        return False


def create_access_token(user_id: int, now: datetime | None = None) -> str:
    issued_at = now or datetime.now(UTC)
    payload = {
        "sub": str(user_id),
        "iat": issued_at,
        "exp": issued_at + timedelta(days=settings.jwt_expire_days),
    }
    return jwt.encode(payload, settings.jwt_secret, algorithm=ALGORITHM)


def decode_access_token(token: str) -> int:
    """Devolve o id do usuário do token, ou levanta InvalidTokenError."""
    try:
        payload = jwt.decode(
            token,
            settings.jwt_secret,
            algorithms=[ALGORITHM],
            options={"require": ["sub", "exp"]},
        )
        return int(payload["sub"])
    except (jwt.PyJWTError, ValueError) as error:
        raise InvalidTokenError(str(error)) from error
