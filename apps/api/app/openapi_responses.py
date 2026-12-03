"""Respostas que valem para muitas rotas, documentadas num lugar só (#32).

O teste de contrato (Schemathesis) confere que todo status que a API devolve está no
OpenAPI. Estes dois saem de peças comuns, e não do código de cada rota:
- 401: toda rota que aceita o token (CurrentUser ou OptionalUser) recusa token inválido;
- 400: o FastAPI recusa um corpo que nem dá para ler como JSON.
"""

from typing import Any

from fastapi import FastAPI

from app.auth.dependencies import NOT_AUTHENTICATED

UNREADABLE_BODY = "O corpo da requisição não pôde ser lido como JSON."


def add_common_responses(schema: dict[str, Any]) -> dict[str, Any]:
    for path_item in schema["paths"].values():
        for operation in path_item.values():
            responses = operation["responses"]
            if any("HTTPBearer" in item for item in operation.get("security", [])):
                responses.setdefault("401", {"description": NOT_AUTHENTICATED})
            if "requestBody" in operation:
                responses.setdefault("400", {"description": UNREADABLE_BODY})
    return schema


def install(app: FastAPI) -> None:
    """Troca o `app.openapi` por um que acrescenta as respostas comuns (uma vez só)."""
    build = app.openapi

    def openapi() -> dict[str, Any]:
        if app.openapi_schema is None:
            add_common_responses(build())
        return app.openapi_schema

    app.openapi = openapi  # type: ignore[method-assign]
