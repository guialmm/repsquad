"""Testes do cálculo de recordes pessoais: 1RM estimado, maior carga e melhor carga por reps."""

from decimal import Decimal

import pytest

from app.workouts.records import (
    BrokenRecord,
    ExerciseBests,
    RecordKind,
    SetLog,
    best_by_exercise,
    broken_records,
    counts_for_records,
    estimated_1rm,
    replay_records,
)

SUPINO, AGACHAMENTO = 1, 2


def _set(weight: str | None, reps: int | None, exercise: int = SUPINO, **extra) -> SetLog:
    return SetLog(
        exercise_id=exercise,
        weight_kg=None if weight is None else Decimal(weight),
        reps=reps,
        **extra,
    )


# --- 1RM estimado (Epley) ----------------------------------------------------


@pytest.mark.parametrize(
    ("weight", "reps", "expected"),
    [
        ("100", 10, "133.333"),  # 100 × (1 + 10/30)
        ("100", 5, "116.667"),
        ("80", 30, "160.000"),
        ("62.5", 8, "79.167"),
        ("100", 1, "100.000"),  # 1 repetição: o 1RM é a própria carga
        ("0.5", 2, "0.533"),
    ],
)
def test_estimated_1rm_uses_epley_rounded_to_grams(weight: str, reps: int, expected: str) -> None:
    assert estimated_1rm(Decimal(weight), reps) == Decimal(expected)


@pytest.mark.parametrize(("weight", "reps"), [("100", 0), ("100", -1), ("-1", 5)])
def test_estimated_1rm_rejects_impossible_values(weight: str, reps: int) -> None:
    with pytest.raises(ValueError, match="1RM"):
        estimated_1rm(Decimal(weight), reps)


# --- quais séries contam -----------------------------------------------------


def test_normal_completed_set_counts() -> None:
    assert counts_for_records(_set("100", 5))


@pytest.mark.parametrize("set_type", ["failure", "drop"])
def test_failure_and_drop_sets_count(set_type: str) -> None:
    assert counts_for_records(_set("100", 5, set_type=set_type))


@pytest.mark.parametrize(
    "logged",
    [
        _set("100", 5, set_type="warmup"),  # aquecimento não conta
        _set("100", 5, completed=False),  # série não marcada como feita
        _set(None, 5),  # exercício sem carga (ex.: barra fixa)
        _set("0", 5),
        _set("100", None),
        _set("100", 0),
    ],
)
def test_sets_that_do_not_count(logged: SetLog) -> None:
    assert not counts_for_records(logged)


# --- melhores marcas de um treino --------------------------------------------


def test_best_by_exercise_keeps_the_best_of_each_kind() -> None:
    bests = best_by_exercise(
        [
            _set("60", 12, set_type="warmup"),  # ignorada
            _set("100", 10),  # 1RM 133.333
            _set("110", 5),  # maior carga; 1RM 128.333
            _set("105", 5),  # 5 reps, mas pior que 110
            _set("90", 10),  # 10 reps, mas pior que 100
            _set("140", 3, exercise=AGACHAMENTO),
            _set("200", 1, exercise=AGACHAMENTO, completed=False),  # ignorada
        ]
    )

    assert bests == {
        SUPINO: ExerciseBests(
            max_weight_kg=Decimal("110"),
            estimated_1rm_kg=Decimal("133.333"),
            weight_by_reps={10: Decimal("100"), 5: Decimal("110")},
        ),
        AGACHAMENTO: ExerciseBests(
            max_weight_kg=Decimal("140"),
            estimated_1rm_kg=Decimal("154.000"),
            weight_by_reps={3: Decimal("140")},
        ),
    }


def test_exercise_with_only_sets_that_do_not_count_is_left_out() -> None:
    assert best_by_exercise([_set("60", 10, set_type="warmup"), _set(None, 12)]) == {}


def test_empty_workout_has_no_bests() -> None:
    assert best_by_exercise([]) == {}


# --- recordes batidos --------------------------------------------------------


def _bests(max_weight: str, one_rm: str, by_reps: dict[int, str]) -> ExerciseBests:
    return ExerciseBests(
        max_weight_kg=Decimal(max_weight),
        estimated_1rm_kg=Decimal(one_rm),
        weight_by_reps={reps: Decimal(w) for reps, w in by_reps.items()},
    )


def test_first_time_doing_the_exercise_every_mark_is_a_record() -> None:
    current = {SUPINO: _bests("100", "133.333", {10: "100"})}

    assert broken_records(previous={}, current=current) == [
        BrokenRecord(SUPINO, RecordKind.MAX_WEIGHT, None, Decimal("100"), None),
        BrokenRecord(SUPINO, RecordKind.ESTIMATED_1RM, None, Decimal("133.333"), None),
        BrokenRecord(SUPINO, RecordKind.WEIGHT_FOR_REPS, 10, Decimal("100"), None),
    ]


def test_only_marks_that_beat_the_previous_ones_are_records() -> None:
    previous = {SUPINO: _bests("110", "133.333", {5: "110", 10: "100"})}
    current = {SUPINO: _bests("110", "136.667", {5: "105", 10: "102.5", 8: "95"})}

    assert broken_records(previous, current) == [
        BrokenRecord(
            SUPINO, RecordKind.ESTIMATED_1RM, None, Decimal("136.667"), Decimal("133.333")
        ),
        BrokenRecord(SUPINO, RecordKind.WEIGHT_FOR_REPS, 8, Decimal("95"), None),
        BrokenRecord(SUPINO, RecordKind.WEIGHT_FOR_REPS, 10, Decimal("102.5"), Decimal("100")),
    ]


