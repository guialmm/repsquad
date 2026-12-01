"""Em produção, a API não sobe com o JWT_SECRET padrão nem com um segredo curto."""

import pytest
from pydantic import ValidationError

from app.config import DEV_JWT_SECRET, Settings

STRONG_SECRET = "x" * 32
NEON_URL = "postgresql+psycopg://app:senha@ep-exemplo.neon.tech/app?sslmode=require"


@pytest.fixture(autouse=True)
def clean_environment(monkeypatch):
    """Cada teste começa sem as variáveis da máquina (ou do CI) que mudam a configuração."""
    for name in ("ENVIRONMENT", "RENDER", "JWT_SECRET", "DATABASE_URL"):
        monkeypatch.delenv(name, raising=False)


def make_settings(**values) -> Settings:
    """Settings sem ler o .env da máquina, para o teste não depender dele."""
    return Settings(_env_file=None, **values)


def test_development_accepts_the_default_secret():
    settings = make_settings()

    assert settings.environment == "development"
    assert settings.jwt_secret == DEV_JWT_SECRET


@pytest.mark.parametrize(
    "secret",
    [DEV_JWT_SECRET, "x" * 31, "ç" * 15],  # padrão; 31 bytes; 30 bytes com cara de 15 letras
    ids=["padrao", "31-bytes", "acentos-contam-bytes"],
)
def test_production_refuses_insecure_secret(secret):
    with pytest.raises(ValidationError, match="JWT_SECRET"):
        make_settings(environment="production", jwt_secret=secret, database_url=NEON_URL)


def test_production_accepts_a_long_secret():
    settings = make_settings(
        environment="production", jwt_secret=STRONG_SECRET, database_url=NEON_URL
    )

    assert settings.jwt_secret == STRONG_SECRET


def test_production_without_jwt_secret_variable_does_not_start(monkeypatch):
    """O caso real do deploy: ENVIRONMENT=production e alguém esqueceu o JWT_SECRET."""
    monkeypatch.setenv("ENVIRONMENT", "production")
    monkeypatch.setenv("DATABASE_URL", NEON_URL)

    with pytest.raises(ValidationError, match="JWT_SECRET"):
        make_settings()


def test_on_render_without_environment_variable_the_default_secret_is_refused(monkeypatch):
    """Esqueceram o ENVIRONMENT no Render: o RENDER=true que o próprio Render define já trava."""
    monkeypatch.setenv("RENDER", "true")
    monkeypatch.setenv("DATABASE_URL", NEON_URL)

    with pytest.raises(ValidationError, match="JWT_SECRET"):
        make_settings()


def test_on_render_a_long_secret_is_accepted(monkeypatch):
    monkeypatch.setenv("RENDER", "true")

    settings = make_settings(jwt_secret=STRONG_SECRET, database_url=NEON_URL)

    assert settings.jwt_secret == STRONG_SECRET


@pytest.mark.parametrize(
    "hosted", [{"environment": "production"}, {"render": True}], ids=["production", "render"]
)
def test_hosted_api_refuses_the_local_database_default(hosted):
    """Esqueceram o DATABASE_URL no Render: a API não sobe tentando o Postgres local."""
    with pytest.raises(ValidationError, match="DATABASE_URL"):
        make_settings(jwt_secret=STRONG_SECRET, **hosted)


def test_hosted_api_accepts_a_real_database_url():
    settings = make_settings(
        environment="production", jwt_secret=STRONG_SECRET, database_url=NEON_URL
    )

    assert settings.database_url == NEON_URL


def test_error_does_not_print_the_secrets():
    """O log do deploy não pode mostrar a senha do banco nem o segredo recusado."""
    with pytest.raises(ValidationError) as error:
        make_settings(
            environment="production",
            jwt_secret="curto-demais",
            database_url="postgresql+psycopg://app:senha-do-banco@db.exemplo.com/app",
        )

    assert "senha-do-banco" not in str(error.value)
    assert "curto-demais" not in str(error.value)


def test_unknown_environment_is_refused():
    with pytest.raises(ValidationError):
        make_settings(environment="prod")
