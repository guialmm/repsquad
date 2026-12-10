"""Testes do parser de ficha: o texto colado vira rotinas, exercícios e séries.

Cada teste mostra um jeito diferente de as pessoas escreverem a ficha.
"""

from pathlib import Path

import pytest

from app.exercises.search import normalize_search_text
from app.routines.sheet_parser import (
    MAX_REPS,
    MAX_SETS,
    SetTarget,
    build_name_index,
    parse_sheet,
)
from app.seed.exercises import load_translations

REAL_CSV = Path(__file__).resolve().parents[1] / "data" / "exercises_pt_br.csv"

SUPINO, CRUCIFIXO, TRICEPS, PUXADA, LEG, PANTURRILHA, VOADOR = range(1, 8)

INDEX = build_name_index(
    {
        SUPINO: ["Supino reto com barra", "supino", "supino reto"],
        CRUCIFIXO: ["Crucifixo reto com halteres", "crucifixo", "fly"],
        TRICEPS: ["Tríceps corda", "triceps na corda"],
        PUXADA: ["Puxada frontal aberta", "puxada alta", "pulley frente"],
        LEG: ["Leg press 45", "leg press", "leg 45"],
        PANTURRILHA: ["Panturrilha em pé", "panturrilha"],
        VOADOR: ["Voador (Peck Deck)", "voador", "peck deck"],
    }
)


def _real_index() -> dict[str, str]:
    translations = load_translations(REAL_CSV)
    return build_name_index({sid: [t.name_pt, *t.aliases] for sid, t in translations.items()})


def _ids(routine) -> list:
    return [e.exercise for e in routine.exercises]


def _sets(times: int, reps_min: int | None, reps_max: int | None = None) -> tuple:
    if reps_max is None:
        reps_max = reps_min
    return tuple(SetTarget(reps_min, reps_max) for _ in range(times))


# --- índice de nomes ---------------------------------------------------------


def test_index_ignores_accents_case_and_extra_spaces() -> None:
    index = build_name_index({1: ["  Tríceps   FRANCÊS "]})
    assert index == {"triceps frances": 1}


def test_index_main_name_wins_over_alias_of_another_exercise() -> None:
    index = build_name_index({1: ["Supino", "crucifixo"], 2: ["Crucifixo", "fly"]})
    assert index["crucifixo"] == 2
    assert index["supino"] == 1


# --- séries e repetições -----------------------------------------------------


@pytest.mark.parametrize(
    ("line", "expected"),
    [
        ("Supino reto 4x10", _sets(4, 10)),
        ("Supino reto 4 x 10", _sets(4, 10)),
        ("Supino reto 4×10", _sets(4, 10)),
        ("Supino reto 4X10", _sets(4, 10)),
        ("Supino reto 4x8-10", _sets(4, 8, 10)),
        ("Supino reto 4x8 a 10", _sets(4, 8, 10)),
        ("Supino reto 3x12 até 15", _sets(3, 12, 15)),
        ("Supino reto 4x10-8", _sets(4, 8, 10)),
        ("Supino reto 4 séries de 10", _sets(4, 10)),
        ("Supino reto 3 series de 8 a 12 repetições", _sets(3, 8, 12)),
        ("Supino reto 4x10 reps", _sets(4, 10)),
        (
            "Supino reto 3x12/10/8",
            (SetTarget(12, 12), SetTarget(10, 10), SetTarget(8, 8)),
        ),
        ("Supino reto", ()),
    ],
)
def test_sets_and_reps_formats(line: str, expected: tuple) -> None:
    result = parse_sheet(line, INDEX)

    assert result.unrecognized == []
    [exercise] = result.routines[0].exercises
    assert exercise.exercise == SUPINO
    assert exercise.sets == expected


def test_pyramid_with_fewer_values_repeats_the_last_one() -> None:
    [exercise] = parse_sheet("Supino 4x12/10", INDEX).routines[0].exercises
    assert [s.reps_max for s in exercise.sets] == [12, 10, 10, 10]


@pytest.mark.parametrize("line", ["Supino 3x falha", "Supino 3x até a falha", "Supino 3xFalha"])
def test_sets_to_failure(line: str) -> None:
    [exercise] = parse_sheet(line, INDEX).routines[0].exercises
    assert exercise.sets == tuple(SetTarget(None, None, to_failure=True) for _ in range(3))


