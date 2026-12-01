"""GET /health: o app usa para saber se a API está no ar; o deploy, para saber qual versão subiu."""

import threading
import time

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.exc import OperationalError
from sqlalchemy.pool import NullPool

from app import main, readiness
from app.config import settings
from app.main import app
from tests.conftest import get_test_database_url


def _test_url() -> str:
    return get_test_database_url().render_as_string(hide_password=False)


@pytest.fixture
def health():
    return lambda: TestClient(app).get("/health")


def test_health_returns_ok_without_version_on_your_machine(health, monkeypatch):
    monkeypatch.setattr(settings, "render_git_commit", None)

    response = health()

    assert response.status_code == 200
    assert response.json() == {"status": "ok", "version": None}


def test_health_shows_the_commit_running_on_render(health, monkeypatch):
    """O Render define RENDER_GIT_COMMIT; o teste pós-deploy compara com o commit enviado."""
    monkeypatch.setattr(settings, "render_git_commit", "81437f1c0ffee" + "0" * 27)

    assert health().json() == {"status": "ok", "version": "81437f1c0ffee" + "0" * 27}


def test_ready_answers_ok_with_the_commit_when_the_database_answers(pg_engine, monkeypatch):
    """/ready é o que o Render e o deploy usam: só fica "ok" se o banco responde."""
    probe_engine = readiness.make_probe_engine(_test_url())
    monkeypatch.setattr(readiness, "get_probe_engine", lambda: probe_engine)
    monkeypatch.setattr(settings, "render_git_commit", "abc123")

    response = TestClient(app).get("/ready")

    assert response.status_code == 200
    assert response.json() == {"status": "ok", "version": "abc123"}


def test_ready_returns_503_without_details_when_the_database_fails(monkeypatch):
    def database_down():
        raise OperationalError("select 1", {}, Exception("senha errada para o usuário app"))

    monkeypatch.setattr(readiness, "probe_database", database_down)

    response = TestClient(app).get("/ready")

    assert response.status_code == 503
    assert response.json() == {"detail": "Banco de dados indisponível."}
    assert "senha" not in response.text


@pytest.fixture
def stuck_probe(monkeypatch):
    """Sondagem presa (banco que não responde) até o teste soltar. Conta quantas começaram."""
    release = threading.Event()
    started = []

    def probe():
        started.append(time.monotonic())
        release.wait(5)

    monkeypatch.setattr(main, "READY_TIMEOUT_SECONDS", 0.2)
    monkeypatch.setattr(readiness, "probe_database", probe)
    yield release, started
    release.set()
    readiness.wait_until_idle(5)


def test_ready_gives_up_quickly_when_the_database_hangs(stuck_probe):
    """Banco sem resposta (ex.: endereço errado): 503 no prazo, sem travar o health check."""
    began = time.monotonic()
    response = TestClient(app).get("/ready")

    assert response.status_code == 503
    assert time.monotonic() - began < 1.5


def test_a_stuck_probe_does_not_let_new_ones_pile_up(stuck_probe):
    """Depois do 503, a sondagem anterior continua presa: a próxima checagem responde 503
    na hora, sem abrir outra conexão (senão elas se acumulam a cada health check)."""
    release, started = stuck_probe
    client = TestClient(app)

    assert client.get("/ready").status_code == 503
    began = time.monotonic()
    assert client.get("/ready").status_code == 503
    assert time.monotonic() - began < 0.15  # nem esperou o prazo
    assert len(started) == 1

    release.set()  # o banco "volta": a sondagem presa termina
    assert readiness.wait_until_idle(5)
    assert client.get("/ready").status_code == 200  # agora sim, uma sondagem nova
    assert len(started) == 2


def test_probe_uses_its_own_connection_with_timeouts(pg_engine, monkeypatch):
    """A sondagem não usa o pool do login (NullPool) e tem prazo para a consulta."""
    probe_engine = readiness.make_probe_engine(_test_url())
    monkeypatch.setattr(readiness, "STATEMENT_TIMEOUT_MS", 100)

    assert isinstance(probe_engine.pool, NullPool)
    readiness.probe_database(probe_engine)  # select 1 responde
    with pytest.raises(OperationalError, match="statement timeout"):
        readiness.probe_database(probe_engine, query="select pg_sleep(1)")
