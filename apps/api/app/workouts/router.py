from datetime import UTC, datetime
from decimal import Decimal
from itertools import groupby
from typing import Literal, NoReturn
from uuid import UUID

from fastapi import APIRouter, HTTPException, Response, status
from fastapi.exceptions import RequestValidationError
from pydantic import BaseModel
from sqlalchemy import and_, func, or_, select
from sqlalchemy.dialects.postgresql import insert

from app.auth.dependencies import CurrentUser
from app.exercises.search import visible_exercises
from app.models import Exercise, PersonalRecord, Routine, Workout, WorkoutExercise, WorkoutSet
from app.routines.folders import Db, ResourceId, lock_owner
from app.routines.schemas import SetInput
from app.workouts.records import (
    BrokenRecord,
    ExerciseBests,
    SetLog,
    best_by_exercise,
    broken_records,
    replay_records,
)
from app.workouts.schemas import (
    RecordOut,
    WorkoutExerciseInput,
    WorkoutInput,
    WorkoutOut,
    WorkoutUpdate,
)

router = APIRouter(prefix="/workouts", tags=["treinos"])
WORKOUT_NOT_FOUND = "Treino não encontrado."


class PreviousSet(BaseModel):
    weight_kg: Decimal | None
    reps: int | None


class PreviousExerciseOccurrence(BaseModel):
    sets: list[PreviousSet]


@router.get(
    "/previous-sets/{exercise_id}",
    response_model=list[PreviousExerciseOccurrence],
    responses={404: {"description": "Exercício não encontrado."}},
)
def previous_sets(
    exercise_id: ResourceId,
    db: Db,
    user: CurrentUser,
    load_mode: Literal["total", "per_side"] = "total",
):
    """Séries da sessão mais recente da conta com este exercício e modo de carga."""
    visible = db.scalar(
        select(Exercise.id).where(
            Exercise.id == exercise_id, Exercise.deleted_at.is_(None), visible_exercises(user.id)
        )
    )
    if visible is None:
        raise HTTPException(404, "Exercício não encontrado.")

    ranked = (
        select(
            WorkoutSet.weight_kg,
            WorkoutSet.reps,
            WorkoutExercise.position.label("exercise_position"),
            WorkoutExercise.id.label("exercise_entry"),
            WorkoutSet.position,
            WorkoutSet.id,
            func.dense_rank()
            .over(order_by=(Workout.start_time.desc(), Workout.id.desc()))
            .label("workout_rank"),
        )
        .select_from(WorkoutSet)
        .join(WorkoutExercise, WorkoutExercise.id == WorkoutSet.workout_exercise_id)
        .join(Workout, Workout.id == WorkoutExercise.workout_id)
        .where(
            Workout.owner_id == user.id,
            Workout.deleted_at.is_(None),
            Workout.end_time <= datetime.now(UTC),
            WorkoutExercise.exercise_id == exercise_id,
            WorkoutExercise.load_mode == load_mode,
            WorkoutExercise.deleted_at.is_(None),
            WorkoutSet.deleted_at.is_(None),
        )
        .subquery()
    )
    rows = db.execute(
        select(ranked.c.exercise_entry, ranked.c.weight_kg, ranked.c.reps)
        .where(ranked.c.workout_rank == 1)
        .order_by(
            ranked.c.exercise_position, ranked.c.exercise_entry, ranked.c.position, ranked.c.id
        )
    )
    occurrences: dict[int, list[PreviousSet]] = {}
    for entry, weight, reps in rows:
        occurrences.setdefault(entry, []).append(PreviousSet(weight_kg=weight, reps=reps))
    return [PreviousExerciseOccurrence(sets=sets) for sets in occurrences.values()]


def _saved_workout(db: Db, owner_id: int, client_id: UUID) -> Workout | None:
    """Inclui treino apagado: a trava do banco vale para ele também, e a fila só quer saber
    que o envio chegou."""
    return db.scalar(
        select(Workout).where(Workout.owner_id == owner_id, Workout.client_id == client_id)
    )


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
    _validate_exercises(db, owner_id, data.exercises)


def _validate_exercises(db: Db, owner_id: int, exercises: list[WorkoutExerciseInput]) -> None:
    ids = {entry.exercise_id for entry in exercises}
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


