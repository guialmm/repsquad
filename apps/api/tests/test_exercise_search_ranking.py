"""Busca de exercícios: palavras em qualquer ordem, erro de digitação e populares primeiro."""

import pytest

from app.exercises.popular import POPULAR_SOURCE_IDS
from app.exercises.search import correct_typos, query_tokens
from tests.factories import make_exercise


@pytest.mark.parametrize(
    ("text", "expected"),
    [
        ("Supino  Inclinado", ["supino", "inclinado"]),
        ("supino com halteres", ["supino", "halter"]),  # "com" sai; plural vira singular
        ("puxada na frente", ["puxada", "frente"]),
        ("barra fixa", ["barra", "fixa"]),
        ("rosca de bíceps", ["rosca", "bicep"]),
        ("", []),
        ("de da com", []),
    ],
)
def test_query_tokens_drop_filler_words_and_plurals(text, expected):
    assert query_tokens(text) == expected


def test_correct_typos_fixes_only_words_the_library_does_not_know():
    vocabulary = {"supino", "agachamento", "rosca", "direta", "halteres"}
    assert correct_typos(["supinno", "rosca"], vocabulary) == ["supino", "rosca"]
    assert correct_typos(["agachameto", "diretta"], vocabulary) == ["agachamento", "direta"]
    assert correct_typos(["xyzxyz"], vocabulary) == ["xyzxyz"]  # nada parecido: deixa como está
    assert correct_typos(["ro"], vocabulary) == ["ro"]  # curta demais para adivinhar


def test_popular_list_has_no_duplicates():
    assert len(POPULAR_SOURCE_IDS) == len(set(POPULAR_SOURCE_IDS))


def names(client, **params) -> list[str]:
    response = client.get("/exercises", params=params)
    assert response.status_code == 200, response.text
    return [item["name"] for item in response.json()["items"]]


@pytest.fixture
def supinos(db):
    make_exercise(db, name="Cable Chest Press", name_pt="Supino no cabo", source_id="x_cabo")
    make_exercise(
        db,
        name="Incline Dumbbell Press",
        name_pt="Supino inclinado com halteres",
        source_id="Incline_Dumbbell_Press",
    )
    make_exercise(
        db,
        name="Barbell Bench Press",
        name_pt="Supino reto com barra",
        source_id="Barbell_Bench_Press_-_Medium_Grip",
    )
    make_exercise(db, name="Close-grip Press", name_pt="Supino fechado", source_id="x_fechado")


def test_popular_exercises_come_first_without_a_separate_list(client, supinos):
    assert names(client, q="supino") == [
        "Supino reto com barra",  # o mais popular da lista
        "Supino inclinado com halteres",
        "Supino fechado",  # o resto segue em ordem alfabética
        "Supino no cabo",
    ]


def test_popular_order_follows_the_list_not_the_alphabet(client, supinos):
    ranks = [
        POPULAR_SOURCE_IDS.index(s)
        for s in ("Barbell_Bench_Press_-_Medium_Grip", "Incline_Dumbbell_Press")
    ]
    assert ranks == sorted(ranks)


def test_words_in_any_order_and_filler_words_are_ignored(client, supinos):
    assert names(client, q="halteres supino inclinado") == ["Supino inclinado com halteres"]
    assert names(client, q="supino com halter") == ["Supino inclinado com halteres"]


def test_every_word_must_match(client, supinos):
    assert names(client, q="supino agachamento") == []


def test_typo_still_finds_the_exercise(client, supinos):
    assert names(client, q="supinno reto") == ["Supino reto com barra"]
    assert names(client, q="Suppino") == [
        "Supino reto com barra",
        "Supino inclinado com halteres",
        "Supino fechado",
        "Supino no cabo",
    ]


def test_typo_search_keeps_the_total_and_filters(client, supinos):
    body = client.get("/exercises", params={"q": "supinno", "limit": 2}).json()
    assert body["total"] == 4
    assert len(body["items"]) == 2


def test_gibberish_has_no_results(client, supinos):
    assert names(client, q="qwertyuiop") == []


def test_deadlift_in_english_lists_the_popular_one_first(client, db):
    from app.seed.exercises import TRANSLATIONS_CSV, load_translations

    translations = load_translations(TRANSLATIONS_CSV)
    for source_id, original in (
        ("Sumo_Deadlift", "Sumo Deadlift"),
        ("Stiff-Legged_Barbell_Deadlift", "Stiff-Legged Barbell Deadlift"),
        ("Barbell_Deadlift", "Barbell Deadlift"),
    ):
        t = translations[source_id]
        make_exercise(db, source_id=source_id, name=original, name_pt=t.name_pt, aliases=t.aliases)

    assert names(client, q="deadlift")[0] == "Levantamento terra"


def test_exact_match_beats_popularity(client, db):
    make_exercise(
        db,
        source_id="EZ-Bar_Skullcrusher",
        name="EZ-Bar Skullcrusher",
        name_pt="Tríceps testa com barra W",
    )
    make_exercise(
        db,
        source_id="Lying_Triceps_Press",
        name="Lying Triceps Press",
        name_pt="Tríceps testa com barra",
    )

    assert names(client, q="tríceps testa com barra") == [
        "Tríceps testa com barra",  # nome exato, mesmo sendo o menos popular
        "Tríceps testa com barra W",
    ]
    # Sem nome exato, a popularidade volta a decidir.
    assert names(client, q="triceps testa")[0] == "Tríceps testa com barra W"


def test_exact_match_on_an_alias_also_comes_first(client, db):
    make_exercise(
        db, source_id="x_assistido", name="Assisted Squat", name_pt="Agachamento livre assistido"
    )
    make_exercise(
        db,
        source_id="Barbell_Squat",
        name="Barbell Squat",
        name_pt="Agachamento com barra",
        aliases=["agachamento livre"],
    )
    make_exercise(db, source_id="x_a", name="A Squat", name_pt="Agachamento livre alto")

    assert names(client, q="agachamento livre")[0] == "Agachamento com barra"
