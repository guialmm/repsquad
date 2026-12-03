"""A nota do teste de mutação (#54) conta só mortos e sobreviventes."""

from collections import Counter

from scripts.mutation_score import MINIMUM, count, score, summary

OUTPUT = """
    app.workouts.records.x_estimated_1rm__mutmut_1: killed
    app.workouts.records.x_estimated_1rm__mutmut_2: killed
    app.workouts.records.x_estimated_1rm__mutmut_3: killed
    app.workouts.stats.x_week_start__mutmut_1: survived
    app.routines.sheet_parser.x_build_name_index__mutmut_1: suspicious
"""


def test_counts_each_status() -> None:
    assert count(OUTPUT.splitlines()) == Counter(killed=3, survived=1, suspicious=1)


def test_score_ignores_mutants_that_were_not_judged() -> None:
    assert score(Counter(killed=3, survived=1, suspicious=5)) == 75.0
    assert score(Counter()) == 0.0


def test_summary_shows_the_score_and_the_minimum() -> None:
    text = summary(Counter(killed=17, survived=3))

    assert f"nota 85.0% (mínimo {MINIMUM:.0f}%)" in text
    assert "| survived | 3 |" in text
