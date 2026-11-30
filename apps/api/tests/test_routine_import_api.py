"""Importar ficha por texto: POST /routines/import (grava) e /routines/import/preview (só lê)."""

import pytest
from sqlalchemy import func, select

from app.models import RoutineFolder
from app.security import create_access_token
from tests.factories import make_exercise, make_user

URL = "/routines/import"
PREVIEW = "/routines/import/preview"

SHEET = """
Treino A - Peito
Supino reto 4x8-10
Crucifixo 3x12
Exercício inventado 3x10

Treino B - Pernas
Agachamento 3x falha
"""


@pytest.fixture
def library(db):
    return {
        "supino": make_exercise(db, name_pt="Supino reto com barra", aliases=["supino reto"]),
        "crucifixo": make_exercise(
            db, name_pt="Crucifixo reto com halteres", aliases=["crucifixo"]
        ),
        "agachamento": make_exercise(db, name_pt="Agachamento livre", aliases=["agachamento"]),
    }


def _folders(db, owner_id: int) -> int:
    return db.scalar(
        select(func.count()).select_from(RoutineFolder).where(RoutineFolder.owner_id == owner_id)
    )


def test_import_creates_the_folder_and_the_routines(auth_client, db, user, library):
    response = auth_client.post(URL, json={"text": SHEET, "folder_name": "Ficha do Gui"})

    assert response.status_code == 201, response.text
    body = response.json()
    assert body["folder"]["name"] == "Ficha do Gui"
    assert [r["name"] for r in body["routines"]] == ["Treino A - Peito", "Treino B - Pernas"]
    assert body["unrecognized"] == [{"text": "Exercício inventado 3x10", "routine_index": 0}]

    supino = body["routines"][0]["exercises"][0]
    assert supino["exercise_id"] == library["supino"].id
    assert supino["name"] == "Supino reto com barra"
    assert supino["text"] == "Supino reto 4x8-10"

    # O que foi gravado: as rotinas ficam na pasta nova, na ordem da ficha.
    saved = auth_client.get("/routines", params={"folder_id": body["folder"]["id"]}).json()
    assert [(r["id"], r["position"]) for r in saved] == [
        (body["routines"][0]["id"], 0),
        (body["routines"][1]["id"], 1),
    ]
    routine_a = auth_client.get(f"/routines/{saved[0]['id']}").json()
    assert [e["exercise_id"] for e in routine_a["exercises"]] == [
        library["supino"].id,
        library["crucifixo"].id,
    ]
    # Faixa "8-10" grava o maior valor; o texto não reconhecido não é salvo.
    assert [s["reps"] for s in routine_a["exercises"][0]["sets"]] == [10, 10, 10, 10]
    routine_b = auth_client.get(f"/routines/{saved[1]['id']}").json()
    assert [(s["set_type"], s["reps"]) for s in routine_b["exercises"][0]["sets"]] == [
        ("failure", None)
    ] * 3


def test_default_folder_name(auth_client, library):
    response = auth_client.post(URL, json={"text": "Supino reto 4x10"})

    assert response.status_code == 201, response.text
    assert response.json()["folder"]["name"] == "Ficha importada"
    assert response.json()["routines"][0]["name"] == "Treino"


def test_new_folder_goes_after_the_existing_ones(auth_client, library):
    auth_client.post("/routine-folders", json={"name": "Antiga"})
    response = auth_client.post(URL, json={"text": "Supino reto 4x10"})
    assert response.json()["folder"]["position"] == 1


def test_preview_returns_the_same_result_without_saving(auth_client, db, user, library):
    response = auth_client.post(PREVIEW, json={"text": SHEET})

    assert response.status_code == 200, response.text
    body = response.json()
    assert body["folder"] is None
    assert [r["id"] for r in body["routines"]] == [None, None]
    assert [len(r["exercises"]) for r in body["routines"]] == [2, 1]
    assert body["unrecognized"] == [{"text": "Exercício inventado 3x10", "routine_index": 0}]
    assert _folders(db, user.id) == 0


def test_matches_original_name_and_own_custom_exercise(auth_client, db, user):
    public = make_exercise(db, name="Bench Press", name_pt="Supino reto com barra")
    custom = make_exercise(db, source_id=None, owner_id=user.id, name="Supino do Gui")

    body = auth_client.post(PREVIEW, json={"text": "Bench press 4x10\nSupino do Gui 3x8"}).json()

    assert body["unrecognized"] == []
    exercises = body["routines"][0]["exercises"]
    assert [(e["exercise_id"], e["name"]) for e in exercises] == [
        (public.id, "Supino reto com barra"),
        (custom.id, "Supino do Gui"),
    ]


def test_own_custom_exercise_wins_over_a_public_alias(auth_client, db, user):
    make_exercise(db, name_pt="Supino reto com barra", aliases=["supino"])
    custom = make_exercise(db, source_id=None, owner_id=user.id, name="Supino")

    body = auth_client.post(PREVIEW, json={"text": "Supino 4x10"}).json()
    assert body["routines"][0]["exercises"][0]["exercise_id"] == custom.id


def test_custom_exercise_of_another_user_is_not_recognized(client, db, library):
    owner = make_user(db)
    make_exercise(db, source_id=None, owner_id=owner.id, name="Supino secreto")
    other = make_user(db)
    headers = {"Authorization": f"Bearer {create_access_token(other.id)}"}

    response = client.post(
        URL, json={"text": "Supino reto 4x10\nSupino secreto 4x10"}, headers=headers
    )

    assert response.status_code == 201, response.text
    assert response.json()["unrecognized"] == [{"text": "Supino secreto 4x10", "routine_index": 0}]


def test_long_routine_name_is_cut_to_the_limit(auth_client, library):
    name = "Treino A - " + "x" * 200
    response = auth_client.post(URL, json={"text": f"{name}\nSupino reto 4x10"})

    assert response.status_code == 201, response.text
    assert response.json()["routines"][0]["name"] == name[:100]


def test_nothing_recognized_is_422_and_saves_nothing(auth_client, db, user, library):
    response = auth_client.post(URL, json={"text": "Treino A\nExercício inventado 3x10"})

    # Mesmo formato do 422 de validação (HTTPValidationError do OpenAPI): `detail` é lista.
    assert response.status_code == 422
    assert response.json() == {
        "detail": [
            {
                "loc": ["body", "text"],
                "msg": "Nenhum exercício reconhecido na ficha.",
                "type": "no_exercise_recognized",
            }
        ]
    }
    assert _folders(db, user.id) == 0


def test_openapi_documents_the_422_of_the_import(client):
    responses = client.get("/openapi.json").json()["paths"][URL]["post"]["responses"]
    schema = responses["422"]["content"]["application/json"]["schema"]
    assert schema == {"$ref": "#/components/schemas/HTTPValidationError"}


@pytest.mark.parametrize(
    "payload",
    [
        {},
        {"text": ""},
        {"text": "   \n  "},
        {"text": "x" * 20_001},
        {"text": "Supino\x00 4x10"},
        {"text": "Supino reto 4x10", "folder_name": ""},
        {"text": "Supino reto 4x10", "folder_name": "x" * 101},
    ],
)
@pytest.mark.parametrize("url", [URL, PREVIEW])
def test_invalid_input_is_422(auth_client, library, url, payload):
    assert auth_client.post(url, json=payload).status_code == 422


@pytest.mark.parametrize("url", [URL, PREVIEW])
def test_login_is_required(client, url):
    assert client.post(url, json={"text": "Supino reto 4x10"}).status_code == 401
