"""Logs em JSON e Sentry sem dados pessoais (issue #56). Unitários: não usam banco."""

import json
import logging
import sys

import pytest
import sentry_sdk
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, text
from sentry_sdk.envelope import Envelope
from sentry_sdk.transport import Transport

from app.config import Settings
from app.observability import (
    REMOVED,
    JsonFormatter,
    configure_logging,
    init_sentry,
    log_requests,
    scrub,
    scrub_event,
    sentry_environment,
)

EMAIL = "ana@exemplo.com"
PASSWORD = "senha-super-secreta"
TOKEN = "eyJhbGciOiJIUzI1NiJ9.abc.def"
FAKE_DSN = "https://chave@o0.ingest.sentry.io/0"
# Montado aos pedaços: o Sentry manda as linhas de código em volta do erro, e o termo não
# pode estar escrito por inteiro no código do teste.
SEARCH = "-".join(["supino", "da", "ana"])
# Mesmo cuidado: um nome que só aparece nos parâmetros de uma consulta SQL.
NAME = "".join(["Ana", "Beatriz", "Silva"])


# --- Filtro de dados pessoais -----------------------------------------------------------


def test_scrub_removes_password_token_and_email_fields_at_any_depth():
    data = {
        "password": PASSWORD,
        "senha": PASSWORD,
        "access_token": TOKEN,
        "email": EMAIL,
        "nested": [{"new_password": PASSWORD, "reps": 8}],
        "weight_kg": 100,
    }

    assert scrub(data) == {
        "password": REMOVED,
        "senha": REMOVED,
        "access_token": REMOVED,
        "email": REMOVED,
        "nested": [{"new_password": REMOVED, "reps": 8}],
        "weight_kg": 100,
    }


def test_scrub_removes_email_and_bearer_token_inside_free_text():
    text = f"login falhou para {EMAIL} com Authorization: Bearer {TOKEN}"

    cleaned = scrub(text)

    assert EMAIL not in cleaned
    assert TOKEN not in cleaned
    assert "login falhou para" in cleaned


def test_scrub_removes_sensitive_headers_given_as_pairs():
    headers = [["Authorization", f"Bearer {TOKEN}"], ["Cookie", "s=1"], ["Accept", "json"]]

    assert scrub(headers) == [["Authorization", REMOVED], ["Cookie", REMOVED], ["Accept", "json"]]


def test_scrub_event_drops_body_cookies_and_keeps_only_user_id():
    event = {
        "request": {
            "url": "https://api/auth/login",
            "headers": {"Authorization": f"Bearer {TOKEN}", "User-Agent": "app"},
            "cookies": {"session": "abc"},
            "data": {"email": EMAIL, "password": PASSWORD, "name": "Ana"},
        },
        "user": {"id": "42", "email": EMAIL, "ip_address": "10.0.0.1", "username": "ana"},
        "exception": {"values": [{"type": "ValueError", "value": f"e-mail {EMAIL} inválido"}]},
    }

    cleaned = scrub_event(event, {})

    assert "data" not in cleaned["request"]
    assert "cookies" not in cleaned["request"]
    assert cleaned["request"]["headers"] == {"Authorization": REMOVED, "User-Agent": "app"}
    assert cleaned["user"] == {"id": "42"}
    assert EMAIL not in json.dumps(cleaned)
    assert TOKEN not in json.dumps(cleaned)


def test_scrub_event_removes_the_query_string_with_what_was_typed_in_search():
    event = {
        "request": {
            "url": "https://api/exercises?q=supino+da+ana#topo",
            "query_string": "q=supino+da+ana",
        },
        "breadcrumbs": {"values": [{"data": {"url": "https://api/exercises?q=supino"}}]},
    }

    cleaned = scrub_event(event)

    assert cleaned["request"]["url"] == "https://api/exercises"
    assert cleaned["request"]["query_string"] == REMOVED
    assert cleaned["breadcrumbs"]["values"][0]["data"]["url"] == "https://api/exercises"
    assert "supino" not in json.dumps(cleaned)


def test_scrub_event_without_user_id_drops_the_whole_user():
    assert scrub_event({"user": {"ip_address": "10.0.0.1"}})["user"] == {}


# --- Liga e desliga ---------------------------------------------------------------------


def test_without_dsn_sentry_is_not_initialized(monkeypatch):
    calls = []
    monkeypatch.setattr(sentry_sdk, "init", lambda *a, **kw: calls.append(kw))

    assert init_sentry(Settings(sentry_dsn=None)) is False
    assert calls == []


@pytest.mark.parametrize(
    ("environment", "sentry_env", "expected"),
    [
        ("development", None, "dev"),
        ("production", None, "production"),
        ("development", "staging", "staging"),
    ],
)
def test_sentry_environment_comes_from_variables(environment, sentry_env, expected):
    settings = Settings(environment="development", sentry_environment=sentry_env)
    settings.environment = environment  # sem passar pela trava de produção (não é o foco)

    assert sentry_environment(settings) == expected


# --- Erro forçado chega ao Sentry sem dados pessoais (envio simulado) -------------------


