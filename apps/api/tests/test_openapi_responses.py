"""401 e 400 comuns entram no OpenAPI num lugar só (#32)."""

from app.main import app

NOT_AUTHENTICATED = "Faça login para continuar."


def responses(path: str, method: str) -> dict:
    return app.openapi()["paths"][path][method]["responses"]


def test_routes_that_take_the_token_document_401():
    assert responses("/routines", "get")["401"]["description"] == NOT_AUTHENTICATED
    # Com login opcional, token inválido também dá 401.
    assert "401" in responses("/exercises", "get")
    # A descrição própria da rota continua valendo.
    assert responses("/auth/login", "post")["401"]["description"] != NOT_AUTHENTICATED


def test_routes_with_a_body_document_400_and_public_ones_no_401():
    assert "400" in responses("/routines", "post")
    assert "400" not in responses("/routines", "get")
    assert "401" not in responses("/health", "get")


JSON_TYPES = {"string": str, "integer": int, "object": dict}


def error_schema(path: str, method: str, status: str) -> dict:
    content = responses(path, method)[status]["content"]["application/json"]["schema"]
    name = content["$ref"].rsplit("/", 1)[-1]
    return app.openapi()["components"]["schemas"][name]


def matches(body: dict, schema: dict) -> bool:
    properties = schema["properties"]
    return set(schema["required"]) <= body.keys() <= properties.keys() and all(
        isinstance(value, JSON_TYPES[properties[key]["type"]]) for key, value in body.items()
    )


def test_error_responses_document_the_detail_body():
    for path, method, status in [
        ("/routines", "get", "401"),
        ("/routines", "post", "400"),
        ("/routines/{routine_id}", "get", "404"),
        ("/auth/register", "post", "409"),
    ]:
        assert error_schema(path, method, status)["required"] == ["detail"]
    # O 422 continua com o formato próprio do FastAPI (lista de erros).
    assert "HTTPValidationError" in str(responses("/routines", "post")["422"])


def test_real_401_and_404_bodies_follow_the_documented_schema(client, auth_client):
    unauthorized = client.get("/routines")
    missing = auth_client.get("/routines/999999")

    assert unauthorized.status_code == 401
    assert matches(unauthorized.json(), error_schema("/routines", "get", "401"))
    assert missing.status_code == 404
    assert matches(missing.json(), error_schema("/routines/{routine_id}", "get", "404"))
