"""Rotinas prontas (data/routine_templates.json): o arquivo é válido e só usa exercícios da base."""

import json
from pathlib import Path

import pytest

from app.routines.templates import TEMPLATES_JSON, all_templates, load_templates
from app.seed.exercises import TRANSLATIONS_CSV, load_source_ids, load_translations

VALID = {
    "id": "abc-iniciante",
    "name": "ABC iniciante",
    "description": "Três treinos.",
    "routines": [
        {"name": "A", "exercises": [{"source_id": "Leg_Press", "sets": 3, "reps": 10}]},
    ],
}


def _write(tmp_path: Path, templates: list) -> Path:
    path = tmp_path / "templates.json"
    path.write_text(json.dumps(templates), encoding="utf-8")
    return path


def test_the_file_has_the_four_templates_of_the_issue() -> None:
    assert [t.id for t in load_templates()] == [
        "abc-iniciante",
        "upper-lower",
        "full-body-3x",
        "push-pull-legs",
    ]
    assert all_templates() == tuple(load_templates())


def _template_ids() -> set[str]:
    return {
        exercise.source_id
        for template in load_templates()
        for routine in template.routines
        for exercise in routine.exercises
    }


def test_every_exercise_of_the_file_exists_in_the_base_the_seed_imports() -> None:
    """A lista versionada vem da mesma versão (commit) da base que o seed baixa."""
    _commit, catalog = load_source_ids()
    assert _template_ids() - catalog == set()


def test_every_exercise_of_the_file_has_a_name_in_portuguese() -> None:
    assert _template_ids() - load_translations(TRANSLATIONS_CSV).keys() == set()


def test_every_routine_has_exercises_and_sensible_sets() -> None:
    for template in load_templates(TEMPLATES_JSON):
        assert template.routines, template.id
        for routine in template.routines:
            assert routine.exercises, f"{template.id}: {routine.name}"
            for exercise in routine.exercises:
                assert 1 <= exercise.sets <= 6
                assert 1 <= exercise.reps <= 30


def test_valid_file_is_loaded(tmp_path: Path) -> None:
    [template] = load_templates(_write(tmp_path, [VALID]))

    assert template.name == "ABC iniciante"
    assert template.routines[0].exercises[0].source_id == "Leg_Press"
    assert template.routines[0].exercises[0].rest_seconds is None


@pytest.mark.parametrize(
    "broken",
    [
        [VALID, VALID],  # id repetido
        [VALID | {"id": "Com Espaço"}],
        [VALID | {"routines": []}],
        [VALID | {"routines": [{"name": "A", "exercises": []}]}],
        [VALID | {"extra": 1}],
        [VALID | {"routines": [{"name": "A", "exercises": [{"source_id": "X", "sets": 0}]}]}],
        [
            VALID
            | {"routines": [{"name": "A", "exercises": [{"source_id": "X", "sets": 3, "reps": 0}]}]}
        ],
    ],
)
def test_broken_file_is_rejected(tmp_path: Path, broken: list) -> None:
    with pytest.raises(ValueError, match="rotinas prontas"):
        load_templates(_write(tmp_path, broken))
