"""Logs em JSON e relatório de erros (Sentry), sem dados pessoais.

Decisão: docs/adr/0012-sentry-e-logs-em-json.md (no PR de documentação da issue #56).

- Logs: uma linha JSON por requisição, com id da requisição, método, caminho, status e
  tempo. Sem IP, sem query string, sem corpo e sem headers.
- Sentry: só liga quando existe SENTRY_DSN. Antes de cada envio, `scrub_event` apaga
  senha, token, cabeçalhos, cookies, e-mail, a query string das URLs e o usuário.
"""

import json
import logging
import re
import sys
import time
import traceback
import uuid
from collections.abc import Awaitable, Callable
from datetime import UTC, datetime
from typing import Any
from urllib.parse import urlsplit, urlunsplit

import sentry_sdk
from fastapi import Request, Response
from fastapi.responses import PlainTextResponse
from sentry_sdk.transport import Transport

from app.config import Settings

logger = logging.getLogger("app.requests")

REMOVED = "[removido]"
# Pedaços de nome de campo que indicam dado sensível (comparados em minúsculas).
# Cobre password/senha, token/access_token/jwt, authorization, cookie/set-cookie,
# e-mail, segredos e chaves de API.
SENSITIVE_KEY_PARTS = (
    "password",
    "passwd",
    "senha",
    "token",
    "jwt",
    "secret",
    "authorization",
    "cookie",
    "email",
    "e-mail",
    "api_key",
    "api-key",
    "apikey",
    # query string: na busca de exercícios, é o texto que a pessoa digitou (`q`).
    "query",
)
EMAIL_RE = re.compile(r"[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}")
# "Bearer eyJ..." no meio de uma mensagem de erro.
BEARER_RE = re.compile(r"(?i)bearer\s+[A-Za-z0-9._~+/=-]+")
# Id que o app (ou um proxy) pode mandar. Qualquer outra coisa vira um id novo: assim
# ninguém injeta texto arbitrário nos logs.
REQUEST_ID_RE = re.compile(r"^[A-Za-z0-9-]{8,64}$")
REQUEST_ID_HEADER = "X-Request-ID"
# No log e no Sentry vai o padrão da rota (/exercises/{exercise_id}), nunca o caminho
# enviado, que pode ter texto digitado. Sem rota correspondente, vai este marcador.
ROUTE_NOT_FOUND = "(rota não encontrada)"
# Erros do banco (SQLAlchemy e o driver: psycopg; sqlite3 nos testes) podem trazer na
# mensagem os parâmetros da consulta e valores de linhas. No log e no Sentry eles vão só
# com o tipo e a pilha, com esta mensagem.
DATABASE_ERROR_MESSAGE = "[mensagem do banco removida]"
DATABASE_ERROR_MODULES = ("sqlalchemy", "psycopg", "psycopg2", "sqlite3")


def _is_sensitive_key(key: object) -> bool:
    name = str(key).lower()
    return any(part in name for part in SENSITIVE_KEY_PARTS)


def strip_query(url: str) -> str:
    """Tira a query string e o fragmento: "/exercises?q=supino" vira "/exercises"."""
    return url.split("?", 1)[0].split("#", 1)[0]


def _scrub_field(key: object, value: Any) -> Any:
    if _is_sensitive_key(key):
        return REMOVED
    if isinstance(value, str) and str(key).lower().endswith("url"):
        return scrub(strip_query(value))
    return scrub(value)


def scrub(value: Any) -> Any:
    """Copia `value` trocando dados pessoais por "[removido]", em qualquer profundidade.

    Campo com nome sensível (inclusive a query string) perde o valor inteiro, e campo
    terminado em "url" perde a query string. Em textos soltos, e-mails e
    "Bearer <token>" também são apagados. Headers chegam do Sentry como lista de pares
    (["Authorization", "Bearer ..."]); o par é tratado como campo.
    """
    if isinstance(value, dict):
        return {k: _scrub_field(k, v) for k, v in value.items()}
    if isinstance(value, list | tuple):
        if len(value) == 2 and isinstance(value[0], str) and _is_sensitive_key(value[0]):
            return [value[0], REMOVED]
        return [scrub(item) for item in value]
    if isinstance(value, str):
        return BEARER_RE.sub(REMOVED, EMAIL_RE.sub(REMOVED, value))
    return value


