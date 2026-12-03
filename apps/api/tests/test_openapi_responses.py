"""401 e 400 comuns entram no OpenAPI num lugar só (#32)."""

from app.main import app

NOT_AUTHENTICATED = "Faça login para continuar."


def responses(path: str, method: str) -> dict:
    return app.openapi()["paths"][path][method]["responses"]


def test_routes_that_take_the_token_document_401():
    assert responses("/routines", "get")["401"] == {"description": NOT_AUTHENTICATED}
    # Com login opcional, token inválido também dá 401.
    assert "401" in responses("/exercises", "get")
    # A descrição própria da rota continua valendo.
    assert responses("/auth/login", "post")["401"]["description"] != NOT_AUTHENTICATED


def test_routes_with_a_body_document_400_and_public_ones_no_401():
    assert "400" in responses("/routines", "post")
    assert "400" not in responses("/routines", "get")
    assert "401" not in responses("/health", "get")
