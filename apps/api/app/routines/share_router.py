"""Compartilhar uma rotina por código: o dono gera o código e quem recebe copia a rotina."""

import secrets
from datetime import UTC, datetime

from fastapi import APIRouter, HTTPException, Path, Response
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.orm import selectinload

from app.auth.dependencies import CurrentUser
from app.db import Db
from app.exercises.access import usable_exercises
from app.exercises.search import display_name
from app.groups.schemas import CODE_ALPHABET, INVITE_CODE_LENGTH
from app.ids import ResourceId
from app.models import Exercise, Routine, RoutineShare
from app.routines.folders import lock_owner
from app.routines.ordering import ordered_routines
from app.routines.router import ROUTINE_404, _details, _find
from app.routines.schemas import ExerciseInput, RoutineOut, valid_supersets
from app.routines.writer import add_children

router = APIRouter(tags=["compartilhar rotinas"])

SHARE_NOT_FOUND = "Código de rotina não encontrado."
SHARE_404 = {404: {"description": SHARE_NOT_FOUND}}
ShareCode = Path(
    min_length=INVITE_CODE_LENGTH, max_length=INVITE_CODE_LENGTH, pattern=f"^[{CODE_ALPHABET}]+$"
)


class ShareOut(BaseModel):
    code: str


class SharedExerciseOut(BaseModel):
    name: str
    sets: int
    available: bool  # falso: é exercício personalizado do dono e não será copiado


class SharedRoutineOut(BaseModel):
    name: str
    exercises: list[SharedExerciseOut]


def _active_share(db: Db, routine_id: int) -> RoutineShare | None:
    return db.scalar(
        select(RoutineShare).where(
            RoutineShare.routine_id == routine_id, RoutineShare.deleted_at.is_(None)
        )
    )


def _shared_routine(db: Db, code: str) -> Routine:
    routine = db.scalar(
        select(Routine)
        .join(RoutineShare, RoutineShare.routine_id == Routine.id)
        .where(
            RoutineShare.code == code,
            RoutineShare.deleted_at.is_(None),
            Routine.deleted_at.is_(None),
        )
    )
    if routine is None:
        raise HTTPException(404, SHARE_NOT_FOUND)
    return routine


def _usable_ids(db: Db, user_id: int, entries: list[ExerciseInput]) -> set[int]:
    ids = {entry.exercise_id for entry in entries}
    return set(
        db.scalars(
            select(Exercise.id).where(
                Exercise.id.in_(ids), Exercise.deleted_at.is_(None), usable_exercises(user_id)
            )
        )
    )


@router.post(
    "/routines/{routine_id}/share",
    response_model=ShareOut,
    status_code=201,
    responses={
        **ROUTINE_404,
        200: {"model": ShareOut, "description": "Código ativo reaproveitado."},
    },
)
def share_routine(routine_id: ResourceId, response: Response, db: Db, user: CurrentUser):
    """Gera o código da rotina. Se já existe um código ativo, devolve o mesmo (200)."""
    lock_owner(db, user.id)
    routine = _find(db, user.id, routine_id)
    existing = _active_share(db, routine.id)
    if existing is not None:
        response.status_code = 200
        return ShareOut(code=existing.code)
    code = "".join(secrets.choice(CODE_ALPHABET) for _ in range(INVITE_CODE_LENGTH))
    db.add(RoutineShare(routine_id=routine.id, code=code))
    db.commit()
    return ShareOut(code=code)


@router.delete("/routines/{routine_id}/share", status_code=204, responses=ROUTINE_404)
def stop_sharing(routine_id: ResourceId, db: Db, user: CurrentUser) -> Response:
    lock_owner(db, user.id)
    routine = _find(db, user.id, routine_id)
    share = _active_share(db, routine.id)
    if share is None:
        raise HTTPException(404, "Esta rotina não está compartilhada.")
    share.deleted_at = datetime.now(UTC)
    db.commit()
    return Response(status_code=204)


@router.get("/routine-shares/{code}", response_model=SharedRoutineOut, responses=SHARE_404)
def preview_shared_routine(db: Db, user: CurrentUser, code: str = ShareCode):
    """Mostra o que seria copiado, sem gravar nada."""
    routine = _shared_routine(db, code)
    details = _details(db, routine.owner_id, routine.id)
    usable = _usable_ids(db, user.id, details.exercises)
    names = {
        exercise.id: display_name(exercise)
        for exercise in db.scalars(
            select(Exercise)
            .where(Exercise.id.in_({e.exercise_id for e in details.exercises}))
            .options(selectinload(Exercise.translations))
        )
    }
    return SharedRoutineOut(
        name=routine.name,
        exercises=[
            SharedExerciseOut(
                name=names[entry.exercise_id],
                sets=len(entry.sets),
                available=entry.exercise_id in usable,
            )
            for entry in details.exercises
        ],
    )


@router.post(
    "/routine-shares/{code}/import",
    response_model=RoutineOut,
    status_code=201,
    responses=SHARE_404,
)
def import_shared_routine(db: Db, user: CurrentUser, code: str = ShareCode):
    """Copia a rotina para a conta de quem chama, fora de pastas. A original não muda."""
    lock_owner(db, user.id)
    source = _shared_routine(db, code)
    details = _details(db, source.owner_id, source.id)
    usable = _usable_ids(db, user.id, details.exercises)
    entries = [entry for entry in details.exercises if entry.exercise_id in usable]
    if not valid_supersets([entry.superset_id for entry in entries]):
        # Ao perder um exercício, o superset pode ficar com um só: desfaz os grupos.
        for entry in entries:
            entry.superset_id = None
    routine = Routine(
        owner_id=user.id,
        name=source.name,
        folder_id=None,
        position=len(ordered_routines(db, user.id, None)),
    )
    db.add(routine)
    db.flush()
    add_children(db, routine.id, entries)
    db.flush()
    result = _details(db, user.id, routine.id)
    db.commit()
    return result
