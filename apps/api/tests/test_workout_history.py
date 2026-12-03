from datetime import UTC, datetime
from decimal import Decimal

from app.models import WorkoutExercise, WorkoutSet
from tests.factories import make_exercise, make_user, make_workout


def logged(db, user, exercise, day, *, deleted=False):
    start = datetime(2026, 11, day, 10, tzinfo=UTC)
    workout = make_workout(db, user, start, deleted_at=start if deleted else None)
    entry = WorkoutExercise(
        workout_id=workout.id, exercise_id=exercise.id, position=0, load_mode="per_side"
    )
    db.add(entry)
    db.flush()
    db.add(WorkoutSet(workout_exercise_id=entry.id, position=0, weight_kg=Decimal("22.5"), reps=8))
    db.flush()
    return workout


def test_history_paginates_finished_workouts_and_reads_the_owner_only(
    auth_client, client, db, user
):
    lift = make_exercise(db, name_pt="Supino")
    first = logged(db, user, lift, 20)
    last = logged(db, user, lift, 21)
    deleted = logged(db, user, lift, 22, deleted=True)
    other = logged(db, make_user(db), lift, 23)
    first_page = auth_client.get("/workouts?limit=1")
    assert first_page.status_code == 200
    assert first_page.json()["has_more"] is True
    summary = first_page.json()["items"][0]
    assert summary["id"] == last.id
    assert summary["exercise_count"] == 1
    assert Decimal(summary["volume_kg"]) == 360
    assert auth_client.get("/workouts?limit=1&page=2").json()["items"][0]["id"] == first.id

    response = auth_client.get(f"/workouts/{last.id}")
    assert response.status_code == 200
    assert response.json()["exercise_names"][str(lift.id)] == "Supino"
    assert response.json()["exercises"][0]["sets"][0]["reps"] == 8
    for workout_id in (deleted.id, other.id, 999999):
        assert auth_client.get(f"/workouts/{workout_id}").status_code == 404
    assert client.get(f"/workouts/{last.id}").status_code == 401
    assert auth_client.get("/workouts?page=0").status_code == 422


def test_exercise_history_has_only_sessions_of_the_account(auth_client, client, db, user):
    lift = make_exercise(db, name_pt="Supino")
    other = make_user(db)
    owned = logged(db, user, lift, 20)
    logged(db, other, lift, 21)
    total_entry = WorkoutExercise(
        workout_id=owned.id, exercise_id=lift.id, position=1, load_mode="total"
    )
    db.add(total_entry)
    db.flush()
    db.add(
        WorkoutSet(
            workout_exercise_id=total_entry.id, position=0, weight_kg=Decimal("32.5"), reps=7
        )
    )
    db.flush()
    private = make_exercise(db, source_id=None, owner_id=other.id)
    empty = make_exercise(db)
    url = f"/workouts/exercises/{lift.id}"
    response = auth_client.get(url)
    assert response.status_code == 200
    result = response.json()
    assert result["exercise_name"] == "Supino"
    assert [entry["workout_id"] for entry in result["items"]] == [owned.id]
    sets = result["items"][0]["sets"]
    assert [(item["load_mode"], Decimal(item["weight_kg"])) for item in sets] == [
        ("per_side", Decimal("22.5")),
        ("total", Decimal("32.5")),
    ]
    assert auth_client.get(f"/workouts/exercises/{private.id}").status_code == 404
    assert auth_client.get(f"/workouts/exercises/{empty.id}").json()["items"] == []
    assert client.get(url).status_code == 401
