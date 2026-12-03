"""Consultas de treinos já realizados pela conta autenticada (#15)."""

from datetime import UTC, datetime
from decimal import Decimal
from typing import Annotated, Literal

from fastapi import APIRouter, HTTPException, Query
from pydantic import BaseModel
from sqlalchemy import and_, case, func, select
from sqlalchemy.orm import selectinload

from app.auth.dependencies import CurrentUser
from app.db import Db
from app.exercises.search import display_name, visible_exercises
from app.ids import MAX_INT, ResourceId
from app.models import Exercise, Workout, WorkoutExercise, WorkoutSet
from app.routines.schemas import SetInput
from app.workouts.router import workout_details
from app.workouts.schemas import WorkoutOut

router = APIRouter(prefix="/workouts", tags=["treinos"])
Page = Annotated[int, Query(ge=1, le=MAX_INT)]
Limit = Annotated[int, Query(ge=1, le=100)]
NOT_FOUND = "Treino não encontrado."
EXERCISE_NOT_FOUND = "Exercício não encontrado."


class WorkoutSummary(BaseModel):
    id: int
    name: str
    start_time: datetime
    end_time: datetime
    exercise_count: int
    volume_kg: Decimal


class WorkoutPage(BaseModel):
    items: list[WorkoutSummary]
    has_more: bool


class WorkoutHistoryDetail(WorkoutOut):
    exercise_names: dict[int, str]


class ExerciseHistorySet(SetInput):
    load_mode: Literal["total", "per_side"]


class ExerciseHistorySession(BaseModel):
    workout_id: int
    name: str
    start_time: datetime
    sets: list[ExerciseHistorySet]


class ExerciseHistoryPage(BaseModel):
    exercise_name: str
    items: list[ExerciseHistorySession]
    has_more: bool


def _finished(owner_id: int):
    return (
        Workout.owner_id == owner_id,
        Workout.deleted_at.is_(None),
        Workout.end_time <= datetime.now(UTC),
    )


def _page(query, page: int, limit: int):
    return (
        query.order_by(Workout.start_time.desc(), Workout.id.desc())
        .offset((page - 1) * limit)
        .limit(limit + 1)
    )


@router.get("", response_model=WorkoutPage)
def workout_history(db: Db, user: CurrentUser, page: Page = 1, limit: Limit = 20):
    """Lista os treinos mais recentes da conta, com volume e número de exercícios."""
    entries = db.scalars(_page(select(Workout).where(*_finished(user.id)), page, limit)).all()
    ids = [entry.id for entry in entries[:limit]]
    total_weight = WorkoutSet.weight_kg * case(
        (WorkoutExercise.load_mode == "per_side", 2), else_=1
    )
    metrics = {
        workout_id: (count, volume)
        for workout_id, count, volume in db.execute(
            select(
                WorkoutExercise.workout_id,
                func.count(WorkoutExercise.id.distinct()),
                func.coalesce(func.sum(total_weight * WorkoutSet.reps), 0),
            )
            .outerjoin(
                WorkoutSet,
                and_(
                    WorkoutSet.workout_exercise_id == WorkoutExercise.id,
                    WorkoutSet.deleted_at.is_(None),
                ),
            )
            .where(WorkoutExercise.workout_id.in_(ids), WorkoutExercise.deleted_at.is_(None))
            .group_by(WorkoutExercise.workout_id)
        )
    }
    return WorkoutPage(
        items=[_summary(item, *metrics.get(item.id, (0, 0))) for item in entries[:limit]],
        has_more=len(entries) > limit,
    )


def _summary(workout: Workout, exercise_count: int, volume_kg: Decimal) -> WorkoutSummary:
    return WorkoutSummary(
        id=workout.id,
        name=workout.name,
        start_time=workout.start_time,
        end_time=workout.end_time,
        exercise_count=exercise_count,
        volume_kg=volume_kg,
    )


@router.get(
    "/{workout_id}",
    response_model=WorkoutHistoryDetail,
    responses={404: {"description": NOT_FOUND}},
)
def read_workout(workout_id: ResourceId, db: Db, user: CurrentUser):
    workout = db.scalar(select(Workout).where(Workout.id == workout_id, *_finished(user.id)))
    if workout is None:
        raise HTTPException(404, NOT_FOUND)

    details = workout_details(db, workout)
    exercise_ids = {item.exercise_id for item in details.exercises}
    # O nome continua útil para os treinos já registrados, inclusive de exercício apagado.
    exercises = db.scalars(
        select(Exercise)
        .where(Exercise.id.in_(exercise_ids))
        .options(selectinload(Exercise.translations))
    )
    return WorkoutHistoryDetail(
        **details.model_dump(),
        exercise_names={exercise.id: display_name(exercise) for exercise in exercises},
    )


@router.get(
    "/exercises/{exercise_id}",
    response_model=ExerciseHistoryPage,
    responses={404: {"description": EXERCISE_NOT_FOUND}},
)
def exercise_history(
    exercise_id: ResourceId, db: Db, user: CurrentUser, page: Page = 1, limit: Limit = 20
):
    exercise = db.scalar(
        select(Exercise)
        .where(Exercise.id == exercise_id, visible_exercises(user.id))
        .options(selectinload(Exercise.translations))
    )
    if exercise is None:
        raise HTTPException(404, EXERCISE_NOT_FOUND)

    series = (
        select(WorkoutSet)
        .join(WorkoutExercise, WorkoutExercise.id == WorkoutSet.workout_exercise_id)
        .where(
            WorkoutExercise.exercise_id == exercise_id,
            WorkoutExercise.deleted_at.is_(None),
            WorkoutSet.deleted_at.is_(None),
        )
    )
    entries = db.scalars(
        _page(
            select(Workout).where(
                *_finished(user.id),
                series.where(WorkoutExercise.workout_id == Workout.id).exists(),
            ),
            page,
            limit,
        )
    ).all()
    sessions = {
        entry.id: ExerciseHistorySession(
            workout_id=entry.id, name=entry.name, start_time=entry.start_time, sets=[]
        )
        for entry in entries[:limit]
    }
    rows = db.execute(
        series.add_columns(WorkoutExercise.workout_id, WorkoutExercise.load_mode)
        .where(WorkoutExercise.workout_id.in_(sessions))
        .order_by(WorkoutExercise.position, WorkoutExercise.id, WorkoutSet.position, WorkoutSet.id)
    )
    for item, workout_id, load_mode in rows:
        series_data = SetInput.model_validate(item).model_dump()
        sessions[workout_id].sets.append(ExerciseHistorySet(**series_data, load_mode=load_mode))
    return ExerciseHistoryPage(
        exercise_name=display_name(exercise),
        items=list(sessions.values()),
        has_more=len(entries) > limit,
    )