def workout_details(db: Db, workout: Workout, *, refresh: bool = True) -> WorkoutOut:
    """Lê de volta o que foi gravado (carga com 3 casas, horários em UTC).

    `refresh=False` só para o treino que acabou de vir do banco (o RETURNING do INSERT).
    """
    if refresh:
        db.refresh(workout)
    # Exercícios e séries numa consulta só; o LEFT JOIN mantém exercício sem série.
    rows = db.execute(
        select(WorkoutExercise, WorkoutSet)
        .outerjoin(
            WorkoutSet,
            and_(
                WorkoutSet.workout_exercise_id == WorkoutExercise.id,
                WorkoutSet.deleted_at.is_(None),
            ),
        )
        .where(WorkoutExercise.workout_id == workout.id, WorkoutExercise.deleted_at.is_(None))
        .order_by(WorkoutExercise.position, WorkoutExercise.id, WorkoutSet.position, WorkoutSet.id)
        .execution_options(populate_existing=True)
    ).all()
    exercises: dict[int, WorkoutExerciseInput] = {}
    for entry, item in rows:
        if entry.id not in exercises:
            exercises[entry.id] = WorkoutExerciseInput.model_validate(entry)
        if item is not None:
            exercises[entry.id].sets.append(SetInput.model_validate(item))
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


def _add_exercises(db: Db, workout: Workout, exercises: list[WorkoutExerciseInput]) -> None:
    entries = [
        WorkoutExercise(
            workout_id=workout.id, position=position, **entry.model_dump(exclude={"sets"})
        )
        for position, entry in enumerate(exercises)
    ]
    db.add_all(entries)
    db.flush()
    db.add_all(
        [
            WorkoutSet(workout_exercise_id=row.id, position=position, **item.model_dump())
            for row, entry in zip(entries, exercises, strict=True)
            for position, item in enumerate(entry.sets)
        ]
    )
    db.flush()


def _before(workout: Workout):
    """Treinos que vêm antes deste na ordem dos recordes: a data de início e, no empate, o id.

    É a mesma ordem do `recalculate_records`: o recorde de um treino não depende de quando
    ele chegou à API (a fila offline pode mandar um treino antigo depois de um mais novo).
    """
    return or_(
        Workout.start_time < workout.start_time,
        and_(Workout.start_time == workout.start_time, Workout.id < workout.id),
    )


def _after(workout: Workout):
    return or_(
        Workout.start_time > workout.start_time,
        and_(Workout.start_time == workout.start_time, Workout.id > workout.id),
    )


def _previous_bests(db: Db, workout: Workout, exercise_ids: set[int]) -> dict[int, ExerciseBests]:
    """As melhores marcas dos treinos de antes deste, tiradas das séries já gravadas.

    As séries são a fonte, e não a tabela personal_record: os treinos gravados antes da #14
    não têm linhas de recorde, e um treino apagado deixa de contar sozinho.
    """
    rows = db.execute(
        select(
            WorkoutExercise.exercise_id, WorkoutSet.weight_kg, WorkoutSet.reps, WorkoutSet.set_type
        )
        .join(WorkoutSet, WorkoutSet.workout_exercise_id == WorkoutExercise.id)
        .join(Workout, Workout.id == WorkoutExercise.workout_id)
        .where(
            Workout.owner_id == workout.owner_id,
            _before(workout),
            Workout.deleted_at.is_(None),
            WorkoutExercise.deleted_at.is_(None),
            WorkoutSet.deleted_at.is_(None),
            WorkoutExercise.exercise_id.in_(exercise_ids),
        )
    ).all()
    return best_by_exercise(SetLog(*row) for row in rows)


