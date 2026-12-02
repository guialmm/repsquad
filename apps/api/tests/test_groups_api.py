import re

import pytest
from sqlalchemy import select

from app.groups import router as groups_router
from app.models import Group, GroupMember
from app.security import create_access_token
from tests.factories import make_group, make_user


def login(user):
    return {"Authorization": f"Bearer {create_access_token(user.id)}"}


def create(client, **data):
    response = client.post("/groups", json={"name": "Os três"} | data)
    assert response.status_code == 201, response.text
    return response.json()


def active_members(db, group_id):
    return db.scalars(
        select(GroupMember.user_id).where(
            GroupMember.group_id == group_id, GroupMember.deleted_at.is_(None)
        )
    ).all()


# --- criar --------------------------------------------------------------------------------


def test_create_group_makes_the_creator_a_member(auth_client, db, user):
    body = create(auth_client, name="  Os três  ", weekly_goal=9)

    assert body["name"] == "Os três"
    assert body["weekly_goal"] == 9
    assert re.fullmatch("[A-HJ-NP-Z2-9]{8}", body["invite_code"])
    assert body["members"] == [{"user_id": user.id, "name": "Gui"}]
    group = db.get(Group, body["id"])
    assert group.created_by_id == user.id
    assert active_members(db, group.id) == [user.id]


def test_create_group_uses_the_default_goal(auth_client):
    assert create(auth_client)["weekly_goal"] == 6


@pytest.mark.parametrize(
    "data",
    [
        {},
        {"name": ""},
        {"name": "a\x00b"},
        {"name": "x" * 51},
        {"name": "A", "weekly_goal": 0},
        {"weekly_goal": 101},
    ],
)
def test_create_group_rejects_invalid_input(auth_client, data):
    response = auth_client.post("/groups", json=data)

    assert response.status_code == 422


def test_create_group_needs_login(client):
    assert client.post("/groups", json={"name": "Os três"}).status_code == 401


def test_create_group_draws_a_new_code_when_it_collides(auth_client, db, user, monkeypatch):
    make_group(db, user, invite_code="AAAA2222")
    codes = iter(["AAAA2222", "BBBB3333"])
    monkeypatch.setattr(groups_router, "new_invite_code", lambda: next(codes))

    assert create(auth_client)["invite_code"] == "BBBB3333"


def test_create_group_gives_up_after_many_collisions(auth_client, db, user, monkeypatch):
    make_group(db, user, invite_code="AAAA2222")
    monkeypatch.setattr(groups_router, "new_invite_code", lambda: "AAAA2222")

    with pytest.raises(RuntimeError):
        auth_client.post("/groups", json={"name": "Os três"})


# --- entrar -------------------------------------------------------------------------------


def test_join_by_invite_code(client, db, user):
    group = make_group(db, user, invite_code="ABCD2345")
    friend = make_user(db, name="Lu")

    response = client.post(
        "/groups/join", json={"invite_code": " abcd2345 "}, headers=login(friend)
    )

    assert response.status_code == 200, response.text
    body = response.json()
    assert body["id"] == group.id
    assert [member["name"] for member in body["members"]] == ["Gui", "Lu"]
    assert sorted(active_members(db, group.id)) == sorted([user.id, friend.id])


def test_join_twice_does_not_duplicate(auth_client, db, user):
    group = make_group(db, make_user(db), invite_code="ABCD2345")

    for _ in range(2):
        response = auth_client.post("/groups/join", json={"invite_code": "ABCD2345"})
        assert response.status_code == 200

    rows = db.scalars(select(GroupMember).where(GroupMember.user_id == user.id)).all()
    assert [row.group_id for row in rows] == [group.id]


def test_join_with_unknown_code_is_404(auth_client, db, user):
    make_group(db, user, invite_code="ABCD2345")

    response = auth_client.post("/groups/join", json={"invite_code": "ZZZZ9999"})

    assert response.status_code == 404
    assert response.json()["detail"] == "Código de convite não encontrado."


def test_join_a_deleted_group_is_404(auth_client, db, user):
    group = make_group(db, make_user(db), invite_code="ABCD2345")
    group.deleted_at = group.created_at
    db.flush()

    response = auth_client.post("/groups/join", json={"invite_code": "ABCD2345"})

    assert response.status_code == 404


@pytest.mark.parametrize(
    "code",
    [
        "",
        "AB",
        "ABCD234",  # 7, logo abaixo de 8
        "ABCD23456",  # 9, logo acima de 8
        " abcd234 ",  # 7 depois de tirar os espaços
        " abcd23456 ",  # 9 depois de tirar os espaços
        "ABCD-2345",
        "A" * 13,
        "ÁBCD2345",
        # Caracteres que o sorteio nunca usa, por se confundirem ao ditar.
        "ABCD0234",
        "ABCD1234",
        "ABCDO234",
        "ABCDI234",
        "ABCDL234",
    ],
)
def test_join_rejects_malformed_codes(auth_client, code):
    response = auth_client.post("/groups/join", json={"invite_code": code})

    assert response.status_code == 422


