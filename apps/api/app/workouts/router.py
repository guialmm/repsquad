from uuid import UUID

from fastapi import APIRouter, HTTPException, status
from sqlalchemy import or_, select
from sqlalchemy.exc import IntegrityError

from app.auth.dependencies import CurrentUser
from app.models import Exercise, Routine, Workout, WorkoutExercise, WorkoutSet
from app.routines.folders import Db
from app.routines.schemas import SetInput
from app.workouts.schemas import WorkoutExerciseInput, WorkoutInput, WorkoutOut

router = APIRouter(prefix="/workouts", tags=["treinos"])

ALREADY_SAVED = "Este treino já foi salvo."
# Nome que o Postgres deu ao UniqueConstraint("owner_id", "client_id") da migração.
CLIENT_ID_CONSTRAINT = "workout_owner_id_client_id_key"


def _already_saved(db: Db, owner_id: int, client_id: UUID) -> bool:
    found = db.scalar(
        select(Workout.id).where(Workout.owner_id == owner_id, Workout.client_id == client_id)
    )
    return found is not None


def _is_client_id_conflict(error: IntegrityError) -> bool:
    diag = getattr(error.orig, "diag", None)
    return getattr(diag, "constraint_name", None) == CLIENT_ID_CONSTRAINT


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
    responses={
        404: {"description": "Rotina ou exercício não encontrado."},
        409: {"description": f"{ALREADY_SAVED} Mesmo `client_id` de um treino já enviado."},
    },
)
def finish_workout(data: WorkoutInput, db: Db, user: CurrentUser):
    """Salva o treino terminado, com os exercícios e as séries feitas.

    Reenviar o mesmo `client_id` dá 409 e não duplica: a fila do app trata como enviado.
    Recordes e devolver o treino já salvo no reenvio entram na #14.
    """
    if _already_saved(db, user.id, data.client_id):
        raise HTTPException(status.HTTP_409_CONFLICT, ALREADY_SAVED)
    _validate_references(db, user.id, data)
    workout = Workout(owner_id=user.id, **data.model_dump(exclude={"exercises"}))
    db.add(workout)
    try:
        db.flush()
    except IntegrityError as error:  # dois envios do mesmo treino ao mesmo tempo
        db.rollback()
        if _is_client_id_conflict(error):
            raise HTTPException(status.HTTP_409_CONFLICT, ALREADY_SAVED) from None
        raise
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
