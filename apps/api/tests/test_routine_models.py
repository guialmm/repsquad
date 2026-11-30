from decimal import Decimal

import pytest
from psycopg.errors import ForeignKeyViolation
from sqlalchemy.exc import IntegrityError

from app.models import Routine, RoutineExercise, RoutineFolder, RoutineSet
from tests.factories import make_exercise, make_user


def test_routine_stores_exercise_and_set(db, user):
    exercise = make_exercise(db)
    folder = RoutineFolder(owner_id=user.id, name="Minha ficha", position=0)
    db.add(folder)
    db.flush()
    routine = Routine(owner_id=user.id, folder_id=folder.id, name="Treino A", position=0)
    db.add(routine)
    db.flush()
    routine_exercise = RoutineExercise(
        routine_id=routine.id, exercise_id=exercise.id, position=0, superset_id=1
    )
    db.add(routine_exercise)
    db.flush()
    routine_set = RoutineSet(
        routine_exercise_id=routine_exercise.id, position=0, weight_kg=Decimal("22.500"), reps=8
    )
    db.add(routine_set)
    db.flush()
    db.refresh(routine_set)
    db.refresh(routine_exercise)

    assert routine_exercise.superset_id == 1
    assert routine_set.weight_kg == Decimal("22.500")
    assert routine_set.created_at.utcoffset() is not None
    assert routine_set.deleted_at is None


def test_routine_cannot_use_another_users_folder(db, user):
    other_user = make_user(db)
    folder = RoutineFolder(owner_id=other_user.id, name="Outra ficha", position=0)
    db.add(folder)
    db.flush()
    db.add(Routine(owner_id=user.id, folder_id=folder.id, name="Treino A", position=0))

    with pytest.raises(IntegrityError) as error:
        db.flush()

    assert isinstance(error.value.orig, ForeignKeyViolation)
