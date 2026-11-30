from typing import Annotated

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.db import get_session
from app.exercises.catalog import EQUIPMENT_LABELS, MUSCLE_LABELS, Equipment, Muscle
from app.exercises.schemas import ExerciseFilters, ExercisePage, ExerciseSummary, FilterOption
from app.exercises.search import display_name, search_exercises
from app.models import Exercise
from app.seed.exercises import IMAGE_BASE_URL

router = APIRouter(prefix="/exercises", tags=["exercícios"])


def _summary(exercise: Exercise) -> ExerciseSummary:
    muscles = [m for m in exercise.muscles if m.deleted_at is None]
    return ExerciseSummary(
        id=exercise.id,
        name=display_name(exercise),
        equipment=exercise.equipment,
        primary_muscles=[m.muscle for m in muscles if m.is_primary],
        secondary_muscles=[m.muscle for m in muscles if not m.is_primary],
        image_url=f"{IMAGE_BASE_URL}{exercise.images[0]}" if exercise.images else None,
        is_custom=exercise.source_id is None,
    )


@router.get("", response_model=ExercisePage)
def list_exercises(
    session: Annotated[Session, Depends(get_session)],
    q: Annotated[str | None, Query(max_length=100, description="Parte do nome")] = None,
    muscle: Annotated[list[Muscle] | None, Query(description="Repita para vários")] = None,
    equipment: Annotated[list[Equipment] | None, Query(description="Repita para vários")] = None,
    page: Annotated[int, Query(ge=1)] = 1,
    limit: Annotated[int, Query(ge=1, le=100)] = 20,
) -> ExercisePage:
    """Lista a biblioteca com busca por nome (pt-BR, original e sinônimos, sem ligar para
    acento), filtro por músculo e por equipamento, e paginação."""
    items, total = search_exercises(
        session, q=q, muscles=muscle, equipment=equipment, page=page, limit=limit
    )
    return ExercisePage(items=[_summary(e) for e in items], total=total, page=page, limit=limit)


@router.get("/filters", response_model=ExerciseFilters)
def list_filters() -> ExerciseFilters:
    """Códigos aceitos em `muscle` e `equipment`, com o rótulo em pt-BR e o grupo da tela."""
    return ExerciseFilters(
        muscles=[FilterOption(code=c, label=lb, group=g) for c, (lb, g) in MUSCLE_LABELS.items()],
        equipment=[
            FilterOption(code=c, label=lb, group=g) for c, (lb, g) in EQUIPMENT_LABELS.items()
        ],
    )
