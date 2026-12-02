"""Propriedades das estatísticas (Hypothesis): regras que valem para qualquer lista de treinos."""

from datetime import UTC, datetime, timedelta
from zoneinfo import ZoneInfo

from hypothesis import given, settings
from hypothesis import strategies as st

from app.workouts.stats import StatSet, week_start, weekly_sets

SP = ZoneInfo("America/Sao_Paulo")
MUSCLES = ["chest", "triceps", "back", "biceps", "quadriceps"]

moments = st.datetimes(
    min_value=datetime(2000, 1, 1),  # noqa: DTZ001 (o Hypothesis põe o fuso abaixo)
    max_value=datetime(2040, 1, 1),  # noqa: DTZ001
    timezones=st.just(UTC),
)
stat_sets = st.builds(
    StatSet,
    start_time=moments,
    primary_muscles=st.lists(st.sampled_from(MUSCLES), max_size=2, unique=True).map(tuple),
    secondary_muscles=st.lists(st.sampled_from(MUSCLES), max_size=2, unique=True).map(tuple),
    set_type=st.sampled_from(["normal", "warmup", "failure", "drop"]),
)


@settings(deadline=None)
@given(st.lists(stat_sets, max_size=40))
def test_weekly_totals_are_never_negative(sets: list[StatSet]) -> None:
    for muscles in weekly_sets(sets).values():
        assert all(total > 0 for total in muscles.values())


@settings(deadline=None)
@given(st.lists(stat_sets, max_size=40), st.randoms())
def test_order_of_the_workouts_does_not_change_the_totals(sets: list[StatSet], rnd) -> None:
    shuffled = list(sets)
    rnd.shuffle(shuffled)
    assert weekly_sets(shuffled) == weekly_sets(sets)


@given(st.dates(min_value=datetime(2000, 1, 3).date(), max_value=datetime(2040, 1, 1).date()))
def test_sunday_2359_and_monday_0000_fall_in_different_weeks(day) -> None:
    monday = day - timedelta(days=day.weekday())
    monday_midnight = datetime(monday.year, monday.month, monday.day, tzinfo=SP)
    sunday_2359 = monday_midnight - timedelta(minutes=1)

    assert week_start(monday_midnight) == monday
    assert week_start(sunday_2359) == monday - timedelta(days=7)
