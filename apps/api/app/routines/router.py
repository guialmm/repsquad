from datetime import UTC, datetime

from fastapi import APIRouter, HTTPException, Response
from fastapi.exceptions import RequestValidationError
from sqlalchemy import and_, or_, select

from app.auth.dependencies import CurrentUser
from app.db import Db
from app.ids import ResourceId
from app.models import Exercise, Routine, RoutineExercise, RoutineFolder, RoutineSet
from app.routines.folders import (
    FOLDER_NOT_FOUND,
    FolderOut,
    OrderInput,
    find_folder,
    lock_owner,
)
from app.routines.importer import read_sheet
from app.routines.ordering import (
    ITEM_NOT_FOUND,
    assign_positions,
    ordered_folders,
    ordered_routines,
    reorder_items,
)
from app.routines.schemas import (
    ExerciseInput,
    ImportInput,
    ImportOut,
    RoutineInput,
    RoutineOut,
    RoutineSummary,
    SetInput,
)

router = APIRouter(prefix="/routines", tags=["rotinas"])

ROUTINE_NOT_FOUND = "Rotina não encontrada."
EXERCISE_NOT_FOUND = "Exercício não encontrado."
# O 404 de cada rota, como aparece no OpenAPI (a pasta e os exercícios vêm do corpo).
FOLDER_404 = {404: {"description": FOLDER_NOT_FOUND}}
REFERENCES_404 = {404: {"description": f"{FOLDER_NOT_FOUND} Ou: {EXERCISE_NOT_FOUND}"}}
ROUTINE_404 = {404: {"description": ROUTINE_NOT_FOUND}}
UPDATE_404 = {
    404: {"description": f"{ROUTINE_NOT_FOUND} Ou: {FOLDER_NOT_FOUND} Ou: {EXERCISE_NOT_FOUND}"}
}
ORDER_404 = {404: {"description": f"{FOLDER_NOT_FOUND} Ou: {ITEM_NOT_FOUND}"}}


class RoutineOrder(OrderInput):
    folder_id: ResourceId | None = None


def _find(db: Db, owner_id: int, routine_id: int) -> Routine:
    routine = db.scalar(
        select(Routine).where(
            Routine.id == routine_id, Routine.owner_id == owner_id, Routine.deleted_at.is_(None)
        )
    )
    if routine is None:
        raise HTTPException(404, ROUTINE_NOT_FOUND)
    return routine


def _children(db: Db, routine_id: int) -> tuple[list[RoutineExercise], list[RoutineSet]]:
    entries = list(
        db.scalars(
            select(RoutineExercise)
            .where(RoutineExercise.routine_id == routine_id, RoutineExercise.deleted_at.is_(None))
            .order_by(RoutineExercise.position, RoutineExercise.id)
        )
    )
    sets = list(
        db.scalars(
            select(RoutineSet)
            .where(
                RoutineSet.routine_exercise_id.in_([entry.id for entry in entries]),
                RoutineSet.deleted_at.is_(None),
            )
            .order_by(RoutineSet.position, RoutineSet.id)
        )
    )
    return entries, sets


def _details(db: Db, owner_id: int, routine_id: int) -> RoutineOut:
    # Uma consulta mantém a rotina, os exercícios e as séries no mesmo snapshot.
    rows = db.execute(
        select(Routine, RoutineExercise, RoutineSet)
        .outerjoin(
            RoutineExercise,
            and_(RoutineExercise.routine_id == Routine.id, RoutineExercise.deleted_at.is_(None)),
        )
        .outerjoin(
            RoutineSet,
            and_(
                RoutineSet.routine_exercise_id == RoutineExercise.id,
                RoutineSet.deleted_at.is_(None),
            ),
        )
        .where(Routine.id == routine_id, Routine.owner_id == owner_id, Routine.deleted_at.is_(None))
        .order_by(RoutineExercise.position, RoutineExercise.id, RoutineSet.position, RoutineSet.id)
    ).all()
    if not rows:
        raise HTTPException(404, ROUTINE_NOT_FOUND)
    exercises: dict[int, ExerciseInput] = {}
    for _, entry, item in rows:
        if entry is None:
            continue
        if entry.id not in exercises:
            exercises[entry.id] = ExerciseInput(
                exercise_id=entry.exercise_id,
                superset_id=entry.superset_id,
                rest_seconds=entry.rest_seconds,
            )
        if item is not None:
            exercises[entry.id].sets.append(SetInput.model_validate(item))
    return RoutineOut(
        **RoutineSummary.model_validate(rows[0][0]).model_dump(),
        exercises=list(exercises.values()),
    )


def _validate_references(db: Db, owner_id: int, data: RoutineInput) -> None:
    if data.folder_id is not None:
        find_folder(db, owner_id, data.folder_id)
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
            raise HTTPException(404, EXERCISE_NOT_FOUND)


def _remove_children(db: Db, routine_id: int, now: datetime) -> None:
    entries, sets = _children(db, routine_id)
    for item in [*entries, *sets]:
        item.deleted_at = now


