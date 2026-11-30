"""Propriedades do cálculo de recordes (Hypothesis): regras que valem para qualquer carga e reps."""

from decimal import Decimal

from hypothesis import given
from hypothesis import strategies as st

from app.workouts.records import SetLog, best_by_exercise, broken_records, estimated_1rm

# Carga como o banco guarda: até 99999.999 kg, com 3 casas.
weights = st.decimals(min_value=Decimal("0.001"), max_value=Decimal("99999.999"), places=3)
reps = st.integers(min_value=1, max_value=100)


@given(weights, reps)
def test_1rm_is_never_less_than_the_weight(weight: Decimal, count: int) -> None:
    assert estimated_1rm(weight, count) >= weight


@given(weights)
def test_one_rep_1rm_is_the_weight_itself(weight: Decimal) -> None:
    assert estimated_1rm(weight, 1) == weight


@given(weights, reps, reps)
def test_more_reps_with_the_same_weight_never_gives_a_smaller_1rm(
    weight: Decimal, a: int, b: int
) -> None:
    fewer, more = sorted((a, b))
    assert estimated_1rm(weight, more) >= estimated_1rm(weight, fewer)


logged_sets = st.lists(
    st.builds(
        SetLog,
        exercise_id=st.integers(1, 3),
        weight_kg=st.none() | weights,
        reps=st.none() | st.integers(0, 30),
        set_type=st.sampled_from(["normal", "warmup", "failure", "drop"]),
        completed=st.booleans(),
    ),
    max_size=20,
)


@given(logged_sets)
def test_repeating_the_same_workout_breaks_no_record(sets: list[SetLog]) -> None:
    """Se a fila reenviar o mesmo treino, nada é recorde de novo."""
    bests = best_by_exercise(sets)
    assert broken_records(previous=bests, current=bests) == []


@given(logged_sets, logged_sets)
def test_every_broken_record_beats_the_previous_mark(old: list[SetLog], new: list[SetLog]) -> None:
    for record in broken_records(best_by_exercise(old), best_by_exercise(new)):
        assert record.previous_kg is None or record.value_kg > record.previous_kg
