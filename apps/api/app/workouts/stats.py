"""Estatísticas do treino: séries por grupo muscular em cada semana.

Funções puras, sem banco. O endpoint (#17) busca as séries feitas pela pessoa e chama
`weekly_sets`. A semana vai de segunda a domingo no horário de Brasília (decisão do
design), e cada série conta 1 para o músculo primário e 0,5 para cada secundário.
"""

from collections import defaultdict
from collections.abc import Iterable
from dataclasses import dataclass
from datetime import date, datetime, timedelta
from decimal import Decimal
from zoneinfo import ZoneInfo

TIMEZONE = ZoneInfo("America/Sao_Paulo")
PRIMARY_WEIGHT = Decimal(1)
SECONDARY_WEIGHT = Decimal("0.5")


@dataclass(frozen=True)
class StatSet:
    """Uma série feita, com o horário de início do treino e os músculos do exercício."""

    start_time: datetime
    primary_muscles: tuple[str, ...]
    secondary_muscles: tuple[str, ...] = ()
    set_type: str = "normal"  # normal, warmup, failure ou drop


def week_start(moment: datetime) -> date:
    """A segunda-feira (em Brasília) da semana em que `moment` cai."""
    if moment.tzinfo is None or moment.utcoffset() is None:
        raise ValueError("O horário precisa ter fuso (timestamptz).")
    local = moment.astimezone(TIMEZONE).date()
    return local - timedelta(days=local.weekday())


def weekly_sets(sets: Iterable[StatSet]) -> dict[date, dict[str, Decimal]]:
    """Séries por músculo em cada semana, da mais antiga para a mais nova.

    Aquecimento não conta. Semanas sem nenhuma série contada não aparecem.
    """
    weeks: dict[date, dict[str, Decimal]] = defaultdict(lambda: defaultdict(Decimal))
    for item in sets:
        if item.set_type == "warmup":
            continue
        week = week_start(item.start_time)
        for muscle in item.primary_muscles:
            weeks[week][muscle] += PRIMARY_WEIGHT
        for muscle in item.secondary_muscles:
            weeks[week][muscle] += SECONDARY_WEIGHT
    return {week: dict(weeks[week]) for week in sorted(weeks) if weeks[week]}
