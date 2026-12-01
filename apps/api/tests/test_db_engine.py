"""O engine da API funciona atrás do pool do Neon (PgBouncer em modo transação)."""

from sqlalchemy import text

from app.db import make_engine
from tests.conftest import get_test_database_url


def test_engine_never_prepares_statements(pg_engine):
    """O psycopg prepara uma consulta depois de algumas repetições. Atrás do pool do Neon,
    cada transação pode cair numa conexão diferente, e a consulta preparada some
    ("prepared statement does not exist"). Por isso a API desliga a preparação."""
    engine = make_engine(get_test_database_url().render_as_string(hide_password=False))
    try:
        with engine.connect() as connection:
            for _ in range(10):  # mais que o limite padrão do psycopg (5)
                assert connection.execute(text("select 1")).scalar() == 1
            assert connection.connection.driver_connection.prepare_threshold is None
    finally:
        engine.dispose()
