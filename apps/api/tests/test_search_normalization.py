"""Normalização do texto de busca de exercícios: acento, maiúscula e espaços não importam."""

import pytest
from hypothesis import given
from hypothesis import strategies as st

from app.exercises.search import normalize_search_text


@pytest.mark.parametrize(
    ("text", "expected"),
    [
        ("Supino Inclinado", "supino inclinado"),
        ("SUPINO", "supino"),
        ("  rosca   scott\t", "rosca scott"),
        ("Abdômen", "abdomen"),
        ("elevação pélvica", "elevacao pelvica"),
        ("TRÍCEPS FRANCÊS", "triceps frances"),
        ("", ""),
        ("   ", ""),
    ],
)
def test_normalizes_accents_case_and_spaces(text, expected):
    assert normalize_search_text(text) == expected


@given(st.text())
def test_normalizing_twice_changes_nothing(text):
    once = normalize_search_text(text)
    assert normalize_search_text(once) == once


@given(st.text())
def test_result_has_no_extra_spaces(text):
    result = normalize_search_text(text)
    assert result == result.strip()
    assert "  " not in result
