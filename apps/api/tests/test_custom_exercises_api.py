import pytest
from sqlalchemy import select

from app.models import Exercise
from app.security import create_access_token
from tests.factories import make_exercise, make_user

URL = "/exercises"
DATA = {
    "name": "  Elevação   lateral  ",
    "equipment": "dumbbell",
    "primary_muscles": ["shoulders"],
    "secondary_muscles": ["traps"],
}


def test_custom_exercise_is_visible_only_to_owner(auth_client, client, db, user):
    public = make_exercise(db, name="Elevação com halteres")
    other = make_user(db)
    other_headers = {"Authorization": f"Bearer {create_access_token(other.id)}"}
    response = auth_client.post(URL, json=DATA)
    assert response.status_code == 201
    custom = response.json()
    assert custom == {
        "id": custom["id"],
        "name": "Elevação lateral",
        "equipment": "dumbbell",
        "primary_muscles": ["shoulders"],
        "secondary_muscles": ["traps"],
        "image_url": None,
        "is_custom": True,
    }
    row = db.get(Exercise, custom["id"])
    assert row.owner_id == user.id
    assert row.source_id is None
    detail = f"{URL}/{custom['id']}"
    assert auth_client.get(detail).json() == custom
    assert client.get(detail).status_code == 404
    assert client.get(detail, headers=other_headers).status_code == 404
    assert client.get(f"{URL}/{public.id}").status_code == 200

    query = {"q": "elevacao", "limit": 1}
    owner_page = auth_client.get(URL, params=query).json()
    assert owner_page["total"] == 2
    assert owner_page["items"] == [custom]
    next_page = auth_client.get(URL, params=query | {"page": 2}).json()
    assert [item["id"] for item in next_page["items"]] == [public.id]
    for headers in ({}, other_headers):
        page = client.get(URL, params=query, headers=headers).json()
        assert page["total"] == 1
        assert [item["id"] for item in page["items"]] == [public.id]

    row.deleted_at = row.created_at
    db.flush()
    assert auth_client.get(detail).status_code == 404
    assert auth_client.get(URL, params=query).json()["total"] == 1


def test_create_requires_login_and_allows_repeated_names(auth_client, client):
    assert client.post(URL, json=DATA).status_code == 401
    data = DATA | {"equipment": None}
    first = auth_client.post(URL, json=data)
    second = auth_client.post(URL, json=data)
    assert first.status_code == second.status_code == 201
    assert first.json()["equipment"] is None
    assert first.json()["id"] != second.json()["id"]


@pytest.mark.parametrize(
    "invalid",
    [
        {"name": " "},
        {"name": "\x1c"},
        {"name": "Elevação\x00lateral"},
        {"name": "a" * 201},
        {"equipment": "halter"},
        {"primary_muscles": []},
        {"primary_muscles": ["shoulders", "shoulders"]},
        {"secondary_muscles": ["shoulders"]},
        {"secondary_muscles": ["unknown"]},
        {"owner_id": 999},
    ],
)
def test_invalid_custom_exercise_is_not_saved(auth_client, db, invalid):
    assert auth_client.post(URL, json=DATA | invalid).status_code == 422
    assert db.scalar(select(Exercise.id).where(Exercise.owner_id.is_not(None))) is None
