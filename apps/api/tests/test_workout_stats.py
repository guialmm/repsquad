"""Estatísticas: séries por grupo muscular na semana (segunda a domingo, horário de Brasília)."""

from datetime import UTC, date, datetime, tzinfo
from decimal import Decimal
from zoneinfo import ZoneInfo

import pytest

from app.workouts.stats import StatSet, week_start, weekly_sets

SP = ZoneInfo("America/Sao_Paulo")
MONDAY = date(2026, 11, 30)
NEXT_MONDAY = date(2026, 12, 7)


def _at(day: int, hour: int = 18, minute: int = 0) -> datetime:
    """Um horário de dezembro/2026 em São Paulo (dia 30 de novembro se day == 0)."""
    if day == 0:
        return datetime(2026, 11, 30, hour, minute, tzinfo=SP)
    return datetime(2026, 12, day, hour, minute, tzinfo=SP)


# --- semana ------------------------------------------------------------------


@pytest.mark.parametrize(
    ("moment", "expected"),
    [
        (_at(0, 0, 0), MONDAY),  # segunda 00h00
        (_at(3), MONDAY),  # quinta
        (_at(6, 23, 59), MONDAY),  # domingo 23h59
        (_at(7, 0, 0), NEXT_MONDAY),  # segunda 00h00 seguinte
    ],
)
def test_week_goes_from_monday_to_sunday(moment: datetime, expected: date) -> None:
    assert week_start(moment) == expected


def test_week_uses_brasilia_time_not_utc() -> None:
    # Segunda 01h30 em UTC ainda é domingo 22h30 em Brasília: semana anterior.
    assert week_start(datetime(2026, 12, 7, 1, 30, tzinfo=UTC)) == MONDAY
    # Segunda 03h00 em UTC já é segunda 00h00 em Brasília.
    assert week_start(datetime(2026, 12, 7, 3, 0, tzinfo=UTC)) == NEXT_MONDAY


def test_time_without_timezone_is_rejected() -> None:
    with pytest.raises(ValueError, match="fuso"):
        week_start(datetime(2026, 12, 1, 18, 0))  # noqa: DTZ001 (é o caso testado)


# --- séries por grupo muscular -----------------------------------------------


def test_primary_counts_one_and_secondary_counts_half() -> None:
    bench = StatSet(_at(1), primary_muscles=("chest",), secondary_muscles=("triceps", "shoulders"))

    assert weekly_sets([bench, bench, bench]) == {
        MONDAY: {"chest": Decimal(3), "triceps": Decimal("1.5"), "shoulders": Decimal("1.5")}
    }


def test_sets_of_different_exercises_add_up() -> None:
    sets = [
        StatSet(_at(1), primary_muscles=("chest",), secondary_muscles=("triceps",)),
        StatSet(_at(1), primary_muscles=("triceps",)),
    ]
    assert weekly_sets(sets) == {MONDAY: {"chest": Decimal(1), "triceps": Decimal("1.5")}}


def test_warmup_sets_do_not_count() -> None:
    sets = [
        StatSet(_at(1), primary_muscles=("chest",), set_type="warmup"),
        StatSet(_at(1), primary_muscles=("chest",), set_type="normal"),
        StatSet(_at(1), primary_muscles=("chest",), set_type="failure"),
        StatSet(_at(1), primary_muscles=("chest",), set_type="drop"),
    ]
    assert weekly_sets(sets) == {MONDAY: {"chest": Decimal(3)}}


def test_each_week_is_separate_and_comes_in_order() -> None:
    sets = [
        StatSet(_at(8), primary_muscles=("quadriceps",)),
        StatSet(_at(6, 23, 59), primary_muscles=("chest",)),
        StatSet(_at(7, 0, 0), primary_muscles=("chest",)),
    ]

    result = weekly_sets(sets)

    assert list(result) == [MONDAY, NEXT_MONDAY]
    assert result[MONDAY] == {"chest": Decimal(1)}
    assert result[NEXT_MONDAY] == {"chest": Decimal(1), "quadriceps": Decimal(1)}


def test_old_weeks_are_kept_without_limit() -> None:
    old = StatSet(datetime(2020, 1, 15, 18, 0, tzinfo=SP), primary_muscles=("chest",))
    assert list(weekly_sets([old, StatSet(_at(1), primary_muscles=("chest",))])) == [
        date(2020, 1, 13),
        MONDAY,
    ]


def test_exercise_without_muscles_counts_nothing() -> None:
    assert weekly_sets([StatSet(_at(1), primary_muscles=())]) == {}


def test_no_workouts_no_weeks() -> None:
    assert weekly_sets([]) == {}


class _NoOffset(tzinfo):
    """Fuso que não sabe o próprio deslocamento: na prática, horário sem fuso."""

    def utcoffset(self, dt: datetime | None) -> None:
        return None


def test_week_start_refuses_a_timezone_without_offset() -> None:
    """Achado do teste de mutação (#54)."""
    with pytest.raises(ValueError, match="^O horário precisa ter fuso"):
        week_start(datetime(2026, 12, 2, 10, 0, tzinfo=_NoOffset()))