def test_join_needs_login(client):
    response = client.post("/groups/join", json={"invite_code": "ABCD2345"})

    assert response.status_code == 401


# --- ver ----------------------------------------------------------------------------------


def test_list_only_my_active_groups(auth_client, db, user):
    mine = make_group(db, user, name="Meu")
    left = make_group(db, user, name="Saí")
    membership = db.scalar(
        select(GroupMember).where(GroupMember.group_id == left.id, GroupMember.user_id == user.id)
    )
    membership.deleted_at = membership.created_at
    make_group(db, make_user(db), name="De outros")
    db.flush()

    response = auth_client.get("/groups")

    assert response.status_code == 200
    assert [(g["id"], g["name"]) for g in response.json()] == [(mine.id, "Meu")]


def test_list_needs_login(client):
    assert client.get("/groups").status_code == 401


def test_member_list_hides_deleted_accounts(auth_client, db, user):
    group = make_group(db, user)
    gone = make_user(db, name="Apagou a conta")
    db.add(GroupMember(group_id=group.id, user_id=gone.id))
    gone.deleted_at = gone.created_at
    db.flush()

    members = auth_client.get(f"/groups/{group.id}").json()["members"]

    assert [m["user_id"] for m in members] == [user.id]


def test_full_group_cannot_take_one_more(auth_client, db, user, monkeypatch):
    monkeypatch.setattr(groups_router, "MAX_MEMBERS", 2)
    group = make_group(db, make_user(db), invite_code="ABCD2345")
    db.add(GroupMember(group_id=group.id, user_id=make_user(db).id))
    db.flush()

    response = auth_client.post("/groups/join", json={"invite_code": "ABCD2345"})

    assert response.status_code == 409
    assert response.json()["detail"] == "O grupo está cheio."
    assert user.id not in active_members(db, group.id)


def test_member_of_a_full_group_can_join_again(auth_client, db, user, monkeypatch):
    monkeypatch.setattr(groups_router, "MAX_MEMBERS", 1)
    make_group(db, user, invite_code="ABCD2345")

    response = auth_client.post("/groups/join", json={"invite_code": "ABCD2345"})

    assert response.status_code == 200


def test_member_sees_the_group(auth_client, db, user):
    group = make_group(db, user)

    response = auth_client.get(f"/groups/{group.id}")

    assert response.status_code == 200
    assert response.json()["members"] == [{"user_id": user.id, "name": "Gui"}]


def test_someone_outside_the_group_gets_404(auth_client, db):
    group = make_group(db, make_user(db))

    assert auth_client.get(f"/groups/{group.id}").status_code == 404


def test_unknown_group_is_404(auth_client):
    assert auth_client.get("/groups/999999").status_code == 404


def test_group_id_must_be_positive(auth_client):
    assert auth_client.get("/groups/0").status_code == 422


def test_see_group_needs_login(client, db, user):
    group = make_group(db, user)

    assert client.get(f"/groups/{group.id}").status_code == 401


# --- sair ---------------------------------------------------------------------------------


def test_leave_the_group(client, db, user):
    friend = make_user(db)
    group = make_group(db, user)
    db.add(GroupMember(group_id=group.id, user_id=friend.id))
    db.flush()

    response = client.delete(f"/groups/{group.id}/members/me", headers=login(user))

    assert response.status_code == 204
    assert active_members(db, group.id) == [friend.id]
    assert db.get(Group, group.id).deleted_at is None
    assert client.get(f"/groups/{group.id}", headers=login(user)).status_code == 404


def test_last_member_leaving_closes_the_group(auth_client, db, user):
    group = make_group(db, user, invite_code="ABCD2345")

    assert auth_client.delete(f"/groups/{group.id}/members/me").status_code == 204

    db.refresh(group)
    assert group.deleted_at is not None
    response = auth_client.post("/groups/join", json={"invite_code": "ABCD2345"})
    assert response.status_code == 404


def test_leave_and_join_again_reuses_the_row(auth_client, db, user):
    group = make_group(db, make_user(db), invite_code="ABCD2345")
    auth_client.post("/groups/join", json={"invite_code": "ABCD2345"})
    auth_client.delete(f"/groups/{group.id}/members/me")

    response = auth_client.post("/groups/join", json={"invite_code": "ABCD2345"})

    assert response.status_code == 200
    rows = db.scalars(select(GroupMember).where(GroupMember.user_id == user.id)).all()
    assert len(rows) == 1
    assert rows[0].deleted_at is None


def test_leave_a_group_i_am_not_in_is_404(auth_client, db):
    group = make_group(db, make_user(db))

    assert auth_client.delete(f"/groups/{group.id}/members/me").status_code == 404
    assert auth_client.delete("/groups/999999/members/me").status_code == 404


def test_leave_needs_login(client, db, user):
    group = make_group(db, user)

    assert client.delete(f"/groups/{group.id}/members/me").status_code == 401


def test_factory_codes_are_valid_invite_codes(auth_client, db):
    for _ in range(3):
        group = make_group(db, make_user(db))

        response = auth_client.post("/groups/join", json={"invite_code": group.invite_code})

        assert response.status_code == 200, group.invite_code
