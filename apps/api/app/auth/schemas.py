from typing import Annotated

from pydantic import BaseModel, EmailStr, Field, StringConstraints, TypeAdapter, ValidationError

# Mínimo combinado com o app no PR #36. O máximo evita que alguém mande um texto
# enorme só para ocupar o servidor calculando o hash (o Argon2 é lento de propósito).
PASSWORD_MIN_LENGTH = 8
PASSWORD_MAX_LENGTH = 128

_email_adapter = TypeAdapter(EmailStr)


def canonical_email(email: str) -> str | None:
    """E-mail do jeito que fica no banco, ou None se não for um e-mail válido.

    É a mesma validação do cadastro (EmailStr, que converte domínio Punycode como
    "xn--exmplo-qta.com" para "exámplo.com") mais o minúsculo do model User. O login usa
    esta função para chegar no mesmo valor que o cadastro gravou.
    """
    try:
        return _email_adapter.validate_python(email.strip()).lower()
    except ValidationError:
        return None


# O Postgres não aceita o caractere NUL num texto: sem o pattern, o cadastro dava 500.
Name = Annotated[
    str,
    StringConstraints(strip_whitespace=True, min_length=1, max_length=100, pattern=r"^[^\x00]*$"),
]
Password = Annotated[str, Field(min_length=PASSWORD_MIN_LENGTH, max_length=PASSWORD_MAX_LENGTH)]


class RegisterRequest(BaseModel):
    name: Name
    email: EmailStr
    password: Password


class LoginRequest(BaseModel):
    # Sem validar o formato do e-mail nem o mínimo de 8 aqui: dado errado no login é só
    # "e-mail ou senha incorretos" (401). O máximo continua valendo pelo custo do hash.
    email: Annotated[str, Field(min_length=1, max_length=320)]
    password: Annotated[str, Field(min_length=1, max_length=PASSWORD_MAX_LENGTH)]


class ForgotPasswordRequest(BaseModel):
    email: Annotated[str, Field(min_length=1, max_length=320)]


class ResetPasswordRequest(ForgotPasswordRequest):
    code: Annotated[str, StringConstraints(min_length=6, max_length=6, pattern=r"^[0-9]{6}$")]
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
