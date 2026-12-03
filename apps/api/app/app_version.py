"""Versão mínima do app (cabeçalho X-App-Version).

O app manda a própria versão em todo pedido. Se ela estiver abaixo do MIN_APP_VERSION,
a API responde 426 e o app mostra a tela "Atualize o app".
Por quê: docs/adr/0018-versao-minima-do-app.md.
"""

import re
from collections.abc import Awaitable, Callable
from typing import Any

from fastapi import FastAPI, Request, Response, status
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field

from app.config import settings

APP_VERSION_HEADER = "X-App-Version"
UPDATE_REQUIRED = "Esta versão do app não funciona mais. Atualize o app para continuar."
# O Render e o app usam estas rotas só para saber se a API está no ar: nunca bloqueiam.
ALWAYS_ALLOWED_PATHS = frozenset({"/health", "/ready"})


class UpdateRequired(BaseModel):
    """Corpo do 426: o app mostra a tela "Atualize o app"."""

    detail: str = Field(examples=[UPDATE_REQUIRED])
    min_version: str = Field(description="Menor versão aceita.", examples=["1.2.0"])


Version = tuple[int, int, int]
# Até 9 dígitos por parte: um número gigante no cabeçalho faria o int() falhar (erro 500).
VERSION_PATTERN = re.compile(r"(\d{1,9})\.(\d{1,9})\.(\d{1,9})")


def parse_version(text: str) -> Version | None:
    """Lê "1.2.3" como (1, 2, 3). Qualquer outro formato vira None."""
    match = VERSION_PATTERN.fullmatch(text.strip())
    if match is None:
        return None
    major, minor, patch = (int(part) for part in match.groups())
    return major, minor, patch


def is_outdated(app_version: str | None, minimum: str | None) -> bool:
    """True só quando dá para ler as duas versões e a do app é menor que a mínima.

    Sem cabeçalho (curl, testes, apps de antes desta regra) ou com um valor ilegível, a
    API segue atendendo: bloquear quem não manda versão quebraria todo mundo de uma vez.
    """
    if minimum is None or not app_version:
        return False
    current, required = parse_version(app_version), parse_version(minimum)
    if current is None or required is None:
        return False
    return current < required


async def require_min_app_version(
    request: Request, call_next: Callable[[Request], Awaitable[Response]]
) -> Response:
    """Middleware: responde 426 antes de qualquer rota quando o app está desatualizado."""
    minimum = settings.min_app_version
    if request.url.path not in ALWAYS_ALLOWED_PATHS and is_outdated(
        request.headers.get(APP_VERSION_HEADER), minimum
    ):
        body = UpdateRequired(detail=UPDATE_REQUIRED, min_version=minimum)
        return JSONResponse(body.model_dump(), status_code=status.HTTP_426_UPGRADE_REQUIRED)
    return await call_next(request)


def add_update_required_response(schema: dict[str, Any]) -> dict[str, Any]:
    """Documenta o 426 em toda rota que passa pelo middleware (menos /health e /ready).

    O 426 sai do middleware, e não das rotas, então o FastAPI não o põe no OpenAPI sozinho.
    Sem isto, os tipos gerados do app não teriam o 426.
    """
    name = UpdateRequired.__name__
    schema.setdefault("components", {}).setdefault("schemas", {})[name] = (
        UpdateRequired.model_json_schema(ref_template="#/components/schemas/{model}")
    )
    response = {
        "description": UPDATE_REQUIRED,
        "content": {"application/json": {"schema": {"$ref": f"#/components/schemas/{name}"}}},
    }
    for path, item in schema["paths"].items():
        if path in ALWAYS_ALLOWED_PATHS:
            continue
        for operation in item.values():
            operation["responses"].setdefault("426", response)
    return schema


def document_update_required(app: FastAPI) -> None:
    """Troca o `app.openapi` por um que acrescenta o 426 (calculado uma vez só)."""
    build = app.openapi

    def openapi() -> dict[str, Any]:
        if app.openapi_schema is None:
            add_update_required_response(build())
        return app.openapi_schema  # type: ignore[return-value]

    app.openapi = openapi  # type: ignore[method-assign]
