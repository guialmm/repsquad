from datetime import UTC, datetime
from decimal import Decimal

from app.models import (
    GroupMember,
    PersonalRecord,
    Routine,
    RoutineExercise,
    RoutineFolder,
    RoutineSet,
    WorkoutExercise,
    WorkoutSet,
)
from tests.factories import TEST_PASSWORD, make_exercise, make_group, make_user, make_workout

WHEN = datetime(2026, 12, 1, tzinfo=UTC)


def test_export_contains_only_the_authenticated_accounts_data(auth_client, db, user):
    other = make_user(db, name="Pessoa de fora")
    exercise = make_exercise(db, source_id=None, owner_id=user.id, name="Meu exercício")
    make_exercise(db, source_id=None, owner_id=other.id, name="Exercício de fora")
    folder = RoutineFolder(owner_id=user.id, name="Minha ficha", position=0)
    db.add(folder)
    db.flush()
    routine = Routine(owner_id=user.id, folder_id=folder.id, name="Minha rotina", position=0)
    db.add(routine)
    db.add(Routine(owner_id=other.id, name="Rotina de fora", position=0))
    db.flush()
    planned = RoutineExercise(routine_id=routine.id, exercise_id=exercise.id, position=0)
    db.add(planned)
    db.flush()
    db.add(RoutineSet(routine_exercise_id=planned.id, position=0, reps=8, deleted_at=WHEN))
    workout = make_workout(db, user, WHEN, routine_id=routine.id, name="Meu treino")
    make_workout(db, other, WHEN, name="Treino de fora")
    entry = WorkoutExercise(workout_id=workout.id, exercise_id=exercise.id, position=0)
    db.add(entry)
    db.flush()
    db.add(WorkoutSet(workout_exercise_id=entry.id, position=0, weight_kg=Decimal("40"), reps=8))
    db.add(
        PersonalRecord(
            owner_id=user.id,
            workout_id=workout.id,
            exercise_id=exercise.id,
            kind="max_weight",
            value_kg=Decimal("40"),
            achieved_at=WHEN,
        )
    )
    group = make_group(db, user, name="Minha turma")
    db.add(GroupMember(group_id=group.id, user_id=other.id))
    make_group(db, other, name="Turma de fora")
    db.flush()

    response = auth_client.get("/me/export")

    assert response.status_code == 200
    assert response.headers["Cache-Control"] == "no-store"
    data = response.json()
    assert data["account"]["id"] == user.id
    assert data["account"]["email"] == user.email
    assert [row["id"] for row in data["routine_folders"]] == [folder.id]
    assert [row["id"] for row in data["routines"]] == [routine.id]
    assert [row["id"] for row in data["routine_exercises"]] == [planned.id]
    assert [row["reps"] for row in data["routine_sets"]] == [8]
    assert data["routine_sets"][0]["deleted_at"] is not None
    assert [row["id"] for row in data["workouts"]] == [workout.id]
    assert [row["id"] for row in data["exercises"]] == [exercise.id]
    assert [row["workout_id"] for row in data["workout_exercises"]] == [workout.id]
    assert [row["weight_kg"] for row in data["workout_sets"]] == ["40.000"]
    assert [row["workout_id"] for row in data["personal_records"]] == [workout.id]
    assert [row["group_id"] for row in data["groups"]] == [group.id]
    for private in (TEST_PASSWORD, user.password_hash, other.email, other.name, group.invite_code):
        assert private not in response.text


def test_export_requires_login(client):
    assert client.get("/me/export").status_code == 401


def test_export_resolves_only_exercise_names_used_by_the_account(auth_client, db, user):
    other = make_user(db)
    translated = make_exercise(db, name="Bench press", name_pt="Supino reto")
    original = make_exercise(db, name="Deadlift")
    unrelated = make_exercise(db, name="Exercício de outro treino")
    routine = Routine(owner_id=user.id, name="Minha rotina", position=0)
    db.add(routine)
    db.flush()
    db.add(RoutineExercise(routine_id=routine.id, exercise_id=translated.id, position=0))
    workout = make_workout(db, user, WHEN)
    other_workout = make_workout(db, other, WHEN)
    db.add_all(
        [
            WorkoutExercise(workout_id=workout.id, exercise_id=translated.id, position=0),
            WorkoutExercise(workout_id=workout.id, exercise_id=original.id, position=1),
            WorkoutExercise(workout_id=other_workout.id, exercise_id=unrelated.id, position=0),
        ]
    )
    db.flush()

    response = auth_client.get("/me/export")

    assert response.status_code == 200
    assert response.json()["exercise_names"] == {
        str(translated.id): "Supino reto",
        str(original.id): "Deadlift",
    }
