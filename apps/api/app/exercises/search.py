"""Busca de exercícios por nome (pt-BR, original e sinônimos) com filtros e paginação."""

import re
import unicodedata
from difflib import get_close_matches

from sqlalchemy import String, and_, case, exists, func, literal, or_, select
from sqlalchemy.orm import Session, selectinload
from sqlalchemy.sql.elements import ColumnElement

from app.exercises.catalog import Equipment, Muscle
from app.exercises.popular import POPULAR_SOURCE_IDS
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


# Palavras que não ajudam a achar: "supino com halteres" tem que achar "supino reto com halteres".
_FILLER_WORDS = {"a", "o", "e", "de", "do", "da", "com", "na", "no", "em", "para", "pra", "ao"}
_MIN_TYPO_LENGTH = 4  # palavra curta demais para adivinhar o que a pessoa quis dizer
_TYPO_CUTOFF = 0.75  # 0 a 1: quanto a palavra precisa se parecer com uma que existe


_POPULAR_RANK = {source_id: rank for rank, source_id in enumerate(POPULAR_SOURCE_IDS)}


def _singular(word: str) -> str:
    if len(word) > 5 and word.endswith("es"):
        return word[:-2]
    return word[:-1] if len(word) > 4 and word.endswith("s") else word


def query_tokens(text: str) -> list[str]:
    """Palavras da busca, sem acento, sem "com/de/na" e no singular ("halteres" → "halter").

    A comparação é por trecho, então "halter" acha "halter" e "halteres"."""
    tokens = [t for t in normalize_search_text(text).split() if t not in _FILLER_WORDS]
    return [_singular(t) for t in tokens]


def correct_typos(tokens: list[str], vocabulary: set[str]) -> list[str]:
    """Troca cada palavra que a biblioteca não conhece pela mais parecida que ela conhece."""
    corrected = []
    for token in tokens:
        known = len(token) < _MIN_TYPO_LENGTH or any(token in word for word in vocabulary)
        close = [] if known else get_close_matches(token, vocabulary, n=1, cutoff=_TYPO_CUTOFF)
        corrected.append(close[0] if close else token)
    return corrected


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

    - `q`: palavras do nome em pt-BR, do nome original ou de um sinônimo, em qualquer ordem e
      sem ligar para acento. Se nada casar, tenta de novo corrigindo erros de digitação.
    - Ordem: nome em pt-BR antes do original, nome exato do que foi digitado, populares
      (`popular.py`) e depois A–Z.
    - `muscles`: músculo primário ou secundário em qualquer um dos códigos (OU).
    - `equipment`: qualquer um dos equipamentos (OU). Músculo e equipamento juntos: E.
    """
    conditions: list[ColumnElement[bool]] = [
        Exercise.deleted_at.is_(None),
        visible_exercises(owner_id),
    ]

    tokens = query_tokens(q or "")
    filters = list(conditions)
    if muscles:
        filters.append(
            exists().where(
                ExerciseMuscle.exercise_id == Exercise.id,
                ExerciseMuscle.deleted_at.is_(None),
                ExerciseMuscle.muscle.in_([m.value for m in muscles]),
            )
        )
    if equipment:
        filters.append(Exercise.equipment.in_([e.value for e in equipment]))

    term = normalize_search_text(q or "")
    items, total = _page(session, [*filters, *_token_conditions(tokens)], page, limit, term)
    if total or not tokens:
        return items, total
    # Nada achado: pode ser erro de digitação. Troca as palavras desconhecidas pelas parecidas.
    fixed = correct_typos(tokens, _vocabulary(session, owner_id))
    if fixed == tokens:
        return items, total
    return _page(session, [*filters, *_token_conditions(fixed)], page, limit, " ".join(fixed))


def _token_conditions(tokens: list[str]) -> list[ColumnElement[bool]]:
    """Cada palavra tem que aparecer no nome, na tradução ou num sinônimo (em qualquer ordem)."""
    return [
        or_(
            _searchable(Exercise.name).contains(token, autoescape=True),
            exists().where(
                ExerciseTranslation.exercise_id == Exercise.id,
                ExerciseTranslation.deleted_at.is_(None),
                _searchable(ExerciseTranslation.name).contains(token, autoescape=True),
            ),
            exists().where(
                ExerciseAlias.exercise_id == Exercise.id,
                ExerciseAlias.deleted_at.is_(None),
                _searchable(ExerciseAlias.alias).contains(token, autoescape=True),
            ),
        )
        for token in tokens
    ]


def _vocabulary(session: Session, owner_id: int | None) -> set[str]:
    """Todas as palavras dos nomes e sinônimos que a pessoa enxerga, sem acento."""
    visible = [Exercise.deleted_at.is_(None), visible_exercises(owner_id)]
    texts = [
        select(Exercise.name).where(*visible),
        select(ExerciseTranslation.name)
        .join(Exercise)
        .where(*visible, ExerciseTranslation.deleted_at.is_(None)),
        select(ExerciseAlias.alias)
        .join(Exercise)
        .where(*visible, ExerciseAlias.deleted_at.is_(None)),
    ]
    return {
        word
        for statement in texts
        for text in session.scalars(statement)
        for word in normalize_search_text(text).split()
    }


def _exact_match(term: str) -> ColumnElement[bool]:
    """O texto digitado é, por inteiro, o nome (pt-BR ou original) ou um sinônimo."""
    return or_(
        _searchable(Exercise.name) == term,
        exists().where(
            ExerciseTranslation.exercise_id == Exercise.id,
            ExerciseTranslation.deleted_at.is_(None),
            _searchable(ExerciseTranslation.name) == term,
        ),
        exists().where(
            ExerciseAlias.exercise_id == Exercise.id,
            ExerciseAlias.deleted_at.is_(None),
            _searchable(ExerciseAlias.alias) == term,
        ),
    )


def _page(
    session: Session, conditions: list[ColumnElement[bool]], page: int, limit: int, term: str = ""
) -> tuple[list[Exercise], int]:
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
            # Nome ou sinônimo igual ao que foi digitado vem antes de tudo (só com texto).
            case((_exact_match(term), 0), else_=1) if term else literal(0),
            # Populares sobem, na ordem da lista; o resto segue em ordem alfabética.
            case(_POPULAR_RANK, value=Exercise.source_id, else_=len(_POPULAR_RANK)),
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
