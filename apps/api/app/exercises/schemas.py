from typing import Annotated, Self

from pydantic import (
    AfterValidator,
    BaseModel,
    ConfigDict,
    Field,
    StringConstraints,
    model_validator,
)

from app.exercises.catalog import Equipment, Muscle


def normalize_name(name: str) -> str:
    if "\x00" in name:
        raise ValueError("O nome não pode conter o caractere NUL.")
    normalized = " ".join(name.split())
    if not normalized:
        raise ValueError("Informe um nome para o exercício.")
    return normalized


class ExerciseCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: Annotated[
        str,
        StringConstraints(strip_whitespace=True, min_length=1, max_length=200),
        AfterValidator(normalize_name),
    ]
    equipment: Equipment | None = None
    primary_muscles: list[Muscle] = Field(min_length=1, max_length=len(Muscle))
    secondary_muscles: list[Muscle] = Field(default_factory=list, max_length=len(Muscle))

    @model_validator(mode="after")
    def unique_muscles(self) -> Self:
        muscles = self.primary_muscles + self.secondary_muscles
        if len(set(muscles)) != len(muscles):
            raise ValueError("Cada músculo só pode ser informado uma vez.")
        return self


class ExerciseSummary(BaseModel):
    """Um exercício na lista da biblioteca."""

    id: int
    # Nome em pt-BR quando existe; senão o original da base.
    name: str
    equipment: str | None
    primary_muscles: list[str]
    secondary_muscles: list[str]
    # Primeira imagem da free-exercise-db, se houver.
    image_url: str | None
    is_custom: bool


class ExercisePage(BaseModel):
    items: list[ExerciseSummary]
    total: int
    page: int
    limit: int


class FilterOption(BaseModel):
    code: str
    label: str
    group: str


class ExerciseFilters(BaseModel):
    muscles: list[FilterOption]
    equipment: list[FilterOption]
