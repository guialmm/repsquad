"""Propriedades do ranking (Hypothesis): vale para qualquer grupo."""

from decimal import Decimal

from hypothesis import given
from hypothesis import strategies as st

from app.groups.ranking import Contender, rank

marks = st.one_of(st.none(), st.decimals(min_value=0, max_value=1000, places=3).map(Decimal))
groups = st.lists(
    st.builds(Contender, st.integers(1, 10_000), st.text(max_size=10), marks),
    max_size=20,
    unique_by=lambda c: c.user_id,
)


@given(groups)
def test_ranking_is_always_in_order(contenders):
    ranking = rank(contenders)

    values = [r.estimated_1rm_kg for r in ranking]
    assert values == sorted(values, reverse=True)
    positions = [r.position for r in ranking]
    assert positions == sorted(positions)


@given(groups)
def test_position_is_one_plus_how_many_are_strictly_better(contenders):
    ranking = rank(contenders)

    for entry in ranking:
        better = sum(1 for other in ranking if other.estimated_1rm_kg > entry.estimated_1rm_kg)
        assert entry.position == better + 1


@given(groups)
def test_everyone_with_a_mark_appears_once(contenders):
    ranking = rank(contenders)

    expected = sorted(c.user_id for c in contenders if c.estimated_1rm_kg is not None)
    assert sorted(r.user_id for r in ranking) == expected
