"""GET /health: o app usa para saber se a API está no ar; o deploy, para saber qual versão subiu."""

import time

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.exc import OperationalError

from app import db, main
from app.config import settings
from app.main import app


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
    monkeypatch.setattr(db, "engine", pg_engine)  # o Postgres de teste, de verdade
    monkeypatch.setattr(settings, "render_git_commit", "abc123")

    response = TestClient(app).get("/ready")

    assert response.status_code == 200
    assert response.json() == {"status": "ok", "version": "abc123"}


def test_ready_returns_503_without_details_when_the_database_fails(monkeypatch):
    def database_down():
        raise OperationalError("select 1", {}, Exception("senha errada para o usuário app"))

    monkeypatch.setattr(main, "_database_answers", database_down)

    response = TestClient(app).get("/ready")

    assert response.status_code == 503
    assert response.json() == {"detail": "Banco de dados indisponível."}
    assert "senha" not in response.text


def test_ready_gives_up_quickly_when_the_database_hangs(monkeypatch):
    """Banco sem resposta (ex.: endereço errado): 503 no prazo, sem travar o health check."""
    monkeypatch.setattr(main, "READY_TIMEOUT_SECONDS", 0.2)
    monkeypatch.setattr(main, "_database_answers", lambda: time.sleep(2))

    started = time.monotonic()
    response = TestClient(app).get("/ready")

    assert response.status_code == 503
    assert time.monotonic() - started < 1.5
