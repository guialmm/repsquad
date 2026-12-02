from fastapi import FastAPI, HTTPException, status
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel

from app import readiness
from app.auth.router import me_router
from app.auth.router import router as auth_router
from app.config import settings
from app.errors import validation_error_without_input
from app.exercises.router import router as exercises_router
from app.groups.router import router as groups_router
from app.routines.folders import router as routine_folders_router
from app.routines.router import router as routines_router
from app.routines.templates_router import router as routine_templates_router
from app.workouts.router import router as workouts_router
from app.workouts.stats_router import router as stats_router

app = FastAPI(title="RepSquad API")
app.add_exception_handler(RequestValidationError, validation_error_without_input)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(auth_router)
app.include_router(me_router)
app.include_router(exercises_router)
app.include_router(routine_folders_router)
app.include_router(routines_router)
app.include_router(routine_templates_router)
app.include_router(workouts_router)
app.include_router(groups_router)
app.include_router(stats_router)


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
