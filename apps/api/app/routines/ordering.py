from collections.abc import Sequence
from typing import Protocol

from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import Routine, RoutineFolder

ITEM_NOT_FOUND = "Item não encontrado."
# Reordenar com um ID que não é da lista da pessoa.
ORDER_NOT_FOUND = {404: {"description": ITEM_NOT_FOUND}}


class Positioned(Protocol):
    id: int
    position: int


def assign_positions(items: Sequence[Positioned]) -> None:
    for position, item in enumerate(items):
        item.position = position


def reorder_items[T: Positioned](items: Sequence[T], ids: list[int]) -> list[T]:
    indexed = {item.id: item for item in items}
    if set(ids) - indexed.keys():
        raise HTTPException(404, ITEM_NOT_FOUND)
    if len(ids) != len(indexed) or set(ids) != indexed.keys():
        raise HTTPException(422, "Informe todos os IDs da lista, uma vez cada.")
    ordered = [indexed[item_id] for item_id in ids]
    assign_positions(ordered)
    return ordered


def ordered_folders(db: Session, owner_id: int) -> list[RoutineFolder]:
    return list(
        db.scalars(
            select(RoutineFolder)
            .where(RoutineFolder.owner_id == owner_id, RoutineFolder.deleted_at.is_(None))
            .order_by(RoutineFolder.position, RoutineFolder.id)
        )
    )


def ordered_routines(db: Session, owner_id: int, folder_id: int | None) -> list[Routine]:
    return list(
        db.scalars(
            select(Routine)
            .where(
                Routine.owner_id == owner_id,
                Routine.folder_id == folder_id,
                Routine.deleted_at.is_(None),
            )
            .order_by(Routine.position, Routine.id)
        )
    )
