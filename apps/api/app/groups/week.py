"""Semana do modo turma: de segunda 00:00 a domingo 23:59 em Brasília (America/Sao_Paulo).

Funções puras, sem banco. A segunda-feira de cada semana vem de `week_start`, a mesma
regra das estatísticas. Decisões: ADR 0010.
"""

from collections import Counter
from collections.abc import Iterable, Mapping
from datetime import UTC, date, datetime, timedelta

from app.workouts.stats import TIMEZONE, week_start

WEEK = timedelta(days=7)


def week_bounds(monday: date) -> tuple[datetime, datetime]:
    """Início (incluído) e fim (excluído) da semana: meia-noite de segunda em Brasília, em UTC.

    Em UTC, a diferença entre os dois é o tempo de verdade: numa semana com mudança de
    horário de verão, ela tem uma hora a mais ou a menos.
    """
    if monday.weekday() != 0:
        raise ValueError("A semana começa na segunda-feira.")
    start = datetime(monday.year, monday.month, monday.day, tzinfo=TIMEZONE)
    end_day = monday + WEEK
    end = datetime(end_day.year, end_day.month, end_day.day, tzinfo=TIMEZONE)
    return start.astimezone(UTC), end.astimezone(UTC)


def workouts_per_week(starts: Iterable[datetime]) -> Counter[date]:
    """Quantos treinos começaram em cada semana (chave: a segunda-feira)."""
    return Counter(week_start(moment) for moment in starts)


def streak(per_week: Mapping[date, int], *, goal: int, current_week: date) -> int:
    """Semanas seguidas em que o grupo bateu a meta, contando para trás a partir de agora.

    A semana atual entra quando a meta já foi batida. Enquanto não bate, ela ainda está em
    andamento e não quebra a sequência: a contagem começa na semana passada.
    """
    if goal < 1:
        raise ValueError("A meta precisa ser de pelo menos 1 treino.")
    week = current_week if per_week.get(current_week, 0) >= goal else current_week - WEEK
    count = 0
    while per_week.get(week, 0) >= goal:
        count += 1
        week -= WEEK
    return count
