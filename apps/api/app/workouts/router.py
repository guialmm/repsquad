from decimal import Decimal
from uuid import UUID

from fastapi import APIRouter, HTTPException, Response, status
from sqlalchemy import func, or_, select
from sqlalchemy.exc import IntegrityError

from app.auth.dependencies import CurrentUser
from app.models import Exercise, PersonalRecord, Routine, Workout, WorkoutExercise, WorkoutSet
from app.routines.folders import Db
from app.routines.schemas import SetInput
from app.workouts.records import (
    BrokenRecord,
    ExerciseBests,
    RecordKind,
    SetLog,
    best_by_exercise,
    broken_records,
)
from app.workouts.schemas import RecordOut, WorkoutExerciseInput, WorkoutInput, WorkoutOut

router = APIRouter(prefix="/workouts", tags=["treinos"])

# Nome que o Postgres deu ao UniqueConstraint("owner_id", "client_id") da migração.
CLIENT_ID_CONSTRAINT = "workout_owner_id_client_id_key"


def _saved_workout(db: Db, owner_id: int, client_id: UUID) -> Workout | None:
    """Inclui treino apagado: a trava do banco vale para ele também, e a fila só quer saber
    que o envio chegou."""
    return db.scalar(
        select(Workout).where(Workout.owner_id == owner_id, Workout.client_id == client_id)
    )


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
    records = db.scalars(
        select(PersonalRecord)
        .where(PersonalRecord.workout_id == workout.id, PersonalRecord.deleted_at.is_(None))
        .order_by(PersonalRecord.id)
    ).all()
    return WorkoutOut.model_validate(workout, from_attributes=True).model_copy(
        update={
            "exercises": list(exercises.values()),
            "records": [RecordOut.model_validate(row, from_attributes=True) for row in records],
        }
    )


def _previous_bests(db: Db, owner_id: int, exercise_ids: set[int]) -> dict[int, ExerciseBests]:
    """As marcas atuais da pessoa: a maior linha não apagada de cada (exercício, tipo, reps)."""
    rows = db.execute(
        select(
            PersonalRecord.exercise_id,
            PersonalRecord.kind,
            PersonalRecord.reps,
            func.max(PersonalRecord.value_kg),
        )
        .where(
            PersonalRecord.owner_id == owner_id,
            PersonalRecord.exercise_id.in_(exercise_ids),
            PersonalRecord.deleted_at.is_(None),
        )
        .group_by(PersonalRecord.exercise_id, PersonalRecord.kind, PersonalRecord.reps)
    ).all()
    marks: dict[int, dict[tuple[str, int | None], Decimal]] = {}
    for exercise_id, kind, reps, value in rows:
        marks.setdefault(exercise_id, {})[(kind, reps)] = value
    bests = {}
    for exercise_id, found in marks.items():
        by_reps = {
            reps: value
            for (kind, reps), value in found.items()
            if kind == RecordKind.WEIGHT_FOR_REPS and reps is not None
        }
        # As três marcas são gravadas juntas; se faltar alguma, 0 faz a de hoje ser recorde.
        bests[exercise_id] = ExerciseBests(
            max_weight_kg=found.get((RecordKind.MAX_WEIGHT, None), Decimal(0)),
            estimated_1rm_kg=found.get((RecordKind.ESTIMATED_1RM, None), Decimal(0)),
            weight_by_reps=by_reps,
        )
    return bests


def _save_records(db: Db, workout: Workout, data: WorkoutInput) -> None:
    logs = [
        SetLog(entry.exercise_id, item.weight_kg, item.reps, item.set_type)
        for entry in data.exercises
        for item in entry.sets
    ]
    current = best_by_exercise(logs)
    if not current:
        return
    previous = _previous_bests(db, workout.owner_id, set(current))
    db.add_all(_record_row(workout, record) for record in broken_records(previous, current))
    db.flush()


def _record_row(workout: Workout, record: BrokenRecord) -> PersonalRecord:
    return PersonalRecord(
        owner_id=workout.owner_id,
        workout_id=workout.id,
        exercise_id=record.exercise_id,
        kind=record.kind,
        reps=record.reps,
        value_kg=record.value_kg,
        # Marca 0 é a que faltava no banco: para o app, é a primeira vez.
        previous_kg=record.previous_kg or None,
        achieved_at=workout.end_time,
    )


@router.post(
    "",
    status_code=201,
    response_model=WorkoutOut,
    responses={
        200: {
            "model": WorkoutOut,
            "description": "Treino já salvo antes (mesmo `client_id`): volta o que foi gravado.",
        },
        404: {"description": "Rotina ou exercício não encontrado."},
    },
)
def finish_workout(data: WorkoutInput, db: Db, user: CurrentUser, response: Response):
    """Salva o treino terminado, com os exercícios, as séries feitas e os recordes batidos.

    Reenviar o mesmo `client_id` não duplica nada: volta 200 com o treino e os recordes
    gravados no primeiro envio (a resposta dele pode ter se perdido no caminho).
    """
    saved = _saved_workout(db, user.id, data.client_id)
    if saved is not None:
        response.status_code = status.HTTP_200_OK
        return _details(db, saved)
    _validate_references(db, user.id, data)
    workout = Workout(owner_id=user.id, **data.model_dump(exclude={"exercises"}))
    try:
        with db.begin_nested():
            db.add(workout)
            db.flush()
    except IntegrityError as error:  # dois envios do mesmo treino ao mesmo tempo
        saved = _saved_workout(db, user.id, data.client_id)
        if not _is_client_id_conflict(error) or saved is None:
            raise
        response.status_code = status.HTTP_200_OK
        return _details(db, saved)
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
    _save_records(db, workout, data)
    result = _details(db, workout)
    db.commit()
    return result
