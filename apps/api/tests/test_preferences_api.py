"""Integração: GET e PATCH /me/preferences (#66)."""

import pytest

from app.main import app
from app.models import User
from app.security import create_access_token
from tests.factories import make_user

URL = "/me/preferences"
DEFAULTS = {"weight_unit": "kg", "default_rest_seconds": 90}


def test_new_account_reads_the_default_preferences(auth_client):
    response = auth_client.get(URL)

    assert response.status_code == 200, response.text
    assert response.json() == DEFAULTS


def test_patch_changes_only_what_was_sent(auth_client, db, user):
    unit = auth_client.patch(URL, json={"weight_unit": "lb"})
    rest = auth_client.patch(URL, json={"default_rest_seconds": 120})

    assert unit.status_code == 200, unit.text
    assert unit.json() == {"weight_unit": "lb", "default_rest_seconds": 90}
    assert rest.json() == {"weight_unit": "lb", "default_rest_seconds": 120}
    assert auth_client.get(URL).json() == rest.json()
    db.refresh(user)
    assert (user.weight_unit, user.default_rest_seconds) == ("lb", 120)


def test_empty_patch_keeps_everything(auth_client):
    response = auth_client.patch(URL, json={})

    assert response.status_code == 200, response.text
    assert response.json() == DEFAULTS


@pytest.mark.parametrize(
    "body",
    [
        {"weight_unit": "g"},
        {"weight_unit": "LB"},
        {"weight_unit": None},
        {"default_rest_seconds": -1},
        {"default_rest_seconds": 3601},
        {"default_rest_seconds": None},
        {"default_rest_seconds": "noventa"},
        {"theme": "dark"},
    ],
)
def test_invalid_preferences_return_422_and_change_nothing(auth_client, body):
    response = auth_client.patch(URL, json=body)

    assert response.status_code == 422, response.text
    assert "input" not in response.json()["detail"][0]
    assert auth_client.get(URL).json() == DEFAULTS


@pytest.mark.parametrize("method", ["get", "patch"])
def test_preferences_require_login(client, method):
    assert client.request(method, URL, json={}).status_code == 401


def test_each_person_changes_only_their_own_preferences(auth_client, client, db):
    other: User = make_user(db)
    other_headers = {"Authorization": f"Bearer {create_access_token(other.id)}"}

    auth_client.patch(URL, json={"weight_unit": "lb", "default_rest_seconds": 60})

    assert client.get(URL, headers=other_headers).json() == DEFAULTS


def test_update_schema_does_not_advertise_null():
    """O OpenAPI (e o schema.d.ts) não pode prometer `null`: a API responde 422."""
    schema = app.openapi()["components"]["schemas"]["PreferencesUpdate"]

    for field in ("weight_unit", "default_rest_seconds"):
        assert "null" not in str(schema["properties"][field])
        assert "default" not in schema["properties"][field]
    assert schema.get("required", []) == []
