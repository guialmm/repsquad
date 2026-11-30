from decimal import Decimal
from itertools import groupby
from typing import Annotated, Literal, Self

from pydantic import BaseModel, ConfigDict, Field, model_validator

from app.routines.folders import Name, ResourceId

NonNegativeInt = Annotated[int, Field(ge=0, le=2147483647)]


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
            raise ValueError("Cada superset precisa de pelo menos dois exerc?cios consecutivos.")
        return self


class RoutineSummary(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    name: str
    folder_id: int | None
    position: int


class RoutineOut(RoutineSummary):
    exercises: list[ExerciseInput]
