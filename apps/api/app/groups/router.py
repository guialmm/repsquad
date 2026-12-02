"""Modo turma (#19): criar grupo, entrar pelo código de convite, ver e sair.

Quem não está no grupo recebe 404, para não revelar que o grupo existe.
"""

import secrets
from datetime import UTC, datetime

from fastapi import APIRouter, HTTPException, Response, status
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.auth.dependencies import CurrentUser
from app.groups.schemas import (
    CODE_ALPHABET,
    INVITE_CODE_LENGTH,
    GroupInput,
    GroupOut,
    GroupSummary,
    JoinInput,
    MemberOut,
)
from app.models import Group, GroupMember, User
from app.routines.folders import Db, ResourceId

router = APIRouter(prefix="/groups", tags=["modo turma"])

GROUP_NOT_FOUND = "Grupo não encontrado."
CODE_NOT_FOUND = "Código de convite não encontrado."
GROUP_FULL = "O grupo está cheio."
CODE_ATTEMPTS = 5
# A semana e o ranking leem os treinos de todos os membros: um teto evita surpresa.
MAX_MEMBERS = 50


def new_invite_code() -> str:
    return "".join(secrets.choice(CODE_ALPHABET) for _ in range(INVITE_CODE_LENGTH))


def _membership(db: Session, group_id: int, user_id: int) -> GroupMember | None:
    return db.scalar(
        select(GroupMember).where(
            GroupMember.group_id == group_id,
            GroupMember.user_id == user_id,
            GroupMember.deleted_at.is_(None),
        )
    )


def find_group(db: Session, group_id: int, user_id: int) -> Group:
    """O grupo, se a pessoa está nele. Senão, 404."""
    group = db.scalar(select(Group).where(Group.id == group_id, Group.deleted_at.is_(None)))
    if group is None or _membership(db, group_id, user_id) is None:
        raise HTTPException(404, GROUP_NOT_FOUND)
    return group


def _details(db: Session, group: Group) -> GroupOut:
    members = db.execute(
        select(User.id, User.name)
        .join(GroupMember, GroupMember.user_id == User.id)
        .where(
            GroupMember.group_id == group.id,
            GroupMember.deleted_at.is_(None),
            # Quem apagou a conta some do grupo (política de privacidade, #61).
            User.deleted_at.is_(None),
        )
        .order_by(GroupMember.id)
    ).all()
    return GroupOut(
        id=group.id,
        name=group.name,
        invite_code=group.invite_code,
        weekly_goal=group.weekly_goal,
        members=[MemberOut(user_id=user_id, name=name) for user_id, name in members],
    )


@router.get("", response_model=list[GroupSummary])
def list_groups(db: Db, user: CurrentUser):
    """Os grupos em que a pessoa está agora."""
    return db.scalars(
        select(Group)
        .join(GroupMember, GroupMember.group_id == Group.id)
        .where(
            GroupMember.user_id == user.id,
            GroupMember.deleted_at.is_(None),
            Group.deleted_at.is_(None),
        )
        .order_by(Group.name, Group.id)
    ).all()


@router.post("", status_code=201, response_model=GroupOut)
def create_group(data: GroupInput, db: Db, user: CurrentUser):
    """Cria o grupo com um código de convite novo. Quem cria já entra como membro."""
    for _ in range(CODE_ATTEMPTS):
        group = Group(
            name=data.name,
            weekly_goal=data.weekly_goal,
            invite_code=new_invite_code(),
            created_by_id=user.id,
        )
        try:
            with db.begin_nested():
                db.add(group)
                db.flush()
        except IntegrityError:  # código sorteado já existe: sorteia outro
            continue
        db.add(GroupMember(group_id=group.id, user_id=user.id))
        db.flush()
        result = _details(db, group)
        db.commit()
        return result
    raise RuntimeError("Não deu para sortear um código de convite livre.")


@router.post(
    "/join",
    response_model=GroupOut,
    responses={
        404: {"description": CODE_NOT_FOUND},
        409: {"description": f"{GROUP_FULL} Até {MAX_MEMBERS} pessoas por grupo."},
    },
)
def join_group(data: JoinInput, db: Db, user: CurrentUser):
    """Entra no grupo pelo código. Entrar de novo não duplica; quem saiu pode voltar."""
    # Trava o grupo: dois toques ao mesmo tempo esperam um pelo outro.
    group = db.scalar(
        select(Group)
        .where(Group.invite_code == data.invite_code, Group.deleted_at.is_(None))
        .with_for_update()
    )
    if group is None:
        raise HTTPException(404, CODE_NOT_FOUND)
    membership = db.scalar(
        select(GroupMember).where(GroupMember.group_id == group.id, GroupMember.user_id == user.id)
    )
    if membership is None or membership.deleted_at is not None:
        members = db.scalar(
            select(func.count())
            .select_from(GroupMember)
            .where(GroupMember.group_id == group.id, GroupMember.deleted_at.is_(None))
        )
        if members >= MAX_MEMBERS:
            raise HTTPException(status.HTTP_409_CONFLICT, GROUP_FULL)
    if membership is None:
        db.add(GroupMember(group_id=group.id, user_id=user.id))
    else:
        membership.deleted_at = None
    db.flush()
    result = _details(db, group)
    db.commit()
    return result


@router.get(
    "/{group_id}", response_model=GroupOut, responses={404: {"description": GROUP_NOT_FOUND}}
)
def get_group(group_id: ResourceId, db: Db, user: CurrentUser):
    return _details(db, find_group(db, group_id, user.id))


@router.delete(
    "/{group_id}/members/me",
    status_code=204,
    responses={404: {"description": GROUP_NOT_FOUND}},
)
def leave_group(group_id: ResourceId, db: Db, user: CurrentUser):
    """Sai do grupo. Se era a última pessoa, o grupo é fechado e o código para de valer."""
    group = find_group(db, group_id, user.id)
    db.scalar(select(Group.id).where(Group.id == group.id).with_for_update())
    now = datetime.now(UTC)
    membership = _membership(db, group.id, user.id)
    if membership is None:  # saiu por outro aparelho enquanto esperava a trava
        raise HTTPException(404, GROUP_NOT_FOUND)
    membership.deleted_at = now
    db.flush()
    remaining = db.scalar(
        select(func.count())
        .select_from(GroupMember)
        .where(GroupMember.group_id == group.id, GroupMember.deleted_at.is_(None))
    )
    if remaining == 0:
        group.deleted_at = now
    db.commit()
    return Response(status_code=204)
