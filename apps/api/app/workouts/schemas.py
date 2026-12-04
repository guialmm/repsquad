"""Formato do JSON de "finalizar treino" (#11), com os recordes batidos (#14)."""

from datetime import datetime
from decimal import Decimal
from typing import Literal, Self
from uuid import UUID

from pydantic import AwareDatetime, BaseModel, ConfigDict, Field, model_validator
from pydantic.json_schema import JsonDict, SkipJsonSchema

from app.routines.folders import Name, ResourceId
from app.routines.schemas import NonNegativeInt, SetInput, valid_supersets
from app.workouts.records import RecordKind

# Na resposta, campos com valor padrão sempre vêm: o app não precisa tratar `undefined`.
OUTPUT_CONFIG = ConfigDict(from_attributes=True, json_schema_serialization_defaults_required=True)


class WorkoutExerciseInput(BaseModel):
    model_config = OUTPUT_CONFIG

    exercise_id: ResourceId
    load_mode: Literal["total", "per_side"] = Field(
        "total",
        description="`per_side`: o `weight_kg` das séries é a carga de um lado só (halteres).",
    )
    superset_id: ResourceId | None = None
    rest_seconds: NonNegativeInt | None = None
    sets: list[SetInput] = Field(
        default_factory=list, description="Só as séries marcadas como feitas, na ordem."
    )


class WorkoutInput(BaseModel):
    client_id: UUID = Field(
        description="Gerado pelo app ao começar o treino. Reenviar o mesmo não duplica."
    )
    routine_id: ResourceId | None = Field(None, description="Rotina de origem; nulo se vazio.")
    name: Name
    start_time: AwareDatetime = Field(description="Com fuso horário, ex.: 07:30:00-03:00.")
    end_time: AwareDatetime
    exercises: list[WorkoutExerciseInput] = Field(default_factory=list)

    @model_validator(mode="after")
    def check_times_and_supersets(self) -> Self:
        if self.end_time < self.start_time:
            raise ValueError("O treino não pode terminar antes de começar.")
        if not valid_supersets([entry.superset_id for entry in self.exercises]):
            raise ValueError("Cada superset precisa de pelo menos dois exercícios consecutivos.")
        return self


def _no_default(schema: JsonDict) -> None:
    """Tira o `"default": null` do schema: o campo é opcional, mas nunca nulo."""
    schema.pop("default", None)


def _optional(**extra):
    return Field(None, json_schema_extra=_no_default, **extra)


class WorkoutUpdate(BaseModel):
    """Editar treino do histórico (#67). Só os campos enviados mudam; campo desconhecido ou
    nulo dá 422. `exercises`, se vier, troca a lista inteira de exercícios e séries."""

    model_config = ConfigDict(extra="forbid")

    name: Name | SkipJsonSchema[None] = _optional()
    start_time: AwareDatetime | SkipJsonSchema[None] = _optional()
    end_time: AwareDatetime | SkipJsonSchema[None] = _optional()
    exercises: list[WorkoutExerciseInput] | SkipJsonSchema[None] = _optional(
        description="A lista completa, já corrigida: substitui a que estava gravada."
    )

    @model_validator(mode="after")
    def check_values(self) -> Self:
        if any(getattr(self, name) is None for name in self.model_fields_set):
            raise ValueError("Envie um valor ou deixe o campo de fora.")
        if self.exercises is not None and not valid_supersets(
            [entry.superset_id for entry in self.exercises]
        ):
            raise ValueError("Cada superset precisa de pelo menos dois exercícios consecutivos.")
        return self


class RecordOut(BaseModel):
    exercise_id: int
    kind: RecordKind
    reps: int | None = Field(description="Só no recorde de carga por número de repetições.")
    value_kg: Decimal
    previous_kg: Decimal | None = Field(description="Marca anterior; nula na primeira vez.")


class WorkoutOut(WorkoutInput):
    model_config = OUTPUT_CONFIG

    id: int
    start_time: datetime
    end_time: datetime
    records: list[RecordOut] = Field(
        default_factory=list,
        description="Recordes batidos neste treino; vazio se nenhum.",
    )
