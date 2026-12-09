import csv
import json
from contextlib import nullcontext
from pathlib import Path

import pytest
from sqlalchemy import func, select

from app import db as database
from app.models import Exercise, ExerciseAlias, ExerciseMuscle, ExerciseTranslation
from app.seed import exercises as seed
from app.seed.exercises import (
    SOURCE_URL,
    TRANSLATIONS_CSV,
    load_source,
    load_source_ids,
    load_translations,
    seed_exercises,
    write_source_ids,
)

FIXTURES = Path(__file__).parent / "fixtures"
SOURCE = FIXTURES / "exercises_sample.json"
TRANSLATIONS = FIXTURES / "exercises_pt_br_sample.csv"


def count(db, model) -> int:
    return db.scalar(select(func.count()).select_from(model))


def by_source_id(db, source_id: str) -> Exercise:
    return db.scalar(select(Exercise).where(Exercise.source_id == source_id))


def test_load_source_reads_the_json_file():
    records = load_source(str(SOURCE))
    assert [r["id"] for r in records] == [
        "Barbell_Bench_Press_-_Medium_Grip",
        "Barbell_Squat",
        "90_90_Hamstring",
    ]


def test_seed_downloads_the_same_version_as_the_versioned_id_list():
    """A base do seed é fixada num commit, e a lista de ids versionada é desse commit."""
    commit, ids = load_source_ids()

    assert f"/{commit}/" in SOURCE_URL
    assert "/main/" not in SOURCE_URL
    assert len(ids) > 800


def test_translations_cover_each_id_of_the_pinned_base_once():
    _commit, ids = load_source_ids()
    with TRANSLATIONS_CSV.open(encoding="utf-8-sig", newline="") as file:
        rows = list(csv.DictReader(file))
    assert {row["source_id"].strip() for row in rows} == ids
    assert len(rows) == len(ids)
    assert all(row["name_pt"].strip() for row in rows)


def test_local_catalog_has_unique_ids_and_names():
    _commit, source_ids = load_source_ids()
    local = load_source(str(seed.LOCAL_CATALOG))
    ids = {record["id"] for record in local}
    names = {record["name"].casefold() for record in local}

    assert len(ids) == len(names) == len(local)
    assert ids.isdisjoint(source_ids)
    assert all(source_id.startswith("repsquad:") for source_id in ids)


def test_id_list_is_written_and_read_back(tmp_path):
    path = tmp_path / "ids.txt"

    write_source_ids(load_source(str(SOURCE)), "abc123", path)

    assert load_source_ids(path) == (
        "abc123",
        {"Barbell_Bench_Press_-_Medium_Grip", "Barbell_Squat", "90_90_Hamstring"},
    )
    assert path.read_text(encoding="utf-8").splitlines()[1] == "90_90_Hamstring"  # ordenada


def test_write_ids_refuses_a_source_other_than_the_pinned_one(monkeypatch, capsys):
    """Senão a lista ganharia o commit oficial no cabeçalho com ids de outra origem."""
    written = []
    monkeypatch.setattr(seed, "write_source_ids", lambda *args: written.append(args))
    monkeypatch.setattr("sys.argv", ["seed", "--write-ids", "--source", str(SOURCE)])

    with pytest.raises(SystemExit) as exit_info:
        seed.main()

    assert exit_info.value.code == 2
    assert "--write-ids" in capsys.readouterr().err
    assert written == []


def test_write_ids_uses_the_pinned_source_and_commit(monkeypatch):
    sources, written = [], []
    monkeypatch.setattr(seed, "load_source", lambda source: sources.append(source) or [])
    monkeypatch.setattr(seed, "write_source_ids", lambda *args: written.append(args))
    monkeypatch.setattr("sys.argv", ["seed", "--write-ids"])

    seed.main()

    assert sources == [SOURCE_URL]
    assert written == [([], seed.SOURCE_COMMIT)]


def test_id_list_without_the_commit_line_is_rejected(tmp_path):
    path = tmp_path / "ids.txt"
    path.write_text("Barbell_Squat\n", encoding="utf-8")

    with pytest.raises(ValueError, match="commit"):
        load_source_ids(path)


def test_load_translations_splits_and_normalizes_aliases():
    translations = load_translations(TRANSLATIONS)

    bench = translations["Barbell_Bench_Press_-_Medium_Grip"]
    assert bench.name_pt == "Supino reto com barra"
    assert bench.aliases == ["supino", "supino reto", "supino com barra"]
    assert translations["Barbell_Squat"].aliases == []


