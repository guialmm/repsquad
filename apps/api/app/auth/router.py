from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Request, status
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.auth import rate_limit
from app.auth.dependencies import CurrentUser
from app.auth.schemas import (
    LoginRequest,
    RegisterRequest,
    TokenResponse,
    UserOut,
    canonical_email,
)
from app.db import get_session
from app.models import User
from app.security import create_access_token, hash_password, verify_password

router = APIRouter(prefix="/auth", tags=["autenticação"])
# /me fica fora do /auth: é "o meu usuário" (a #59, de LGPD, traz exportar e apagar).
me_router = APIRouter(tags=["autenticação"])

EMAIL_TAKEN = "Já existe uma conta com este e-mail."
TOO_MANY_ATTEMPTS = "Muitas tentativas. Tente de novo em alguns minutos."
WRONG_CREDENTIALS = "E-mail ou senha incorretos."

# Hash de uma senha qualquer, usado quando o e-mail não existe: o login confere a senha
# do mesmo jeito, então a resposta demora o mesmo e não denuncia quem tem conta.
_DUMMY_HASH = hash_password("senha-que-ninguem-usa")


def _token_response(user: User) -> TokenResponse:
    return TokenResponse(
        access_token=create_access_token(user.id, session_version=user.session_version),
        user=UserOut(id=user.id, name=user.name, email=user.email),
    )


@router.post(
    "/register",
    status_code=status.HTTP_201_CREATED,
    response_model=TokenResponse,
    responses={409: {"description": EMAIL_TAKEN}},
)
def register(
    data: RegisterRequest, session: Annotated[Session, Depends(get_session)]
) -> TokenResponse:
    """Cria a conta e já devolve o token, para o app entrar direto depois do cadastro."""
    user = User(name=data.name, email=data.email, password_hash=hash_password(data.password))
    # O model normaliza o e-mail (minúsculo, sem espaços), então a busca já usa o valor final.
    if session.scalar(select(User.id).where(User.email == user.email)) is not None:
        raise HTTPException(status.HTTP_409_CONFLICT, EMAIL_TAKEN)

    session.add(user)
    try:
        session.commit()
    except IntegrityError:  # dois cadastros com o mesmo e-mail ao mesmo tempo
        session.rollback()
        raise HTTPException(status.HTTP_409_CONFLICT, EMAIL_TAKEN) from None
    return _token_response(user)


@router.post(
    "/login",
    response_model=TokenResponse,
    responses={401: {"description": WRONG_CREDENTIALS}, 429: {"description": TOO_MANY_ATTEMPTS}},
)
def login(
    data: LoginRequest, request: Request, session: Annotated[Session, Depends(get_session)]
) -> TokenResponse:
    """Entra com e-mail e senha. Erro único para e-mail inexistente e senha errada."""
    # E-mail inválido não vira 422: segue como "não achei", e a resposta é o mesmo 401.
    email = canonical_email(data.email)
    ip = request.client.host if request.client else "unknown"
    ip_counter, email_counter = rate_limit.lock_counters(
        session, ip, email or data.email.strip().casefold()
    )
    now = rate_limit.login_now()
    wait = rate_limit.retry_after(ip_counter, email_counter, now)
    if wait:
        raise HTTPException(429, TOO_MANY_ATTEMPTS, headers={"Retry-After": str(wait)})

    user = (
        session.scalar(select(User).where(User.email == email, User.deleted_at.is_(None)))
        if email
        else None
    )

    password_ok = verify_password(data.password, user.password_hash if user else _DUMMY_HASH)
    if user is None or not password_ok:
        rate_limit.record_failure(ip_counter, now)
        rate_limit.record_failure(email_counter, now)
        session.commit()
        raise HTTPException(
            status.HTTP_401_UNAUTHORIZED,
            WRONG_CREDENTIALS,
            headers={"WWW-Authenticate": "Bearer"},
        )
    result = _token_response(user)
    rate_limit.reset_email(email_counter, now)
    session.commit()
    return result


@me_router.get("/me", response_model=UserOut, responses={401: {"description": "Sem login"}})
def read_me(user: CurrentUser) -> UserOut:
    """O usuário dono do token."""
    return UserOut(id=user.id, name=user.name, email=user.email)
