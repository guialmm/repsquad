"""Erros 422 dizem qual campo está errado, mas nunca devolvem o que foi enviado.

Por padrão o FastAPI repete o valor recebido (`input`) em cada erro. Numa senha curta,
isso devolve a senha em texto puro; num campo faltando, devolve o corpo inteiro.
"""

import pytest

SECRET = "minha-senha-secreta"


@pytest.mark.parametrize(
    ("path", "body", "field"),
    [
        (
            "/auth/register",
            {"name": "Gui", "email": "gui@exemplo.com", "password": "segred"},
            "password",
        ),
        ("/auth/register", {"name": "Gui", "email": "nao-e-email", "password": SECRET}, "email"),
        ("/auth/register", {"email": "gui@exemplo.com", "password": SECRET}, "name"),
        ("/auth/login", {"password": SECRET}, "email"),
        ("/auth/login", {"email": "gui@exemplo.com", "password": SECRET + "x" * 128}, "password"),
    ],
    ids=["senha-curta", "email-invalido", "sem-nome", "login-sem-email", "login-senha-longa"],
)
def test_422_points_to_the_field_without_echoing_what_was_sent(client, path, body, field):
    response = client.post(path, json=body)

    assert response.status_code == 422
    errors = response.json()["detail"]
    assert ["body", field] in [error["loc"] for error in errors]
    assert all("input" not in error for error in errors)
    assert body["password"][:6] not in response.text


def test_422_outside_auth_also_hides_the_input(client):
    response = client.get("/exercises", params={"q": "x" * 101})

    assert response.status_code == 422
    assert all("input" not in error for error in response.json()["detail"])
