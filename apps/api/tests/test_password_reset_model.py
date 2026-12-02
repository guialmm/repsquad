from datetime import UTC, datetime, timedelta

import pytest
from psycopg.errors import CheckViolation, UniqueViolation
from sqlalchemy.exc import IntegrityError

from app.models import PasswordReset


def make_reset(user_id: int) -> PasswordReset:
    return PasswordReset(
        user_id=user_id,
        code_hash="0" * 64,
        expires_at=datetime.now(UTC) + timedelta(minutes=10),
    )


def test_password_reset_rejects_negative_attempts(db, user):
    reset = make_reset(user.id)
    reset.attempts = -1
    db.add(reset)

    with pytest.raises(IntegrityError) as error:
        db.flush()

    assert isinstance(error.value.orig, CheckViolation)
    assert error.value.orig.diag.constraint_name == "ck_password_reset_attempts"


def test_password_reset_allows_only_one_row_per_user(db, user):
    db.add(make_reset(user.id))
    db.flush()
    db.expunge_all()
    db.add(make_reset(user.id))

    with pytest.raises(IntegrityError) as error:
        db.flush()

    assert isinstance(error.value.orig, UniqueViolation)


def test_new_user_starts_with_session_version_zero(db, user):
    db.refresh(user)

    assert user.session_version == 0


def test_deleting_user_cascades_to_password_reset(db, user):
    user_id = user.id
    db.add(make_reset(user_id))
    db.flush()
    db.delete(user)
    db.flush()
    db.expunge_all()

    assert db.get(PasswordReset, user_id) is None
