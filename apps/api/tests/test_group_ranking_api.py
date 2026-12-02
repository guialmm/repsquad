from datetime import UTC, datetime, timedelta
from decimal import Decimal

import pytest

from app.groups import router as groups_router
from app.models import GroupMember, WorkoutExercise, WorkoutSet
from tests.factories import make_exercise, make_group, make_user, make_workout

WHEN = datetime(2026, 12, 1, 10, tzinfo=UTC)
# "Agora" fixo, um dia depois dos treinos dos testes.
NOW = datetime(2026, 12, 2, 10, tzinfo=UTC)


@pytest.fixture(autouse=True)
def fixed_now(monkeypatch):
    monkeypatch.setattr(groups_router, "now", lambda: NOW)


def log_sets(db, person, exercise, sets, start=WHEN, **workout_data):
    """Grava um treino de `person` com as séries (carga, reps, tipo) no exercício."""
    workout = make_workout(db, person, start, **workout_data)
    entry = WorkoutExercise(workout_id=workout.id, exercise_id=exercise.id, position=0)
    db.add(entry)
    db.flush()
    for position, (weight, reps, set_type) in enumerate(sets):
        db.add(
            WorkoutSet(
                workout_exercise_id=entry.id,
                position=position,
                weight_kg=Decimal(weight),
                reps=reps,
                set_type=set_type,
            )
        )
    db.flush()


def add_member(db, group, person):
    db.add(GroupMember(group_id=group.id, user_id=person.id))
    db.flush()
    return person


def url(group, exercise):
    return f"/groups/{group.id}/ranking?exercise_id={exercise.id}"


def test_ranking_by_best_estimated_1rm(auth_client, db, user):
    group = make_group(db, user)
    lu = add_member(db, group, make_user(db, name="Lu"))
    add_member(db, group, make_user(db, name="Sem treino"))
    outsider = make_user(db)
    squat, bench = make_exercise(db), make_exercise(db)
    # Gui: 100 kg x 5 → 116,667 (Epley). A série de 90 x 3 é pior.
    log_sets(db, user, squat, [("90", 3, "normal"), ("100", 5, "normal")])
    # Lu: 110 x 1 → 110. O aquecimento pesado e o treino apagado não contam.
    log_sets(db, lu, squat, [("200", 1, "warmup"), ("110", 1, "failure")])
    log_sets(db, lu, squat, [("300", 1, "normal")], deleted_at=WHEN)
    # Outro exercício e gente de fora do grupo não entram.
    log_sets(db, lu, bench, [("400", 1, "normal")])
    log_sets(db, outsider, squat, [("500", 1, "normal")])

    response = auth_client.get(url(group, squat))

    assert response.status_code == 200, response.text
    assert response.json() == {
        "exercise_id": squat.id,
        "entries": [
            {"position": 1, "user_id": user.id, "name": "Gui", "estimated_1rm_kg": "116.667"},
            {"position": 2, "user_id": lu.id, "name": "Lu", "estimated_1rm_kg": "110.000"},
        ],
    }


def test_ties_share_the_position(auth_client, db, user):
    group = make_group(db, user)
    ana = add_member(db, group, make_user(db, name="Ana"))
    squat = make_exercise(db)
    log_sets(db, user, squat, [("100", 1, "normal")])
    log_sets(db, ana, squat, [("100", 1, "drop")])

    entries = auth_client.get(url(group, squat)).json()["entries"]

    assert [(e["position"], e["name"]) for e in entries] == [(1, "Ana"), (1, "Gui")]


def test_nobody_did_the_exercise(auth_client, db, user):
    group = make_group(db, user)
    squat = make_exercise(db)

    assert auth_client.get(url(group, squat)).json()["entries"] == []


def test_my_own_custom_exercise_works(auth_client, db, user):
    group = make_group(db, user)
    mine = make_exercise(db, source_id=None, owner_id=user.id)
    log_sets(db, user, mine, [("20", 10, "normal")])

    entries = auth_client.get(url(group, mine)).json()["entries"]

    assert [e["estimated_1rm_kg"] for e in entries] == ["26.667"]


def test_someone_elses_custom_exercise_is_404(auth_client, db, user):
    group = make_group(db, user)
    theirs = make_exercise(db, source_id=None, owner_id=make_user(db).id)

    response = auth_client.get(url(group, theirs))

    assert response.status_code == 404
    assert response.json()["detail"] == "Exercício não encontrado."


def test_unknown_exercise_is_404(auth_client, db, user):
    group = make_group(db, user)

    response = auth_client.get(f"/groups/{group.id}/ranking?exercise_id=999999")

    assert response.status_code == 404


def test_outsider_cannot_see_the_ranking(auth_client, db):
    group = make_group(db, make_user(db))
    squat = make_exercise(db)

    assert auth_client.get(url(group, squat)).status_code == 404
    assert auth_client.get(f"/groups/999999/ranking?exercise_id={squat.id}").status_code == 404


def test_ranking_needs_an_exercise_and_login(client, auth_client, db, user):
    group = make_group(db, user)
    squat = make_exercise(db)

    assert auth_client.get(f"/groups/{group.id}/ranking").status_code == 422
    assert auth_client.get(f"/groups/{group.id}/ranking?exercise_id=0").status_code == 422
    assert client.get(url(group, squat)).status_code == 401


def test_deleted_accounts_leave_the_ranking(auth_client, db, user):
    group = make_group(db, user)
    gone = add_member(db, group, make_user(db, name="Apagou a conta"))
    squat = make_exercise(db)
    log_sets(db, user, squat, [("100", 1, "normal")])
    log_sets(db, gone, squat, [("200", 1, "normal")])
    gone.deleted_at = WHEN
    db.flush()

    entries = auth_client.get(url(group, squat)).json()["entries"]

    assert [e["user_id"] for e in entries] == [user.id]


def test_workouts_not_finished_yet_stay_out_of_the_ranking(auth_client, db, user):
    group = make_group(db, user)
    squat = make_exercise(db)
    # Terminou exatamente agora: conta.
    log_sets(db, user, squat, [("100", 1, "normal")], start=NOW - timedelta(hours=1))
    # Marca mais alta num treino que ainda não terminou (começou há 30 min): fica fora.
    log_sets(db, user, squat, [("150", 1, "normal")], start=NOW - timedelta(minutes=30))
    # E noutro com data no futuro: também fica fora.
    log_sets(db, user, squat, [("200", 1, "normal")], start=NOW + timedelta(days=2))

    entries = auth_client.get(url(group, squat)).json()["entries"]

    assert [e["estimated_1rm_kg"] for e in entries] == ["100.000"]


def test_member_with_only_future_workouts_is_not_ranked(auth_client, db, user):
    group = make_group(db, user)
    squat = make_exercise(db)
    log_sets(db, user, squat, [("200", 1, "normal")], start=NOW + timedelta(days=1))

    assert auth_client.get(url(group, squat)).json()["entries"] == []
