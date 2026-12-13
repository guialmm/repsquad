import pytest
from fastapi.testclient import TestClient

from app.main import app
from app.security import create_access_token
from tests.factories import make_exercise, make_user


def _as(user) -> TestClient:
    return TestClient(app, headers={"Authorization": f"Bearer {create_access_token(user.id)}"})


@pytest.fixture
def routine(auth_client, db, user):
    public = make_exercise(db)
    custom = make_exercise(db, source_id=None, owner_id=user.id)
    response = auth_client.post(
        "/routines",
        json={
            "name": "Peito e tríceps",
            "exercises": [
                {
                    "exercise_id": public.id,
                    "rest_seconds": 90,
                    "sets": [{"weight_kg": "40", "reps": 10}, {"weight_kg": "45", "reps": 8}],
                },
                {"exercise_id": custom.id, "sets": [{"reps": 12}]},
            ],
        },
    )
    assert response.status_code == 201
    return response.json() | {"public_id": public.id, "custom_id": custom.id}


def test_owner_creates_a_code_and_gets_the_same_one_again(auth_client, routine):
    first = auth_client.post(f"/routines/{routine['id']}/share")
    assert first.status_code == 201
    code = first.json()["code"]
    assert len(code) == 8

    again = auth_client.post(f"/routines/{routine['id']}/share")
    assert again.status_code == 200
    assert again.json() == {"code": code}


def test_owner_stops_sharing_and_gets_a_new_code_later(auth_client, db, routine):
    old = auth_client.post(f"/routines/{routine['id']}/share").json()["code"]
    assert auth_client.delete(f"/routines/{routine['id']}/share").status_code == 204

    assert auth_client.get(f"/routine-shares/{old}").status_code == 404
    assert auth_client.delete(f"/routines/{routine['id']}/share").status_code == 404
    new = auth_client.post(f"/routines/{routine['id']}/share")
    assert new.status_code == 201
    assert new.json()["code"] != old


def test_only_the_owner_can_share_and_unshare(auth_client, client, db, routine):
    stranger = _as(make_user(db))
    assert stranger.post(f"/routines/{routine['id']}/share").status_code == 404
    assert stranger.delete(f"/routines/{routine['id']}/share").status_code == 404
    assert auth_client.post("/routines/999999/share").status_code == 404
    assert client.post(f"/routines/{routine['id']}/share").status_code == 401
    assert client.delete(f"/routines/{routine['id']}/share").status_code == 401


def test_anyone_logged_in_can_preview_and_unavailable_exercises_are_flagged(
    auth_client, client, db, routine
):
    code = auth_client.post(f"/routines/{routine['id']}/share").json()["code"]
    friend = _as(make_user(db))

    preview = friend.get(f"/routine-shares/{code}")
    assert preview.status_code == 200
    body = preview.json()
    assert body["name"] == "Peito e tríceps"
    assert [(item["sets"], item["available"]) for item in body["exercises"]] == [
        (2, True),
        (1, False),
    ]
    assert client.get(f"/routine-shares/{code}").status_code == 401


@pytest.mark.parametrize("code", ["ZZZZZZZZ", "abc", "AAAAAAAA1"])
def test_unknown_or_malformed_code(auth_client, code):
    assert auth_client.get(f"/routine-shares/{code}").status_code in (404, 422)
    assert auth_client.post(f"/routine-shares/{code}/import").status_code in (404, 422)


def test_import_copies_the_routine_to_the_other_account(auth_client, client, db, routine):
    code = auth_client.post(f"/routines/{routine['id']}/share").json()["code"]
    friend_user = make_user(db)
    friend = _as(friend_user)

    response = friend.post(f"/routine-shares/{code}/import")
    assert response.status_code == 201
    copy = response.json()
    assert copy["id"] != routine["id"]
    assert copy["name"] == "Peito e tríceps"
    assert copy["folder_id"] is None
    # O exercício personalizado do dono não existe para o amigo: fica de fora.
    assert [entry["exercise_id"] for entry in copy["exercises"]] == [routine["public_id"]]
    assert copy["exercises"][0]["rest_seconds"] == 90
    assert [(s["weight_kg"], s["reps"]) for s in copy["exercises"][0]["sets"]] == [
        ("40.000", 10),
        ("45.000", 8),
    ]
    assert friend.get(f"/routines/{copy['id']}").json() == copy
    # A original continua do dono, com os dois exercícios.
    assert len(auth_client.get(f"/routines/{routine['id']}").json()["exercises"]) == 2
    assert client.post(f"/routine-shares/{code}/import").status_code == 401


def test_deleted_routine_code_stops_working(auth_client, db, routine):
    code = auth_client.post(f"/routines/{routine['id']}/share").json()["code"]
    assert auth_client.delete(f"/routines/{routine['id']}").status_code == 204

    assert auth_client.get(f"/routine-shares/{code}").status_code == 404
    assert _as(make_user(db)).post(f"/routine-shares/{code}/import").status_code == 404


def test_superset_is_dropped_when_its_partner_is_unavailable(auth_client, db, user):
    a = make_exercise(db)
    mine = make_exercise(db, source_id=None, owner_id=user.id)
    routine = auth_client.post(
        "/routines",
        json={
            "name": "Superset",
            "exercises": [
                {"exercise_id": a.id, "superset_id": 1},
                {"exercise_id": mine.id, "superset_id": 1},
            ],
        },
    ).json()
    code = auth_client.post(f"/routines/{routine['id']}/share").json()["code"]

    copy = _as(make_user(db)).post(f"/routine-shares/{code}/import").json()
    assert [entry["superset_id"] for entry in copy["exercises"]] == [None]


def test_openapi_anuncia_200_e_201_ao_gerar_codigo(client):
    spec = client.get("/openapi.json").json()
    codes = spec["paths"]["/routines/{routine_id}/share"]["post"]["responses"]
    assert {"200", "201"} <= set(codes)
    assert (
        codes["200"]["content"]["application/json"]["schema"]
        == codes["201"]["content"]["application/json"]["schema"]
    )
