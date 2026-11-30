from typing import Literal, Self

from pydantic import model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

# Só para desenvolvimento. Em produção a API se recusa a subir com ele (ver abaixo).
DEV_JWT_SECRET = "dev-secret-so-para-desenvolvimento-troque-em-producao"  # noqa: S105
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
    database_url: str = "postgresql+psycopg://treinos:treinos@localhost:5432/treinos"
    jwt_secret: str = DEV_JWT_SECRET
    # Validade do token de acesso. Sem "renovar token" na v1: ao vencer, a pessoa entra de novo.
    jwt_expire_days: int = 30
    cors_origins: list[str] = ["*"]

    @model_validator(mode="after")
    def refuse_insecure_secret_in_production(self) -> Self:
        """Com o segredo padrão (público no GitHub) ou curto, qualquer um forjaria tokens."""
        if self.environment != "production" and not self.render:
            return self
        if self.jwt_secret == DEV_JWT_SECRET:
            raise ValueError("Em produção, defina JWT_SECRET (o valor padrão é público).")
        if len(self.jwt_secret.encode()) < MIN_JWT_SECRET_BYTES:
            raise ValueError(f"Em produção, JWT_SECRET precisa de {MIN_JWT_SECRET_BYTES}+ bytes.")
        return self


settings = Settings()
