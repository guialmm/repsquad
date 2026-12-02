"""GET /stats/weekly-sets: séries por grupo muscular em cada semana, só dos treinos da pessoa."""

from datetime import UTC, datetime, timedelta, timezone
from uuid import uuid4

from app.models import Workout, WorkoutExercise, WorkoutSet
from app.security import create_access_token
from tests.factories import make_exercise, make_user

URL = "/stats/weekly-sets"
BRASILIA = timezone(timedelta(hours=-3))
TUESDAY = datetime(2026, 12, 1, 18, 0, tzinfo=BRASILIA)  # semana de 30/11


def _workout(db, owner, start=TUESDAY, entries=(), **extra) -> Workout:
    """Cria um treino com [(exercício, [tipos das séries]), ...]."""
    workout = Workout(
        owner_id=owner.id,
        client_id=uuid4(),
        name="Treino",
        start_time=start,
        end_time=start + timedelta(hours=1),
        **extra,
    )
    db.add(workout)
    db.flush()
    for position, (exercise, set_types) in enumerate(entries):
        entry = WorkoutExercise(workout_id=workout.id, exercise_id=exercise.id, position=position)
        db.add(entry)
        db.flush()
        db.add_all(
            WorkoutSet(workout_exercise_id=entry.id, position=i, set_type=t, reps=10)
            for i, t in enumerate(set_types)
        )
    db.flush()
    return workout


def _bench(db):
    return make_exercise(db, primary_muscles=["chest"], secondary_muscles=["triceps", "shoulders"])


def test_no_workouts_no_weeks(auth_client):
    response = auth_client.get(URL)
    assert response.status_code == 200
    assert response.json() == []


def test_counts_sets_by_muscle_group_per_week(auth_client, db, user):
    bench = _bench(db)
    row = make_exercise(db, primary_muscles=["middle back"], secondary_muscles=["biceps"])
    _workout(db, user, entries=[(bench, ["normal"] * 3), (row, ["normal"] * 2)])

    assert auth_client.get(URL).json() == [
        {
            "week_start": "2026-11-30",
            "groups": [
                {"group": "Peito", "sets": 3},
                {"group": "Costas", "sets": 2},
                {"group": "Ombros", "sets": 1.5},
                {"group": "Tríceps", "sets": 1.5},
                {"group": "Bíceps", "sets": 1},
            ],
        }
    ]


def test_each_group_counts_once_per_exercise(auth_client, db, user):
    # Dorsais e meio das costas são do mesmo grupo (Costas): a série vale 0,5, não 1.
    pulldown = make_exercise(
        db, primary_muscles=["biceps"], secondary_muscles=["lats", "middle back"]
    )
    # Primário e secundário no mesmo grupo: vale o primário (1), não 1,5.
    deadlift = make_exercise(db, primary_muscles=["lower back"], secondary_muscles=["traps"])
    _workout(db, user, entries=[(pulldown, ["normal"]), (deadlift, ["normal"])])

    groups = auth_client.get(URL).json()[0]["groups"]
    assert {g["group"]: g["sets"] for g in groups} == {"Bíceps": 1, "Costas": 1.5}


def test_muscle_outside_the_catalog_goes_to_other(auth_client, db, user):
    odd = make_exercise(db, primary_muscles=["serratus"])
    _workout(db, user, entries=[(odd, ["normal"])])
    assert auth_client.get(URL).json()[0]["groups"] == [{"group": "Outros", "sets": 1}]


def test_warmup_does_not_count(auth_client, db, user):
    _workout(db, user, entries=[(_bench(db), ["warmup", "warmup", "normal"])])
    groups = auth_client.get(URL).json()[0]["groups"]
    assert {g["group"]: g["sets"] for g in groups}["Peito"] == 1


def test_weeks_follow_brasilia_time_and_come_in_order(auth_client, db, user):
    bench = _bench(db)
    sunday_night = datetime(2026, 12, 6, 23, 59, tzinfo=BRASILIA)
    monday_morning = datetime(2026, 12, 7, 0, 0, tzinfo=BRASILIA)
    _workout(db, user, start=monday_morning, entries=[(bench, ["normal"])])
    _workout(db, user, start=sunday_night, entries=[(bench, ["normal"])])
    _workout(db, user, start=datetime(2025, 1, 15, 12, tzinfo=UTC), entries=[(bench, ["normal"])])

    weeks = [week["week_start"] for week in auth_client.get(URL).json()]
    assert weeks == ["2025-01-13", "2026-11-30", "2026-12-07"]


def test_only_the_users_own_workouts_count(auth_client, db, user):
    bench = _bench(db)
    _workout(db, user, entries=[(bench, ["normal"])])
    _workout(db, make_user(db), entries=[(bench, ["normal"] * 5)])

    groups = auth_client.get(URL).json()[0]["groups"]
    assert {g["group"]: g["sets"] for g in groups}["Peito"] == 1


def test_other_user_sees_nothing_of_mine(client, db, user):
    _workout(db, user, entries=[(_bench(db), ["normal"])])
    other = make_user(db)
    headers = {"Authorization": f"Bearer {create_access_token(other.id)}"}
    assert client.get(URL, headers=headers).json() == []


def test_deleted_workouts_and_sets_do_not_count(auth_client, db, user):
    bench = _bench(db)
    _workout(db, user, entries=[(bench, ["normal"])], deleted_at=datetime.now(UTC))
    kept = _workout(db, user, entries=[(bench, ["normal", "normal"])])
    entry = db.query(WorkoutExercise).filter_by(workout_id=kept.id).one()
    removed = db.query(WorkoutSet).filter_by(workout_exercise_id=entry.id).first()
    removed.deleted_at = datetime.now(UTC)
    db.flush()

    groups = auth_client.get(URL).json()[0]["groups"]
    assert {g["group"]: g["sets"] for g in groups}["Peito"] == 1


def test_login_is_required(client):
    assert client.get(URL).status_code == 401