def _is_database_error_module(module: object) -> bool:
    return str(module or "").split(".")[0] in DATABASE_ERROR_MODULES


def _event_route(event: dict[str, Any]) -> str:
    """Padrão da rota que o Sentry achou (ex.: /items/{item_id}), ou o marcador fixo."""
    info = event.get("transaction_info")
    from_route = isinstance(info, dict) and info.get("source") == "route"
    transaction = event.get("transaction")
    return transaction if from_route and isinstance(transaction, str) else ROUTE_NOT_FOUND


def scrub_event(event: dict[str, Any], _hint: dict[str, Any] | None = None) -> dict[str, Any]:
    """Filtro `before_send` do Sentry: o último passo antes do erro sair da API."""
    event = scrub(event)
    route = _event_route(event)
    if "transaction" in event:
        event["transaction"] = route
    request = event.get("request")
    if isinstance(request, dict):
        # Corpo, cookies e cabeçalhos nunca saem, nem os campos que não parecem sensíveis:
        # um cabeçalho com nome qualquer pode levar texto livre.
        for key in ("cookies", "data", "headers"):
            request.pop(key, None)
        # O caminho enviado pode ter texto digitado: vai o padrão da rota no lugar.
        if isinstance(request.get("url"), str):
            parts = urlsplit(request["url"])
            request["url"] = urlunsplit((parts.scheme, parts.netloc, route, "", ""))
    exception = event.get("exception")
    if isinstance(exception, dict):
        for value in exception.get("values") or []:
            if isinstance(value, dict) and _is_database_error_module(value.get("module")):
                value["value"] = DATABASE_ERROR_MESSAGE
    # Nenhum dado da conta sai, nem o id interno (é o que a política de privacidade promete).
    event.pop("user", None)
    return event


def sentry_environment(settings: Settings) -> str:
    """Ambiente que aparece no Sentry: SENTRY_ENVIRONMENT, senão "production" ou "dev"."""
    if settings.sentry_environment:
        return settings.sentry_environment
    return "production" if settings.environment == "production" else "dev"


def init_sentry(settings: Settings, transport: Transport | None = None) -> bool:
    """Liga o Sentry só se houver SENTRY_DSN. Sem ele, nada é inicializado nem enviado."""
    if not settings.sentry_dsn:
        return False
    sentry_sdk.init(
        dsn=settings.sentry_dsn,
        environment=sentry_environment(settings),
        release=settings.render_git_commit,
        before_send=scrub_event,
        # Só erros: sem medição de desempenho, cabe folgado no plano grátis.
        traces_sample_rate=0,
        # Primeira barreira; o scrub_event é a segunda. Sem usuário, cookies, cabeçalhos,
        # corpo, query string, dados das consultas ao banco e variáveis locais (lá podem
        # estar a senha ou o token).
        data_collection={
            "user_info": False,
            "cookies": {"mode": "off"},
            "http_headers": {"request": {"mode": "off"}},
            "http_bodies": [],
            "stack_frame_variables": False,
            "url_query_params": {"mode": "off"},
            "database_query_data": False,
        },
        transport=transport,
    )
    return True


def format_exception_safely(error: BaseException) -> str:
    """Pilha da exceção (e das que a causaram), sem a mensagem bruta dos erros do banco.

    As outras mensagens passam pelo `scrub`. As linhas de código da pilha são do nosso
    próprio código, não dados de quem usa o app.
    """
    chain: list[BaseException] = []
    current: BaseException | None = error
    while current is not None and all(current is not seen for seen in chain):
        chain.append(current)
        current = current.__cause__ or (
            None if current.__suppress_context__ else current.__context__
        )
    parts = []
    for item in reversed(chain):
        name = f"{type(item).__module__}.{type(item).__qualname__}"
        if _is_database_error_module(type(item).__module__):
            message = DATABASE_ERROR_MESSAGE
        else:
            message = scrub(str(item))
        frames = "".join(traceback.format_tb(item.__traceback__))
        parts.append(f"Traceback (most recent call last):\n{frames}{name}: {message}")
    return "\n\nCausou a exceção abaixo:\n\n".join(parts)


