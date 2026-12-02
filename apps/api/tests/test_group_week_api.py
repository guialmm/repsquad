from datetime import UTC, date, datetime, timedelta
from zoneinfo import ZoneInfo

import pytest

from app.groups import router as groups_router
from app.main import app
from app.models import GroupMember
from app.security import create_access_token
from tests.factories import make_group, make_user, make_workout

SP = ZoneInfo("America/Sao_Paulo")
# "Agora" fixo: quarta, 2/12/2026, 10h em Brasília. A semana vai de 30/11 a 6/12.
NOW = datetime(2026, 12, 2, 10, tzinfo=SP)


@pytest.fixture(autouse=True)
def fixed_now(monkeypatch):
    monkeypatch.setattr(groups_router, "now", lambda: NOW.astimezone(UTC))


def add_member(db, group, person):
    db.add(GroupMember(group_id=group.id, user_id=person.id))
    db.flush()


def test_week_progress_of_the_group(auth_client, db, user):
    friend = make_user(db, name="Lu")
    outsider = make_user(db)
    group = make_group(db, user, weekly_goal=3)
    add_member(db, group, friend)
    # Esta semana: 2 da Lu, 1 do Gui, 1 de fora do grupo.
    make_workout(db, friend, datetime(2026, 11, 30, 0, 0, tzinfo=SP))
    make_workout(db, friend, datetime(2026, 12, 1, 18, tzinfo=SP))
    make_workout(db, user, datetime(2026, 12, 2, 8, tzinfo=SP))
    make_workout(db, outsider, datetime(2026, 12, 1, 18, tzinfo=SP))
    # Semana passada bateu a meta (3); a retrasada não (1); a anterior bateu.
    for day in (23, 24, 25):
        make_workout(db, user, datetime(2026, 11, day, 7, tzinfo=SP))
    make_workout(db, user, datetime(2026, 11, 16, 7, tzinfo=SP))
    for day in (9, 10, 11):
        make_workout(db, friend, datetime(2026, 11, day, 7, tzinfo=SP))
    # Treino apagado não conta; domingo anterior 23:59 é a semana passada.
    make_workout(db, user, datetime(2026, 12, 2, 7, tzinfo=SP), deleted_at=NOW)
    make_workout(db, friend, datetime(2026, 11, 29, 23, 59, tzinfo=SP))

    response = auth_client.get(f"/groups/{group.id}/week")

    assert response.status_code == 200, response.text
    assert response.json() == {
        "week_start": "2026-11-30",
        "week_end": "2026-12-06",
        "weekly_goal": 3,
        "workouts": 3,
        "goal_reached": True,
        "streak_weeks": 2,
        "members": [
            {"user_id": user.id, "name": "Gui", "workouts": 1},
            {"user_id": friend.id, "name": "Lu", "workouts": 2},
        ],
    }


def test_week_without_workouts(auth_client, db, user):
    group = make_group(db, user)

    body = auth_client.get(f"/groups/{group.id}/week").json()

    assert (body["workouts"], body["goal_reached"], body["streak_weeks"]) == (0, False, 0)
    assert body["members"] == [{"user_id": user.id, "name": "Gui", "workouts": 0}]


def test_week_ignores_people_who_left(auth_client, db, user):
    friend = make_user(db)
    group = make_group(db, user, weekly_goal=1)
    db.add(GroupMember(group_id=group.id, user_id=friend.id, deleted_at=NOW))
    make_workout(db, friend, datetime(2026, 12, 1, 7, tzinfo=SP))

    body = auth_client.get(f"/groups/{group.id}/week").json()

    assert body["workouts"] == 0
    assert [m["user_id"] for m in body["members"]] == [user.id]


def test_week_on_a_new_year(auth_client, db, user, monkeypatch):
    monkeypatch.setattr(
        groups_router, "now", lambda: datetime(2027, 1, 1, 2, 30, tzinfo=UTC)
    )  # 31/12/2026 23:30 em Brasília
    group = make_group(db, user, weekly_goal=1)
    make_workout(db, user, datetime(2026, 12, 28, 8, tzinfo=SP))

    body = auth_client.get(f"/groups/{group.id}/week").json()

    assert (body["week_start"], body["week_end"]) == ("2026-12-28", "2027-01-03")
    assert body["workouts"] == 1


def test_outsider_cannot_see_the_week(auth_client, db):
    group = make_group(db, make_user(db))

    assert auth_client.get(f"/groups/{group.id}/week").status_code == 404
    assert auth_client.get("/groups/999999/week").status_code == 404


def test_week_needs_login_and_valid_id(client, auth_client, db, user):
    group = make_group(db, user)

    assert client.get(f"/groups/{group.id}/week").status_code == 401
    assert auth_client.get("/groups/abc/week").status_code == 422


# --- mudar nome e meta ------------------------------------------------------------------


def test_any_member_changes_the_goal(client, db, user):
    friend = make_user(db)
    group = make_group(db, user, name="Os três", weekly_goal=6)
    add_member(db, group, friend)
    headers = {"Authorization": f"Bearer {create_access_token(friend.id)}"}

    response = client.patch(f"/groups/{group.id}", json={"weekly_goal": 9}, headers=headers)

    assert response.status_code == 200, response.text
    assert (response.json()["name"], response.json()["weekly_goal"]) == ("Os três", 9)
    db.refresh(group)
    assert group.weekly_goal == 9