def test_sets_before_the_name() -> None:
    [exercise] = parse_sheet("4x10 supino reto", INDEX).routines[0].exercises
    assert exercise.exercise == SUPINO
    assert exercise.sets == _sets(4, 10)


def test_number_inside_the_name_is_not_taken_as_sets() -> None:
    [exercise] = parse_sheet("Leg 45 4x10", INDEX).routines[0].exercises
    assert exercise.exercise == LEG
    assert exercise.sets == _sets(4, 10)


@pytest.mark.parametrize(
    "line",
    [
        "Supino 0x10",
        "Supino 4x0",
        f"Supino {MAX_SETS + 1}x10",
        f"Supino 3x{MAX_REPS + 1}",
        # O começo ("4x8") é válido, mas a expressão inteira não: não pode virar 4x8.
        "Supino 4x8-1000",
        "Supino 4x8 a 1000",
        "Supino 4x8/1000",
        "Supino 4x12/10/0",
        "Supino 1000x10",
        "Supino 4 séries de 8 a 1000",
    ],
)
def test_impossible_sets_or_reps_go_to_unrecognized(line: str) -> None:
    result = parse_sheet(line, INDEX)
    assert result.routines == []
    assert [item.text for item in result.unrecognized] == [line]


# --- nome do exercício -------------------------------------------------------


@pytest.mark.parametrize(
    "line",
    [
        "- Supino reto 4x10",
        "* Supino reto 4x10",
        "• Supino reto 4x10",
        "1. Supino reto 4x10",
        "2) Supino reto 4x10",
        "3 - Supino reto 4x10",
        "💪 Supino reto 4x10",
        "SUPINO RETO 4x10",
        "Supino reto: 4x10",
        "Supino reto - 4x10",
        "Supino reto 4x10 (descanso 90s)",
        "Supino reto (pegada média) 4x10",
        "Supino reto 4x10 - cadência lenta",
        "Supino reto 4x10 30kg",
    ],
)
def test_bullets_notes_and_punctuation_around_the_name(line: str) -> None:
    result = parse_sheet(line, INDEX)

    assert result.unrecognized == []
    [exercise] = result.routines[0].exercises
    assert exercise.exercise == SUPINO
    assert exercise.sets == _sets(4, 10)


def test_name_with_parentheses_in_the_library_still_matches() -> None:
    [exercise] = parse_sheet("Voador (Peck Deck) 3x12", INDEX).routines[0].exercises
    assert exercise.exercise == VOADOR


def test_exercise_keeps_the_original_text_without_the_bullet() -> None:
    [exercise] = parse_sheet("- Pulley frente 4x10", INDEX).routines[0].exercises
    assert exercise.exercise == PUXADA
    assert exercise.text == "Pulley frente 4x10"


# --- rotinas -----------------------------------------------------------------


@pytest.mark.parametrize(
    ("header", "name"),
    [
        ("Treino A", "Treino A"),
        ("Treino A - Peito e Tríceps", "Treino A - Peito e Tríceps"),
        ("TREINO B:", "TREINO B"),
        ("Treino de pernas", "Treino de pernas"),
        ("A - Peito", "A - Peito"),
        ("B) Costas", "B) Costas"),
        ("C", "C"),
        ("Dia 1 - Superiores", "Dia 1 - Superiores"),
        ("Segunda-feira", "Segunda-feira"),
        ("Terça: Costas", "Terça: Costas"),
        ("Rotina Full Body", "Rotina Full Body"),
        ("💪 Treino A", "Treino A"),
    ],
)
def test_routine_headers(header: str, name: str) -> None:
    result = parse_sheet(f"{header}\nSupino 4x10", INDEX)

    assert result.unrecognized == []
    [routine] = result.routines
    assert routine.name == name
    assert _ids(routine) == [SUPINO]


def test_inline_routine_from_the_issue_example() -> None:
    text = "A – Peito/Tríceps: Supino reto 4x8-10, Crucifixo 3x12; Tríceps corda 3x15"
    result = parse_sheet(text, INDEX)

    assert result.unrecognized == []
    [routine] = result.routines
    assert routine.name == "A – Peito/Tríceps"
    assert _ids(routine) == [SUPINO, CRUCIFIXO, TRICEPS]
    assert routine.exercises[0].sets == _sets(4, 8, 10)
    assert routine.exercises[2].sets == _sets(3, 15)


