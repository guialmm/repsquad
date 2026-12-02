"""Propriedades da semana e da sequência do modo turma (Hypothesis)."""

from datetime import UTC, date, datetime, timedelta

from hypothesis import given
from hypothesis import strategies as st

from app.groups.week import streak, week_bounds, workouts_per_week
from app.workouts.stats import week_start

# Inclui as viradas de ano e os anos com horário de verão em Brasília (até 2019).
moments = st.datetimes(
    min_value=datetime(2000, 1, 1),  # noqa: DTZ001 (o Hypothesis põe o fuso abaixo)
    max_value=datetime(2040, 1, 1),  # noqa: DTZ001
    timezones=st.just(UTC),
)
mondays = st.integers(min_value=0, max_value=2000).map(
    lambda n: date(2000, 1, 3) + timedelta(weeks=n)
)
per_week = st.dictionaries(mondays, st.integers(min_value=0, max_value=30), max_size=30)


@given(moments)
def test_every_moment_falls_inside_its_week(moment):
    monday = week_start(moment)
    start, end = week_bounds(monday)

    assert monday.weekday() == 0
    assert start <= moment < end
    assert end.date() == monday + timedelta(days=7)
    assert timedelta(days=7, hours=-1) <= end - start <= timedelta(days=7, hours=1)


@given(mondays)
def test_consecutive_weeks_touch_without_gaps(monday):
    _, end = week_bounds(monday)
    next_start, _ = week_bounds(monday + timedelta(days=7))

    assert end == next_start


@given(st.lists(moments, max_size=40))
def test_workouts_per_week_keeps_every_workout(starts):
    counts = workouts_per_week(starts)

    assert sum(counts.values()) == len(starts)
    assert all(monday.weekday() == 0 and n > 0 for monday, n in counts.items())


@given(per_week, st.integers(min_value=1, max_value=30), mondays)
def test_streak_is_never_negative_nor_more_than_the_weeks_that_hit_the_goal(counts, goal, current):
    result = streak(counts, goal=goal, current_week=current)

    hits = [m for m, n in counts.items() if n >= goal and m <= current]
    assert 0 <= result <= len(hits)


@given(per_week, st.integers(min_value=1, max_value=30), mondays)
def test_hitting_the_goal_this_week_adds_one_to_last_weeks_streak(counts, goal, current):
    last_week = current - timedelta(days=7)
    before = streak(counts, goal=goal, current_week=last_week)
    last_week_hit = counts.get(last_week, 0) >= goal
    counts = counts | {current: goal}

    assert streak(counts, goal=goal, current_week=current) == (before + 1 if last_week_hit else 1)
