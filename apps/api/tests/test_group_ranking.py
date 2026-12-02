"""Ranking do modo turma pelo melhor 1RM estimado (funções puras)."""

from decimal import Decimal

from app.groups.ranking import Contender, rank


def test_rank_orders_by_best_estimated_1rm():
    ranking = rank(
        [
            Contender(1, "Gui", Decimal("100")),
            Contender(2, "Lu", Decimal("120.5")),
            Contender(3, "Ma", Decimal("90")),
        ]
    )

    assert [(r.position, r.user_id) for r in ranking] == [(1, 2), (2, 1), (3, 3)]


def test_ties_share_the_position_and_the_next_one_skips():
    ranking = rank(
        [
            Contender(3, "Pedro", Decimal("100")),
            Contender(1, "Ana", Decimal("100")),
            Contender(2, "Zé", Decimal("80")),
        ]
    )

    assert [(r.position, r.name) for r in ranking] == [(1, "Ana"), (1, "Pedro"), (3, "Zé")]


def test_people_without_a_mark_are_left_out():
    ranking = rank([Contender(1, "Gui", None), Contender(2, "Lu", Decimal("50"))])

    assert [r.user_id for r in ranking] == [2]


def test_empty_ranking():
    assert rank([]) == []
