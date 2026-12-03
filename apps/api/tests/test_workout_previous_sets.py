from datetime import UTC, datetime
from decimal import Decimal

from app.models import WorkoutExercise, WorkoutSet
from tests.factories import make_exercise, make_user, make_workout

URL = "/workouts/previous-sets"


def add_sets(db, owner, exercise, day, weights, *, mode="total", deleted=False, workout=None):
    start = datetime(2026, 11, day, 10, tzinfo=UTC)
    position = int(workout is not None)
    workout = workout or make_workout(db, owner, start, deleted_at=start if deleted else None)
    entry = WorkoutExercise(
        workout_id=workout.id, exercise_id=exercise.id, position=position, load_mode=mode
    )
    db.add(entry)
    db.flush()
    db.add_all(
        WorkoutSet(workout_exercise_id=entry.id, position=index, weight_kg=Decimal(kg), reps=8)
        for index, kg in enumerate(weights)
    )
    db.flush()
    return workout


def test_previous_sets_use_the_latest_compatible_workout_in_order(auth_client, db, user):
    exercise = make_exercise(db)
    add_sets(db, user, exercise, 20, ["40"])
    latest = add_sets(db, user, exercise, 21, ["45", "50"])
    add_sets(db, user, exercise, 21, ["55"], workout=latest)
    add_sets(db, user, exercise, 22, ["60"], mode="per_side")
    add_sets(db, user, exercise, 23, ["65"], deleted=True)
    add_sets(db, make_user(db), exercise, 24, ["70"])

    response = auth_client.get(f"{URL}/{exercise.id}")

    assert response.status_code == 200
    assert response.json() == [
        {"sets": [{"weight_kg": "45.000", "reps": 8}, {"weight_kg": "50.000", "reps": 8}]},
        {"sets": [{"weight_kg": "55.000", "reps": 8}]},
    ]
    assert auth_client.get(f"{URL}/{exercise.id}?load_mode=per_side").json() == [
        {"sets": [{"weight_kg": "60.000", "reps": 8}]}
    ]


def test_previous_sets_visibility_and_empty_history(auth_client, client, db):
    other = make_user(db)
    public = make_exercise(db)
    private = make_exercise(db, source_id=None, owner_id=other.id)
    add_sets(db, other, public, 20, ["40"])

    assert auth_client.get(f"{URL}/{public.id}").json() == []
    assert auth_client.get(f"{URL}/{private.id}").status_code == 404
    assert auth_client.get(f"{URL}/999999").status_code == 404
    assert auth_client.get(f"{URL}/0").status_code == 422
    assert client.get(f"{URL}/{public.id}").status_code == 401
