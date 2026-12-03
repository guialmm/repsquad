"""Quais exercícios a pessoa pode colocar numa rotina, num treino ou num ranking."""

from sqlalchemy import or_
from sqlalchemy.sql.elements import ColumnElement

from app.models import Exercise


def usable_exercises(owner_id: int) -> ColumnElement[bool]:
    """Filtro: exercício da biblioteca (tem `source_id`) ou criado pela própria pessoa.

    Não confere `deleted_at`: quem usa junta com `Exercise.deleted_at.is_(None)`.
    """
    return or_(Exercise.source_id.is_not(None), Exercise.owner_id == owner_id)
