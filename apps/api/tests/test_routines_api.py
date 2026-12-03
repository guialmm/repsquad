import pytest
from sqlalchemy import event, select

from app.models import RoutineExercise, RoutineSet
from app.routines.schemas import valid_supersets
from app.security import create_access_token
from tests.factories import make_exercise, make_user

URL = "/routines"


def create(client, **data):
    response = client.post(URL, json={"name": "Treino A"} | data)
    assert response.status_code == 201, response.text
    return response.json()


@pytest.mark.parametrize(
    ("groups", "valid"),
    [([], True), ([1, 1, None, 2, 2], True), ([1], False), ([1, None, 1], False)],
)
def test_superset_requires_a_contiguous_group(groups, valid):
    assert valid_supersets(groups) is valid


def test_routine_lifecycle(auth_client, db, user):
    folder_id = auth_client.post("/routine-folders", json={"name": "Ficha"}).json()["id"]
    public = make_exercise(db)
    custom = make_exercise(db, source_id=None, owner_id=user.id)
    entries = [
        {
            "exercise_id": public.id,
            "superset_id": 1,
            "rest_seconds": 90,
            "sets": [{"set_type": "warmup", "weight_kg": "20.5", "reps": 8}],
        },
        {"exercise_id": custom.id, "superset_id": 1},
    ]
    first = create(auth_client, folder_id=folder_id, exercises=entries)
    second = create(auth_client, folder_id=folder_id)
    detail = f"{URL}/{first['id']}"
    assert auth_client.get(detail).json() == first
    assert [entry["superset_id"] for entry in first["exercises"]] == [1, 1]
    assert first["exercises"][0]["sets"][0]["reps"] == 8
    order = auth_client.put(
        f"{URL}/order", json={"folder_id": folder_id, "ids": [second["id"], first["id"]]}
    )
    assert order.status_code == 200
    assert [(row["id"], row["position"]) for row in order.json()] == [
        (second["id"], 0),
        (first["id"], 1),
    ]
    updated = auth_client.put(
        detail,
        json={"name": "Novo", "exercises": [{"exercise_id": custom.id, "sets": [{"reps": 10}]}]},
    )
    assert updated.status_code == 200
    assert updated.json()["folder_id"] is None
    assert updated.json()["position"] == 0
    assert updated.json()["exercises"][0]["sets"][0]["reps"] == 10
    assert auth_client.get(URL, params={"folder_id": folder_id}).json() == order.json()[:1]
    assert auth_client.delete(detail).status_code == 204
    assert auth_client.get(detail).status_code == 404
    assert auth_client.get(URL).json() == []
    rows = list(
        db.scalars(select(RoutineExercise).where(RoutineExercise.routine_id == first["id"]))
    )
    sets = list(
        db.scalars(
            select(RoutineSet).where(RoutineSet.routine_exercise_id.in_([row.id for row in rows]))
        )
    )
    assert len(rows) == 3 and all(row.deleted_at for row in rows)
    assert len(sets) == 2 and all(item.deleted_at for item in sets)


def test_routine_isolation_and_invalid_payloads(auth_client, client, db):
    routine = create(auth_client)
    own_folder = auth_client.post("/routine-folders", json={"name": "Ficha"}).json()["id"]
    other = make_user(db)
    headers = {"Authorization": f"Bearer {create_access_token(other.id)}"}
    detail = f"{URL}/{routine['id']}"
    for method, path, body in [
        ("GET", URL, {}),
        ("POST", URL, {"name": "Treino"}),
        ("PUT", f"{URL}/order", {"ids": [routine["id"]]}),
        ("GET", detail, {}),
        ("PUT", detail, {"name": "Treino"}),
        ("DELETE", detail, {}),
    ]:
        assert client.request(method, path, json=body).status_code == 401
        if path != URL:
            assert client.request(method, path, json=body, headers=headers).status_code == 404
    assert client.get(URL, headers=headers).json() == []
    assert client.get(URL, params={"folder_id": own_folder}, headers=headers).status_code == 404
    assert (
        client.post(
            URL, json={"name": "Treino", "folder_id": own_folder}, headers=headers
        ).status_code
        == 404
    )
    foreign = make_exercise(db, source_id=None, owner_id=other.id)
    body = {"name": "Treino", "exercises": [{"exercise_id": foreign.id}]}
    assert auth_client.post(URL, json=body).status_code == 404
    assert auth_client.put(detail, json=body).status_code == 404
    body["exercises"][0]["superset_id"] = 1
    assert auth_client.post(URL, json=body).status_code == 422


def test_routine_detail_reads_all_levels_in_one_query(auth_client, db):
    exercise = make_exercise(db)
    routine = create(
        auth_client,
        exercises=[{"exercise_id": exercise.id, "sets": [{"reps": 8}, {"reps": 10}]}],
    )
    connection = db.connection()
    routine_queries: list[str] = []

    def record_sql(conn, cursor, statement, parameters, context, executemany):
        if "FROM routine" in statement:
            routine_queries.append(statement)

    event.listen(connection, "before_cursor_execute", record_sql)
    try:
        response = auth_client.get(f"{URL}/{routine['id']}")
    finally:
        event.remove(connection, "before_cursor_execute", record_sql)

    assert response.status_code == 200
    assert response.json() == routine
    assert len(routine_queries) == 1


def test_not_found_messages_keep_their_accents(auth_client):
    """As mensagens saíam como "Rotina n?o encontrada." (acento perdido no arquivo)."""
    expected = {
        "/routines/999999": "Rotina não encontrada.",
        "/routine-folders/999999": "Pasta não encontrada.",
        "/routines?folder_id=999999": "Pasta não encontrada.",
    }
    for url, message in expected.items():
        assert auth_client.get(url).json() == {"detail": message}
    order = auth_client.put("/routines/order", json={"ids": [999999]})
    assert order.json() == {"detail": "Item não encontrado."}
    body = {"name": "Treino A", "exercises": [{"exercise_id": 999999}]}
    created = auth_client.post("/routines", json=body)
    assert created.json() == {"detail": "Exercício não encontrado."}
