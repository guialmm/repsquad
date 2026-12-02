"""Dependência que descobre o usuário pelo token. Use em qualquer rota que precise de login:

def minha_rota(user: CurrentUser): ...
"""

from typing import Annotated

from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.db import get_session
from app.models import User
from app.security import InvalidTokenError, decode_access_session

NOT_AUTHENTICATED = "Faça login para continuar."

# auto_error=False: sem o cabeçalho, o FastAPI devolveria 403; aqui a gente devolve 401,
# que é o certo para "não está logado". Também faz o botão "Authorize" aparecer no /docs.
_bearer = HTTPBearer(auto_error=False, description="Token do /auth/login ou /auth/register")


def get_current_user(
    credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(_bearer)],
    session: Annotated[Session, Depends(get_session)],
) -> User:
    """Usuário dono do token. Token ausente, inválido, vencido ou de conta apagada: 401."""
    unauthorized = HTTPException(
        status.HTTP_401_UNAUTHORIZED, NOT_AUTHENTICATED, headers={"WWW-Authenticate": "Bearer"}
    )
    if credentials is None:
        raise unauthorized
    try:
        user_id, session_version = decode_access_session(credentials.credentials)
    except InvalidTokenError:
        raise unauthorized from None

    user = session.scalar(select(User).where(User.id == user_id, User.deleted_at.is_(None)))
    if user is None or user.session_version != session_version:
        raise unauthorized
    return user


CurrentUser = Annotated[User, Depends(get_current_user)]


def get_optional_user(
    credentials: Annotated[HTTPAuthorizationCredentials | None, Depends(_bearer)],
    session: Annotated[Session, Depends(get_session)],
) -> User | None:
    if credentials is None:
        return None
    return get_current_user(credentials, session)


OptionalUser = Annotated[User | None, Depends(get_optional_user)]
