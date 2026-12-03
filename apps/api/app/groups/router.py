"""Modo turma (#19): criar grupo, entrar pelo código de convite, ver e sair.

Quem não está no grupo recebe 404, para não revelar que o grupo existe.
"""

import secrets
from collections import Counter
from datetime import UTC, datetime, timedelta
from typing import Annotated

from fastapi import APIRouter, HTTPException, Query, Response, status
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.auth.dependencies import CurrentUser
from app.db import Db
from app.exercises.access import usable_exercises
from app.groups.ranking import Contender, rank
from app.groups.schemas import (
    CODE_ALPHABET,
    INVITE_CODE_LENGTH,
    GroupInput,
    GroupOut,
    GroupSummary,
    GroupUpdate,
    JoinInput,
    MemberOut,
    MemberWeek,
    RankingEntryOut,
    RankingOut,
    WeekOut,
)
from app.groups.week import streak, week_bounds, workouts_per_week
from app.ids import MAX_INT, ResourceId
from app.models import Exercise, Group, GroupMember, User, Workout, WorkoutExercise, WorkoutSet
from app.workouts.records import SetLog, best_by_exercise
from app.workouts.stats import week_start

router = APIRouter(prefix="/groups", tags=["modo turma"])

GROUP_NOT_FOUND = "Grupo não encontrado."
EXERCISE_NOT_FOUND = "Exercício não encontrado."
CODE_NOT_FOUND = "Código de convite não encontrado."
GROUP_FULL = "O grupo está cheio."
CODE_ATTEMPTS = 5
# A semana e o ranking leem os treinos de todos os membros: um teto evita surpresa.
MAX_MEMBERS = 50
# A sequência olha até 1 ano para trás: a consulta não cresce com o histórico.
STREAK_MAX_WEEKS = 52


def now() -> datetime:
    """Agora, em UTC. Os testes trocam esta função para fixar a data."""
    return datetime.now(UTC)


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


def _active_member_count(db: Session, group_id: int) -> int:
    return db.scalar(
        select(func.count())
        .select_from(GroupMember)
        .where(GroupMember.group_id == group_id, GroupMember.deleted_at.is_(None))
    )


def find_group(db: Session, group_id: int, user_id: int) -> Group:
    """O grupo, se a pessoa está nele. Senão, 404."""
    group = db.scalar(select(Group).where(Group.id == group_id, Group.deleted_at.is_(None)))
    if group is None or _membership(db, group_id, user_id) is None:
        raise HTTPException(404, GROUP_NOT_FOUND)
    return group