def test_list_without_header_goes_to_a_default_routine() -> None:
    result = parse_sheet("supino reto\npuxada alta 4x10", INDEX)

    [routine] = result.routines
    assert routine.name == "Treino"
    assert _ids(routine) == [SUPINO, PUXADA]


def test_several_exercises_on_one_line_without_header() -> None:
    result = parse_sheet("Supino 4x10, Crucifixo 3x12", INDEX)
    assert _ids(result.routines[0]) == [SUPINO, CRUCIFIXO]


@pytest.mark.parametrize(
    "line",
    [
        "Supino 4x10, descanso 90s",
        "Supino 4x10; 90s",
        "Supino 4x10, 30kg",
        "Supino 4x10, cadência 3-1",
        "Supino 4x10, 22,5 kg",  # vírgula decimal não divide a anotação
        "Supino 4x10, descanso 1,5 min",
    ],
)
def test_comma_followed_by_a_note_stays_one_exercise(line: str) -> None:
    result = parse_sheet(line, INDEX)

    assert result.unrecognized == []
    [exercise] = result.routines[0].exercises
    assert exercise.text == line
    assert exercise.sets == _sets(4, 10)


def test_unknown_exercise_next_to_a_known_one_goes_to_review() -> None:
    result = parse_sheet("Treino A\nSupino 4x10, Remada improvisada", INDEX)

    assert _ids(result.routines[0]) == [SUPINO]
    assert result.routines[0].exercises[0].text == "Supino 4x10"
    assert [(i.text, i.routine_index) for i in result.unrecognized] == [("Remada improvisada", 0)]


def test_exercise_whose_name_starts_like_a_note_is_not_dropped() -> None:
    index = build_name_index({SUPINO: ["Supino"], 99: ["Tempo squat"]})
    result = parse_sheet("Supino 4x10, Tempo squat 3x8", index)

    assert result.unrecognized == []
    assert _ids(result.routines[0]) == [SUPINO, 99]


def test_unknown_exercise_that_starts_like_a_note_goes_to_review() -> None:
    result = parse_sheet("Supino 4x10, Tempo squat 3x8", INDEX)

    assert _ids(result.routines[0]) == [SUPINO]
    assert [i.text for i in result.unrecognized] == ["Tempo squat 3x8"]


def test_comma_inside_parentheses_does_not_split_the_line() -> None:
    result = parse_sheet("Supino reto (barra, pegada média) 4x10", INDEX)

    assert result.unrecognized == []
    assert _ids(result.routines[0]) == [SUPINO]


def test_unknown_exercise_with_sets_next_to_a_known_one_goes_to_review() -> None:
    result = parse_sheet("Supino 4x10, Remada improvisada 3x12, descanso 60s", INDEX)

    assert _ids(result.routines[0]) == [SUPINO]
    assert [i.text for i in result.unrecognized] == ["Remada improvisada 3x12"]


def test_header_without_exercises_is_kept_so_the_user_can_review() -> None:
    result = parse_sheet("Treino A\nTreino B\nLeg press 4x10", INDEX)
    assert [(r.name, _ids(r)) for r in result.routines] == [("Treino A", []), ("Treino B", [LEG])]


# --- não reconhecidos --------------------------------------------------------


def test_unrecognized_lines_keep_the_text_and_the_routine_they_were_in() -> None:
    text = """
    Ficha do João
    Treino A - Geral
    supino reto 4x10
    Exercício inventado 3x10
    panturrilha em pe 4x15
    Treino B
    - algo estranho
    """
    result = parse_sheet(text, INDEX)

    assert [_ids(r) for r in result.routines] == [[SUPINO, PANTURRILHA], []]
    assert [(i.text, i.routine_index) for i in result.unrecognized] == [
        ("Ficha do João", None),
        ("Exercício inventado 3x10", 0),
        ("algo estranho", 1),
    ]


def test_blank_and_decorative_lines_are_ignored() -> None:
    result = parse_sheet("\n  \n-----\n=====\n***\n", INDEX)
    assert result.routines == []
    assert result.unrecognized == []


