import re
from typing import Literal, Self

from pydantic import field_validator, model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

# Só para desenvolvimento. Em produção a API se recusa a subir com ele (ver abaixo).
DEV_JWT_SECRET = "dev-secret-so-para-desenvolvimento-troque-em-producao"  # noqa: S105
# Banco do docker compose. Hospedada, a API se recusa a subir com ele (ver abaixo).
DEV_DATABASE_URL = "postgresql+psycopg://treinos:treinos@localhost:5432/treinos"
# HS256 pede uma chave de pelo menos 32 bytes (RFC 7518); menos que isso é fácil de adivinhar.
MIN_JWT_SECRET_BYTES = 32


class Settings(BaseSettings):
    """Configuração lida de variáveis de ambiente ou do arquivo .env."""

    # hide_input_in_errors: o erro não imprime os valores (a URL do banco tem senha).
    model_config = SettingsConfigDict(env_file=".env", extra="ignore", hide_input_in_errors=True)

    # "production" no Render; ativa as travas de segurança abaixo.
    environment: Literal["development", "production"] = "development"
    # O próprio Render define RENDER=true em todo serviço. Serve de segunda trava: se alguém
    # esquecer o ENVIRONMENT, a API hospedada continua recusando o segredo padrão.
    render: bool = False
    # Commit que está no ar (o Render define sozinho). Aparece no /health.
    render_git_commit: str | None = None
    database_url: str = DEV_DATABASE_URL
    jwt_secret: str = DEV_JWT_SECRET
    # Validade do token de acesso. Sem "renovar token" na v1: ao vencer, a pessoa entra de novo.
    jwt_expire_days: int = 30
    cors_origins: list[str] = ["*"]
    # Relatório de erros (Sentry). Sem DSN, nada é enviado: é o normal na sua máquina.
    sentry_dsn: str | None = None
    # Nome do ambiente no Sentry ("dev" ou "production"). Vazio: vem do ENVIRONMENT.
    sentry_environment: str | None = None
    # Menor versão do app aceita ("1.2.0"). Abaixo dela a API responde 426 e o app pede
    # para atualizar. Vazio: aceita qualquer versão. Ver app/app_version.py.
    min_app_version: str | None = None

    @field_validator("min_app_version")
    @classmethod
    def check_min_app_version(cls, value: str | None) -> str | None:
        """Vazio desliga a trava; um valor mal escrito impede a API de subir."""
        if value is None or not value.strip():
            return None
        if re.fullmatch(r"\d{1,9}\.\d{1,9}\.\d{1,9}", value.strip()) is None:
            raise ValueError('MIN_APP_VERSION precisa ser no formato "1.2.0".')
        return value.strip()

    resend_api_key: str | None = None
    password_reset_from_email: str | None = None

    @model_validator(mode="after")
    def refuse_unsafe_defaults_when_hosted(self) -> Self:
        """Hospedada (produção ou Render), a API não sobe com os valores de desenvolvimento.

        Sem DATABASE_URL, ela tentaria o banco local e cairia só na primeira requisição.
        Com o JWT_SECRET padrão (público no GitHub) ou curto, qualquer um forjaria tokens.
        """
        if self.environment != "production" and not self.render:
            return self
        if self.database_url == DEV_DATABASE_URL:
            raise ValueError("Defina DATABASE_URL (a URL do Neon); o padrão é o banco local.")
        if self.jwt_secret == DEV_JWT_SECRET:
            raise ValueError("Em produção, defina JWT_SECRET (o valor padrão é público).")
        if len(self.jwt_secret.encode()) < MIN_JWT_SECRET_BYTES:
            raise ValueError(f"Em produção, JWT_SECRET precisa de {MIN_JWT_SECRET_BYTES}+ bytes.")
        return self


settings = Settings()
