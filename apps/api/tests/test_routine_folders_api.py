import pytest

from app.models import Routine
from app.security import create_access_token
from tests.factories import make_user

URL = "/routine-folders"


def create(client, name):
    response = client.post(URL, json={"name": name})
    assert response.status_code == 201
    return response.json()


def test_folder_lifecycle(auth_client, db, user):
    first = create(auth_client, "Ficha A")
    second = create(auth_client, "Ficha B")
    first_url = f"{URL}/{first['id']}"
    second_url = f"{URL}/{second['id']}"
    assert auth_client.get(first_url).json() == first
    assert auth_client.patch(second_url, json={"name": "  Nova B "}).json()["name"] == "Nova B"
    order = auth_client.put(f"{URL}/order", json={"ids": [second["id"], first["id"]]})
    assert [(item["id"], item["position"]) for item in order.json()] == [
        (second["id"], 0),
        (first["id"], 1),
    ]
    routine = Routine(owner_id=user.id, folder_id=second["id"], name="Treino", position=0)
    db.add(routine)
    db.flush()
    assert auth_client.delete(second_url).status_code == 204
    assert auth_client.get(second_url).status_code == 404
    assert auth_client.get(URL).json() == [first]
    db.refresh(routine)
    assert routine.folder_id is None and routine.position == 0


@pytest.mark.parametrize(
    ("method", "suffix", "payload"),
    [
        ("GET", "", {}),
        ("POST", "", {"name": "Outra"}),
        ("GET", "/{id}", {}),
        ("PATCH", "/{id}", {"name": "Outra"}),
        ("PUT", "/order", {"ids": []}),
        ("DELETE", "/{id}", {}),
    ],
)
def test_folder_access(auth_client, client, db, method, suffix, payload):
    folder = create(auth_client, "Minha ficha")
    url = URL + suffix.format(id=folder["id"])
    assert client.request(method, url, json=payload).status_code == 401
    other = make_user(db)
    headers = {"Authorization": f"Bearer {create_access_token(other.id)}"}
    if suffix == "/{id}":
        assert client.request(method, url, headers=headers, json=payload).status_code == 404
    elif method == "GET":
        assert client.get(url, headers=headers).json() == []
    elif suffix == "/order":
        response = client.put(url, headers=headers, json={"ids": [folder["id"]]})
        assert response.status_code == 404


def test_invalid_folder_name(auth_client):
    assert auth_client.post(URL, json={"name": " "}).status_code == 422


def test_folder_name_rejects_nul_on_create_and_edit(auth_client):
    original = create(auth_client, "Ficha")
    detail = f"{URL}/{original['id']}"
    data = {"name": "Ficha\x00A"}

    assert auth_client.post(URL, json=data).status_code == 422
    assert auth_client.patch(detail, json=data).status_code == 422
    assert auth_client.get(URL).json() == [original]
