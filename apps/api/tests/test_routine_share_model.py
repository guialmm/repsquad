from datetime import UTC, datetime

import pytest
from psycopg.errors import ForeignKeyViolation, UniqueViolation
from sqlalchemy import delete
from sqlalchemy.exc import IntegrityError

from app.models import Routine, RoutineShare


def _routine(db, user, name="Treino A") -> Routine:
    routine = Routine(owner_id=user.id, name=name, position=0)
    db.add(routine)
    db.flush()
    return routine


def test_share_keeps_code_and_timestamps(db, user):
    routine = _routine(db, user)
    share = RoutineShare(routine_id=routine.id, code="K7M2Q9XA")
    db.add(share)
    db.flush()
    db.refresh(share)

    assert share.code == "K7M2Q9XA"
    assert share.created_at.tzinfo is not None
    assert share.deleted_at is None


def test_code_is_unique(db, user):
    db.add(RoutineShare(routine_id=_routine(db, user).id, code="K7M2Q9XA"))
    db.flush()

    db.add(RoutineShare(routine_id=_routine(db, user, "Treino B").id, code="K7M2Q9XA"))
    with pytest.raises(IntegrityError) as error:
        db.flush()
    assert isinstance(error.value.orig, UniqueViolation)


def test_routine_has_only_one_active_share(db, user):
    routine = _routine(db, user)
    db.add(RoutineShare(routine_id=routine.id, code="AAAAAAAA"))
    db.flush()

    db.add(RoutineShare(routine_id=routine.id, code="BBBBBBBB"))
    with pytest.raises(IntegrityError) as error:
        db.flush()
    assert isinstance(error.value.orig, UniqueViolation)


def test_routine_can_be_shared_again_after_unsharing(db, user):
    routine = _routine(db, user)
    old = RoutineShare(routine_id=routine.id, code="CCCCCCCC", deleted_at=datetime.now(UTC))
    db.add_all([old, RoutineShare(routine_id=routine.id, code="DDDDDDDD")])
    db.flush()


def test_share_needs_an_existing_routine(db):
    db.add(RoutineShare(routine_id=999_999, code="EEEEEEEE"))
    with pytest.raises(IntegrityError) as error:
        db.flush()
    assert isinstance(error.value.orig, ForeignKeyViolation)


def test_deleting_the_routine_removes_its_shares(db, user):
    routine = _routine(db, user)
    db.add(RoutineShare(routine_id=routine.id, code="FFFFFFFF"))
    db.flush()

    db.execute(delete(Routine).where(Routine.id == routine.id))
    assert db.query(RoutineShare).filter_by(code="FFFFFFFF").count() == 0
