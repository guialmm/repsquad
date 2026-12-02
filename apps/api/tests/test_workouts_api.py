from datetime import UTC, datetime
from decimal import Decimal
from uuid import uuid4

import pytest
from sqlalchemy import select

from app.models import Routine, Workout, WorkoutExercise, WorkoutSet
from app.workouts import router as workouts_router
from tests.factories import make_exercise, make_user

URL = "/workouts"


def payload(**data):
    return {
        "client_id": str(uuid4()),
        "name": "Treino A",
        "start_time": "2026-12-01T07:30:00-03:00",
        "end_time": "2026-12-01T08:45:00-03:00",
    } | data


def finish(client, **data):
    response = client.post(URL, json=payload(**data))
    assert response.status_code == 201, response.text
    return response.json()


def test_finish_workout_started_from_a_routine(auth_client, db, user):
    routine = Routine(owner_id=user.id, name="Treino A", position=0)
    db.add(routine)
    db.flush()
    barbell = make_exercise(db)
    dumbbell = make_exercise(db, source_id=None, owner_id=user.id)
    exercises = [
        {
            "exercise_id": barbell.id,
            "superset_id": 1,
            "rest_seconds": 90,
            "sets": [
                {"set_type": "warmup", "weight_kg": "40", "reps": 10},
                {"weight_kg": "80.5", "reps": 8, "rpe": "8.5"},
            ],
        },
        {
            "exercise_id": dumbbell.id,
            "superset_id": 1,
            "load_mode": "per_side",
            "sets": [{"weight_kg": "22.5", "reps": 12}],
        },
    ]

    body = finish(auth_client, routine_id=routine.id, exercises=exercises)

    assert body["routine_id"] == routine.id
    assert body["records"] == []
    assert [entry["load_mode"] for entry in body["exercises"]] == ["total", "per_side"]
    assert body["exercises"][0]["sets"][1]["weight_kg"] == "80.500"
    workout = db.get(Workout, body["id"])
    assert workout.owner_id == user.id
    assert workout.start_time == datetime(2026, 12, 1, 10, 30, tzinfo=UTC)
    entries = db.scalars(
        select(WorkoutExercise)
        .where(WorkoutExercise.workout_id == workout.id)
        .order_by(WorkoutExercise.position)
    ).all()
    assert [(e.exercise_id, e.load_mode, e.position) for e in entries] == [
        (barbell.id, "total", 0),
        (dumbbell.id, "per_side", 1),
    ]
    sets = db.scalars(
        select(WorkoutSet)
        .where(WorkoutSet.workout_exercise_id == entries[0].id)
        .order_by(WorkoutSet.position)
    ).all()
    assert [(s.set_type, s.weight_kg, s.reps, s.rpe) for s in sets] == [
        ("warmup", Decimal("40.000"), 10, None),
        ("normal", Decimal("80.500"), 8, Decimal("8.5")),
    ]


def test_finish_empty_workout(auth_client, db):
    body = finish(auth_client)

    assert body["routine_id"] is None
    assert body["exercises"] == []
    assert body["start_time"] == "2026-12-01T10:30:00Z"
    assert db.get(Workout, body["id"]).routine_id is None


def test_finish_workout_requires_login(client):
    assert client.post(URL, json=payload()).status_code == 401


def test_cannot_use_another_users_routine_or_exercise(auth_client, db):
    other = make_user(db)
    routine = Routine(owner_id=other.id, name="Treino de outro", position=0)
    db.add(routine)
    db.flush()
    private = make_exercise(db, source_id=None, owner_id=other.id)

    by_routine = auth_client.post(URL, json=payload(routine_id=routine.id))
    by_exercise = auth_client.post(URL, json=payload(exercises=[{"exercise_id": private.id}]))

    assert by_routine.status_code == 404
    assert by_exercise.status_code == 404
    assert db.scalar(select(Workout.id)) is None


def test_routine_or_exercise_that_does_not_exist(auth_client):
    assert auth_client.post(URL, json=payload(routine_id=999_999)).status_code == 404
    missing = payload(exercises=[{"exercise_id": 999_999}])
    assert auth_client.post(URL, json=missing).status_code == 404


ALREADY_SAVED = "Este treino já foi salvo."


def test_resending_the_same_workout_returns_409_without_duplicating(auth_client, db, user):
    """A fila do app reenvia quando não recebeu a resposta: o treino não pode duplicar."""
    data = payload()
    assert auth_client.post(URL, json=data).status_code == 201

    response = auth_client.post(URL, json=data | {"name": "Outro nome"})

    assert response.status_code == 409
    assert response.json()["detail"] == ALREADY_SAVED
    names = db.scalars(select(Workout.name).where(Workout.owner_id == user.id)).all()
    assert names == ["Treino A"]


def test_same_client_id_from_another_user_is_a_different_workout(auth_client, db):
    other = make_user(db)
    data = payload()
    db.add(
        Workout(
            owner_id=other.id,
            client_id=data["client_id"],
            name="Treino de outro",
            start_time=datetime(2026, 12, 1, 10, 30, tzinfo=UTC),
            end_time=datetime(2026, 12, 1, 11, 45, tzinfo=UTC),
        )
    )
    db.flush()

    assert auth_client.post(URL, json=data).status_code == 201


def test_simultaneous_resend_returns_409(auth_client, db, user, monkeypatch):
    """Dois envios chegam juntos: a checagem não vê o outro, e o banco barra."""
    data = payload()
    db.add(
        Workout(
            owner_id=user.id,
            client_id=data["client_id"],
            name="Treino A",
            start_time=datetime(2026, 12, 1, 10, 30, tzinfo=UTC),
            end_time=datetime(2026, 12, 1, 11, 45, tzinfo=UTC),
        )
    )
    db.flush()
    monkeypatch.setattr(workouts_router, "_already_saved", lambda *args: False)

    response = auth_client.post(URL, json=data)

    assert response.status_code == 409
    assert response.json()["detail"] == ALREADY_SAVED


@pytest.mark.parametrize(
    "change",
    [
        {"start_time": "2026-12-01T07:30:00"},
        {"end_time": "2026-12-01T07:00:00-03:00"},
        {"client_id": "nao-e-uuid"},
        {"name": ""},
        {"exercises": [{"exercise_id": 1, "load_mode": "half"}]},
        {"exercises": [{"exercise_id": 1, "sets": [{"weight_kg": "-1"}]}]},
        {"exercises": [{"exercise_id": 1, "sets": [{"set_type": "unknown"}]}]},
        {"exercises": [{"exercise_id": 1, "superset_id": 1}]},
    ],
)
def test_invalid_workout_returns_422(auth_client, change):
    response = auth_client.post(URL, json=payload(**change))

    assert response.status_code == 422
    assert "input" not in response.json()["detail"][0]
