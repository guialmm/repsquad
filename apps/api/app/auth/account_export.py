"""Exportação dos dados da conta autenticada (#59)."""

from decimal import Decimal

from fastapi import APIRouter, Response
from fastapi.encoders import jsonable_encoder
from pydantic import BaseModel, JsonValue
from sqlalchemy import select, union
from sqlalchemy.orm import Session, selectinload

from app.auth.dependencies import CurrentUser
from app.db import Base
from app.exercises.search import display_name, visible_exercises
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
    Workout,
    WorkoutExercise,
    WorkoutSet,
)
from app.routines.folders import Db

router = APIRouter(prefix="/me", tags=["autenticação"])
Row = dict[str, JsonValue]
TIMESTAMPS = "created_at updated_at deleted_at"
SET_FIELDS = "position set_type weight_kg reps rpe"


class AccountExport(BaseModel):
    account: Row
    routine_folders: list[Row]
    routines: list[Row]
    routine_exercises: list[Row]
    routine_sets: list[Row]
    workouts: list[Row]
    workout_exercises: list[Row]
    workout_sets: list[Row]
    personal_records: list[Row]
    exercise_names: dict[int, str]
    exercises: list[Row]
    exercise_muscles: list[Row]
    exercise_aliases: list[Row]
    exercise_translations: list[Row]
    groups: list[Row]


def _encode(row) -> Row:
    return jsonable_encoder(dict(row), custom_encoder={Decimal: str})


def _rows(db: Session, model: type[Base], fields: str, owner_filter) -> list[Row]:
    # Só campos escolhidos para o arquivo. Colunas novas não saem automaticamente.
    columns = model.__table__.c
    selected = select(*(columns[key] for key in f"id {fields} {TIMESTAMPS}".split()))
    return [
        _encode(row)
        for row in db.execute(selected.where(owner_filter).order_by(columns.id)).mappings()
    ]


@router.get("/export", response_model=AccountExport)
def export_account(response: Response, db: Db, user: CurrentUser) -> AccountExport:
    """Baixa os dados da conta, incluindo registros guardados em exclusão lógica."""
    response.headers["Cache-Control"] = "no-store"
    response.headers["Content-Disposition"] = 'attachment; filename="repsquad-dados.json"'
    routines = select(Routine.id).where(Routine.owner_id == user.id)
    routine_entries = select(RoutineExercise.id).where(RoutineExercise.routine_id.in_(routines))
    workouts = select(Workout.id).where(Workout.owner_id == user.id)
    workout_entries = select(WorkoutExercise.id).where(WorkoutExercise.workout_id.in_(workouts))
    exercises = select(Exercise.id).where(Exercise.owner_id == user.id)
    referenced_exercises = union(
        select(RoutineExercise.exercise_id).where(RoutineExercise.routine_id.in_(routines)),
        select(WorkoutExercise.exercise_id).where(WorkoutExercise.workout_id.in_(workouts)),
        select(PersonalRecord.exercise_id).where(PersonalRecord.owner_id == user.id),
    )
    named_exercises = db.scalars(
        select(Exercise)
        .where(Exercise.id.in_(referenced_exercises), visible_exercises(user.id))
        .options(selectinload(Exercise.translations))
        .order_by(Exercise.id)
    )
    memberships = (
        select(
            GroupMember.group_id,
            Group.name,
            Group.weekly_goal,
            GroupMember.created_at.label("joined_at"),
            GroupMember.deleted_at.label("left_at"),
        )
        .join(Group, Group.id == GroupMember.group_id)
        .where(GroupMember.user_id == user.id)
        .order_by(GroupMember.group_id)
    )
    return AccountExport(
        account=_encode(
            {
                "id": user.id,
                "name": user.name,
                "email": user.email,
                "weight_unit": user.weight_unit,
                "default_rest_seconds": user.default_rest_seconds,
                "created_at": user.created_at,
                "updated_at": user.updated_at,
            }
        ),
        routine_folders=_rows(
            db, RoutineFolder, "name position", RoutineFolder.owner_id == user.id
        ),
        routines=_rows(db, Routine, "folder_id name position", Routine.owner_id == user.id),
        routine_exercises=_rows(
            db,
            RoutineExercise,
            "routine_id exercise_id position superset_id rest_seconds",
            RoutineExercise.routine_id.in_(routines),
        ),
        routine_sets=_rows(
            db,
            RoutineSet,
            f"routine_exercise_id {SET_FIELDS}",
            RoutineSet.routine_exercise_id.in_(routine_entries),
        ),
        workouts=_rows(
            db,
            Workout,
            "routine_id client_id name start_time end_time",
            Workout.owner_id == user.id,
        ),
        workout_exercises=_rows(
            db,
            WorkoutExercise,
            "workout_id exercise_id position load_mode superset_id rest_seconds",
            WorkoutExercise.workout_id.in_(workouts),
        ),
        workout_sets=_rows(
            db,
            WorkoutSet,
            f"workout_exercise_id {SET_FIELDS}",
            WorkoutSet.workout_exercise_id.in_(workout_entries),
        ),
        personal_records=_rows(
            db,
            PersonalRecord,
            "workout_id exercise_id kind reps value_kg previous_kg achieved_at",
            PersonalRecord.owner_id == user.id,
        ),
        exercise_names={exercise.id: display_name(exercise) for exercise in named_exercises},
        exercises=_rows(
            db,
            Exercise,
            "name category equipment level force mechanic images instructions",
            Exercise.owner_id == user.id,
        ),
        exercise_muscles=_rows(
            db,
            ExerciseMuscle,
            "exercise_id muscle is_primary",
            ExerciseMuscle.exercise_id.in_(exercises),
        ),
        exercise_aliases=_rows(
            db, ExerciseAlias, "exercise_id locale alias", ExerciseAlias.exercise_id.in_(exercises)
        ),
        exercise_translations=_rows(
            db,
            ExerciseTranslation,
            "exercise_id locale name",
            ExerciseTranslation.exercise_id.in_(exercises),
        ),
        groups=[_encode(row) for row in db.execute(memberships).mappings()],
    )
