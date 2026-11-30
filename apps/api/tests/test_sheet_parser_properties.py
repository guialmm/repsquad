"""Propriedades do parser de ficha (Hypothesis): regras que valem para QUALQUER texto colado."""

from hypothesis import given, settings
from hypothesis import strategies as st

from app.routines.sheet_parser import MAX_REPS, MAX_SETS, build_name_index, parse_sheet

NAMES = {1: ["Supino reto com barra", "supino"], 2: ["Leg press 45", "leg 45"], 3: ["Crucifixo"]}
INDEX = build_name_index(NAMES)

# Sem limite de tempo por exemplo: a 1ª chamada (com cobertura ligada) às vezes passa dos
# 200 ms padrão só pelo aquecimento, e o Hypothesis acusa "tempo instável" à toa no CI.
NO_DEADLINE = settings(deadline=None)

# Texto "de ficha": letras, números e os símbolos que aparecem nas fichas de verdade.
sheet_like_text = st.text(
    alphabet=st.sampled_from("supinolegcrfxatéXx×0123456789 -–:;,./()\n•*💪"),
    max_size=200,
)


@NO_DEADLINE
@given(st.one_of(st.text(max_size=300), sheet_like_text))
def test_never_breaks_and_only_returns_valid_sets(text: str) -> None:
    result = parse_sheet(text, INDEX)

    for routine in result.routines:
        for exercise in routine.exercises:
            assert exercise.exercise in NAMES
            assert len(exercise.sets) <= MAX_SETS
            for target in exercise.sets:
                if target.to_failure:
                    assert target.reps_min is None and target.reps_max is None
                else:
                    assert 1 <= target.reps_min <= target.reps_max <= MAX_REPS


@NO_DEADLINE
@given(st.one_of(st.text(max_size=300), sheet_like_text))
def test_nothing_is_invented(text: str) -> None:
    """Todo trecho devolvido (reconhecido ou não) é um pedaço do texto colado."""
    result = parse_sheet(text, INDEX)

    for item in result.unrecognized:
        assert item.text and item.text in text
    for routine in result.routines:
        for exercise in routine.exercises:
            assert exercise.text in text


@given(
    key=st.sampled_from(sorted(NAMES)),
    sets=st.integers(1, MAX_SETS),
    reps=st.integers(1, MAX_REPS),
    separator=st.sampled_from(["x", " x ", "X", "×"]),
)
def test_well_written_line_is_always_read(key: int, sets: int, reps: int, separator: str) -> None:
    name = NAMES[key][0]
    result = parse_sheet(f"- {name} {sets}{separator}{reps}", INDEX)

    assert result.unrecognized == []
    [exercise] = result.routines[0].exercises
    assert exercise.exercise == key
    assert len(exercise.sets) == sets
    assert {(t.reps_min, t.reps_max) for t in exercise.sets} == {(reps, reps)}
