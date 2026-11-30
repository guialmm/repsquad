"""GET /health: o app usa para saber se a API está no ar; o deploy, para saber qual versão subiu."""

import pytest
from fastapi.testclient import TestClient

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