def _save_records(db: Db, workout: Workout, data: WorkoutInput) -> None:
    logs = [
        SetLog(entry.exercise_id, item.weight_kg, item.reps, item.set_type)
        for entry in data.exercises
        for item in entry.sets
    ]
    current = best_by_exercise(logs)
    if not current:
        return
    later = db.scalar(
        select(WorkoutExercise.id)
        .join(Workout, Workout.id == WorkoutExercise.workout_id)
        .where(
            Workout.owner_id == workout.owner_id,
            _after(workout),
            Workout.deleted_at.is_(None),
            WorkoutExercise.deleted_at.is_(None),
            WorkoutExercise.exercise_id.in_(set(current)),
        )
        .limit(1)
    )
    if later is not None:
        # Chegou um treino de antes de outros já gravados: os recordes deles podem mudar.
        recalculate_records(db, workout.owner_id, set(current))
        return
    previous = _previous_bests(db, workout, set(current))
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
        previous_kg=record.previous_kg,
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
        return workout_details(db, saved)
    _validate_references(db, user.id, data)
    # Trava a conta até o commit: dois treinos diferentes enviados juntos comparam os recordes
    # um depois do outro, e o segundo já enxerga as séries do primeiro. Tem de vir antes de
    # gravar o treino: o INSERT segura um KEY SHARE na conta (pela FK), que não convive com
    # o FOR UPDATE, e dois envios que já tivessem gravado esperariam um pelo outro (deadlock).
    lock_owner(db, user.id)
    # Uma ida ao banco só: o RETURNING já traz a linha como ficou gravada, e o client_id
    # repetido (dois envios do mesmo treino ao mesmo tempo) não grava nada, sem savepoint.
    workout = db.scalar(
        insert(Workout)
        .values(owner_id=user.id, **data.model_dump(exclude={"exercises"}))
        .on_conflict_do_nothing(index_elements=["owner_id", "client_id"])
        .returning(Workout)
    )
    if workout is None:
        saved = _saved_workout(db, user.id, data.client_id)
        response.status_code = status.HTTP_200_OK
        return workout_details(db, saved)
    _add_exercises(db, workout, data.exercises)
    _save_records(db, workout, data)
    result = workout_details(db, workout, refresh=False)
    db.commit()
    return result


def recalculate_records(db: Db, owner_id: int, exercise_ids: set[int]) -> None:
    """Refaz os recordes da conta nesses exercícios, depois de editar ou apagar um treino.

    Os recordes antigos saem (exclusão lógica) e o histórico é refeito em ordem: cada treino
    contra os de antes dele. Quem chama já travou a conta com o `lock_owner`.
    """
    if not exercise_ids:
        return
    now = datetime.now(UTC)
    for row in db.scalars(
        select(PersonalRecord).where(
            PersonalRecord.owner_id == owner_id,
            PersonalRecord.exercise_id.in_(exercise_ids),
            PersonalRecord.deleted_at.is_(None),
        )
    ):
        row.deleted_at = now
    rows = db.execute(
        select(
            Workout.id,
            Workout.end_time,
            WorkoutExercise.exercise_id,
            WorkoutSet.weight_kg,
            WorkoutSet.reps,
            WorkoutSet.set_type,
        )
        .join(WorkoutExercise, WorkoutExercise.workout_id == Workout.id)
        .join(WorkoutSet, WorkoutSet.workout_exercise_id == WorkoutExercise.id)
        .where(
            Workout.owner_id == owner_id,
            Workout.deleted_at.is_(None),
            WorkoutExercise.deleted_at.is_(None),
            WorkoutSet.deleted_at.is_(None),
            WorkoutExercise.exercise_id.in_(exercise_ids),
        )
        .order_by(Workout.start_time, Workout.id)
    ).all()
    ended = {workout_id: end_time for workout_id, end_time, *_ in rows}
    history = [
        (workout_id, [SetLog(*row[2:]) for row in group])
        for workout_id, group in groupby(rows, key=lambda row: row[0])
    ]
    db.add_all(
        PersonalRecord(
            owner_id=owner_id,
            workout_id=workout_id,
            exercise_id=record.exercise_id,
            kind=record.kind,
            reps=record.reps,
            value_kg=record.value_kg,
            previous_kg=record.previous_kg,
            achieved_at=ended[workout_id],
        )
        for workout_id, record in replay_records(history)
    )
    db.flush()


def _refuse_end_time(message: str, kind: str) -> NoReturn:
    # Mesmo formato do 422 de validação, como declara o OpenAPI.
    raise RequestValidationError([{"loc": ("body", "end_time"), "msg": message, "type": kind}])