def test_tying_the_previous_mark_is_not_a_record() -> None:
    marks = {SUPINO: _bests("100", "133.333", {10: "100"})}
    assert broken_records(previous=marks, current=marks) == []


def test_records_come_ordered_by_exercise() -> None:
    current = {
        AGACHAMENTO: _bests("140", "154", {3: "140"}),
        SUPINO: _bests("100", "100", {1: "100"}),
    }
    records = broken_records(previous={}, current=current)
    assert [r.exercise_id for r in records] == [SUPINO] * 3 + [AGACHAMENTO] * 3


def test_exercise_not_done_today_has_no_record() -> None:
    previous = {SUPINO: _bests("100", "133.333", {10: "100"})}
    assert broken_records(previous, current={}) == []


# Achados do teste de mutação (#54): cada teste abaixo mata um mutante que sobrevivia.


def test_1rm_of_zero_weight_is_zero() -> None:
    assert estimated_1rm(Decimal(0), 5) == Decimal("0.000")


def test_1rm_rounds_half_up_to_grams() -> None:
    # Meio grama sobe (ROUND_HALF_UP); o padrão do Python (meio para o par) desceria.
    assert estimated_1rm(Decimal("100.0025"), 1) == Decimal("100.003")
    # 10,00125 × (30 + 30) / 30 = 20,0025
    assert estimated_1rm(Decimal("10.00125"), 30) == Decimal("20.003")


def test_1rm_error_says_what_is_wrong() -> None:
    with pytest.raises(ValueError, match="^O 1RM precisa de pelo menos 1 repetição"):
        estimated_1rm(Decimal(100), 0)


def test_light_weight_and_single_rep_still_count() -> None:
    assert counts_for_records(SetLog(SUPINO, Decimal("0.5"), 1))


# --- Recalcular o histórico (#67) --------------------------------------------


def _summary(replayed: list[tuple[int, BrokenRecord]]) -> list[tuple]:
    return [
        (workout, r.exercise_id, r.kind, r.reps, r.value_kg, r.previous_kg)
        for workout, r in replayed
    ]


def test_replay_compares_each_workout_with_the_ones_before_it() -> None:
    replayed = replay_records([(1, [_set("100", 5)]), (2, [_set("90", 5)]), (3, [_set("105", 5)])])

    assert _summary(replayed) == [
        (1, SUPINO, RecordKind.MAX_WEIGHT, None, Decimal("100"), None),
        (1, SUPINO, RecordKind.ESTIMATED_1RM, None, Decimal("116.667"), None),
        (1, SUPINO, RecordKind.WEIGHT_FOR_REPS, 5, Decimal("100"), None),
        (3, SUPINO, RecordKind.MAX_WEIGHT, None, Decimal("105"), Decimal("100")),
        (3, SUPINO, RecordKind.ESTIMATED_1RM, None, Decimal("122.500"), Decimal("116.667")),
        (3, SUPINO, RecordKind.WEIGHT_FOR_REPS, 5, Decimal("105"), Decimal("100")),
    ]


def test_replay_without_a_deleted_workout_moves_its_records_to_the_next_ones() -> None:
    """Apagar o treino 1: o treino 2 vira a primeira vez, e o 3 passa a superar o 2."""
    replayed = replay_records([(2, [_set("90", 5)]), (3, [_set("105", 5)])])

    assert [(w, r.kind, r.previous_kg) for w, r in replayed] == [
        (2, RecordKind.MAX_WEIGHT, None),
        (2, RecordKind.ESTIMATED_1RM, None),
        (2, RecordKind.WEIGHT_FOR_REPS, None),
        (3, RecordKind.MAX_WEIGHT, Decimal("90")),
        (3, RecordKind.ESTIMATED_1RM, Decimal("105.000")),
        (3, RecordKind.WEIGHT_FOR_REPS, Decimal("90")),
    ]


def test_replay_keeps_the_best_mark_of_every_earlier_workout() -> None:
    """A marca a superar é a melhor de todos os anteriores, não só a do treino logo antes."""
    replayed = replay_records(
        [(1, [_set("100", 1)]), (2, [_set("80", 10)]), (3, [_set("95", 1), _set("82", 10)])]
    )

    # 95 × 1 não supera os 100 × 1 do treino 1, mesmo o treino 2 tendo menos carga.
    assert [(w, r.kind, r.reps, r.previous_kg) for w, r in replayed if w == 3] == [
        (3, RecordKind.ESTIMATED_1RM, None, Decimal("106.667")),
        (3, RecordKind.WEIGHT_FOR_REPS, 10, Decimal("80")),
    ]


def test_replay_treats_each_exercise_on_its_own_and_ignores_warmups() -> None:
    replayed = replay_records(
        [
            (1, [_set("100", 5), _set("200", 5, set_type="warmup")]),
            (2, [_set("150", 5, exercise=AGACHAMENTO), _set("100", 5)]),
        ]
    )

    assert {(w, r.exercise_id) for w, r in replayed} == {(1, SUPINO), (2, AGACHAMENTO)}
    assert all(r.value_kg != Decimal("200") for _, r in replayed)


def test_replay_of_nothing_has_no_records() -> None:
    assert replay_records([]) == []
    assert replay_records([(1, [])]) == []