def test_seed_creates_exercises_with_muscles_and_images(db):
    result = seed_exercises(db, load_source(str(SOURCE)))

    assert result.created == 3
    assert result.updated == 0
    bench = by_source_id(db, "Barbell_Bench_Press_-_Medium_Grip")
    assert bench.name == "Barbell Bench Press - Medium Grip"
    assert bench.equipment == "barbell"
    assert bench.images == [
        "Barbell_Bench_Press_-_Medium_Grip/0.jpg",
        "Barbell_Bench_Press_-_Medium_Grip/1.jpg",
    ]
    assert {(m.muscle, m.is_primary) for m in bench.muscles} == {
        ("chest", True),
        ("shoulders", False),
        ("triceps", False),
    }
    stretch = by_source_id(db, "90_90_Hamstring")
    assert stretch.equipment is None
    assert stretch.mechanic is None


def test_seed_twice_does_not_duplicate_anything(db):
    records = load_source(str(SOURCE))
    translations = load_translations(TRANSLATIONS)
    seed_exercises(db, records, translations)

    second = seed_exercises(db, records, translations)

    assert second.created == 0
    assert second.updated == 0
    assert count(db, Exercise) == 3
    assert count(db, ExerciseMuscle) == 1 + 2 + 1 + 4 + 1
    assert count(db, ExerciseTranslation) == 2
    assert count(db, ExerciseAlias) == 3


def test_default_seed_exposes_local_exercises_and_can_be_rerun(db, client, monkeypatch):
    records = load_source(str(SOURCE))
    monkeypatch.setattr(
        seed,
        "load_source",
        lambda source: records.copy() if source == SOURCE_URL else load_source(source),
    )
    monkeypatch.setattr(database, "SessionLocal", lambda: nullcontext(db))
    monkeypatch.setattr("sys.argv", ["seed", "--translations", str(TRANSLATIONS)])

    seed.main()
    first = by_source_id(db, "repsquad:agachamento-pendular")
    assert first is not None
    exercise_id = first.id

    seed.main()
    assert by_source_id(db, "repsquad:agachamento-pendular").id == exercise_id
    assert count(db, Exercise) == len(records) + 2
    assert count(db, ExerciseTranslation) == 4
    response = client.get("/exercises", params={"q": "agachamento pendulo", "equipment": "machine"})
    assert response.status_code == 200
    (item,) = response.json()["items"]
    assert item["id"] == exercise_id
    assert item["name"] == "Agachamento pendular"
    assert item["is_custom"] is False


def test_seed_updates_exercise_when_source_changes(db):
    records = load_source(str(SOURCE))
    seed_exercises(db, records)

    changed = json.loads(json.dumps(records))
    changed[1]["name"] = "Barbell Back Squat"
    changed[1]["secondaryMuscles"] = ["glutes"]
    result = seed_exercises(db, changed)

    assert result.updated == 1
    squat = by_source_id(db, "Barbell_Squat")
    assert squat.name == "Barbell Back Squat"
    active = {(m.muscle, m.is_primary) for m in squat.muscles if m.deleted_at is None}
    assert active == {("quadriceps", True), ("glutes", False)}


def test_seed_fills_pt_br_names_and_aliases(db):
    seed_exercises(db, load_source(str(SOURCE)), load_translations(TRANSLATIONS))

    bench = by_source_id(db, "Barbell_Bench_Press_-_Medium_Grip")
    assert [(t.locale, t.name) for t in bench.translations] == [("pt-BR", "Supino reto com barra")]
    assert sorted(a.alias for a in bench.aliases) == ["supino", "supino com barra", "supino reto"]
    assert all(a.locale == "pt-BR" for a in bench.aliases)


def test_unknown_source_id_in_translations_is_a_warning_not_an_error(db):
    result = seed_exercises(db, load_source(str(SOURCE)), load_translations(TRANSLATIONS))

    assert result.warnings == ["Exercicio_Que_Nao_Existe: não existe na base, ignorado"]


def test_alias_removed_from_csv_is_soft_deleted(db):
    records = load_source(str(SOURCE))
    translations = load_translations(TRANSLATIONS)
    seed_exercises(db, records, translations)

    translations["Barbell_Bench_Press_-_Medium_Grip"].aliases = ["supino"]
    seed_exercises(db, records, translations)

    bench = by_source_id(db, "Barbell_Bench_Press_-_Medium_Grip")
    active = sorted(a.alias for a in bench.aliases if a.deleted_at is None)
    assert active == ["supino"]
    assert count(db, ExerciseAlias) == 3
