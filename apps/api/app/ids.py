"""Limites dos ids e números inteiros que vão para o banco."""

from typing import Annotated

from pydantic import Field

MAX_INT = 2147483647
"""Maior valor de uma coluna `integer` do Postgres: acima dele, a consulta dá erro 500."""

ResourceId = Annotated[int, Field(gt=0, le=MAX_INT)]
