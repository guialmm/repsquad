from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Path, Query
from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from app.auth.dependencies import CurrentUser, OptionalUser
from app.db import get_session
from app.exercises.catalog import EQUIPMENT_LABELS, IMAGE_BASE_URL, MUSCLE_LABELS, Equipment, Muscle
from app.exercises.schemas import (
    ExerciseCreate,
    ExerciseFilters,
    ExercisePage,
    ExerciseSummary,
    FilterOption,
)
from app.exercises.search import display_name, search_exercises, visible_exercises
from app.models import Exercise, ExerciseMuscle

router = APIRouter(prefix="/exercises", tags=["exercícios"])

# Limite da página: sem ele, uma página enorme fazia o OFFSET passar do bigint (erro 500).
# 10.000 páginas de 100 já é muito mais que a biblioteca inteira.
MAX_PAGE = 10_000
EXERCISE_NOT_FOUND = "Exercício não encontrado."


def _summary(exercise: Exercise) -> ExerciseSummary:
    muscles = [m for m in exercise.muscles if m.deleted_at is None]
    return ExerciseSummary(
        id=exercise.id,
        name=display_name(exercise),
        equipment=exercise.equipment,
        primary_muscles=[m.muscle for m in muscles if m.is_primary],
        secondary_muscles=[m.muscle for m in muscles if not m.is_primary],
        image_url=f"{IMAGE_BASE_URL}{exercise.images[0]}" if exercise.images else None,
        is_custom=exercise.owner_id is not None,
    )


@router.get("", response_model=ExercisePage, openapi_extra={"security": [{}]})
def list_exercises(
    session: Annotated[Session, Depends(get_session)],
    user: OptionalUser,
    q: Annotated[
        str | None,
        # O Postgres não aceita o caractere NUL num texto: sem o pattern, dava 500.
        Query(max_length=100, pattern="^[^\x00]*$", description="Parte do nome"),
    ] = None,
    muscle: Annotated[list[Muscle] | None, Query(description="Repita para vários")] = None,
    equipment: Annotated[list[Equipment] | None, Query(description="Repita para vários")] = None,
    page: Annotated[int, Query(ge=1, le=MAX_PAGE)] = 1,
    limit: Annotated[int, Query(ge=1, le=100)] = 20,
) -> ExercisePage:
    """Lista a biblioteca com busca por nome (pt-BR, original e sinônimos, sem ligar para
    acento), filtro por músculo e por equipamento, e paginação."""
    items, total = search_exercises(
        session,
        owner_id=user.id if user else None,
        q=q,
        muscles=muscle,
        equipment=equipment,
        page=page,
        limit=limit,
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


@router.post("", status_code=201, response_model=ExerciseSummary)
def create_exercise(
    data: ExerciseCreate,
    session: Annotated[Session, Depends(get_session)],
    user: CurrentUser,
) -> ExerciseSummary:
    exercise = Exercise(
        owner_id=user.id,
        name=data.name,
        equipment=data.equipment,
        muscles=[
            ExerciseMuscle(muscle=muscle, is_primary=is_primary)
            for is_primary, muscles in (
                (True, data.primary_muscles),
                (False, data.secondary_muscles),
            )
            for muscle in muscles
        ],
    )
    session.add(exercise)
    session.flush()
    summary = _summary(exercise)
    session.commit()
    return summary


@router.get(
    "/{exercise_id}",
    response_model=ExerciseSummary,
    openapi_extra={"security": [{}]},
    responses={404: {"description": EXERCISE_NOT_FOUND}},
)
def read_exercise(
    exercise_id: Annotated[int, Path(gt=0, le=2147483647)],
    session: Annotated[Session, Depends(get_session)],
    user: OptionalUser,
) -> ExerciseSummary:
    exercise = session.scalar(
        select(Exercise)
        .where(
            Exercise.id == exercise_id,
            Exercise.deleted_at.is_(None),
            visible_exercises(user.id if user else None),
        )
        .options(selectinload(Exercise.translations), selectinload(Exercise.muscles))
    )
    if exercise is None:
        raise HTTPException(404, EXERCISE_NOT_FOUND)
    return _summary(exercise)