class CapturingTransport(Transport):
    """No lugar da internet: guarda o que seria enviado ao Sentry."""

    def __init__(self):
        super().__init__()
        self.events: list[dict] = []

    def capture_envelope(self, envelope: Envelope) -> None:
        for item in envelope.items:
            if item.type == "event":
                self.events.append(item.payload.json)


@pytest.fixture
def sentry_transport():
    transport = CapturingTransport()
    assert init_sentry(Settings(sentry_dsn=FAKE_DSN, sentry_environment="dev"), transport)
    yield transport
    sentry_sdk.get_client().close()
    sentry_sdk.init(dsn=None)  # volta ao normal: desligado


def test_forced_error_reaches_sentry_without_personal_data(sentry_transport):
    app = FastAPI()
    app.middleware("http")(log_requests)

    @app.post("/boom")
    async def boom(body: dict, q: str = "") -> None:
        # Como no cadastro: uma consulta com o nome antes do erro. O Sentry grava as
        # consultas como breadcrumbs; os valores (o nome) não podem ir junto.
        engine = create_engine("sqlite://")
        with engine.connect() as conn:
            conn.execute(text("SELECT :name AS name"), {"name": body["name"]})
        raise RuntimeError(f"falhou para {body['email']}")

    client = TestClient(app, raise_server_exceptions=False)
    response = client.post(
        f"/boom?q={SEARCH}&email={EMAIL}",
        json={"email": EMAIL, "password": PASSWORD, "name": NAME},
        headers={"Authorization": f"Bearer {TOKEN}", "Cookie": f"session={TOKEN}"},
    )
    sentry_sdk.flush()

    assert response.status_code == 500
    assert len(sentry_transport.events) == 1
    event = sentry_transport.events[0]
    assert event["environment"] == "dev"
    assert event["exception"]["values"][-1]["type"] == "RuntimeError"
    assert event["tags"]["request_id"]
    sent = json.dumps(event)
    assert any(
        "SELECT" in (crumb.get("message") or "") for crumb in event["breadcrumbs"]["values"]
    ), "a consulta deveria aparecer, só que sem os valores"
    for secret in (EMAIL, PASSWORD, TOKEN, SEARCH, NAME):
        assert secret not in sent


# --- Logs em JSON -----------------------------------------------------------------------


def test_request_log_is_json_with_agreed_fields_and_no_personal_data(caplog):
    app = FastAPI()
    app.middleware("http")(log_requests)

    @app.get("/ping")
    def ping() -> dict:
        return {"ok": True}

    with caplog.at_level(logging.INFO, logger="app.requests"):
        response = TestClient(app).get(
            "/ping?q=" + EMAIL, headers={"Authorization": f"Bearer {TOKEN}"}
        )

    record = next(r for r in caplog.records if r.name == "app.requests")
    line = json.loads(JsonFormatter().format(record))
    assert line["level"] == "info"
    assert line["method"] == "GET"
    assert line["path"] == "/ping"
    assert line["status"] == 200
    assert isinstance(line["duration_ms"], float)
    assert line["request_id"] == response.headers["X-Request-ID"]
    assert {"time", "message", "logger"} <= line.keys()
    assert EMAIL not in json.dumps(line)
    assert TOKEN not in json.dumps(line)


def test_request_id_from_the_app_is_kept_and_invalid_one_is_replaced():
    app = FastAPI()
    app.middleware("http")(log_requests)
    app.get("/ping")(lambda: {})
    client = TestClient(app)

    kept = client.get("/ping", headers={"X-Request-ID": "abc-12345678"})
    replaced = client.get("/ping", headers={"X-Request-ID": "x\ninjetado"})

    assert kept.headers["X-Request-ID"] == "abc-12345678"
    assert replaced.headers["X-Request-ID"] != "x\ninjetado"
    assert len(replaced.headers["X-Request-ID"]) == 32


def test_server_error_is_logged_as_error_with_status_500(caplog):
    app = FastAPI()
    app.middleware("http")(log_requests)

    @app.get("/boom")
    def boom() -> None:
        raise RuntimeError("quebrou")

    with caplog.at_level(logging.INFO, logger="app.requests"):
        TestClient(app, raise_server_exceptions=False).get("/boom")

    record = next(r for r in caplog.records if r.name == "app.requests")
    assert record.levelno == logging.ERROR
    assert record.status == 500


def test_json_formatter_scrubs_message_and_exception():
    try:
        raise ValueError(f"e-mail {EMAIL}")
    except ValueError:
        record = logging.LogRecord("x", logging.ERROR, __file__, 1, f"oi {EMAIL}", None, None)
        record.exc_info = sys.exc_info()

    line = json.loads(JsonFormatter().format(record))

    assert EMAIL not in json.dumps(line)
    assert "ValueError" in line["exception"]


def test_configure_logging_turns_everything_into_json_and_drops_uvicorn_access_log():
    root = logging.getLogger()
    access = logging.getLogger("uvicorn.access")
    saved = (root.handlers[:], root.level, access.disabled)
    try:
        configure_logging()

        assert access.disabled is True
        assert isinstance(root.handlers[0].formatter, JsonFormatter)
        assert logging.getLogger("uvicorn.error").propagate is True
    finally:
        root.handlers, access.disabled = saved[0], saved[2]
        root.setLevel(saved[1])
