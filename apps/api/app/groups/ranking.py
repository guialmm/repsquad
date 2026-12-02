"""Ranking do modo turma: quem tem o maior 1RM estimado num exercício. Funções puras."""

from collections.abc import Iterable
from dataclasses import dataclass
from decimal import Decimal


@dataclass(frozen=True)
class Contender:
    """Um membro do grupo e a melhor marca dele no exercício (None: nunca fez)."""

    user_id: int
    name: str
    estimated_1rm_kg: Decimal | None


@dataclass(frozen=True)
class RankingEntry:
    position: int
    user_id: int
    name: str
    estimated_1rm_kg: Decimal


def rank(contenders: Iterable[Contender]) -> list[RankingEntry]:
    """Do maior 1RM para o menor. Quem empata divide a posição, e a seguinte pula
    (1, 1, 3). No empate, a ordem é pelo nome. Quem nunca fez o exercício fica de fora.
    """
    scored = sorted(
        ((c.estimated_1rm_kg, c) for c in contenders if c.estimated_1rm_kg is not None),
        key=lambda pair: (-pair[0], pair[1].name, pair[1].user_id),
    )
    entries: list[RankingEntry] = []
    for index, (mark, contender) in enumerate(scored):
        tied = bool(entries) and entries[-1].estimated_1rm_kg == mark
        position = entries[-1].position if tied else index + 1
        entries.append(RankingEntry(position, contender.user_id, contender.name, mark))
    return entries
