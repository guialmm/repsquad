from datetime import UTC, datetime
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Response
from pydantic import AfterValidator, BaseModel, ConfigDict, Field, StringConstraints
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.auth.dependencies import CurrentUser
from app.db import get_session
from app.models import RoutineFolder, User
from app.routines.ordering import (
    ORDER_NOT_FOUND,
    assign_positions,
    ordered_folders,
    ordered_routines,
    reorder_items,
)

router = APIRouter(prefix="/routine-folders", tags=["pastas de rotinas"])

FOLDER_NOT_FOUND = "Pasta não encontrada."
NOT_FOUND = {404: {"description": FOLDER_NOT_FOUND}}
Db = Annotated[Session, Depends(get_session)]
ResourceId = Annotated[int, Field(gt=0, le=2147483647)]


def reject_nul(name: str) -> str:
    if "\x00" in name:
        raise ValueError("O nome não pode conter o caractere NUL.")
    return name


Name = Annotated[
    str,
    StringConstraints(strip_whitespace=True, min_length=1, max_length=100),
    AfterValidator(reject_nul),
]


class FolderInput(BaseModel):
    name: Name


class FolderOut(FolderInput):
    model_config = ConfigDict(from_attributes=True)

    id: int
    position: int


class OrderInput(BaseModel):
    ids: list[ResourceId]


def lock_owner(db: Session, owner_id: int) -> None:
    # Serializa mudanças de ordem e movimentos entre pastas do mesmo usuário.
    db.scalar(select(User.id).where(User.id == owner_id).with_for_update())


def find_folder(db: Session, owner_id: int, folder_id: int) -> RoutineFolder:
    folder = db.scalar(
        select(RoutineFolder).where(
            RoutineFolder.id == folder_id,
            RoutineFolder.owner_id == owner_id,
            RoutineFolder.deleted_at.is_(None),
        )
    )
    if folder is None:
        raise HTTPException(404, FOLDER_NOT_FOUND)
    return folder


@router.get("", response_model=list[FolderOut])
def list_folders(db: Db, user: CurrentUser):
    return ordered_folders(db, user.id)


@router.post("", status_code=201, response_model=FolderOut)
def create_folder(data: FolderInput, db: Db, user: CurrentUser):
    lock_owner(db, user.id)
    folders = ordered_folders(db, user.id)
    folder = RoutineFolder(owner_id=user.id, name=data.name, position=len(folders))
    db.add(folder)
    db.commit()
    return folder


@router.put("/order", response_model=list[FolderOut], responses=ORDER_NOT_FOUND)
def order_folders(data: OrderInput, db: Db, user: CurrentUser):
    lock_owner(db, user.id)
    folders = reorder_items(ordered_folders(db, user.id), data.ids)
    db.commit()
    return folders


@router.get("/{folder_id}", response_model=FolderOut, responses=NOT_FOUND)
def read_folder(folder_id: ResourceId, db: Db, user: CurrentUser):
    return find_folder(db, user.id, folder_id)


@router.patch("/{folder_id}", response_model=FolderOut, responses=NOT_FOUND)
def update_folder(folder_id: ResourceId, data: FolderInput, db: Db, user: CurrentUser):
    lock_owner(db, user.id)
    folder = find_folder(db, user.id, folder_id)
    folder.name = data.name
    db.commit()
    return folder


@router.delete("/{folder_id}", status_code=204, responses=NOT_FOUND)
def delete_folder(folder_id: ResourceId, db: Db, user: CurrentUser) -> Response:
    lock_owner(db, user.id)
    folder = find_folder(db, user.id, folder_id)
    folder.deleted_at = datetime.now(UTC)
    unfiled = ordered_routines(db, user.id, None)
    moved = ordered_routines(db, user.id, folder.id)
    for routine in moved:
        routine.folder_id = None
    assign_positions([*unfiled, *moved])
    assign_positions([item for item in ordered_folders(db, user.id) if item.id != folder.id])
    db.commit()
    return Response(status_code=204)
