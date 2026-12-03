"""Dois treinos diferentes da mesma conta finalizados ao mesmo tempo, em transações reais.

Os outros testes rodam numa transação só, que nunca disputa trava com ninguém. Aqui cada
envio tem a sua sessão e o seu commit, como em produção, e os dados são apagados no final.
"""

import threading
from collections.abc import Iterator
from concurrent.futures import ThreadPoolExecutor
from uuid import uuid4

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import Engine, delete, select
from sqlalchemy.orm import Session

from app.db import get_session
from app.main import app
from app.models import Exercise, PersonalRecord, User, Workout, WorkoutExercise, WorkoutSet
from app.security import create_access_token
from app.workouts import router as workouts_router
from tests.factories import make_exercise, make_user


@pytest.fixture
def committed(pg_engine: Engine) -> Iterator[tuple[int, int]]:
    """Uma conta e um exercício gravados de verdade (commit), apagados no final."""
    with Session(pg_engine) as session:
        user, exercise = make_user(session), make_exercise(session)
        session.commit()
        ids = user.id, exercise.id
    try:
        yield ids
    finally:
        with Session(pg_engine) as session, session.begin():
            workouts = select(Workout.id).where(Workout.owner_id == ids[0])
            entries = select(WorkoutExercise.id).where(WorkoutExercise.workout_id.in_(workouts))
            session.execute(delete(PersonalRecord).where(PersonalRecord.owner_id == ids[0]))
            session.execute(delete(WorkoutSet).where(WorkoutSet.workout_exercise_id.in_(entries)))
            session.execute(delete(WorkoutExercise).where(WorkoutExercise.id.in_(entries)))
            session.execute(delete(Workout).where(Workout.owner_id == ids[0]))
            session.execute(delete(Exercise).where(Exercise.id == ids[1]))
            session.execute(delete(User).where(User.id == ids[0]))


def test_two_workouts_finished_together_are_both_saved_one_after_the_other(
    pg_engine, committed, monkeypatch
):
    user_id, exercise_id = committed

    def own_session() -> Iterator[Session]:
        with Session(pg_engine, expire_on_commit=False) as session:
            yield session

    # Os dois envios esperam um pelo outro logo antes de comparar os recordes. Se a conta
    # só fosse travada aqui, os dois já teriam gravado o treino (e segurado a FK da conta),
    # e o Postgres abortaria um deles por deadlock. Com a trava antes de gravar, o segundo
    # fica parado nela, a espera do primeiro estoura o tempo e ele segue sozinho.
    both_saved = threading.Barrier(2, timeout=2)
    real_save_records = workouts_router._save_records

    def save_records_together(*args):
        try:
            both_saved.wait()
        except threading.BrokenBarrierError:
            pass
        return real_save_records(*args)

    monkeypatch.setattr(workouts_router, "_save_records", save_records_together)
    app.dependency_overrides[get_session] = own_session
    headers = {"Authorization": f"Bearer {create_access_token(user_id)}"}

    def finish(weight: str) -> tuple[int, list]:
        data = {
            "client_id": str(uuid4()),
            "name": f"Treino {weight}",
            "start_time": "2026-12-01T07:30:00-03:00",
            "end_time": "2026-12-01T08:45:00-03:00",
            "exercises": [{"exercise_id": exercise_id, "sets": [{"weight_kg": weight, "reps": 5}]}],
        }
        with TestClient(app, headers=headers) as http:
            response = http.post("/workouts", json=data)
        return response.status_code, response.json().get("records", [])

    try:
        with ThreadPoolExecutor(max_workers=2) as pool:
            results = list(pool.map(finish, ["100", "105"]))
    finally:
        app.dependency_overrides.pop(get_session, None)

    assert [status for status, _ in results] == [201, 201]
    with Session(pg_engine) as session:
        saved = session.scalars(select(Workout.name).where(Workout.owner_id == user_id)).all()
        records = session.execute(
            select(PersonalRecord.kind, PersonalRecord.reps, PersonalRecord.previous_kg).where(
                PersonalRecord.owner_id == user_id
            )
        ).all()
    assert sorted(saved) == ["Treino 100", "Treino 105"]
    # O segundo a comparar já enxerga as séries do primeiro: nenhuma marca é "a primeira"
    # duas vezes (sem a trava, os dois veriam o histórico vazio).
    firsts = [(kind, reps) for kind, reps, previous in records if previous is None]
    assert len(firsts) == len(set(firsts))
