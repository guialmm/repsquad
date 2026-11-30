import pytest
from psycopg.errors import CheckViolation
from sqlalchemy.exc import IntegrityError

from app.models import Exercise, ExerciseAlias, ExerciseMuscle, ExerciseTranslation


def make_exercise(source_id: str = "Barbell_Squat") -> Exercise:
    return Exercise(source_id=source_id, name="Barbell Squat", category="strength")


def test_exercise_gets_timestamps_and_is_not_deleted(db):
    exercise = make_exercise()
    db.add(exercise)
    db.commit()

    assert exercise.id is not None
    assert exercise.created_at is not None
    assert exercise.updated_at is not None
    assert exercise.deleted_at is None


def test_exercise_source_id_is_unique(db):
    db.add_all([make_exercise("Same_Id"), make_exercise("Same_Id")])
    with pytest.raises(IntegrityError):
        db.commit()


@pytest.mark.parametrize("has_source_and_owner", [False, True])
def test_exercise_requires_exactly_one_source_or_owner(db, user, has_source_and_owner):
    exercise = Exercise(
        name="Exercício inválido",
        source_id="Invalid_Exercise" if has_source_and_owner else None,
        owner_id=user.id if has_source_and_owner else None,
    )
    db.add(exercise)
    with pytest.raises(IntegrityError) as error:
        db.flush()

    assert isinstance(error.value.orig, CheckViolation)
    assert error.value.orig.diag.constraint_name == "ck_exercise_source_or_owner"


def test_custom_exercise_can_have_owner_without_source(db, user):
    exercise = Exercise(name="Exercício personalizado", owner_id=user.id)
    db.add(exercise)
    db.flush()

    assert exercise.id is not None
    assert exercise.source_id is None


def test_exercise_has_primary_and_secondary_muscles(db):
    exercise = make_exercise()
    exercise.muscles = [
        ExerciseMuscle(muscle="quadriceps", is_primary=True),
        ExerciseMuscle(muscle="glutes", is_primary=False),
    ]
    db.add(exercise)
    db.commit()
    db.expire_all()

    loaded = db.get(Exercise, exercise.id)
    assert {(m.muscle, m.is_primary) for m in loaded.muscles} == {
        ("quadriceps", True),
        ("glutes", False),
    }


def test_only_one_translation_per_locale(db):
    exercise = make_exercise()
    exercise.translations = [
        ExerciseTranslation(locale="pt-BR", name="Agachamento livre"),
        ExerciseTranslation(locale="pt-BR", name="Agachamento"),
    ]
    db.add(exercise)
    with pytest.raises(IntegrityError):
        db.commit()


def test_alias_is_unique_per_exercise_and_locale(db):
    exercise = make_exercise()
    exercise.aliases = [
        ExerciseAlias(locale="pt-BR", alias="agachamento"),
        ExerciseAlias(locale="pt-BR", alias="agachamento"),
    ]
    db.add(exercise)
    with pytest.raises(IntegrityError):
        db.commit()
