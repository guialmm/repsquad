"""Recordes ao finalizar treino (#14): gravados em personal_record e devolvidos na resposta."""

from datetime import UTC, datetime
from decimal import Decimal
from uuid import uuid4

from sqlalchemy import event, func, select

from app.models import PersonalRecord, Workout, WorkoutExercise, WorkoutSet
from app.workouts import router as workouts_router
from tests.factories import make_exercise, make_user

URL = "/workouts"


def payload(exercise_id: int, sets: list[dict], **data) -> dict:
    return {
        "client_id": str(uuid4()),
        "name": "Treino A",
        "start_time": "2026-12-01T07:30:00-03:00",
        "end_time": "2026-12-01T08:45:00-03:00",
        "exercises": [{"exercise_id": exercise_id, "sets": sets}],
    } | data


def old_workout(db, owner, exercise, weight: str, reps: int, deleted: bool = False) -> Workout:
    """Treino gravado direto no banco, sem linhas em personal_record: como os de antes da #14."""
    workout = Workout(
        owner_id=owner.id,
        client_id=uuid4(),
        name="Treino antigo",
        start_time=datetime(2026, 11, 20, 10, 0, tzinfo=UTC),
        end_time=datetime(2026, 11, 20, 11, 0, tzinfo=UTC),
        deleted_at=datetime(2026, 11, 21, tzinfo=UTC) if deleted else None,
    )
    db.add(workout)
    db.flush()
    entry = WorkoutExercise(workout_id=workout.id, exercise_id=exercise.id, position=0)
    db.add(entry)
    db.flush()
    db.add(
        WorkoutSet(workout_exercise_id=entry.id, position=0, weight_kg=Decimal(weight), reps=reps)
    )
    db.flush()
    return workout


def summary(records: list[dict]) -> list[tuple]:
    return [(r["kind"], r["reps"], r["value_kg"], r["previous_kg"]) for r in records]


def test_first_workout_records_every_mark_and_ignores_warmup(auth_client, db, user):
    bench = make_exercise(db)
    sets = [
        {"set_type": "warmup", "weight_kg": "120", "reps": 10},
        {"weight_kg": "80", "reps": 8},
        {"weight_kg": "85", "reps": 5},
    ]

    response = auth_client.post(URL, json=payload(bench.id, sets))

    assert response.status_code == 201, response.text
    body = response.json()
    # 80 × (1 + 8/30) = 101,333; 85 × (1 + 5/30) = 99,167
    assert summary(body["records"]) == [
        ("max_weight", None, "85.000", None),
        ("estimated_1rm", None, "101.333", None),
        ("weight_for_reps", 5, "85.000", None),
        ("weight_for_reps", 8, "80.000", None),
    ]
    assert {r["exercise_id"] for r in body["records"]} == {bench.id}
    rows = db.scalars(select(PersonalRecord).where(PersonalRecord.workout_id == body["id"])).all()
    assert len(rows) == 4
    assert {(row.owner_id, row.exercise_id) for row in rows} == {(user.id, bench.id)}
    assert {row.achieved_at for row in rows} == {datetime(2026, 12, 1, 11, 45, tzinfo=UTC)}


def test_next_workout_only_records_what_beats_the_previous_mark(auth_client, db):
    bench = make_exercise(db)
    first = [{"weight_kg": "80", "reps": 8}, {"weight_kg": "85", "reps": 5}]
    assert auth_client.post(URL, json=payload(bench.id, first)).status_code == 201

    # 85 × 5 empata (não conta); 82,5 × 8 bate a carga para 8 reps e o 1RM.
    second = [{"weight_kg": "85", "reps": 5}, {"weight_kg": "82.5", "reps": 8}]
    body = auth_client.post(URL, json=payload(bench.id, second)).json()

    assert summary(body["records"]) == [
        ("estimated_1rm", None, "104.500", "101.333"),
        ("weight_for_reps", 8, "82.500", "80.000"),
    ]


def test_workout_without_new_marks_has_no_records(auth_client, db):
    bench = make_exercise(db)
    sets = [{"weight_kg": "80", "reps": 8}]
    assert auth_client.post(URL, json=payload(bench.id, sets)).status_code == 201

    body = auth_client.post(URL, json=payload(bench.id, sets)).json()

    assert body["records"] == []
    assert db.scalar(select(func.count()).select_from(PersonalRecord)) == 3


