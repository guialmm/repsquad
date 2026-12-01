"""Rotinas prontas: GET /routine-templates lista e POST /routine-templates/{id}/use copia."""

import pytest
from sqlalchemy import func, select

from app.models import RoutineFolder
from app.routines.templates import all_templates
from app.security import create_access_token
from tests.factories import make_exercise, make_user

URL = "/routine-templates"
ABC = next(t for t in all_templates() if t.id == "abc-iniciante")


@pytest.fixture
def library(db):
    """Os exercícios que as rotinas prontas usam, como o seed deixaria no banco."""
    ids = sorted({e.source_id for t in all_templates() for r in t.routines for e in r.exercises})
    return {sid: make_exercise(db, source_id=sid, name_pt=f"Nome de {sid}") for sid in ids}


def _folders(db, owner_id: int) -> int:
    return db.scalar(
        select(func.count()).select_from(RoutineFolder).where(RoutineFolder.owner_id == owner_id)
    )


def test_list_shows_the_four_templates_with_exercise_names(auth_client, library):
    response = auth_client.get(URL)

    assert response.status_code == 200, response.text
    body = response.json()
    assert [t["id"] for t in body] == [
        "abc-iniciante",
        "upper-lower",
        "full-body-3x",
        "push-pull-legs",
    ]
    first = body[0]["routines"][0]["exercises"][0]
    source_id = ABC.routines[0].exercises[0].source_id
    assert first == {
        "source_id": source_id,
        "exercise_id": library[source_id].id,
        "name": f"Nome de {source_id}",
        "sets": 3,
        "reps": 10,
        "rest_seconds": 90,
    }


def test_list_without_the_library_shows_the_source_id(auth_client):
    exercise = auth_client.get(URL).json()[0]["routines"][0]["exercises"][0]
    assert exercise["exercise_id"] is None
    assert exercise["name"] == exercise["source_id"]


def test_use_copies_the_template_to_the_user(auth_client, db, user, library):
    response = auth_client.post(f"{URL}/abc-iniciante/use")

    assert response.status_code == 201, response.text
    body = response.json()
    assert body["folder"]["name"] == "ABC iniciante"
    assert [r["name"] for r in body["routines"]] == [r.name for r in ABC.routines]

    # O que ficou gravado: a pasta com as rotinas, em ordem, com séries, reps e descanso.
    saved = auth_client.get("/routines", params={"folder_id": body["folder"]["id"]}).json()
    assert [(r["id"], r["position"]) for r in saved] == [
        (r["id"], position) for position, r in enumerate(body["routines"])
    ]
    routine_a = auth_client.get(f"/routines/{saved[0]['id']}").json()
    expected = ABC.routines[0].exercises
    assert [e["exercise_id"] for e in routine_a["exercises"]] == [
        library[e.source_id].id for e in expected
    ]
    first = routine_a["exercises"][0]
    assert first["rest_seconds"] == expected[0].rest_seconds
    assert [s["reps"] for s in first["sets"]] == [expected[0].reps] * expected[0].sets


def test_using_twice_creates_two_folders(auth_client, db, user, library):
    auth_client.post(f"{URL}/upper-lower/use")
    second = auth_client.post(f"{URL}/upper-lower/use")

    assert second.status_code == 201
    assert second.json()["folder"]["position"] == 1
    assert _folders(db, user.id) == 2


def test_copy_belongs_only_to_who_used_it(auth_client, client, db, library):
    folder_id = auth_client.post(f"{URL}/full-body-3x/use").json()["folder"]["id"]
    other = make_user(db)
    headers = {"Authorization": f"Bearer {create_access_token(other.id)}"}

    assert client.get(f"/routine-folders/{folder_id}", headers=headers).status_code == 404
    assert client.get("/routine-folders", headers=headers).json() == []


def test_unknown_template_is_404(auth_client, library):
    response = auth_client.post(f"{URL}/nao-existe/use")
    assert response.status_code == 404
    assert response.json() == {"detail": "Rotina pronta não encontrada."}


@pytest.mark.parametrize("template_id", ["Com Espaco", "a" * 101, "abc_iniciante"])
def test_malformed_template_id_is_422(auth_client, template_id):
    assert auth_client.post(f"{URL}/{template_id}/use").status_code == 422


def test_without_the_library_use_is_503_and_saves_nothing(auth_client, db, user):
    response = auth_client.post(f"{URL}/abc-iniciante/use")

    assert response.status_code == 503
    assert "biblioteca" in response.json()["detail"]
    assert _folders(db, user.id) == 0


@pytest.mark.parametrize(("method", "path"), [("get", URL), ("post", f"{URL}/abc-iniciante/use")])
def test_login_is_required(client, method, path):
    assert getattr(client, method)(path).status_code == 401
