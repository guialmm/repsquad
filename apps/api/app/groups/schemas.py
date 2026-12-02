"""Formato do JSON do modo turma (#19)."""

from datetime import date
from decimal import Decimal
from typing import Annotated, Self

from pydantic import (
    AfterValidator,
    BaseModel,
    BeforeValidator,
    ConfigDict,
    Field,
    StringConstraints,
    model_validator,
)
from pydantic.json_schema import JsonDict, SkipJsonSchema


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


WeeklyGoal = Annotated[
    int, Field(ge=1, le=100, description="Treinos que o grupo todo quer fazer por semana.")
]


class GroupInput(BaseModel):
    name: GroupName
    weekly_goal: WeeklyGoal = 6


def _no_default(schema: JsonDict) -> None:
    """Tira o `"default": null` do schema: o campo é opcional, mas nunca nulo."""
    schema.pop("default", None)


class GroupUpdate(BaseModel):
    """Muda só o que vier. Qualquer membro pode mudar.

    O `None` é só o "não veio": ele fica fora do schema publicado (`SkipJsonSchema`), e um
    `null` enviado de propósito dá 422 (`no_nulls`).
    """

    name: GroupName | SkipJsonSchema[None] = Field(None, json_schema_extra=_no_default)
    weekly_goal: WeeklyGoal | SkipJsonSchema[None] = Field(None, json_schema_extra=_no_default)

    @model_validator(mode="after")
    def no_nulls(self) -> Self:
        if any(
            field in self.model_fields_set and getattr(self, field) is None
            for field in ("name", "weekly_goal")
        ):
            raise ValueError("O nome e a meta não podem ser nulos.")
        return self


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


class MemberWeek(MemberOut):
    workouts: int


class WeekOut(BaseModel):
    week_start: date = Field(description="Segunda-feira da semana atual, em Brasília.")
    week_end: date = Field(description="Domingo da semana atual.")
    weekly_goal: int
    workouts: int = Field(description="Treinos do grupo todo nesta semana.")
    goal_reached: bool
    streak_weeks: int = Field(
        description=(
            "Semanas seguidas batendo a meta, até 52. A semana atual só conta depois de batida."
        )
    )
    members: list[MemberWeek]


class RankingEntryOut(MemberOut):
    position: int = Field(description="Quem empata divide a posição, e a seguinte pula (1, 1, 3).")
    estimated_1rm_kg: Decimal = Field(description="Melhor 1RM estimado (Epley), em kg.")


class RankingOut(BaseModel):
    exercise_id: int
    entries: list[RankingEntryOut] = Field(
        description="Do maior 1RM para o menor. Quem nunca fez o exercício não aparece."
    )