def test_windows_line_breaks() -> None:
    result = parse_sheet("Treino A\r\nSupino 4x10\r\nLeg press 4x10\r\n", INDEX)
    assert _ids(result.routines[0]) == [SUPINO, LEG]


# --- ficha completa com a biblioteca de verdade ------------------------------


def test_full_sheet_with_three_routines_and_the_real_library() -> None:
    text = """
    📋 FICHA - HIPERTROFIA

    Treino A – Peito e Ombro
    1. Supino reto com barra 4x8-10
    2. Supino inclinado com halteres 3x10
    3. Voador (Peck Deck) 3x12
    4. Desenvolvimento 4x10 (descanso 90s)
    5. Elevação lateral 3x12/10/8

    Treino B – Costas e Bíceps
    - Puxada frontal 4x10
    - Remada baixa (triângulo) 4x10
    - Remada serrote 3x12
    - Barra fixa 3x falha

    Treino C – Pernas
    • Agachamento livre 4 séries de 8 a 10
    • Leg press 45 4x12
    • Cadeira extensora 3x15
    • Mesa flexora 3x12
    • Panturrilha 4x20
    • Alongamento 10 min
    """
    result = parse_sheet(text, _real_index())

    assert [r.name for r in result.routines] == [
        "Treino A – Peito e Ombro",
        "Treino B – Costas e Bíceps",
        "Treino C – Pernas",
    ]
    assert [_ids(r) for r in result.routines] == [
        [
            "Barbell_Bench_Press_-_Medium_Grip",
            "Incline_Dumbbell_Press",
            "Butterfly",
            "Dumbbell_Shoulder_Press",
            "Side_Lateral_Raise",
        ],
        ["Wide-Grip_Lat_Pulldown", "Seated_Cable_Rows", "One-Arm_Dumbbell_Row", "Pullups"],
        [
            "Barbell_Squat",
            "Leg_Press",
            "Leg_Extensions",
            "Lying_Leg_Curls",
            "Standing_Calf_Raises",
        ],
    ]
    assert result.routines[2].exercises[0].sets == _sets(4, 8, 10)
    assert [(i.text, i.routine_index) for i in result.unrecognized] == [
        ("FICHA - HIPERTROFIA", None),
        ("Alongamento 10 min", 2),
    ]


# Achados do teste de mutação (#54): cada teste abaixo mata um mutante que sobrevivia.


def test_index_skips_an_empty_main_name_and_keeps_the_aliases() -> None:
    assert build_name_index({SUPINO: ["   ", "supino"]}) == {"supino": SUPINO}


def test_unknown_item_does_not_hide_the_ones_after_it() -> None:
    result = parse_sheet("Remada improvisada 3x10, Supino 4x10", INDEX)

    assert [_ids(r) for r in result.routines] == [[SUPINO]]
    assert [item.text for item in result.unrecognized] == ["Remada improvisada 3x10"]


def test_header_splits_at_the_first_colon() -> None:
    result = parse_sheet("A: Supino 4x10, Crucifixo: 3x12", INDEX)

    assert [(r.name, _ids(r)) for r in result.routines] == [("A", [SUPINO, CRUCIFIXO])]


@pytest.mark.parametrize("line", ["Treino B:", "Treino B –", "Treino B -"])
def test_header_loses_the_punctuation_at_the_end(line: str) -> None:
    assert [r.name for r in parse_sheet(line, INDEX).routines] == ["Treino B"]


def test_text_after_a_dash_is_a_note_about_the_exercise() -> None:
    result = parse_sheet("Supino reto - pausa no peito 4x8", INDEX)

    assert [_ids(r) for r in result.routines] == [[SUPINO]]


@pytest.mark.parametrize(
    ("term", "source_id"),
    [
        ("afundo", "Barbell_Lunge"),
        ("passada", "Barbell_Walking_Lunge"),
        ("encolhimento", "Barbell_Shrug"),
        ("puxada frontal aberta", "Wide-Grip_Lat_Pulldown"),  # nome antigo, depois de simplificado
        ("remada baixa (triângulo)", "Seated_Cable_Rows"),
        ("puxada frente", "Wide-Grip_Lat_Pulldown"),
    ],
)
def test_real_catalog_keeps_terms_the_importer_already_knew(term: str, source_id: str) -> None:
    assert _real_index()[normalize_search_text(term)] == source_id
