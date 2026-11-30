from pydantic import BaseModel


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
