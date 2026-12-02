"""Semana do modo turma (segunda a domingo em Brasília), meta coletiva e sequência."""

from datetime import UTC, date, datetime, timedelta
from zoneinfo import ZoneInfo

import pytest

from app.groups.week import streak, week_bounds, workouts_per_week

SP = ZoneInfo("America/Sao_Paulo")
MONDAY = date(2026, 11, 30)


def test_week_bounds_are_monday_midnight_to_next_monday_in_brasilia():
    start, end = week_bounds(MONDAY)

    assert start == datetime(2026, 11, 30, tzinfo=SP)
    assert end == datetime(2026, 12, 7, tzinfo=SP)
    assert start.astimezone(UTC) == datetime(2026, 11, 30, 3, tzinfo=UTC)


def test_week_bounds_only_accept_mondays():
    with pytest.raises(ValueError, match="segunda"):
        week_bounds(date(2026, 12, 1))


def test_week_bounds_across_the_new_year():
    start, end = week_bounds(date(2026, 12, 28))

    assert (start.date(), end.date()) == (date(2026, 12, 28), date(2027, 1, 4))


def test_week_with_daylight_saving_start_is_one_hour_shorter():
    # 4/11/2018: o relógio pulou de 00:00 para 01:00 no domingo.
    start, end = week_bounds(date(2018, 10, 29))

    assert end - start == timedelta(days=7, hours=-1)


def test_week_with_daylight_saving_end_is_one_hour_longer():
    # 17/2/2019: o relógio voltou de 00:00 para 23:00 do sábado.
    start, end = week_bounds(date(2019, 2, 11))

    assert end - start == timedelta(days=7, hours=1)


def test_workouts_per_week_counts_by_brasilia_week():
    starts = [
        datetime(2026, 11, 30, 3, tzinfo=UTC),  # segunda 00:00 em Brasília
        datetime(2026, 12, 7, 2, 59, tzinfo=UTC),  # domingo 23:59 em Brasília
        datetime(2026, 12, 7, 3, tzinfo=UTC),  # já é a semana seguinte
        datetime(2026, 11, 30, 2, 59, tzinfo=UTC),  # ainda domingo da semana anterior
    ]

    assert workouts_per_week(starts) == {
        date(2026, 11, 23): 1,
        date(2026, 11, 30): 2,
        date(2026, 12, 7): 1,
    }


def weeks_back(n):
    return MONDAY - timedelta(weeks=n)


def test_streak_counts_consecutive_weeks_that_hit_the_goal():
    per_week = {weeks_back(1): 6, weeks_back(2): 7, weeks_back(3): 2, weeks_back(4): 9}

    assert streak(per_week, goal=6, current_week=MONDAY) == 2


def test_current_week_counts_once_the_goal_is_hit():
    per_week = {MONDAY: 6, weeks_back(1): 6}

    assert streak(per_week, goal=6, current_week=MONDAY) == 2


def test_current_week_in_progress_does_not_break_the_streak():
    per_week = {MONDAY: 1, weeks_back(1): 6}

    assert streak(per_week, goal=6, current_week=MONDAY) == 1


def test_a_missed_past_week_resets_the_streak():
    per_week = {weeks_back(2): 6, weeks_back(3): 6}

    assert streak(per_week, goal=6, current_week=MONDAY) == 0


def test_streak_without_workouts_is_zero():
    assert streak({}, goal=1, current_week=MONDAY) == 0


def test_streak_crosses_the_new_year():
    current = date(2027, 1, 4)
    per_week = {current: 3, date(2026, 12, 28): 3, date(2026, 12, 21): 3}

    assert streak(per_week, goal=3, current_week=current) == 3


def test_streak_needs_a_positive_goal():
    with pytest.raises(ValueError, match="meta"):
        streak({}, goal=0, current_week=MONDAY)
