from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI, HTTPException, status
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel

from app import openapi_responses, readiness
from app.app_version import document_update_required, require_min_app_version
from app.auth.account_delete import router as account_delete_router
from app.auth.account_export import router as account_export_router
from app.auth.password_reset import router as password_reset_router
from app.auth.preferences import router as preferences_router
from app.auth.router import me_router
from app.auth.router import router as auth_router
from app.config import settings
from app.errors import validation_error_without_input
from app.exercises.router import router as exercises_router
from app.groups.router import router as groups_router
from app.observability import (
    configure_logging,
    init_sentry,
    log_requests,
    server_error_with_request_id,
)
from app.routines.folders import router as routine_folders_router
from app.routines.router import router as routines_router
from app.routines.share_router import router as routine_share_router
from app.routines.templates_router import router as routine_templates_router
from app.workouts.history_router import router as history_router
from app.workouts.router import router as workouts_router
from app.workouts.stats_router import router as stats_router

# Antes de criar o app: o Sentry precisa estar ligado para acompanhar o FastAPI.
init_sentry(settings)


@asynccontextmanager
async def lifespan(_app: FastAPI) -> AsyncIterator[None]:
    # Na subida, e não no import: o `fastapi run` configura o log do uvicorn depois de
    # importar o app, e desfaria o JSON.
    configure_logging()
    yield


app = FastAPI(title="RepSquad API", lifespan=lifespan)
app.add_exception_handler(RequestValidationError, validation_error_without_input)
# O 500 inesperado também devolve o X-Request-ID (app/observability.py).
app.add_exception_handler(Exception, server_error_with_request_id)

# Antes do CORS: registrado antes, fica por dentro dele, e o 426 também leva os
# cabeçalhos do CORS (senão o navegador do Expo web esconderia a resposta).
app.middleware("http")(require_min_app_version)
# O 426 sai do middleware: documenta no OpenAPI para os tipos do app o conhecerem.
document_update_required(app)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Depois do CORS: registrado por último, é o primeiro a ver a requisição e o último a ver
# a resposta, então mede o tempo inteiro e registra até as respostas do CORS.
app.middleware("http")(log_requests)

app.include_router(auth_router)
app.include_router(password_reset_router)
app.include_router(me_router)
app.include_router(account_export_router)
app.include_router(account_delete_router)
app.include_router(preferences_router)
app.include_router(exercises_router)
app.include_router(routine_folders_router)
app.include_router(routines_router)
app.include_router(routine_share_router)
app.include_router(routine_templates_router)
app.include_router(workouts_router)
app.include_router(history_router)
app.include_router(groups_router)
app.include_router(stats_router)
# 401 e 400 que valem para muitas rotas entram no OpenAPI num lugar só.
openapi_responses.install(app)


class Health(BaseModel):
    status: str
    # Commit que está no ar; vazio fora do Render. O deploy confere que é o recém-enviado.
    version: str | None


@app.get("/health")
def health() -> Health:
    """Leve, sem banco: o app chama ao abrir para saber se a API está no ar e acordá-la."""
    return Health(status="ok", version=settings.render_git_commit)


# Prazo do /ready. O health check do Render e o deploy não podem ficar presos num banco
# que não responde (ex.: DATABASE_URL apontando para o lugar errado). Precisa ficar abaixo
# dos 5 s que o Render espera pela resposta, senão ele conta como falha sem o 503.
READY_TIMEOUT_SECONDS = 3.0
DATABASE_UNAVAILABLE = "Banco de dados indisponível."


@app.get("/ready", responses={503: {"description": DATABASE_UNAVAILABLE}})
async def ready() -> Health:
    """Pronta para atender: o banco responde. É o que o Render e o deploy conferem.

    Sem isso, um DATABASE_URL errado passaria despercebido: o /health dá "ok" e só o
    cadastro e o login quebram. A resposta de erro não traz detalhes do banco. Como a
    sondagem funciona (uma por vez, conexão própria, prazos): app/readiness.py.
    """
    if await readiness.database_is_ready(READY_TIMEOUT_SECONDS):
        return Health(status="ok", version=settings.render_git_commit)
    raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, DATABASE_UNAVAILABLE)
