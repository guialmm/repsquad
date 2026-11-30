"""Lista de filtros da biblioteca: GET /exercises/filters."""

from app.exercises.catalog import EQUIPMENT_LABELS, MUSCLE_LABELS, Equipment, Muscle


def test_catalog_covers_every_code():
    assert set(MUSCLE_LABELS) == set(Muscle)
    assert set(EQUIPMENT_LABELS) == set(Equipment)


def test_filters_endpoint_lists_every_code_with_label_and_group(client):
    body = client.get("/exercises/filters").json()

    assert [m["code"] for m in body["muscles"]] == [m.value for m in MUSCLE_LABELS]
    assert [e["code"] for e in body["equipment"]] == [e.value for e in EQUIPMENT_LABELS]
    legs = {m["code"] for m in body["muscles"] if m["group"] == "Pernas"}
    assert legs == {"quadriceps", "hamstrings", "glutes", "calves", "adductors", "abductors"}
    assert {"code": "abdominals", "label": "Abdômen", "group": "Core"} in body["muscles"]
    assert {"code": "body only", "label": "Peso corporal", "group": "Peso corporal"} in body[
        "equipment"
    ]
