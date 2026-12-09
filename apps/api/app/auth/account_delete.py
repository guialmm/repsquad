"""Exclusão física dos dados da conta autenticada (#59)."""

from datetime import UTC, datetime

from fastapi import APIRouter, HTTPException, Request, Response
from pydantic import BaseModel, ConfigDict
from sqlalchemy import delete, or_, select
from sqlalchemy.orm import Session

from app.auth import rate_limit
from app.auth.dependencies import NOT_AUTHENTICATED, CurrentUser
from app.auth.schemas import Password
from app.models import (
    Exercise,
    ExerciseAlias,
    ExerciseMuscle,
    ExerciseTranslation,
    Group,
    GroupMember,
    PersonalRecord,
    Routine,
    RoutineExercise,
    RoutineFolder,
    RoutineSet,
    User,
    Workout,
    WorkoutExercise,
    WorkoutSet,
)
from app.routines.folders import Db
from app.security import verify_password

router = APIRouter(prefix="/me", tags=["autenticação"])
INCORRECT_CONFIRMATION = "Senha incorreta."
TOO_MANY_ATTEMPTS = "Muitas tentativas. Tente de novo em alguns minutos."


class DeleteAccountRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    password: Password


def _remove_memberships(db: Session, owner_id: int) -> None:
    membership_groups = select(GroupMember.group_id).where(GroupMember.user_id == owner_id)
    groups = db.scalars(
        select(Group)
        .where(or_(Group.created_by_id == owner_id, Group.id.in_(membership_groups)))
        .order_by(Group.id)
        .with_for_update()
    ).all()
    db.execute(delete(GroupMember).where(GroupMember.user_id == owner_id))

    for group in groups:
        successor = db.scalar(
            select(GroupMember.user_id)
            .join(User, User.id == GroupMember.user_id)
            .where(
                GroupMember.group_id == group.id,
                GroupMember.deleted_at.is_(None),
                User.deleted_at.is_(None),
            )
            .order_by(GroupMember.created_at, GroupMember.id)
            .limit(1)
        )
        if group.created_by_id == owner_id:
            if successor is None:
                db.execute(delete(GroupMember).where(GroupMember.group_id == group.id))
                db.delete(group)
            else:
                group.created_by_id = successor
        elif successor is None and group.deleted_at is None:
            group.deleted_at = datetime.now(UTC)


def _delete_owned_data(db: Session, owner_id: int) -> None:
    workouts = select(Workout.id).where(Workout.owner_id == owner_id)
    workout_entries = select(WorkoutExercise.id).where(WorkoutExercise.workout_id.in_(workouts))
    routines = select(Routine.id).where(Routine.owner_id == owner_id)
    routine_entries = select(RoutineExercise.id).where(RoutineExercise.routine_id.in_(routines))
    exercises = select(Exercise.id).where(Exercise.owner_id == owner_id)

    db.execute(delete(PersonalRecord).where(PersonalRecord.owner_id == owner_id))
    db.execute(delete(WorkoutSet).where(WorkoutSet.workout_exercise_id.in_(workout_entries)))
    db.execute(delete(WorkoutExercise).where(WorkoutExercise.workout_id.in_(workouts)))
    db.execute(delete(Workout).where(Workout.owner_id == owner_id))
    db.execute(delete(RoutineSet).where(RoutineSet.routine_exercise_id.in_(routine_entries)))
    db.execute(delete(RoutineExercise).where(RoutineExercise.routine_id.in_(routines)))
    db.execute(delete(Routine).where(Routine.owner_id == owner_id))
    db.execute(delete(RoutineFolder).where(RoutineFolder.owner_id == owner_id))
    db.execute(delete(ExerciseAlias).where(ExerciseAlias.exercise_id.in_(exercises)))
    db.execute(delete(ExerciseMuscle).where(ExerciseMuscle.exercise_id.in_(exercises)))
    db.execute(delete(ExerciseTranslation).where(ExerciseTranslation.exercise_id.in_(exercises)))
    db.execute(delete(Exercise).where(Exercise.owner_id == owner_id))


@router.delete(
    "",
    status_code=204,
    responses={
        403: {"description": INCORRECT_CONFIRMATION},
        429: {"description": TOO_MANY_ATTEMPTS},
    },
)
def delete_account(
    data: DeleteAccountRequest, request: Request, db: Db, user: CurrentUser
) -> Response:
    """Apaga a conta e seus dados da base ativa após confirmar a senha."""
    ip = request.client.host if request.client else "unknown"
    counters = rate_limit.lock_counters(db, ip, user.email, scope="delete:")
    now = rate_limit.login_now()
    wait = rate_limit.retry_after(*counters, now)
    if wait:
        raise HTTPException(429, TOO_MANY_ATTEMPTS, headers={"Retry-After": str(wait)})

    rate_limit.lock_account_email_counters(db, user.email)
    version = user.session_version
    account = db.scalar(
        select(User)
        .where(User.id == user.id, User.deleted_at.is_(None))
        # FOR NO KEY UPDATE permite a trava de FK ao transferir um grupo para
        # uma conta que também está aguardando a trava desse grupo.
        .with_for_update(key_share=True)
        .execution_options(populate_existing=True)
    )
    if account is None or account.session_version != version:
        raise HTTPException(401, NOT_AUTHENTICATED, headers={"WWW-Authenticate": "Bearer"})
    if not verify_password(data.password, account.password_hash):
        for counter in counters:
            rate_limit.record_failure(counter, now)
        db.commit()
        raise HTTPException(403, INCORRECT_CONFIRMATION)

    _remove_memberships(db, account.id)
    _delete_owned_data(db, account.id)
    rate_limit.clear_account_email(db, account.email)
    # Grave as transferências antes de remover a conta que consta como criadora.
    db.flush()
    db.delete(account)
    db.commit()
    return Response(status_code=204)