def _add_children(db: Db, routine_id: int, entries: list[ExerciseInput]) -> None:
    new_entries = [
        RoutineExercise(
            routine_id=routine_id, position=position, **entry.model_dump(exclude={"sets"})
        )
        for position, entry in enumerate(entries)
    ]
    db.add_all(new_entries)
    db.flush()
    db.add_all(
        [
            RoutineSet(routine_exercise_id=row.id, position=position, **item.model_dump())
            for row, entry in zip(new_entries, entries, strict=True)
            for position, item in enumerate(entry.sets)
        ]
    )


@router.get("", response_model=list[RoutineSummary], responses=FOLDER_404)
def list_routines(db: Db, user: CurrentUser, folder_id: ResourceId | None = None):
    if folder_id is not None:
        find_folder(db, user.id, folder_id)
    return ordered_routines(db, user.id, folder_id)


@router.post("", status_code=201, response_model=RoutineOut, responses=REFERENCES_404)
def create_routine(data: RoutineInput, db: Db, user: CurrentUser):
    lock_owner(db, user.id)
    _validate_references(db, user.id, data)
    position = len(ordered_routines(db, user.id, data.folder_id))
    routine = Routine(owner_id=user.id, name=data.name, folder_id=data.folder_id, position=position)
    db.add(routine)
    db.flush()
    _add_children(db, routine.id, data.exercises)
    db.flush()
    result = _details(db, user.id, routine.id)
    db.commit()
    return result


@router.post("/import/preview", response_model=ImportOut)
def preview_import(data: ImportInput, db: Db, user: CurrentUser):
    """Lê a ficha colada e mostra o que seria criado, sem gravar nada (tela de revisão)."""
    return read_sheet(db, user.id, data.text)


@router.post("/import", status_code=201, response_model=ImportOut)
def import_sheet(data: ImportInput, db: Db, user: CurrentUser):
    """Cria uma pasta com as rotinas da ficha. O que não for reconhecido não é salvo."""
    result = read_sheet(db, user.id, data.text)
    if not any(routine.exercises for routine in result.routines):
        # Mesmo formato do 422 de validação (`detail` em lista, como declara o OpenAPI),
        # para o app tratar os dois do mesmo jeito.
        raise RequestValidationError(
            [
                {
                    "loc": ("body", "text"),
                    "msg": "Nenhum exercício reconhecido na ficha.",
                    "type": "no_exercise_recognized",
                }
            ]
        )

    lock_owner(db, user.id)
    folder = RoutineFolder(
        owner_id=user.id, name=data.folder_name, position=len(ordered_folders(db, user.id))
    )
    db.add(folder)
    db.flush()
    for position, imported in enumerate(result.routines):
        routine = Routine(
            owner_id=user.id, name=imported.name, folder_id=folder.id, position=position
        )
        db.add(routine)
        db.flush()
        _add_children(
            db,
            routine.id,
            [ExerciseInput(exercise_id=e.exercise_id, sets=e.sets) for e in imported.exercises],
        )
        imported.id = routine.id
    db.flush()
    result.folder = FolderOut.model_validate(folder)
    db.commit()
    return result


@router.put("/order", response_model=list[RoutineSummary], responses=ORDER_404)
def order_routines(data: RoutineOrder, db: Db, user: CurrentUser):
    lock_owner(db, user.id)
    if data.folder_id is not None:
        find_folder(db, user.id, data.folder_id)
    routines = reorder_items(ordered_routines(db, user.id, data.folder_id), data.ids)
    db.commit()
    return routines


@router.get("/{routine_id}", response_model=RoutineOut, responses=ROUTINE_404)
def read_routine(routine_id: ResourceId, db: Db, user: CurrentUser):
    return _details(db, user.id, routine_id)


@router.put("/{routine_id}", response_model=RoutineOut, responses=UPDATE_404)
def update_routine(routine_id: ResourceId, data: RoutineInput, db: Db, user: CurrentUser):
    lock_owner(db, user.id)
    routine = _find(db, user.id, routine_id)
    _validate_references(db, user.id, data)
    if routine.folder_id != data.folder_id:
        previous = ordered_routines(db, user.id, routine.folder_id)
        assign_positions([item for item in previous if item.id != routine.id])
        routine.position = len(ordered_routines(db, user.id, data.folder_id))
        routine.folder_id = data.folder_id
    routine.name = data.name
    _remove_children(db, routine.id, datetime.now(UTC))
    _add_children(db, routine.id, data.exercises)
    db.flush()
    result = _details(db, user.id, routine.id)
    db.commit()
    return result


@router.delete("/{routine_id}", status_code=204, responses=ROUTINE_404)
def delete_routine(routine_id: ResourceId, db: Db, user: CurrentUser) -> Response:
    lock_owner(db, user.id)
    routine = _find(db, user.id, routine_id)
    now = datetime.now(UTC)
    routine.deleted_at = now
    _remove_children(db, routine.id, now)
    previous = ordered_routines(db, user.id, routine.folder_id)
    assign_positions([item for item in previous if item.id != routine.id])
    db.commit()
    return Response(status_code=204)
