"""Formato do JSON do modo turma (#19)."""

from typing import Annotated

from pydantic import (
    AfterValidator,
    BaseModel,
    BeforeValidator,
    ConfigDict,
    Field,
    StringConstraints,
)


def _reject_nul(name: str) -> str:
    if "\x00" in name:
        raise ValueError("O nome não pode conter o caractere NUL.")
    return name


GroupName = Annotated[
    str,
    StringConstraints(strip_whitespace=True, min_length=1, max_length=50),
    AfterValidator(_reject_nul),
]
# Todo código sorteado tem exatamente este tamanho. Outro tamanho é código mal formado (422),
# e não um código que não existe (404).
INVITE_CODE_LENGTH = 8
# Sem 0/O e 1/I/L, que confundem quando alguém dita o código. Um código com eles também é
# mal formado (422): o sorteio nunca gera.
CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"
# O app pode mandar com espaços e em minúsculas: a API limpa e põe em maiúsculas ANTES de
# conferir o tamanho e os caracteres (o BeforeValidator roda primeiro).
InviteCode = Annotated[
    str,
    StringConstraints(
        min_length=INVITE_CODE_LENGTH,
        max_length=INVITE_CODE_LENGTH,
        pattern=f"^[{CODE_ALPHABET}]+$",
    ),
    BeforeValidator(lambda code: code.strip().upper() if isinstance(code, str) else code),
]


class GroupInput(BaseModel):
    name: GroupName
    weekly_goal: int = Field(
        6, ge=1, le=100, description="Treinos que o grupo todo quer fazer por semana."
    )


class JoinInput(BaseModel):
    invite_code: InviteCode


class MemberOut(BaseModel):
    user_id: int
    name: str


class GroupSummary(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    name: str
    invite_code: str
    weekly_goal: int


class GroupOut(GroupSummary):
    members: list[MemberOut] = Field(description="Quem está no grupo, na ordem de entrada.")
