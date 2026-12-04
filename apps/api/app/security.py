"""Hash de senha (Argon2) e token de acesso (JWT).

- Senha: só o hash é guardado. O Argon2 é lento de propósito, o que torna caro
  testar senhas em massa se o banco vazar, e cada hash traz o próprio sal.
- Token: JWT assinado com o JWT_SECRET (HS256). Leva só o id do usuário (`sub`),
  a hora de criação (`iat`), a validade (`exp`) e a versão da sessão (`sv`).
  O conteúdo pode ser lido por qualquer um: nunca coloque e-mail, nome ou outro dado pessoal nele.
"""

from datetime import UTC, datetime, timedelta

import jwt
from pwdlib import PasswordHash
from pwdlib.hashers.argon2 import Argon2Hasher

from app.config import settings

ALGORITHM = "HS256"

# Mínimo recomendado pela OWASP para o Argon2id: 19 MiB, 2 passadas e 1 linha (ADR 0022).
# O padrão da biblioteca (64 MiB, 3 passadas, 4 linhas) fazia 30 logins simultâneos
# levarem quase 1 s cada (#165). Os hashes antigos continuam valendo e são refeitos com
# estes parâmetros no próximo login certo (`verify_password_and_update`).
_password_hash = PasswordHash((Argon2Hasher(time_cost=2, memory_cost=19456, parallelism=1),))


class InvalidTokenError(Exception):
    """Token vencido, adulterado, mal formado ou sem um id de usuário válido."""


def hash_password(password: str) -> str:
    return _password_hash.hash(password)


def verify_password(password: str, hashed: str) -> bool:
    try:
        return _password_hash.verify(password, hashed)
    except Exception:  # hash corrompido ou de outro formato: trata como senha errada
        return False


def verify_password_and_update(password: str, hashed: str) -> tuple[bool, str | None]:
    """Confere a senha e, se ela estiver certa e o hash usar parâmetros antigos, devolve
    o hash novo para gravar no lugar. Senha errada ou hash atual: o segundo valor é None."""
    try:
        return _password_hash.verify_and_update(password, hashed)
    except Exception:  # hash corrompido ou de outro formato: trata como senha errada
        return False, None


def create_access_token(
    user_id: int, now: datetime | None = None, *, session_version: int = 0
) -> str:
    issued_at = now or datetime.now(UTC)
    payload = {
        "sub": str(user_id),
        "sv": session_version,
        "iat": issued_at,
        "exp": issued_at + timedelta(days=settings.jwt_expire_days),
    }
    return jwt.encode(payload, settings.jwt_secret, algorithm=ALGORITHM)


def decode_access_session(token: str) -> tuple[int, int]:
    """Devolve o id e a versão de sessão. Tokens anteriores à recuperação valem como versão 0."""
    try:
        payload = jwt.decode(
            token,
            settings.jwt_secret,
            algorithms=[ALGORITHM],
            options={"require": ["sub", "exp"]},
        )
        version = payload.get("sv", 0)
        if type(version) is not int or version < 0:
            raise ValueError("Versão de sessão inválida.")
        return int(payload["sub"]), version
    except (jwt.PyJWTError, ValueError) as error:
        raise InvalidTokenError(str(error)) from error


def decode_access_token(token: str) -> int:
    """Devolve o id do usuário do token, ou levanta InvalidTokenError."""
    user_id, _ = decode_access_session(token)
    return user_id
