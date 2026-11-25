from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Configuração lida de variáveis de ambiente ou do arquivo .env."""

    model_config = SettingsConfigDict(env_file=".env", extra="ignore")

    database_url: str = "postgresql+psycopg://treinos:treinos@localhost:5432/treinos"
    # Valor só para desenvolvimento; em produção vem da variável JWT_SECRET (ver .env.example).
    jwt_secret: str = "dev-secret-so-para-desenvolvimento-troque-em-producao"  # noqa: S105
    # Validade do token de acesso. Sem "renovar token" na v1: ao vencer, a pessoa entra de novo.
    jwt_expire_days: int = 30
    cors_origins: list[str] = ["*"]


settings = Settings()
