from datetime import UTC, datetime

import pytest
from psycopg.errors import CheckViolation
from sqlalchemy.exc import IntegrityError

from app.models import LoginAttempt


def test_login_attempt_rejects_negative_failures(db):
    db.add(LoginAttempt(key="ip:" + "0" * 64, failures=-1, expires_at=datetime.now(UTC)))
    with pytest.raises(IntegrityError) as error:
        db.flush()
    assert isinstance(error.value.orig, CheckViolation)
    assert error.value.orig.diag.constraint_name == "ck_login_attempt_failures"