def _members(db: Session, group: Group) -> list[tuple[int, str]]:
    """(id, nome) de quem está no grupo agora, na ordem de entrada."""
    rows = db.execute(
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
    return [(user_id, name) for user_id, name in rows]


def _details(db: Session, group: Group) -> GroupOut:
    members = _members(db, group)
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
        if _active_member_count(db, group.id) >= MAX_MEMBERS:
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


@router.patch(
    "/{group_id}", response_model=GroupOut, responses={404: {"description": GROUP_NOT_FOUND}}
)
def update_group(group_id: ResourceId, data: GroupUpdate, db: Db, user: CurrentUser):
    """Muda o nome ou a meta semanal. A meta nova vale também para a sequência."""
    group = find_group(db, group_id, user.id)
    for field, value in data.model_dump(exclude_unset=True).items():
        setattr(group, field, value)
    db.flush()
    result = _details(db, group)
    db.commit()
    return result


@router.get(
    "/{group_id}/week", response_model=WeekOut, responses={404: {"description": GROUP_NOT_FOUND}}
)
def group_week(group_id: ResourceId, db: Db, user: CurrentUser):
    """Meta semanal do grupo (segunda a domingo em Brasília) e sequência de semanas.

    Contam os treinos já terminados de quem está no grupo agora, inclusive os de antes de
    entrar. Treino que ainda não terminou (ou com data no futuro) não conta. A
    sequência olha no máximo as últimas 52 semanas (contando a atual).
    """
    group = find_group(db, group_id, user.id)
    members = _members(db, group)
    moment = now()  # uma vez só: a semana e o "já terminou" usam o mesmo relógio
    current = week_start(moment)
    _, week_end = week_bounds(current)
    first_start, _ = week_bounds(current - timedelta(weeks=STREAK_MAX_WEEKS - 1))
    workouts = _finished_workouts(
        db, [member_id for member_id, _ in members], first_start, week_end, moment
    )
    per_week = workouts_per_week(start for _, start in workouts)
    this_week = Counter(owner for owner, start in workouts if week_start(start) == current)
    done = per_week.get(current, 0)
    return WeekOut(
        week_start=current,
        week_end=current + timedelta(days=6),
        weekly_goal=group.weekly_goal,
        workouts=done,
        goal_reached=done >= group.weekly_goal,
        streak_weeks=streak(per_week, goal=group.weekly_goal, current_week=current),
        members=[
            MemberWeek(user_id=member_id, name=name, workouts=this_week[member_id])
            for member_id, name in members
        ],
    )


def _finished_workouts(
    db: Session, member_ids: list[int], start: datetime, end: datetime, moment: datetime
) -> list[tuple[int, datetime]]:
    """(dono, início) dos treinos dos membros que começaram entre `start` e `end` e já
    terminaram em `moment`."""
    rows = db.execute(
        select(Workout.owner_id, Workout.start_time).where(
            Workout.owner_id.in_(member_ids),
            Workout.deleted_at.is_(None),
            Workout.start_time >= start,
            Workout.start_time < end,
            # Treino com data no futuro (relógio errado, digitação) não adianta a meta.
            Workout.end_time <= moment,
        )
    ).all()
    return [(owner_id, start_time) for owner_id, start_time in rows]


def _member_sets(db: Session, member_ids: list[int], exercise_id: int) -> dict[int, list[SetLog]]:
    """Séries de cada membro no exercício, só de treinos já terminados."""
    rows = db.execute(
        select(Workout.owner_id, WorkoutSet.weight_kg, WorkoutSet.reps, WorkoutSet.set_type)
        .join(WorkoutExercise, WorkoutExercise.workout_id == Workout.id)
        .join(WorkoutSet, WorkoutSet.workout_exercise_id == WorkoutExercise.id)
        .where(
            Workout.owner_id.in_(member_ids),
            WorkoutExercise.exercise_id == exercise_id,
            Workout.deleted_at.is_(None),
            # Como na meta semanal: só treinos já terminados (data no futuro não vale marca).
            Workout.end_time <= now(),
            WorkoutExercise.deleted_at.is_(None),
            WorkoutSet.deleted_at.is_(None),
        )
    ).all()
    sets_by_member: dict[int, list[SetLog]] = {}
    for owner_id, weight, reps, set_type in rows:
        sets_by_member.setdefault(owner_id, []).append(SetLog(exercise_id, weight, reps, set_type))
    return sets_by_member


@router.get(
    "/{group_id}/ranking",
    response_model=RankingOut,
    responses={404: {"description": f"{GROUP_NOT_FOUND} Ou: {EXERCISE_NOT_FOUND}"}},
)
def group_ranking(
    group_id: ResourceId,
    db: Db,
    user: CurrentUser,
    exercise_id: Annotated[int, Query(gt=0, le=MAX_INT)],
):
    """Ranking do grupo num exercício, pelo melhor 1RM estimado de cada membro.

    Calculado na hora a partir de todas as séries gravadas, com as mesmas regras dos
    recordes (`app/workouts/records.py`): aquecimento e séries sem carga ou reps não contam.
    Só valem treinos já terminados: um treino com fim no futuro fica de fora.
    A carga é a digitada; em halteres por lado, é a de um lado só.
    """
    group = find_group(db, group_id, user.id)
    exercise = db.scalar(
        select(Exercise.id).where(
            Exercise.id == exercise_id,
            Exercise.deleted_at.is_(None),
            usable_exercises(user.id),
        )
    )
    if exercise is None:
        raise HTTPException(404, EXERCISE_NOT_FOUND)
    members = _members(db, group)
    sets_by_member = _member_sets(db, [member_id for member_id, _ in members], exercise_id)
    contenders = []
    for member_id, name in members:
        bests = best_by_exercise(sets_by_member.get(member_id, [])).get(exercise_id)
        contenders.append(Contender(member_id, name, bests.estimated_1rm_kg if bests else None))
    return RankingOut(
        exercise_id=exercise_id,
        entries=[
            RankingEntryOut(
                position=entry.position,
                user_id=entry.user_id,
                name=entry.name,
                estimated_1rm_kg=entry.estimated_1rm_kg,
            )
            for entry in rank(contenders)
        ],
    )


@router.delete(
    "/{group_id}/members/me",
    status_code=204,
    responses={404: {"description": GROUP_NOT_FOUND}},
)
def leave_group(group_id: ResourceId, db: Db, user: CurrentUser):
    """Sai do grupo. Se era a última pessoa, o grupo é fechado e o código para de valer."""
    group = find_group(db, group_id, user.id)
    db.scalar(select(Group.id).where(Group.id == group.id).with_for_update())
    left_at = now()
    membership = _membership(db, group.id, user.id)
    if membership is None:  # saiu por outro aparelho enquanto esperava a trava
        raise HTTPException(404, GROUP_NOT_FOUND)
    membership.deleted_at = left_at
    db.flush()
    if _active_member_count(db, group.id) == 0:
        group.deleted_at = left_at
    db.commit()
    return Response(status_code=204)