def test_workout_saved_before_records_existed_counts_as_previous_mark(auth_client, db, user):
    """Treinos gravados antes da #14 não têm linhas em personal_record: valem as séries."""
    bench = make_exercise(db)
    old_workout(db, user, bench, "100", 5)

    lighter = auth_client.post(URL, json=payload(bench.id, [{"weight_kg": "90", "reps": 5}]))
    heavier = auth_client.post(URL, json=payload(bench.id, [{"weight_kg": "105", "reps": 5}]))

    assert lighter.json()["records"] == []
    # 100 × (1 + 5/30) = 116,667
    assert summary(heavier.json()["records"]) == [
        ("max_weight", None, "105.000", "100.000"),
        ("estimated_1rm", None, "122.500", "116.667"),
        ("weight_for_reps", 5, "105.000", "100.000"),
    ]


def test_deleted_workout_does_not_count_as_previous_mark(auth_client, db, user):
    bench = make_exercise(db)
    old_workout(db, user, bench, "100", 1, deleted=True)

    body = auth_client.post(URL, json=payload(bench.id, [{"weight_kg": "90", "reps": 1}])).json()

    assert summary(body["records"])[0] == ("max_weight", None, "90.000", None)


def test_another_users_marks_do_not_count(auth_client, db):
    bench = make_exercise(db)
    old_workout(db, make_user(db), bench, "200", 1)

    body = auth_client.post(URL, json=payload(bench.id, [{"weight_kg": "90", "reps": 1}])).json()

    assert summary(body["records"])[0] == ("max_weight", None, "90.000", None)


def test_resend_returns_the_saved_workout_without_duplicating(auth_client, db, user):
    """A fila do app reenvia quando não recebeu a resposta: devolve o que já foi salvo."""
    bench = make_exercise(db)
    data = payload(bench.id, [{"weight_kg": "80", "reps": 8}])
    first = auth_client.post(URL, json=data)
    assert first.status_code == 201

    again = auth_client.post(URL, json=data | {"name": "Outro nome"})

    assert again.status_code == 200, again.text
    assert again.json() == first.json()
    assert db.scalars(select(Workout.name).where(Workout.owner_id == user.id)).all() == ["Treino A"]
    assert db.scalar(select(func.count()).select_from(PersonalRecord)) == 3


def test_simultaneous_resend_returns_the_saved_workout(auth_client, db, user, monkeypatch):
    """Dois envios chegam juntos: a checagem não vê o outro, e o banco barra a duplicata."""
    bench = make_exercise(db)
    data = payload(bench.id, [{"weight_kg": "80", "reps": 8}])
    first = auth_client.post(URL, json=data).json()
    real_lookup = workouts_router._saved_workout
    lookups = []

    def misses_the_first_lookup(*args):
        lookups.append(args)
        return None if len(lookups) == 1 else real_lookup(*args)

    monkeypatch.setattr(workouts_router, "_saved_workout", misses_the_first_lookup)

    response = auth_client.post(URL, json=data)

    assert response.status_code == 200, response.text
    assert response.json() == first
    assert db.scalar(select(func.count()).select_from(Workout)) == 1


def test_new_workout_is_saved_with_few_round_trips(auth_client, db):
    """Cada ida ao banco custa uns 2 ms na carga (#170): o envio de um treino fazia 16."""
    bench = make_exercise(db)
    connection = db.connection()
    statements: list[str] = []

    def record_sql(conn, cursor, statement, parameters, context, executemany):
        statements.append(statement)

    event.listen(connection, "before_cursor_execute", record_sql)
    try:
        response = auth_client.post(URL, json=payload(bench.id, [{"weight_kg": "80", "reps": 8}]))
    finally:
        event.remove(connection, "before_cursor_execute", record_sql)

    assert response.status_code == 201, response.text
    # O commit do teste solta o savepoint da fixture; o treino não pode abrir outro.
    assert not [s for s in statements if s.startswith("SAVEPOINT")]
    queries = [s for s in statements if "SAVEPOINT" not in s]
    assert len(queries) == 12, "\n\n".join(queries)
