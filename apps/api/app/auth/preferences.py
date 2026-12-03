"""Preferências da pessoa (#66): unidade de carga e descanso padrão do cronômetro.

A carga continua guardada sempre em kg: `weight_unit` só diz como o app mostra e recebe.
"""

from typing import Annotated, Literal, Self

from fastapi import APIRouter, Depends
from pydantic import BaseModel, ConfigDict, Field, model_validator
from sqlalchemy.orm import Session

from app.auth.dependencies import CurrentUser
from app.db import get_session

router = APIRouter(prefix="/me", tags=["preferências"])

WeightUnit = Literal["kg", "lb"]
RestSeconds = Annotated[int, Field(ge=0, le=3600, description="De 0 a 3600 (1 hora).")]


class PreferencesOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    weight_unit: WeightUnit = Field(description="Como o app mostra a carga; o banco é em kg.")
    default_rest_seconds: RestSeconds


class PreferencesUpdate(BaseModel):
    """Só os campos enviados mudam. Campo desconhecido ou nulo é recusado (422)."""

    model_config = ConfigDict(extra="forbid")

    weight_unit: WeightUnit | None = None
    default_rest_seconds: RestSeconds | None = None

    @model_validator(mode="after")
    def no_nulls(self) -> Self:
        if any(getattr(self, name) is None for name in self.model_fields_set):
            raise ValueError("Envie um valor ou deixe o campo de fora.")
        return self


@router.get("/preferences", response_model=PreferencesOut)
def read_preferences(user: CurrentUser):
    return user


@router.patch("/preferences", response_model=PreferencesOut)
def update_preferences(
    data: PreferencesUpdate,
    user: CurrentUser,
    session: Annotated[Session, Depends(get_session)],
):
    for name, value in data.model_dump(exclude_unset=True).items():
        setattr(user, name, value)
    session.commit()
    return user
