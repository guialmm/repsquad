from pydantic import BaseModel


class FilterOption(BaseModel):
    code: str
    label: str
    group: str


class ExerciseFilters(BaseModel):
    muscles: list[FilterOption]
    equipment: list[FilterOption]
