from typing import Annotated

from pydantic import BaseModel, EmailStr, Field, StringConstraints

# Mínimo combinado com o app no PR #36. O máximo evita que alguém mande um texto
# enorme só para ocupar o servidor calculando o hash (o Argon2 é lento de propósito).
PASSWORD_MIN_LENGTH = 8
PASSWORD_MAX_LENGTH = 128

Name = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=100)]
Password = Annotated[str, Field(min_length=PASSWORD_MIN_LENGTH, max_length=PASSWORD_MAX_LENGTH)]


class RegisterRequest(BaseModel):
    name: Name
    email: EmailStr
    password: Password


class UserOut(BaseModel):
    """Dados do usuário que podem sair da API (nunca a senha nem o hash)."""

    id: int
    name: str
    email: str


class TokenResponse(BaseModel):
    """Resposta do cadastro e do login: o app guarda o token e já entra."""

    access_token: str
    # "bearer" é o tipo do token (padrão OAuth2), não uma senha: o S105 erra pelo nome.
    token_type: str = "bearer"  # noqa: S105
    user: UserOut
