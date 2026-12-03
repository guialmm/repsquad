"""Respostas que valem para muitas rotas, documentadas num lugar só (#32).

O teste de contrato (Schemathesis) confere que todo status que a API devolve está no
OpenAPI. Estes dois saem de peças comuns, e não do código de cada rota:
- 401: toda rota que aceita o token (CurrentUser ou OptionalUser) recusa token inválido;
- 400: o FastAPI recusa um corpo que nem dá para ler como JSON.

Toda resposta de erro (menos o 422, que tem formato próprio) vem do `HTTPException` e
tem o corpo `{"detail": "mensagem"}`: o `ErrorDetail` descreve isso no OpenAPI.
"""

from typing import Any

from fastapi import FastAPI

from app.auth.dependencies import NOT_AUTHENTICATED

UNREADABLE_BODY = "O corpo da requisição não pôde ser lido como JSON."

ERROR_SCHEMA = {
    "title": "ErrorDetail",
    "type": "object",
    "properties": {"detail": {"title": "Detail", "type": "string"}},
    "required": ["detail"],
}
ERROR_CONTENT = {"application/json": {"schema": {"$ref": "#/components/schemas/ErrorDetail"}}}


def add_common_responses(schema: dict[str, Any]) -> dict[str, Any]:
    for path_item in schema["paths"].values():
        for operation in path_item.values():
            responses = operation["responses"]
            if any("HTTPBearer" in item for item in operation.get("security", [])):
                responses.setdefault("401", {"description": NOT_AUTHENTICATED})
            if "requestBody" in operation:
                responses.setdefault("400", {"description": UNREADABLE_BODY})
            for status, response in responses.items():
                if status != "422" and int(status) >= 400 and "content" not in response:
                    response["content"] = ERROR_CONTENT
    schema.setdefault("components", {}).setdefault("schemas", {})["ErrorDetail"] = ERROR_SCHEMA
    return schema


def install(app: FastAPI) -> None:
    """Troca o `app.openapi` por um que acrescenta as respostas comuns (uma vez só)."""
    build = app.openapi

    def openapi() -> dict[str, Any]:
        if app.openapi_schema is None:
            add_common_responses(build())
        return app.openapi_schema

    app.openapi = openapi  # type: ignore[method-assign]
