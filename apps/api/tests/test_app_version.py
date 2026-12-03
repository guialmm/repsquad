"""Versão mínima do app: abaixo dela a API responde 426 ("atualize o app")."""

import pytest
from fastapi.testclient import TestClient
from pydantic import ValidationError

from app.app_version import UPDATE_REQUIRED, is_outdated, parse_version
from app.config import Settings, settings
from app.main import app

# Unitários: comparar versões


@pytest.mark.parametrize(
    ("text", "expected"),
    [
        ("1.2.3", (1, 2, 3)),
        ("0.0.1", (0, 0, 1)),
        ("10.20.30", (10, 20, 30)),
        (" 1.0.0 ", (1, 0, 0)),
    ],
)
def test_parse_version_reads_major_minor_patch(text, expected):
    assert parse_version(text) == expected


@pytest.mark.parametrize(
    "text",
    [
        "",
        "1",
        "1.2",
        "1.2.3.4",
        "v1.2.3",
        "1.2.x",
        "abc",
        "1.2.3-beta",
        "1.2.1234567890",  # cada parte tem no máximo 9 dígitos
        "9" * 5000 + ".0.0",  # o int() do Python recusaria e viraria erro 500
    ],
)
def test_parse_version_rejects_anything_else(text):
    assert parse_version(text) is None


@pytest.mark.parametrize(
    ("app_version", "minimum", "expected"),
    [
        ("1.0.0", "1.1.0", True),
        ("1.9.9", "1.10.0", True),  # compara números, não texto ("9" > "10" no texto)
        ("0.9.0", "1.0.0", True),
        ("1.1.0", "1.1.0", False),  # a própria versão mínima é aceita
        ("1.10.0", "1.9.0", False),
        ("2.0.0", "1.5.3", False),
    ],
)
def test_is_outdated_compares_versions_as_numbers(app_version, minimum, expected):
    assert is_outdated(app_version, minimum) is expected


def test_without_a_minimum_no_app_is_outdated():
    assert is_outdated("0.0.1", None) is False


@pytest.mark.parametrize("app_version", [None, "", "qualquer-coisa"])
def test_missing_or_unreadable_app_version_is_not_blocked(app_version):
    """Sem cabeçalho (curl, testes, apps antigos) ou com um valor estranho, segue funcionando."""
    assert is_outdated(app_version, "9.0.0") is False


# Unitários: configuração


def make_settings(**values) -> Settings:
    return Settings(_env_file=None, **values)


def test_min_app_version_is_off_by_default(monkeypatch):
    monkeypatch.delenv("MIN_APP_VERSION", raising=False)

    assert make_settings().min_app_version is None


def test_empty_min_app_version_means_off():
    """MIN_APP_VERSION= no .env (como no .env.example) desliga a trava."""
    assert make_settings(min_app_version="").min_app_version is None


@pytest.mark.parametrize(
    "value", ["1.2", "v1.2.3", "um ponto zero", "1.2.1234567890", "9" * 5000 + ".0.0"]
)
def test_api_refuses_to_start_with_an_invalid_min_app_version(value):
    """Um erro de digitação não pode desligar a trava sem ninguém perceber."""
    with pytest.raises(ValidationError, match="MIN_APP_VERSION"):
        make_settings(min_app_version=value)


# Rotas


@pytest.fixture
def minimum(monkeypatch):
    monkeypatch.setattr(settings, "min_app_version", "1.2.0")


def test_health_answers_even_for_an_outdated_app(minimum):
    """O /health e o /ready servem ao Render e ao "a API está no ar?" do app: nunca dão 426."""
    response = TestClient(app).get("/health", headers={"X-App-Version": "1.0.0"})

    assert response.status_code == 200


def test_outdated_app_gets_426_with_a_clear_message(minimum, auth_client):
    response = auth_client.get("/me", headers={"X-App-Version": "1.1.9"})

    assert response.status_code == 426
    assert response.json() == {"detail": UPDATE_REQUIRED, "min_version": "1.2.0"}


def test_outdated_app_is_blocked_before_login_too(minimum, client):
    """Sem isso, o app velho mostraria "senha errada" em vez de "atualize o app"."""
    response = client.post(
        "/auth/login",
        json={"email": "ana@example.com", "password": "qualquer"},
        headers={"X-App-Version": "0.9.0"},
    )

    assert response.status_code == 426


def test_app_at_the_minimum_version_works(minimum, auth_client):
    assert auth_client.get("/me", headers={"X-App-Version": "1.2.0"}).status_code == 200


def test_huge_version_in_the_header_is_not_a_server_error(minimum, auth_client):
    """Um cabeçalho com um número enorme é ilegível: segue funcionando, sem erro 500."""
    response = auth_client.get("/me", headers={"X-App-Version": "9" * 5000 + ".0.0"})
    assert response.status_code == 200


def test_request_without_the_header_keeps_working(minimum, auth_client):
    assert auth_client.get("/me").status_code == 200


def test_without_a_minimum_every_version_works(monkeypatch, auth_client):
    monkeypatch.setattr(settings, "min_app_version", None)

    assert auth_client.get("/me", headers={"X-App-Version": "0.0.1"}).status_code == 200


# OpenAPI: o app gera os tipos a partir dele, então o 426 precisa estar documentado.


def test_openapi_documents_the_426_with_its_body():
    schema = app.openapi()

    response = schema["paths"]["/me"]["get"]["responses"]["426"]
    ref = response["content"]["application/json"]["schema"]["$ref"]
    assert ref == "#/components/schemas/UpdateRequired"
    body = schema["components"]["schemas"]["UpdateRequired"]
    assert set(body["required"]) == {"detail", "min_version"}


def test_openapi_puts_the_426_on_every_route_except_health_and_ready():
    paths = app.openapi()["paths"]

    for path, item in paths.items():
        for method, operation in item.items():
            expected = path not in {"/health", "/ready"}
            assert ("426" in operation["responses"]) is expected, f"{method.upper()} {path}"
