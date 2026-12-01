"""Rotinas prontas: modelos de treino para quem ainda não tem ficha (ABC, Upper/Lower...).

Os modelos ficam em `data/routine_templates.json`, versionado junto com o código. Cada
exercício aponta para a biblioteca pelo `source_id` da free-exercise-db; o teste
`tests/test_routine_templates.py` confere no CI que todos existem.
"""

from functools import cache
from pathlib import Path
from typing import Annotated

from pydantic import BaseModel, ConfigDict, Field, TypeAdapter, ValidationError

from app.routines.folders import Name

TEMPLATES_JSON = Path(__file__).resolve().parents[2] / "data" / "routine_templates.json"


class _Strict(BaseModel):
    # Campo com nome errado no JSON vira erro, em vez de ser ignorado em silêncio.
    model_config = ConfigDict(extra="forbid", frozen=True)


class TemplateExercise(_Strict):
    source_id: str = Field(min_length=1)
    sets: int = Field(ge=1, le=10)
    reps: int = Field(ge=1, le=100)
    rest_seconds: int | None = Field(default=None, ge=0, le=600)


class TemplateRoutine(_Strict):
    name: Name
    exercises: Annotated[list[TemplateExercise], Field(min_length=1)]


class RoutineTemplate(_Strict):
    id: str = Field(pattern=r"^[a-z0-9]+(?:-[a-z0-9]+)*$")
    name: Name
    description: str
    routines: Annotated[list[TemplateRoutine], Field(min_length=1)]


_TEMPLATE_LIST = TypeAdapter(list[RoutineTemplate])


def load_templates(path: Path = TEMPLATES_JSON) -> list[RoutineTemplate]:
    """Lê e valida o arquivo de rotinas prontas. Arquivo com problema levanta ValueError."""
    try:
        templates = _TEMPLATE_LIST.validate_json(Path(path).read_bytes())
    except ValidationError as error:
        raise ValueError(f"Arquivo de rotinas prontas inválido ({path}): {error}") from error
    ids = [template.id for template in templates]
    repeated = sorted({i for i in ids if ids.count(i) > 1})
    if repeated:
        raise ValueError(f"Arquivo de rotinas prontas com id repetido: {', '.join(repeated)}")
    return templates


@cache
def all_templates() -> tuple[RoutineTemplate, ...]:
    """As rotinas prontas do arquivo versionado, lidas uma vez só."""
    return tuple(load_templates())