def test_rename_the_group(auth_client, db, user):
    group = make_group(db, user)

    response = auth_client.patch(f"/groups/{group.id}", json={"name": " Turma "})

    assert response.json()["name"] == "Turma"


@pytest.mark.parametrize(
    "data",
    [{"weekly_goal": 0}, {"weekly_goal": 101}, {"name": ""}, {"name": None}, {"weekly_goal": None}],
)
def test_update_rejects_invalid_input(auth_client, db, user, data):
    group = make_group(db, user)

    assert auth_client.patch(f"/groups/{group.id}", json=data).status_code == 422


def test_update_needs_login_and_membership(client, auth_client, db, user):
    mine = make_group(db, user)
    other = make_group(db, make_user(db))

    assert client.patch(f"/groups/{mine.id}", json={"weekly_goal": 2}).status_code == 401
    assert auth_client.patch(f"/groups/{other.id}", json={"weekly_goal": 2}).status_code == 404
    assert auth_client.patch("/groups/999999", json={"weekly_goal": 2}).status_code == 404


def test_streak_is_shown_with_a_fresh_week_in_progress(auth_client, db, user):
    group = make_group(db, user, weekly_goal=1)
    make_workout(db, user, datetime(2026, 11, 24, 7, tzinfo=SP))
    make_workout(db, user, datetime(2026, 11, 17, 7, tzinfo=SP))

    body = auth_client.get(f"/groups/{group.id}/week").json()

    assert (body["workouts"], body["goal_reached"], body["streak_weeks"]) == (0, False, 2)
    assert timedelta(days=6) == date.fromisoformat(body["week_end"]) - date.fromisoformat(
        body["week_start"]
    )


def test_update_schema_does_not_advertise_null():
    """O OpenAPI (e o schema.d.ts) não pode prometer `null`: a API responde 422."""
    schema = app.openapi()["components"]["schemas"]["GroupUpdate"]

    for field in ("name", "weekly_goal"):
        assert "null" not in str(schema["properties"][field])
    assert schema.get("required", []) == []


def test_streak_looks_back_at_most_52_weeks(auth_client, db, user):
    group = make_group(db, user, weekly_goal=1)
    for weeks_ago in range(60):
        make_workout(db, user, NOW - timedelta(weeks=weeks_ago, hours=1))

    body = auth_client.get(f"/groups/{group.id}/week").json()

    assert (body["workouts"], body["streak_weeks"]) == (1, 52)


def test_week_ignores_deleted_accounts(auth_client, db, user):
    gone = make_user(db, name="Apagou a conta")
    group = make_group(db, user, weekly_goal=1)
    add_member(db, group, gone)
    make_workout(db, gone, datetime(2026, 12, 1, 7, tzinfo=SP))
    gone.deleted_at = NOW
    db.flush()

    body = auth_client.get(f"/groups/{group.id}/week").json()

    assert body["workouts"] == 0
    assert [m["user_id"] for m in body["members"]] == [user.id]


def test_empty_update_changes_nothing(auth_client, db, user):
    group = make_group(db, user, name="Os três", weekly_goal=6)

    response = auth_client.patch(f"/groups/{group.id}", json={})

    assert response.status_code == 200
    assert (response.json()["name"], response.json()["weekly_goal"]) == ("Os três", 6)


def test_workouts_in_the_future_do_not_count(auth_client, db, user):
    group = make_group(db, user, weekly_goal=1)
    # Termina exatamente agora (9h-10h): conta.
    make_workout(db, user, NOW - timedelta(hours=1))
    # Começou antes de agora, mas ainda não terminou (9h30-10h30): não conta.
    make_workout(db, user, NOW - timedelta(minutes=30))
    # Quinta e sábado desta semana, ainda no futuro: não contam.
    make_workout(db, user, datetime(2026, 12, 3, 7, tzinfo=SP))
    make_workout(db, user, datetime(2026, 12, 5, 7, tzinfo=SP))

    body = auth_client.get(f"/groups/{group.id}/week").json()

    assert body["workouts"] == 1
    assert body["members"] == [{"user_id": user.id, "name": "Gui", "workouts": 1}]


def test_future_workouts_do_not_advance_the_streak(auth_client, db, user, monkeypatch):
    group = make_group(db, user, weekly_goal=1)
    make_workout(db, user, datetime(2026, 11, 24, 7, tzinfo=SP))  # semana passada
    make_workout(db, user, datetime(2026, 12, 4, 7, tzinfo=SP))  # sexta, no futuro

    body = auth_client.get(f"/groups/{group.id}/week").json()

    assert (body["workouts"], body["goal_reached"], body["streak_weeks"]) == (0, False, 1)


def test_sunday_night_still_counts_for_the_week(auth_client, db, user, monkeypatch):
    monkeypatch.setattr(
        groups_router, "now", lambda: datetime(2026, 12, 6, 23, 59, tzinfo=SP).astimezone(UTC)
    )
    group = make_group(db, user, weekly_goal=1)
    make_workout(db, user, datetime(2026, 12, 6, 22, 30, tzinfo=SP))  # termina 23:30

    body = auth_client.get(f"/groups/{group.id}/week").json()

    assert (body["week_start"], body["workouts"]) == ("2026-11-30", 1)
