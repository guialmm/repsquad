from decimal import Decimal
from itertools import groupby
from typing import Annotated, Literal, Self

from pydantic import (
    AfterValidator,
    BaseModel,
    ConfigDict,
    Field,
    StringConstraints,
    model_validator,
)

from app.ids import MAX_INT, ResourceId
from app.routines.folders import FolderOut, Name, reject_nul

NonNegativeInt = Annotated[int, Field(ge=0, le=MAX_INT)]


def valid_supersets(groups: list[int | None]) -> bool:
    seen: set[int] = set()
    for group, entries in groupby(groups):
        if group is None:
            continue
        if group in seen or sum(1 for _ in entries) < 2:
            return False
        seen.add(group)
    return True


class SetInput(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    set_type: Literal["normal", "warmup", "failure", "drop"] = "normal"
    weight_kg: Annotated[Decimal, Field(ge=0, max_digits=8, decimal_places=3)] | None = None
    reps: NonNegativeInt | None = None
    rpe: Annotated[Decimal, Field(ge=1, le=10, decimal_places=1)] | None = None


class ExerciseInput(BaseModel):
    exercise_id: ResourceId
    superset_id: ResourceId | None = None
    rest_seconds: NonNegativeInt | None = None
    sets: list[SetInput] = Field(default_factory=list)


class RoutineInput(BaseModel):
    name: Name
    folder_id: ResourceId | None = None
    exercises: list[ExerciseInput] = Field(default_factory=list)

    @model_validator(mode="after")
    def check_supersets(self) -> Self:
        if not valid_supersets([entry.superset_id for entry in self.exercises]):
            raise ValueError("Cada superset precisa de pelo menos dois exercícios consecutivos.")
        return self


class RoutineSummary(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    name: str
    folder_id: int | None
    position: int


class RoutineOut(RoutineSummary):
    exercises: list[ExerciseInput]


# --- importar ficha por texto (#18) ---

SheetText = Annotated[
    str,
    StringConstraints(strip_whitespace=True, min_length=1, max_length=20_000),
    AfterValidator(reject_nul),
]


class ImportInput(BaseModel):
    text: SheetText
    folder_name: Name = "Ficha importada"


class ImportedExercise(BaseModel):
    exercise_id: int
    name: str = Field(description="Nome exibido do exercício reconhecido.")
    text: str = Field(description="Trecho da ficha que virou este exercício.")
    sets: list[SetInput]


class ImportedRoutine(BaseModel):
    id: int | None = Field(description="Id da rotina criada; nulo na prévia.")
    name: str
    exercises: list[ImportedExercise]


class UnrecognizedItem(BaseModel):
    text: str
    routine_index: int | None = Field(
        description="Posição em `routines` da rotina onde o trecho estava; nulo se antes de todas."
    )


class ImportOut(BaseModel):
    folder: FolderOut | None = Field(description="Pasta criada; nula na prévia.")
    routines: list[ImportedRoutine]
    unrecognized: list[UnrecognizedItem] = Field(
        description="Trechos que não viraram exercício. Não são salvos."
    )
