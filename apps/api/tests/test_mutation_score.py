"""A nota do teste de mutação (#54) vale para cada módulo e conta só mortos e sobreviventes."""

from collections import Counter

from scripts.mutation_score import MINIMUM, count, expected_modules, passed, score, summary

MODULES = ("app.workouts.records", "app.workouts.stats", "app.routines.sheet_parser")

OUTPUT = """
    app.workouts.records.x_estimated_1rm__mutmut_1: killed
    app.workouts.records.x_estimated_1rm__mutmut_2: killed
    app.workouts.records.x_estimated_1rm__mutmut_3: killed
    app.workouts.stats.x_week_start__mutmut_1: survived
    app.routines.sheet_parser.x_build_name_index__mutmut_1: suspicious
"""


def results(**modules: tuple[int, int]) -> dict[str, Counter[str]]:
    return {
        f"app.{name.replace('__', '.')}": Counter(killed=killed, survived=survived)
        for name, (killed, survived) in modules.items()
    }


def test_counts_each_status_by_module() -> None:
    assert count(OUTPUT.splitlines()) == {
        "app.workouts.records": Counter(killed=3),
        "app.workouts.stats": Counter(survived=1),
        "app.routines.sheet_parser": Counter(suspicious=1),
    }


def test_expected_modules_come_from_the_mutmut_config() -> None:
    assert expected_modules() == MODULES


def test_score_ignores_mutants_that_were_not_judged() -> None:
    assert score(Counter(killed=3, survived=1, suspicious=5)) == 75.0
    assert score(Counter()) == 0.0


def test_passes_only_when_every_module_reaches_the_minimum() -> None:
    good = results(workouts__records=(100, 0), workouts__stats=(85, 15))
    good |= results(routines__sheet_parser=(17, 3))
    assert passed(good, MODULES)

    # Nota geral de 90,9%, mas o parser não matou nenhum mutante.
    weak = results(workouts__records=(100, 0), workouts__stats=(100, 0))
    weak |= results(routines__sheet_parser=(0, 20))
    assert not passed(weak, MODULES)


def test_fails_when_a_module_has_no_judged_mutants() -> None:
    modules = results(workouts__records=(10, 0), workouts__stats=(10, 0))
    assert not passed(modules, MODULES)
    modules["app.routines.sheet_parser"] = Counter(suspicious=4)
    assert not passed(modules, MODULES)


def test_summary_shows_each_module_and_the_minimum() -> None:
    modules = results(workouts__records=(17, 3), workouts__stats=(0, 20))
    text = summary(modules, MODULES)

    assert f"mínimo de {MINIMUM:.0f}% em cada módulo" in text
    assert "| app.workouts.records | 85.0% | 17 | 3 | 0 | ok |" in text
    assert "| app.workouts.stats | 0.0% | 0 | 20 | 0 | abaixo |" in text
    assert "| app.routines.sheet_parser | sem resultados | 0 | 0 | 0 | abaixo |" in text
