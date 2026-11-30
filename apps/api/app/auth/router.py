from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.auth.schemas import RegisterRequest, TokenResponse, UserOut
from app.db import get_session
from app.models import User
from app.security import create_access_token, hash_password

router = APIRouter(prefix="/auth", tags=["autenticação"])

EMAIL_TAKEN = "Já existe uma conta com este e-mail."


def _token_response(user: User) -> TokenResponse:
    return TokenResponse(
        access_token=create_access_token(user.id),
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
