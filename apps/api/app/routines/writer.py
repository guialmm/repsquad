"""Grava rotinas com exercícios e séries.

Usado pelas rotas de rotinas, pela importação de ficha e pelas rotinas prontas.
"""

from collections.abc import Iterable
from datetime import datetime

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import Routine, RoutineExercise, RoutineFolder, RoutineSet
from app.routines.folders import lock_owner
from app.routines.ordering import ordered_folders
from app.routines.schemas import ExerciseInput


def add_children(db: Session, routine_id: int, entries: list[ExerciseInput]) -> None:
    """Grava os exercícios e as séries da rotina, na ordem recebida."""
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


def remove_children(db: Session, routine_id: int, now: datetime) -> None:
    """Apaga (exclusão lógica) os exercícios e as séries da rotina."""
    entries = db.scalars(
        select(RoutineExercise).where(
            RoutineExercise.routine_id == routine_id, RoutineExercise.deleted_at.is_(None)
        )
    ).all()
    sets = db.scalars(
        select(RoutineSet).where(
            RoutineSet.routine_exercise_id.in_([entry.id for entry in entries]),
            RoutineSet.deleted_at.is_(None),
        )
    ).all()
    for item in [*entries, *sets]:
        item.deleted_at = now


def create_folder_with_routines(
    db: Session,
    owner_id: int,
    folder_name: str,
    routines: Iterable[tuple[str, list[ExerciseInput]]],
) -> tuple[RoutineFolder, list[Routine]]:
    """Cria uma pasta no fim da lista com as rotinas dadas como (nome, exercícios), em ordem.

    Trava a conta (`lock_owner`) antes de calcular a posição da pasta nova.
    """
    lock_owner(db, owner_id)
    folder = RoutineFolder(
        owner_id=owner_id, name=folder_name, position=len(ordered_folders(db, owner_id))
    )
    db.add(folder)
    db.flush()
    created: list[Routine] = []
    for position, (name, exercises) in enumerate(routines):
        routine = Routine(owner_id=owner_id, name=name, folder_id=folder.id, position=position)
        db.add(routine)
        db.flush()
        add_children(db, routine.id, exercises)
        created.append(routine)
    db.flush()
    return folder, created
