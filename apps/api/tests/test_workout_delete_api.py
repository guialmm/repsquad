"""Apagar treino do histórico (#67): exclusão lógica e recordes recalculados."""

from datetime import UTC, datetime
from uuid import uuid4

from sqlalchemy import select

from app.groups import router as groups_router
from app.models import PersonalRecord, Workout
from tests.factories import make_exercise, make_group, make_user


def finish(client, exercise_id: int, weight: str, day: int, reps: int = 5) -> int:
    """Finaliza um treino pela API, no dia `day` de novembro, e devolve o id."""
    response = client.post(
        "/workouts",
        json={
            "client_id": str(uuid4()),
            "name": f"Treino do dia {day}",
            "start_time": f"2026-11-{day:02d}T07:30:00-03:00",
            "end_time": f"2026-11-{day:02d}T08:30:00-03:00",
            "exercises": [
                {"exercise_id": exercise_id, "sets": [{"weight_kg": weight, "reps": reps}]}
            ],
        },
    )
    assert response.status_code == 201, response.text
    return response.json()["id"]


def marks(client, workout_id: int) -> list[tuple]:
    records = client.get(f"/workouts/{workout_id}").json()["records"]
    return [(r["kind"], r["reps"], r["value_kg"], r["previous_kg"]) for r in records]


def test_deleted_workout_leaves_the_history_and_keeps_the_rows(auth_client, db, user):
    bench = make_exercise(db)
    kept, deleted = finish(auth_client, bench.id, "80", 20), finish(auth_client, bench.id, "90", 21)

    response = auth_client.delete(f"/workouts/{deleted}")

    assert response.status_code == 204, response.text
    assert auth_client.get(f"/workouts/{deleted}").status_code == 404
    assert [item["id"] for item in auth_client.get("/workouts").json()["items"]] == [kept]
    # Exclusão lógica: a linha continua no banco, com deleted_at.
    assert db.get(Workout, deleted).deleted_at is not None
    # Apagar de novo: o treino já não existe para a pessoa.
    assert auth_client.delete(f"/workouts/{deleted}").status_code == 404


def test_deleting_a_workout_recalculates_the_records_of_the_next_ones(auth_client, db):
    bench = make_exercise(db)
    first = finish(auth_client, bench.id, "100", 20)
    second = finish(auth_client, bench.id, "105", 21)
    assert ("max_weight", None, "105.000", "100.000") in marks(auth_client, second)

    assert auth_client.delete(f"/workouts/{first}").status_code == 204

    # Sem o treino de 100 kg, o de 105 kg passa a ser a primeira vez no exercício.
    assert marks(auth_client, second) == [
        ("max_weight", None, "105.000", None),
        ("estimated_1rm", None, "122.500", None),
        ("weight_for_reps", 5, "105.000", None),
    ]
    first_records = select(PersonalRecord).where(PersonalRecord.workout_id == first)
    assert all(row.deleted_at is not None for row in db.scalars(first_records))


def test_deleting_does_not_touch_other_exercises_records(auth_client, db):
    bench, squat = make_exercise(db), make_exercise(db)
    finish(auth_client, squat.id, "120", 19)
    squat_ids = select(PersonalRecord.id).where(
        PersonalRecord.exercise_id == squat.id, PersonalRecord.deleted_at.is_(None)
    )
    before = set(db.scalars(squat_ids))

    assert (
        auth_client.delete(f"/workouts/{finish(auth_client, bench.id, '80', 20)}").status_code
        == 204
    )

    assert set(db.scalars(squat_ids)) == before


def test_deleted_workout_leaves_the_group_ranking(auth_client, db, user, monkeypatch):
    monkeypatch.setattr(groups_router, "now", lambda: datetime(2026, 12, 2, tzinfo=UTC))
    group = make_group(db, user)
    squat = make_exercise(db)
    workout = finish(auth_client, squat.id, "100", 20)
    ranking = f"/groups/{group.id}/ranking?exercise_id={squat.id}"
    assert len(auth_client.get(ranking).json()["entries"]) == 1

    assert auth_client.delete(f"/workouts/{workout}").status_code == 204

    assert auth_client.get(ranking).json()["entries"] == []


def test_cannot_delete_another_users_or_a_missing_workout(auth_client, client, db):
    bench = make_exercise(db)
    other = make_user(db)
    mine = finish(auth_client, bench.id, "80", 20)
    theirs = Workout(
        owner_id=other.id,
        client_id=uuid4(),
        name="Treino de outra pessoa",
        start_time=datetime(2026, 11, 20, 10, tzinfo=UTC),
        end_time=datetime(2026, 11, 20, 11, tzinfo=UTC),
    )
    db.add(theirs)
    db.flush()

    assert auth_client.delete(f"/workouts/{theirs.id}").status_code == 404
    assert db.get(Workout, theirs.id).deleted_at is None
    assert auth_client.delete("/workouts/999999").status_code == 404
    assert auth_client.delete("/workouts/0").status_code == 422
    assert client.delete(f"/workouts/{mine}").status_code == 401
    assert db.get(Workout, mine).deleted_at is None


def test_workouts_synced_out_of_order_get_the_same_records_as_a_recalculation(auth_client, db):
    """A fila offline pode mandar um treino antigo depois de um mais novo. O finalizar e o
    recálculo usam a mesma ordem (a data do treino), então apagar um terceiro treino não muda
    os recordes de quem ficou."""
    bench = make_exercise(db)
    newer = finish(auth_client, bench.id, "110", 21)
    older = finish(auth_client, bench.id, "100", 20)  # chegou depois, mas é de antes

    assert marks(auth_client, older) == [
        ("max_weight", None, "100.000", None),
        ("estimated_1rm", None, "116.667", None),
        ("weight_for_reps", 5, "100.000", None),
    ]
    synced = {older: marks(auth_client, older), newer: marks(auth_client, newer)}
    assert synced[newer] == [
        ("max_weight", None, "110.000", "100.000"),
        ("estimated_1rm", None, "128.333", "116.667"),
        ("weight_for_reps", 5, "110.000", "100.000"),
    ]

    lighter = finish(auth_client, bench.id, "90", 22)
    assert auth_client.delete(f"/workouts/{lighter}").status_code == 204

    assert {older: marks(auth_client, older), newer: marks(auth_client, newer)} == synced
