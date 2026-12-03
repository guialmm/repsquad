import pytest
from sqlalchemy.exc import IntegrityError

from app.models import User


def make_user(email: str = "gui@exemplo.com") -> User:
    return User(email=email, name="Gui", password_hash="hash-de-teste")


def test_user_gets_timestamps_and_is_not_deleted(db):
    user = make_user()
    db.add(user)
    db.commit()

    assert user.id is not None
    assert user.created_at is not None
    assert user.updated_at is not None
    assert user.deleted_at is None


def test_email_is_stored_trimmed_and_lowercase():
    assert make_user("  Gui@Exemplo.COM ").email == "gui@exemplo.com"


def test_email_is_unique_ignoring_case(db):
    db.add_all([make_user("gui@exemplo.com"), make_user("GUI@exemplo.com")])
    with pytest.raises(IntegrityError):
        db.commit()


@pytest.mark.parametrize("field", ["email", "name", "password_hash"])
def test_required_fields(db, field):
    user = make_user()
    setattr(user, field, None)
    db.add(user)
    with pytest.raises(IntegrityError):
        db.commit()


def test_new_user_starts_with_kg_and_90_seconds_of_rest(db):
    """Preferências da #66: carga em kg e 90 s de descanso, até a pessoa mudar."""
    user = make_user()
    db.add(user)
    db.commit()
    db.refresh(user)

    assert user.weight_unit == "kg"
    assert user.default_rest_seconds == 90


@pytest.mark.parametrize(
    ("field", "value"),
    [
        ("weight_unit", "g"),
        ("weight_unit", "LB"),
        ("default_rest_seconds", -1),
        ("default_rest_seconds", 3601),
    ],
)
def test_preferences_outside_the_allowed_values_are_refused(db, field, value):
    user = make_user()
    setattr(user, field, value)
    db.add(user)
    with pytest.raises(IntegrityError):
        db.commit()
