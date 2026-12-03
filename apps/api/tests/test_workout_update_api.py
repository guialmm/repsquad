"""Editar treino do histórico (#67): só o que vier muda, e os recordes são recalculados."""

from datetime import UTC, datetime
from uuid import uuid4

import pytest
from sqlalchemy import select

from app.models import PersonalRecord, Workout, WorkoutExercise, WorkoutSet
from tests.factories import make_exercise, make_user
from tests.test_workout_delete_api import finish, marks


def sets_of(exercise_id: int, *weights: str, reps: int = 5) -> list[dict]:
    return [{"exercise_id": exercise_id, "sets": [{"weight_kg": w, "reps": reps} for w in weights]}]


def test_editing_a_set_recalculates_the_records_of_this_and_the_next_workouts(auth_client, db):
    bench = make_exercise(db)
    first = finish(auth_client, bench.id, "100", 20)
    second = finish(auth_client, bench.id, "105", 21)

    response = auth_client.patch(f"/workouts/{first}", json={"exercises": sets_of(bench.id, "110")})

    assert response.status_code == 200, response.text
    assert response.json()["exercises"][0]["sets"][0]["weight_kg"] == "110.000"
    assert [(r["kind"], r["value_kg"], r["previous_kg"]) for r in response.json()["records"]] == [
        ("max_weight", "110.000", None),
        ("estimated_1rm", "128.333", None),
        ("weight_for_reps", "110.000", None),
    ]
    # Os 105 kg do treino seguinte já não superam os 110 kg corrigidos.
    assert marks(auth_client, second) == []


def test_editing_only_the_name_keeps_everything_else(auth_client, db):
    bench = make_exercise(db)
    workout = finish(auth_client, bench.id, "100", 20)
    before = auth_client.get(f"/workouts/{workout}").json()

    response = auth_client.patch(f"/workouts/{workout}", json={"name": "Peito pesado"})

    assert response.status_code == 200, response.text
    after = auth_client.get(f"/workouts/{workout}").json()
    assert after == before | {"name": "Peito pesado"}


def test_replaced_exercises_and_sets_are_kept_as_deleted_rows(auth_client, db):
    bench, squat = make_exercise(db), make_exercise(db)
    workout = finish(auth_client, bench.id, "100", 20)
    old_entries = select(WorkoutExercise).where(WorkoutExercise.workout_id == workout)
    old_ids = [entry.id for entry in db.scalars(old_entries)]

    response = auth_client.patch(
        f"/workouts/{workout}", json={"exercises": sets_of(squat.id, "120", "125")}
    )

    assert response.status_code == 200, response.text
    detail = auth_client.get(f"/workouts/{workout}").json()
    assert [entry["exercise_id"] for entry in detail["exercises"]] == [squat.id]
    assert [s["weight_kg"] for s in detail["exercises"][0]["sets"]] == ["120.000", "125.000"]
    assert {r["exercise_id"] for r in detail["records"]} == {squat.id}
    # Exclusão lógica: o exercício e a série antigos continuam no banco, com deleted_at.
    assert all(db.get(WorkoutExercise, entry_id).deleted_at for entry_id in old_ids)
    old_sets = select(WorkoutSet).where(WorkoutSet.workout_exercise_id.in_(old_ids))
    assert all(item.deleted_at for item in db.scalars(old_sets))


def test_moving_a_workout_earlier_changes_which_one_was_the_first_mark(auth_client, db):
    bench = make_exercise(db)
    first = finish(auth_client, bench.id, "100", 20)
    second = finish(auth_client, bench.id, "105", 21)

    response = auth_client.patch(
        f"/workouts/{second}",
        json={"start_time": "2026-11-19T07:30:00-03:00", "end_time": "2026-11-19T08:30:00-03:00"},
    )

    assert response.status_code == 200, response.text
    assert [r["previous_kg"] for r in response.json()["records"]] == [None, None, None]
    # Agora o de 100 kg vem depois do de 105 kg e não bate nenhuma marca.
    assert marks(auth_client, first) == []


@pytest.mark.parametrize(
    "changes",
    [
        {"name": None},
        {"name": ""},
        {"exercises": None},
        {"client_id": str(uuid4())},
        {"routine_id": 1},
        {"end_time": "2026-11-20T06:00:00-03:00"},
        {"start_time": "2026-11-20T09:00:00-03:00"},
        {"start_time": "2026-11-20T07:30:00"},
        {"exercises": [{"exercise_id": 1, "superset_id": 1, "sets": []}]},
    ],
    ids=[
        "nome-nulo",
        "nome-vazio",
        "exercicios-nulos",
        "client-id",
        "rotina",
        "termina-antes-de-comecar",
        "comeca-depois-de-terminar",
        "horario-sem-fuso",
        "superset-de-um-exercicio",
    ],
)
def test_invalid_changes_return_422_and_change_nothing(auth_client, db, changes):
    bench = make_exercise(db)
    workout = finish(auth_client, bench.id, "100", 20)
    before = auth_client.get(f"/workouts/{workout}").json()

    response = auth_client.patch(f"/workouts/{workout}", json=changes)

    assert response.status_code == 422, response.text
    assert auth_client.get(f"/workouts/{workout}").json() == before


