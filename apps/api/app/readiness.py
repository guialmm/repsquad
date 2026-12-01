"""Checagem de prontidão do /ready: o banco responde?

O Render chama o /ready a cada poucos segundos. Se o banco parar de responder, cada
chamada poderia deixar uma tentativa presa em segundo plano, e elas se acumulariam,
ocupando as conexões do cadastro e do login. Por isso:

- só UMA sondagem roda por vez: enquanto a anterior não termina, a resposta é "não";
- a sondagem usa uma conexão própria (NullPool), fora do pool da API;
- conectar e consultar têm prazo no próprio banco, então a sondagem sempre termina.
"""

import threading
from functools import cache

import anyio
from sqlalchemy import Engine, create_engine, text
from sqlalchemy.pool import NullPool

from app.config import settings

# Prazos dentro do banco. Juntos ficam abaixo do tempo em que o Render reinicia a API.
CONNECT_TIMEOUT_SECONDS = 2  # o libpq não aceita menos que 2
STATEMENT_TIMEOUT_MS = 2000

_in_flight = threading.Lock()


def make_probe_engine(url: str) -> Engine:
    """Engine só da sondagem: abre e fecha a conexão a cada uso, com prazo para conectar."""
    return create_engine(
        url,
        poolclass=NullPool,
        connect_args={"connect_timeout": CONNECT_TIMEOUT_SECONDS, "prepare_threshold": None},
    )


@cache
def get_probe_engine() -> Engine:
    return make_probe_engine(settings.database_url)


def probe_database(engine: Engine | None = None, query: str = "select 1") -> None:
    """Faz a consulta com prazo. Levanta erro do SQLAlchemy se o banco não responder."""
    with (engine or get_probe_engine()).connect() as connection, connection.begin():
        # SET LOCAL vale só nesta transação (funciona também atrás do pool do Neon).
        connection.execute(text(f"set local statement_timeout = {int(STATEMENT_TIMEOUT_MS)}"))
        connection.execute(text(query))


async def database_is_ready(timeout_seconds: float) -> bool:
    """True se o banco respondeu dentro do prazo. Nunca deixa duas sondagens rodando juntas."""
    if not _in_flight.acquire(blocking=False):
        return False  # a anterior ainda não terminou: o banco está lento ou fora

    done = threading.Event()
    result = {"ok": False}

    def worker() -> None:
        try:
            probe_database()
            result["ok"] = True
        except Exception:  # qualquer falha vira "não pronto"; o detalhe nunca sai na resposta
            result["ok"] = False
        finally:
            _in_flight.release()  # libera só quando a tentativa de verdade termina
            done.set()

    threading.Thread(target=worker, name="ready-probe", daemon=True).start()
    with anyio.move_on_after(timeout_seconds):
        while not done.is_set():
            await anyio.sleep(0.02)
    return done.is_set() and result["ok"]


def wait_until_idle(timeout_seconds: float) -> bool:
    """Espera a sondagem em andamento terminar (usado nos testes). True se terminou."""
    if not _in_flight.acquire(timeout=timeout_seconds):
        return False
    _in_flight.release()
    return True
