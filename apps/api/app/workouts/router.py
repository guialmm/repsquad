from fastapi import APIRouter, HTTPException
from sqlalchemy import or_, select

from app.auth.dependencies import CurrentUser
from app.models import Exercise, Routine, Workout, WorkoutExercise, WorkoutSet
from app.routines.folders import Db
from app.routines.schemas import SetInput
from app.workouts.schemas import WorkoutExerciseInput, WorkoutInput, WorkoutOut

router = APIRouter(prefix="/workouts", tags=["treinos"])


def _validate_references(db: Db, owner_id: int, data: WorkoutInput) -> None:
    if data.routine_id is not None:
        routine = db.scalar(
            select(Routine.id).where(
                Routine.id == data.routine_id,
                Routine.owner_id == owner_id,
                Routine.deleted_at.is_(None),
            )
        )
        if routine is None:
            raise HTTPException(404, "Rotina não encontrada.")
    ids = {entry.exercise_id for entry in data.exercises}
    if ids:
        visible = set(
            db.scalars(
                select(Exercise.id).where(
                    Exercise.id.in_(ids),
                    Exercise.deleted_at.is_(None),
                    or_(Exercise.source_id.is_not(None), Exercise.owner_id == owner_id),
                )
            )
        )
        if visible != ids:
            raise HTTPException(404, "Exercício não encontrado.")


def _details(db: Db, workout: Workout) -> WorkoutOut:
    """Lê de volta o que foi gravado (carga com 3 casas, horários em UTC)."""
    db.refresh(workout)
    entries = db.scalars(
        select(WorkoutExercise)
        .where(WorkoutExercise.workout_id == workout.id, WorkoutExercise.deleted_at.is_(None))
        .order_by(WorkoutExercise.position, WorkoutExercise.id)
    ).all()
    sets = db.scalars(
        select(WorkoutSet)
        .where(
            WorkoutSet.workout_exercise_id.in_([entry.id for entry in entries]),
            WorkoutSet.deleted_at.is_(None),
        )
        .order_by(WorkoutSet.position, WorkoutSet.id)
        .execution_options(populate_existing=True)
    ).all()
    exercises = {entry.id: WorkoutExerciseInput.model_validate(entry) for entry in entries}
    for item in sets:
        exercises[item.workout_exercise_id].sets.append(SetInput.model_validate(item))
    return WorkoutOut.model_validate(workout, from_attributes=True).model_copy(
        update={"exercises": list(exercises.values())}
    )


@router.post(
    "",
    status_code=201,
    response_model=WorkoutOut,
    responses={404: {"description": "Rotina ou exercício não encontrado."}},
)
def finish_workout(data: WorkoutInput, db: Db, user: CurrentUser):
    """Salva o treino terminado, com os exercícios e as séries feitas.

    Recordes e reenvio sem duplicar (mesmo `client_id`) entram na #14.
    """
    _validate_references(db, user.id, data)
    workout = Workout(owner_id=user.id, **data.model_dump(exclude={"exercises"}))
    db.add(workout)
    db.flush()
    entries = [
        WorkoutExercise(
            workout_id=workout.id, position=position, **entry.model_dump(exclude={"sets"})
        )
        for position, entry in enumerate(data.exercises)
    ]
    db.add_all(entries)
    db.flush()
    db.add_all(
        [
            WorkoutSet(workout_exercise_id=row.id, position=position, **item.model_dump())
            for row, entry in zip(entries, data.exercises, strict=True)
            for position, item in enumerate(entry.sets)
        ]
    )
    db.flush()
    result = _details(db, workout)
    db.commit()
    return result
