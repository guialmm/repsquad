from collections.abc import Iterator

from sqlalchemy import Engine, create_engine
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker

from app.config import settings


def make_engine(url: str) -> Engine:
    """Engine do SQLAlchemy que funciona no Postgres local e no pool do Neon.

    - pool_pre_ping: o Neon desliga o banco ocioso; antes de usar uma conexão, testa se
      ela ainda está viva.
    - prepare_threshold=None: o psycopg não prepara consultas. Atrás do pool do Neon
      (PgBouncer), a consulta preparada pode sumir entre uma transação e outra.
    """
    return create_engine(url, pool_pre_ping=True, connect_args={"prepare_threshold": None})


engine = make_engine(settings.database_url)
SessionLocal = sessionmaker(bind=engine, autoflush=False, expire_on_commit=False)


class Base(DeclarativeBase):
    """Base de todas as tabelas (models) do SQLAlchemy."""


def get_session() -> Iterator[Session]:
    """Dependência do FastAPI: abre uma sessão por request e fecha no final."""
    with SessionLocal() as session:
        yield session
