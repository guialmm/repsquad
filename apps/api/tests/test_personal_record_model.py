"""Tabela personal_record: um recorde batido por linha, com as travas do banco."""

from datetime import UTC, datetime, timedelta
from decimal import Decimal
from uuid import uuid4

import pytest
from psycopg.errors import CheckViolation, ForeignKeyViolation
from sqlalchemy.exc import IntegrityError

from app.models import PersonalRecord, Workout
from tests.factories import make_exercise, make_user

START = datetime(2026, 12, 1, 18, 0, tzinfo=UTC)


def _workout(db, user) -> Workout:
    workout = Workout(
        owner_id=user.id,
        client_id=uuid4(),
        name="Treino A",
        start_time=START,
        end_time=START + timedelta(hours=1),
    )
    db.add(workout)
    db.flush()
    return workout


def _record(db, user, **overrides) -> PersonalRecord:
    workout = overrides.pop("workout", None) or _workout(db, user)
    data = {
        "owner_id": user.id,
        "workout_id": workout.id,
        "exercise_id": overrides.pop("exercise_id", None) or make_exercise(db).id,
        "kind": "max_weight",
        "reps": None,
        "value_kg": Decimal("100"),
        "previous_kg": None,
        "achieved_at": START,
    } | overrides
    record = PersonalRecord(**data)
    db.add(record)
    db.flush()
    return record


def test_stores_a_record_with_previous_mark(db, user):
    record = _record(
        db, user, kind="weight_for_reps", reps=8, value_kg=Decimal("82.5"), previous_kg=Decimal(80)
    )
    db.refresh(record)

    assert record.kind == "weight_for_reps"
    assert record.reps == 8
    assert record.value_kg == Decimal("82.500")
    assert record.previous_kg == Decimal("80.000")
    assert record.achieved_at == START
    assert record.deleted_at is None


def test_estimated_1rm_fits_values_bigger_than_a_set(db, user):
    # 99999,999 kg x 30 reps dá ~199999,998 kg: não cabe em Numeric(8, 3), cabe aqui.
    record = _record(db, user, kind="estimated_1rm", value_kg=Decimal("199999.998"))
    db.refresh(record)
    assert record.value_kg == Decimal("199999.998")


@pytest.mark.parametrize(
    "overrides",
    [
        {"kind": "best_ever"},  # tipo inexistente
        {"kind": "weight_for_reps", "reps": None},  # carga por reps sem reps
        {"kind": "max_weight", "reps": 5},  # reps só no recorde por reps
        {"kind": "weight_for_reps", "reps": 0},
        {"value_kg": Decimal(0)},
        {"value_kg": Decimal(100), "previous_kg": Decimal(100)},  # empatar não é recorde
    ],
)
def test_database_rejects_invalid_records(db, user, overrides):
    with pytest.raises(IntegrityError) as error:
        _record(db, user, **overrides)
    assert isinstance(error.value.orig, CheckViolation)


def test_record_needs_an_existing_workout(db, user):
    with pytest.raises(IntegrityError) as error:
        _record(db, user, workout=Workout(id=999_999))
    assert isinstance(error.value.orig, ForeignKeyViolation)


def test_record_cannot_point_to_another_users_workout(db, user):
    # As FKs separadas aceitariam: o usuário e o treino existem, mas são de contas diferentes.
    other_workout = _workout(db, make_user(db))
    with pytest.raises(IntegrityError) as error:
        _record(db, user, workout=other_workout)
    assert isinstance(error.value.orig, ForeignKeyViolation)