def _locked_workout(db: Db, owner_id: int, workout_id: int) -> Workout:
    """Trava a conta (como o finalizar treino) e busca o treino dela que não foi apagado."""
    lock_owner(db, owner_id)
    workout = db.scalar(
        select(Workout).where(
            Workout.id == workout_id, Workout.owner_id == owner_id, Workout.deleted_at.is_(None)
        )
    )
    if workout is None:
        raise HTTPException(404, WORKOUT_NOT_FOUND)
    return workout


def _entries(db: Db, workout: Workout) -> list[WorkoutExercise]:
    return list(
        db.scalars(
            select(WorkoutExercise).where(
                WorkoutExercise.workout_id == workout.id, WorkoutExercise.deleted_at.is_(None)
            )
        )
    )


@router.patch(
    "/{workout_id}",
    response_model=WorkoutOut,
    responses={404: {"description": f"{WORKOUT_NOT_FOUND} Ou: exercício não encontrado."}},
)
def update_workout(workout_id: ResourceId, data: WorkoutUpdate, db: Db, user: CurrentUser):
    """Corrige um treino já finalizado: nome, horários ou a lista de exercícios e séries.

    Mudar as séries ou o horário refaz os recordes dos exercícios envolvidos, deste treino e
    dos seguintes (o horário muda a ordem: quem veio antes de quem).
    """
    workout = _locked_workout(db, user.id, workout_id)
    start = data.start_time or workout.start_time
    end = data.end_time or workout.end_time
    if end < start:
        _refuse_end_time("O treino não pode terminar antes de começar.", "end_before_start")
    # O histórico só mostra treino que já terminou: um fim no futuro esconderia o treino, e a
    # pessoa perderia o caminho para desfazer a edição pelo app.
    if data.end_time is not None and end > datetime.now(UTC):
        _refuse_end_time("O treino não pode terminar no futuro.", "end_in_future")
    if data.exercises is not None:
        _validate_exercises(db, user.id, data.exercises)
    # Reenviar o mesmo PATCH (a resposta do primeiro pode ter se perdido) não recria nada: só
    # muda o que for diferente do que já está gravado. A comparação é pelo valor, então
    # "110" e "110.000" kg, ou o mesmo instante em outro fuso, contam como iguais.
    saved = workout_details(db, workout).exercises
    exercises_changed = data.exercises is not None and [
        entry.model_dump() for entry in data.exercises
    ] != [entry.model_dump() for entry in saved]
    times_changed = (start, end) != (workout.start_time, workout.end_time)
    exercise_ids: set[int] = set()
    if exercises_changed:
        now = datetime.now(UTC)
        old = _entries(db, workout)
        for item in db.scalars(
            select(WorkoutSet).where(
                WorkoutSet.workout_exercise_id.in_([entry.id for entry in old]),
                WorkoutSet.deleted_at.is_(None),
            )
        ):
            item.deleted_at = now
        for entry in old:
            entry.deleted_at = now
        db.flush()
        _add_exercises(db, workout, data.exercises or [])
        exercise_ids = {entry.exercise_id for entry in old}
    for name, value in data.model_dump(exclude_unset=True, exclude={"exercises"}).items():
        if getattr(workout, name) != value:
            setattr(workout, name, value)
    db.flush()
    if exercises_changed or times_changed:
        exercise_ids |= {entry.exercise_id for entry in _entries(db, workout)}
        recalculate_records(db, user.id, exercise_ids)
    result = workout_details(db, workout)
    db.commit()
    return result


@router.delete(
    "/{workout_id}", status_code=204, responses={404: {"description": WORKOUT_NOT_FOUND}}
)
def delete_workout(workout_id: ResourceId, db: Db, user: CurrentUser) -> Response:
    """Apaga o treino (exclusão lógica). Some do histórico, das estatísticas e do ranking, e
    os recordes dos exercícios dele são recalculados sem ele."""
    workout = _locked_workout(db, user.id, workout_id)
    workout.deleted_at = datetime.now(UTC)
    exercise_ids = {entry.exercise_id for entry in _entries(db, workout)}
    db.flush()
    recalculate_records(db, user.id, exercise_ids)
    db.commit()
    return Response(status_code=204)
