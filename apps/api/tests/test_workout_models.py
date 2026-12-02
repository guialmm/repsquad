from datetime import UTC, datetime, timedelta, timezone
from decimal import Decimal
from uuid import uuid4

import pytest
from psycopg.errors import CheckViolation, ForeignKeyViolation, UniqueViolation
from sqlalchemy.exc import IntegrityError

from app.models import Routine, Workout, WorkoutExercise, WorkoutSet
from tests.factories import make_exercise, make_user

BRASILIA = timezone(timedelta(hours=-3))


def make_workout(db, user, **overrides):
    start = datetime(2026, 12, 1, 7, 30, tzinfo=BRASILIA)
    data = {
        "owner_id": user.id,
        "client_id": uuid4(),
        "name": "Treino A",
        "start_time": start,
        "end_time": start + timedelta(hours=1),
    } | overrides
    workout = Workout(**data)
    db.add(workout)
    db.flush()
    return workout


def add_entry(db, workout, **overrides):
    exercise = make_exercise(db)
    data = {"workout_id": workout.id, "exercise_id": exercise.id, "position": 0} | overrides
    entry = WorkoutExercise(**data)
    db.add(entry)
    db.flush()
    return entry


def test_workout_from_routine_stores_exercise_and_set(db, user):
    routine = Routine(owner_id=user.id, name="Treino A", position=0)
    db.add(routine)
    db.flush()
    workout = make_workout(db, user, routine_id=routine.id)
    entry = add_entry(db, workout, load_mode="per_side", superset_id=1, rest_seconds=90)
    workout_set = WorkoutSet(
        workout_exercise_id=entry.id, position=0, weight_kg=Decimal("22.500"), reps=8
    )
    db.add(workout_set)
    db.flush()
    db.refresh(workout)
    db.refresh(entry)
    db.refresh(workout_set)

    assert workout.routine_id == routine.id
    assert workout.start_time == datetime(2026, 12, 1, 10, 30, tzinfo=UTC)
    assert workout.start_time.utcoffset() is not None
    assert entry.load_mode == "per_side"
    assert workout_set.set_type == "normal"
    assert workout_set.weight_kg == Decimal("22.500")
    assert workout_set.deleted_at is None


def test_empty_workout_has_no_routine_and_total_load_by_default(db, user):
    workout = make_workout(db, user)
    entry = add_entry(db, workout)
    db.refresh(entry)

    assert workout.routine_id is None
    assert entry.load_mode == "total"


def test_workout_cannot_use_another_users_routine(db, user):
    other_user = make_user(db)
    routine = Routine(owner_id=other_user.id, name="Treino de outro", position=0)
    db.add(routine)
    db.flush()

    with pytest.raises(IntegrityError) as error:
        make_workout(db, user, routine_id=routine.id)

    assert isinstance(error.value.orig, ForeignKeyViolation)


def test_client_id_is_unique_per_owner(db, user):
    client_id = uuid4()
    make_workout(db, make_user(db), client_id=client_id)
    make_workout(db, user, client_id=client_id)

    with pytest.raises(IntegrityError) as error:
        make_workout(db, user, client_id=client_id)

    assert isinstance(error.value.orig, UniqueViolation)


def test_workout_cannot_end_before_it_starts(db, user):
    start = datetime(2026, 12, 1, 7, 30, tzinfo=BRASILIA)

    with pytest.raises(IntegrityError) as error:
        make_workout(db, user, start_time=start, end_time=start - timedelta(minutes=1))

    assert isinstance(error.value.orig, CheckViolation)
    assert error.value.orig.diag.constraint_name == "ck_workout_end_time"


@pytest.mark.parametrize(
    ("field", "value", "constraint"),
    [
        ("load_mode", "half", "load_mode"),
        ("position", -1, "position"),
        ("rest_seconds", -1, "rest_seconds"),
    ],
)
def test_workout_exercise_rejects_invalid_values(db, user, field, value, constraint):
    workout = make_workout(db, user)

    with pytest.raises(IntegrityError) as error:
        add_entry(db, workout, **{field: value})

    assert isinstance(error.value.orig, CheckViolation)
    assert error.value.orig.diag.constraint_name == f"ck_workout_exercise_{constraint}"


@pytest.mark.parametrize(
    ("field", "value", "constraint"),
    [
        ("set_type", "unknown", "type"),
        ("reps", -1, "reps"),
        ("weight_kg", Decimal("-0.5"), "weight_kg"),
        ("rpe", Decimal("11"), "rpe"),
        ("position", -1, "position"),
    ],
)
def test_workout_set_rejects_invalid_values(db, user, field, value, constraint):
    entry = add_entry(db, make_workout(db, user))
    db.add(WorkoutSet(**{"workout_exercise_id": entry.id, "position": 0} | {field: value}))

    with pytest.raises(IntegrityError) as error:
        db.flush()

    assert isinstance(error.value.orig, CheckViolation)
    assert error.value.orig.diag.constraint_name == f"ck_workout_set_{constraint}"
