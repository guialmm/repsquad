"""Fábricas de dados para os testes: criam registros válidos com o mínimo de código.

Uso:
    exercise = make_exercise(db)                         # tudo padrão
    exercise = make_exercise(db, equipment="dumbbell")   # muda só o que importa no teste

Cada chamada gera valores únicos (ex.: source_id), então dá para criar vários
no mesmo teste sem bater em restrição de unicidade. Novas tabelas ganham a sua
fábrica aqui (ex.: make_routine na #8).
"""

from datetime import datetime, timedelta
from itertools import count
from uuid import uuid4

from sqlalchemy.orm import Session

from app.groups.schemas import CODE_ALPHABET
from app.models import (
    Exercise,
    ExerciseAlias,
    ExerciseMuscle,
    ExerciseTranslation,
    Group,
    GroupMember,
    User,
    Workout,
)
from app.security import hash_password

# Senha de todos os usuários de teste. O hash é calculado uma vez só: o Argon2 é lento
# de propósito, e refazer a cada teste deixaria a suíte bem mais demorada.
TEST_PASSWORD = "senha-forte-123"
_TEST_PASSWORD_HASH = hash_password(TEST_PASSWORD)

_sequence = count(1)


def make_exercise(
    db: Session,
    *,
    name_pt: str | None = None,
    aliases: list[str] | None = None,
    primary_muscles: list[str] | None = None,
    secondary_muscles: list[str] | None = None,
    **overrides,
) -> Exercise:
    """Cria um exercício (e, se pedir, nome em pt-BR, sinônimos e músculos) e faz flush."""
    n = next(_sequence)
    data = {
        "source_id": f"Test_Exercise_{n}",
        "name": f"Test Exercise {n}",
        "category": "strength",
        "equipment": "barbell",
    } | overrides
    exercise = Exercise(**data)
    if name_pt is not None:
        exercise.translations.append(ExerciseTranslation(locale="pt-BR", name=name_pt))
    for alias in aliases or []:
        exercise.aliases.append(ExerciseAlias(locale="pt-BR", alias=alias))
    for muscle in primary_muscles or []:
        exercise.muscles.append(ExerciseMuscle(muscle=muscle, is_primary=True))
    for muscle in secondary_muscles or []:
        exercise.muscles.append(ExerciseMuscle(muscle=muscle, is_primary=False))
    db.add(exercise)
    db.flush()
    return exercise


def make_user(db: Session, *, password: str | None = None, **overrides) -> User:
    """Cria um usuário (senha TEST_PASSWORD, se não passar outra) e faz flush."""
    n = next(_sequence)
    data = {"name": f"Pessoa {n}", "email": f"pessoa{n}@exemplo.com"} | overrides
    password_hash = hash_password(password) if password else _TEST_PASSWORD_HASH
    user = User(**data, password_hash=password_hash)
    db.add(user)
    db.flush()
    return user


def _invite_code(n: int) -> str:
    """Código válido e único: "TEST" + `n` escrito com as letras e números do sorteio."""
    digits = ""
    for _ in range(4):
        n, rest = divmod(n, len(CODE_ALPHABET))
        digits = CODE_ALPHABET[rest] + digits
    return f"TEST{digits}"


def make_group(db: Session, creator: User, **overrides) -> Group:
    """Cria um grupo do modo turma, com quem criou já como membro, e faz flush."""
    n = next(_sequence)
    data = {"name": f"Grupo {n}", "invite_code": _invite_code(n), "weekly_goal": 6} | overrides
    group = Group(**data, created_by_id=creator.id)
    db.add(group)
    db.flush()
    db.add(GroupMember(group_id=group.id, user_id=creator.id))
    db.flush()
    return group


def make_workout(db: Session, owner: User, start_time: datetime, **overrides) -> Workout:
    """Cria um treino vazio de 1 hora que começa em `start_time` (com fuso) e faz flush."""
    data = {
        "owner_id": owner.id,
        "client_id": uuid4(),
        "name": "Treino",
        "start_time": start_time,
        "end_time": start_time + timedelta(hours=1),
    } | overrides
    workout = Workout(**data)
    db.add(workout)
    db.flush()
    return workout
