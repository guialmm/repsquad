"""Busca de exercícios por nome (pt-BR, original e sinônimos) com filtros e paginação."""

import re
import unicodedata

from sqlalchemy import String, and_, exists, func, or_, select
from sqlalchemy.orm import Session, selectinload
from sqlalchemy.sql.elements import ColumnElement

from app.exercises.catalog import Equipment, Muscle
from app.models import Exercise, ExerciseAlias, ExerciseMuscle, ExerciseTranslation

LOCALE = "pt-BR"

# Letras acentuadas e a versão sem acento, na mesma posição. O Postgres usa esta
# tabela (função translate) para comparar sem acento, sem precisar de extensão.
_ACCENTED = "áàâãäåéèêëíìîïóòôõöúùûüçñý"
_PLAIN = "aaaaaaeeeeiiiiooooouuuucny"


def normalize_search_text(text: str) -> str:
    """Tira acento, deixa minúsculo e junta espaços repetidos ("  Supino  INCLINADO " →
    "supino inclinado"). O banco faz o mesmo com os nomes (ver `_searchable`)."""
    # lower() antes e depois: algumas letras maiúsculas viram letra + acento ao baixar.
    decomposed = unicodedata.normalize("NFKD", text.lower())
    without_accents = "".join(c for c in decomposed if not unicodedata.combining(c))
    return re.sub(r"\s+", " ", without_accents.lower()).strip()


def _searchable(column) -> ColumnElement[str]:
    """Versão sem acento e minúscula de uma coluna, calculada no Postgres."""
    return func.translate(func.lower(column), _ACCENTED, _PLAIN, type_=String)


def _pt_name(exercise: Exercise) -> str | None:
    return next(
        (t.name for t in exercise.translations if t.locale == LOCALE and t.deleted_at is None),
        None,
    )


def display_name(exercise: Exercise) -> str:
    """Nome em pt-BR quando existe; senão o original da base."""
    return _pt_name(exercise) or exercise.name


def visible_exercises(owner_id: int | None) -> ColumnElement[bool]:
    public = Exercise.owner_id.is_(None)
    return public if owner_id is None else or_(public, Exercise.owner_id == owner_id)


def search_exercises(
    session: Session,
    *,
    owner_id: int | None = None,
    q: str | None = None,
    muscles: list[Muscle] | None = None,
    equipment: list[Equipment] | None = None,
    page: int = 1,
    limit: int = 20,
) -> tuple[list[Exercise], int]:
    """Devolve a página e o total, priorizando traduções pt-BR e exercícios próprios.

    - `q`: parte do nome em pt-BR, do nome original ou de um sinônimo, sem ligar para acento.
    - `muscles`: músculo primário ou secundário em qualquer um dos códigos (OU).
    - `equipment`: qualquer um dos equipamentos (OU). Músculo e equipamento juntos: E.
    """
    conditions: list[ColumnElement[bool]] = [
        Exercise.deleted_at.is_(None),
        visible_exercises(owner_id),
    ]

    term = normalize_search_text(q or "")
    if term:
        translation_match = exists().where(
            ExerciseTranslation.exercise_id == Exercise.id,
            ExerciseTranslation.deleted_at.is_(None),
            _searchable(ExerciseTranslation.name).contains(term, autoescape=True),
        )
        alias_match = exists().where(
            ExerciseAlias.exercise_id == Exercise.id,
            ExerciseAlias.deleted_at.is_(None),
            _searchable(ExerciseAlias.alias).contains(term, autoescape=True),
        )
        conditions.append(
            or_(
                _searchable(Exercise.name).contains(term, autoescape=True),
                translation_match,
                alias_match,
            )
        )
    if muscles:
        conditions.append(
            exists().where(
                ExerciseMuscle.exercise_id == Exercise.id,
                ExerciseMuscle.deleted_at.is_(None),
                ExerciseMuscle.muscle.in_([m.value for m in muscles]),
            )
        )
    if equipment:
        conditions.append(Exercise.equipment.in_([e.value for e in equipment]))

    pt_name = (
        select(ExerciseTranslation.name)
        .where(
            ExerciseTranslation.exercise_id == Exercise.id,
            ExerciseTranslation.locale == LOCALE,
            ExerciseTranslation.deleted_at.is_(None),
        )
        .limit(1)
        .scalar_subquery()
    )
    # O total vem na mesma consulta da página (count(*) OVER ()), para não repetir a busca.
    statement = (
        select(Exercise, func.count().over())
        .where(*conditions)
        .order_by(
            and_(pt_name.is_(None), Exercise.owner_id.is_(None)),
            func.lower(func.coalesce(pt_name, Exercise.name)),
            Exercise.id,
        )
        .offset((page - 1) * limit)
        .limit(limit)
        .options(selectinload(Exercise.translations), selectinload(Exercise.muscles))
    )
    rows = session.execute(statement).all()
    if rows:
        return [exercise for exercise, _ in rows], rows[0][1]
    # Página depois do fim não traz linha nenhuma, então o total precisa da contagem à parte.
    total = session.scalar(select(func.count()).select_from(Exercise).where(*conditions)) or 0
    return [], total
