"""Logs em JSON e Sentry sem dados pessoais (issue #56). Unitários: não usam banco."""

import json
import logging
import sys

import pytest
import sentry_sdk
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sentry_sdk.envelope import Envelope
from sentry_sdk.transport import Transport
from sqlalchemy import create_engine, text

from app.config import Settings
from app.observability import (
    DATABASE_ERROR_MESSAGE,
    REMOVED,
    ROUTE_NOT_FOUND,
    JsonFormatter,
    configure_logging,
    init_sentry,
    log_requests,
    scrub,
    scrub_event,
    sentry_environment,
    server_error_with_request_id,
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


def test_scrub_event_drops_body_cookies_headers_and_user():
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
    assert "headers" not in cleaned["request"]
    assert "user" not in cleaned
    assert EMAIL not in json.dumps(cleaned)
    assert TOKEN not in json.dumps(cleaned)


def test_scrub_event_removes_the_query_string_with_what_was_typed_in_search():
    event = {
        "transaction": "/exercises",
        "transaction_info": {"source": "route"},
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


# --- Caminho da requisição: o padrão da rota, nunca o que foi enviado (review #133) ------

# Texto que a pessoa poderia pôr no caminho (ex.: /exercises/<algo>).
TYPED = "-".join(["treino", "da", "ana"])


def _app_with_item_route() -> FastAPI:
    app = FastAPI()
    app.middleware("http")(log_requests)

    @app.get("/items/{item_id}")
    def item(item_id: str) -> dict:
        if item_id.startswith("erro"):
            raise RuntimeError("quebrou")
        return {}

    return app


def _request_record(caplog) -> logging.LogRecord:
    return next(r for r in caplog.records if r.name == "app.requests")


def test_request_log_records_the_route_pattern_not_the_sent_path(caplog):
    with caplog.at_level(logging.INFO, logger="app.requests"):
        TestClient(_app_with_item_route()).get(f"/items/{TYPED}")

    line = json.loads(JsonFormatter().format(_request_record(caplog)))
    assert line["path"] == "/items/{item_id}"
    assert TYPED not in json.dumps(line)


def test_request_log_uses_a_fixed_marker_when_no_route_matches(caplog):
    with caplog.at_level(logging.INFO, logger="app.requests"):
        response = TestClient(_app_with_item_route()).get(f"/nada/{TYPED}")

    assert response.status_code == 404
    assert _request_record(caplog).path == ROUTE_NOT_FOUND


def test_sentry_event_carries_the_route_pattern_not_the_sent_path(sentry_transport):
    client = TestClient(_app_with_item_route(), raise_server_exceptions=False)

    client.get(f"/items/erro-{TYPED}")
    sentry_sdk.flush()

    event = sentry_transport.events[0]
    assert event["request"]["url"].endswith("/items/{item_id}")
    assert TYPED not in json.dumps(event)


def test_scrub_event_replaces_a_raw_path_that_did_not_come_from_a_route():
    event = {
        "transaction": f"/nada/{TYPED}",
        "transaction_info": {"source": "url"},
        "request": {"url": f"http://testserver/nada/{TYPED}"},
    }

    cleaned = scrub_event(event)

    assert cleaned["transaction"] == ROUTE_NOT_FOUND
    assert cleaned["request"]["url"] == f"http://testserver/{ROUTE_NOT_FOUND}"


# --- Exceções do banco: só o tipo, sem a mensagem bruta (review #133) --------------------


def _database_error() -> BaseException:
    """Erro de verdade do SQLAlchemy, cuja mensagem traz os parâmetros (o nome)."""
    engine = create_engine("sqlite://")
    try:
        with engine.connect() as conn:
            conn.execute(text("SELECT x FROM tabela_que_nao_existe WHERE n = :n"), {"n": NAME})
    except Exception as error:
        return error
    raise AssertionError("a consulta deveria falhar")


def test_database_error_in_the_log_keeps_type_and_frames_but_not_the_message():
    error = _database_error()
    assert NAME in str(error)  # o problema: a mensagem bruta tem o valor
    record = logging.LogRecord("x", logging.ERROR, __file__, 1, "falhou", None, None)
    record.exc_info = (type(error), error, error.__traceback__)

    line = json.loads(JsonFormatter().format(record))

    assert "OperationalError" in line["exception"]
    assert "Traceback" in line["exception"]
    assert NAME not in line["exception"]


def test_database_error_reaches_sentry_with_type_only(sentry_transport):
    app = FastAPI()
    app.middleware("http")(log_requests)

    @app.get("/db")
    def db_route() -> None:
        raise _database_error()

    TestClient(app, raise_server_exceptions=False).get("/db")
    sentry_sdk.flush()

    event = sentry_transport.events[0]
    types = [value["type"] for value in event["exception"]["values"]]
    assert "OperationalError" in types
    db_errors = [v for v in event["exception"]["values"] if v["type"] == "OperationalError"]
    assert db_errors[0]["value"] == DATABASE_ERROR_MESSAGE
    assert NAME not in json.dumps(event)


def test_app_engine_hides_sql_parameters():
    from app.db import engine

    assert engine.hide_parameters is True


# --- Cabeçalhos e usuário fora do evento (review #133) ----------------------------------


def test_request_headers_never_reach_sentry(sentry_transport):
    app = FastAPI()
    app.middleware("http")(log_requests)

    @app.get("/boom")
    def boom() -> None:
        raise RuntimeError("quebrou")

    TestClient(app, raise_server_exceptions=False).get(
        "/boom", headers={"X-Nota-Livre": NAME, "User-Agent": f"app {SEARCH}"}
    )
    sentry_sdk.flush()

    event = sentry_transport.events[0]
    assert "headers" not in event["request"]
    assert NAME not in json.dumps(event)
    assert SEARCH not in json.dumps(event)


def test_scrub_event_drops_headers_and_the_whole_user_even_with_id():
    event = {
        "request": {"url": "http://x/", "headers": {"X-Nota-Livre": NAME}},
        "user": {"id": "42", "email": EMAIL},
    }

    cleaned = scrub_event(event)

    assert "headers" not in cleaned["request"]
    assert "user" not in cleaned


# --- O 500 inesperado também devolve o X-Request-ID (review #133) -------------------------


def _app_that_breaks() -> FastAPI:
    app = FastAPI()
    app.middleware("http")(log_requests)
    app.add_exception_handler(Exception, server_error_with_request_id)

    @app.get("/boom")
    def boom() -> None:
        raise RuntimeError("quebrou")

    return app


def test_unexpected_500_returns_the_request_id(caplog):
    client = TestClient(_app_that_breaks(), raise_server_exceptions=False)

    with caplog.at_level(logging.INFO, logger="app.requests"):
        response = client.get("/boom", headers={"X-Request-ID": "abc-12345678"})

    assert response.status_code == 500
    assert response.headers["X-Request-ID"] == "abc-12345678"
    record = _request_record(caplog)
    assert record.request_id == "abc-12345678"
    assert record.status == 500


def test_unexpected_error_still_reaches_whoever_is_above():
    """O tratador só monta a resposta: o erro continua subindo (uvicorn, Sentry, testes)."""
    client = TestClient(_app_that_breaks())

    with pytest.raises(RuntimeError):
        client.get("/boom")


def test_main_app_registers_the_500_handler():
    from app.main import app

    assert app.exception_handlers[Exception] is server_error_with_request_id


def test_unexpected_500_with_request_id_is_still_sent_to_sentry_once(sentry_transport):
    client = TestClient(_app_that_breaks(), raise_server_exceptions=False)

    response = client.get("/boom")
    sentry_sdk.flush()

    assert len(sentry_transport.events) == 1
    event = sentry_transport.events[0]
    assert event["exception"]["values"][-1]["type"] == "RuntimeError"
    assert event["tags"]["request_id"] == response.headers["X-Request-ID"]