class JsonFormatter(logging.Formatter):
    """Uma linha JSON por log, fácil de filtrar no painel do Render."""

    # Campos extras que os logs da API podem trazer (via `extra=`).
    EXTRA_FIELDS = ("request_id", "method", "path", "status", "duration_ms")

    def format(self, record: logging.LogRecord) -> str:
        data: dict[str, Any] = {
            "time": datetime.fromtimestamp(record.created, UTC).isoformat(),
            "level": record.levelname.lower(),
            "logger": record.name,
            "message": scrub(record.getMessage()),
        }
        for field in self.EXTRA_FIELDS:
            if hasattr(record, field):
                data[field] = getattr(record, field)
        if record.exc_info and record.exc_info[1] is not None:
            data["exception"] = format_exception_safely(record.exc_info[1])
        return json.dumps(data, ensure_ascii=False)


def configure_logging(level: int = logging.INFO) -> None:
    """Todos os logs (os nossos e os do uvicorn) saem em JSON no stdout.

    O log de acesso do uvicorn é desligado: ele grava o IP e a query string, e o
    `log_requests` abaixo já registra cada requisição, sem eles.
    """
    handler = logging.StreamHandler(sys.stdout)
    handler.setFormatter(JsonFormatter())
    root = logging.getLogger()
    root.handlers = [handler]
    root.setLevel(level)
    for name in ("uvicorn", "uvicorn.error"):
        uvicorn_logger = logging.getLogger(name)
        uvicorn_logger.handlers = []
        uvicorn_logger.propagate = True
    logging.getLogger("uvicorn.access").disabled = True


def request_id_from(request: Request) -> str:
    incoming = request.headers.get(REQUEST_ID_HEADER, "")
    return incoming if REQUEST_ID_RE.match(incoming) else uuid.uuid4().hex


async def log_requests(
    request: Request, call_next: Callable[[Request], Awaitable[Response]]
) -> Response:
    """Middleware: dá um id à requisição, mede o tempo e grava uma linha de log.

    O id volta no header X-Request-ID e vai como tag para o Sentry: com ele, dá para achar
    no log do Render a requisição que deu o erro. No 500 inesperado, quem põe o id na
    resposta é o `server_error_with_request_id`, porque ela é montada fora daqui.
    """
    request_id = request_id_from(request)
    request.state.request_id = request_id
    sentry_sdk.set_tag("request_id", request_id)
    # O roteador do Starlette grava a rota escolhida neste mesmo `scope` (é um dict).
    scope = request.scope
    start = time.perf_counter()
    status = 500
    try:
        response = await call_next(request)
        status = response.status_code
        response.headers[REQUEST_ID_HEADER] = request_id
        return response
    finally:
        # Num erro não tratado, a exceção segue para cima (o uvicorn registra a pilha e o
        # Sentry a captura) e esta linha sai com status 500.
        logger.log(
            logging.ERROR if status >= 500 else logging.INFO,
            "requisição",
            extra={
                "request_id": request_id,
                "method": request.method,
                # O padrão da rota, não o caminho enviado: ele e a query string podem ter
                # o que a pessoa digitou.
                "path": getattr(scope.get("route"), "path", ROUTE_NOT_FOUND),
                "status": status,
                "duration_ms": round((time.perf_counter() - start) * 1000, 1),
            },
        )


async def server_error_with_request_id(request: Request, _exc: Exception) -> Response:
    """Resposta do 500 inesperado: a mesma do Starlette, mais o X-Request-ID.

    Registrado como tratador de `Exception`, ele é chamado pelo ServerErrorMiddleware, a
    camada de fora que monta o 500. Depois disso a exceção continua subindo, então o
    uvicorn e o Sentry a recebem como antes.
    """
    response = PlainTextResponse("Internal Server Error", status_code=500)
    request_id = getattr(request.state, "request_id", None)
    if request_id:
        response.headers[REQUEST_ID_HEADER] = request_id
    return response
