"""Integração: GET /exercises (busca, filtros e paginação)."""

from datetime import UTC, datetime

import pytest

from app.exercises.catalog import IMAGE_BASE_URL
from tests.factories import make_exercise


@pytest.fixture
def library(db):
    """Uma biblioteca pequena, com nomes em pt-BR, sinônimos, músculos e equipamentos."""
    return {
        "supino_inclinado": make_exercise(
            db,
            name="Barbell Incline Bench Press",
            name_pt="Supino inclinado com barra",
            aliases=["supino inclinado", "inclinado com barra"],
            primary_muscles=["chest"],
            secondary_muscles=["shoulders", "triceps"],
            equipment="barbell",
            images=["Barbell_Incline/0.jpg"],
        ),
        "supino_halter": make_exercise(
            db,
            name="Dumbbell Bench Press",
            name_pt="Supino reto com halteres",
            aliases=["supino com halter"],
            primary_muscles=["chest"],
            equipment="dumbbell",
        ),
        "scott": make_exercise(
            db,
            name="Preacher Curl",
            name_pt="Rosca Scott com barra W",
            aliases=["rosca scott", "scott"],
            primary_muscles=["biceps"],
            equipment="e-z curl bar",
        ),
        "agachamento": make_exercise(
            db,
            name="Barbell Squat",
            name_pt="Agachamento livre",
            aliases=["agachamento"],
            primary_muscles=["quadriceps"],
            secondary_muscles=["glutes", "hamstrings"],
            equipment="barbell",
        ),
        "panturrilha": make_exercise(
            db,
            name="Standing Calf Raises",
            name_pt="Elevação de panturrilha em pé",
            primary_muscles=["calves"],
            equipment="machine",
        ),
        "sem_traducao": make_exercise(
            db, name="Zottman Curl", primary_muscles=["biceps"], equipment="dumbbell"
        ),
    }


def names(response) -> list[str]:
    assert response.status_code == 200, response.text
    return [item["name"] for item in response.json()["items"]]


@pytest.mark.parametrize(
    ("q", "expected"),
    [
        ("supino inclinado", ["Supino inclinado com barra"]),
        ("SUPINO", ["Supino inclinado com barra", "Supino reto com halteres"]),
        ("rosca scott", ["Rosca Scott com barra W"]),  # nome e sinônimo
        ("scott", ["Rosca Scott com barra W"]),
        ("elevacao", ["Elevação de panturrilha em pé"]),  # sem acento
        ("  Agachamento  ", ["Agachamento livre"]),
        ("bench press", ["Supino inclinado com barra", "Supino reto com halteres"]),  # original
        ("supino com halter", ["Supino reto com halteres"]),  # só o sinônimo casa
    ],
)
def test_search_by_name_alias_and_without_accent(client, library, q, expected):
    assert names(client.get("/exercises", params={"q": q})) == expected


def test_search_without_results(client, library):
    body = client.get("/exercises", params={"q": "levantamento terra"}).json()
    assert body == {"items": [], "total": 0, "page": 1, "limit": 20}


def test_search_treats_percent_as_text(client, library):
    assert names(client.get("/exercises", params={"q": "%"})) == []


def test_item_shape_and_fallback_to_original_name(client, library):
    items = client.get("/exercises", params={"q": "curl"}).json()["items"]
    assert [i["name"] for i in items] == ["Rosca Scott com barra W", "Zottman Curl"]

    supino = client.get("/exercises", params={"q": "supino inclinado"}).json()["items"][0]
    assert supino == {
        "id": library["supino_inclinado"].id,
        "name": "Supino inclinado com barra",
        "equipment": "barbell",
        "primary_muscles": ["chest"],
        "secondary_muscles": ["shoulders", "triceps"],
        "image_url": f"{IMAGE_BASE_URL}Barbell_Incline/0.jpg",
        "is_custom": False,
    }


def test_filter_by_muscle_group(client, library):
    # "Pernas" no app vira a lista de códigos do grupo; vale músculo primário ou secundário.
    legs = ["quadriceps", "hamstrings", "glutes", "calves"]
    response = client.get("/exercises", params={"muscle": legs})
    assert names(response) == ["Agachamento livre", "Elevação de panturrilha em pé"]

    assert names(client.get("/exercises", params={"muscle": "triceps"})) == [
        "Supino inclinado com barra"
    ]


def test_filter_by_equipment(client, library):
    response = client.get("/exercises", params={"equipment": ["dumbbell", "machine"]})
    assert names(response) == [
        "Elevação de panturrilha em pé",
        "Supino reto com halteres",
        "Zottman Curl",
    ]


def test_filters_together_and_with_search(client, library):
    params = {"muscle": "chest", "equipment": "barbell"}
    assert names(client.get("/exercises", params=params)) == ["Supino inclinado com barra"]

    params = {"muscle": "biceps", "equipment": "dumbbell", "q": "zottman"}
    assert names(client.get("/exercises", params=params)) == ["Zottman Curl"]

    params = {"muscle": "biceps", "equipment": "barbell"}
    assert names(client.get("/exercises", params=params)) == []


def test_pagination_first_last_and_empty_page(client, library):
    first = client.get("/exercises", params={"limit": 4}).json()
    assert first["total"] == 6
    assert [i["name"] for i in first["items"]] == [
        "Agachamento livre",
        "Elevação de panturrilha em pé",
        "Rosca Scott com barra W",
        "Supino inclinado com barra",
    ]

    last = client.get("/exercises", params={"limit": 4, "page": 2}).json()
    assert [i["name"] for i in last["items"]] == ["Supino reto com halteres", "Zottman Curl"]
    assert last["total"] == 6

    empty = client.get("/exercises", params={"limit": 4, "page": 3}).json()
    assert empty == {"items": [], "total": 6, "page": 3, "limit": 4}


def test_deleted_exercise_and_alias_are_hidden(client, db, library):
    library["agachamento"].deleted_at = datetime.now(UTC)
    library["supino_halter"].aliases[0].deleted_at = datetime.now(UTC)  # "supino com halter"
    db.flush()

    assert names(client.get("/exercises", params={"q": "agachamento"})) == []
    assert names(client.get("/exercises", params={"q": "supino com halter"})) == []
    assert client.get("/exercises").json()["total"] == 5


@pytest.mark.parametrize(
    "params",
    [
        {"muscle": "peito"},
        {"equipment": "barra"},
        {"page": 0},
        # Achado do teste de contrato (#32): o OFFSET passava do bigint e dava 500.
        {"page": 10_001},
        {"page": 2**63},
        {"limit": 0},
        {"limit": 101},
        {"q": "x" * 101},
        # Achado do teste de contrato (#32): o Postgres não aceita NUL e dava 500.
        {"q": "supino\x00"},
    ],
)
def test_invalid_params_return_422(client, params):
    assert client.get("/exercises", params=params).status_code == 422