def test_cannot_use_an_exercise_the_account_cannot_see(auth_client, db):
    bench = make_exercise(db)
    workout = finish(auth_client, bench.id, "100", 20)
    private = make_exercise(db, source_id=None, owner_id=make_user(db).id)

    for exercise_id in (private.id, 999999):
        response = auth_client.patch(
            f"/workouts/{workout}", json={"exercises": sets_of(exercise_id, "50")}
        )
        assert response.status_code == 404, response.text
    assert auth_client.get(f"/workouts/{workout}").json()["exercises"][0]["exercise_id"] == bench.id


def test_cannot_edit_another_users_a_deleted_or_a_missing_workout(auth_client, client, db):
    bench = make_exercise(db)
    mine = finish(auth_client, bench.id, "80", 20)
    deleted = finish(auth_client, bench.id, "90", 21)
    assert auth_client.delete(f"/workouts/{deleted}").status_code == 204
    theirs = Workout(
        owner_id=make_user(db).id,
        client_id=uuid4(),
        name="Treino de outra pessoa",
        start_time=datetime(2026, 11, 20, 10, tzinfo=UTC),
        end_time=datetime(2026, 11, 20, 11, tzinfo=UTC),
    )
    db.add(theirs)
    db.flush()

    for workout_id in (theirs.id, deleted, 999999):
        assert auth_client.patch(f"/workouts/{workout_id}", json={"name": "X"}).status_code == 404
    assert db.get(Workout, theirs.id).name == "Treino de outra pessoa"
    assert auth_client.patch("/workouts/0", json={"name": "X"}).status_code == 422
    assert client.patch(f"/workouts/{mine}", json={"name": "X"}).status_code == 401


def test_sending_the_same_patch_again_keeps_the_rows_and_the_records(auth_client, db):
    """A resposta do primeiro PATCH pode se perder e o app reenviar o mesmo corpo: nada é
    recriado, nem as séries nem os recordes."""
    bench = make_exercise(db)
    workout = finish(auth_client, bench.id, "100", 20)
    changes = {
        "exercises": sets_of(bench.id, "110"),
        "start_time": "2026-11-20T07:00:00-03:00",
        "end_time": "2026-11-20T08:30:00-03:00",
    }
    first = auth_client.patch(f"/workouts/{workout}", json=changes)
    assert first.status_code == 200, first.text

    def rows():
        entries = select(WorkoutExercise.id, WorkoutExercise.deleted_at).where(
            WorkoutExercise.workout_id == workout
        )
        records = select(PersonalRecord.id, PersonalRecord.deleted_at).where(
            PersonalRecord.workout_id == workout
        )
        sets = (
            select(WorkoutSet.id, WorkoutSet.deleted_at)
            .join(WorkoutExercise)
            .where(WorkoutExercise.workout_id == workout)
        )
        return [set(db.execute(query).all()) for query in (entries, sets, records)]

    before = rows()
    # Mesmo instante escrito em UTC e a carga com casas decimais: continua sendo o mesmo treino.
    again = auth_client.patch(
        f"/workouts/{workout}",
        json=changes
        | {"start_time": "2026-11-20T10:00:00Z", "exercises": sets_of(bench.id, "110.000")},
    )

    assert again.status_code == 200, again.text
    assert again.json() == first.json()
    assert rows() == before


@pytest.mark.parametrize(
    "changes",
    [
        {"end_time": "2099-01-01T08:30:00-03:00"},
        {"start_time": "2099-01-01T07:30:00-03:00", "end_time": "2099-01-01T08:30:00-03:00"},
    ],
    ids=["fim-no-futuro", "treino-todo-no-futuro"],
)
def test_cannot_move_a_finished_workout_to_the_future(auth_client, db, changes):
    """O histórico só mostra treino que já terminou: um fim no futuro esconderia o treino,
    e a pessoa perderia o caminho para desfazer a edição pelo app."""
    bench = make_exercise(db)
    workout = finish(auth_client, bench.id, "100", 20)
    before = auth_client.get(f"/workouts/{workout}").json()

    response = auth_client.patch(f"/workouts/{workout}", json=changes)

    assert response.status_code == 422, response.text
    assert response.json()["detail"][0]["loc"] == ["body", "end_time"]
    after = auth_client.get(f"/workouts/{workout}")
    assert after.status_code == 200
    assert after.json() == before
    assert workout in [item["id"] for item in auth_client.get("/workouts").json()["items"]]
