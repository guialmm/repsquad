from datetime import UTC, datetime

import pytest
from psycopg.errors import CheckViolation, ForeignKeyViolation, UniqueViolation
from sqlalchemy.exc import IntegrityError

from app.models import Group, GroupMember
from tests.factories import make_group, make_user


def test_group_with_members_keeps_timestamps(db, user):
    group = make_group(db, user, name="Os três", weekly_goal=9)
    friend = make_user(db)
    db.add(GroupMember(group_id=group.id, user_id=friend.id))
    db.flush()
    db.refresh(group)

    assert group.name == "Os três"
    assert group.weekly_goal == 9
    assert group.created_at.tzinfo is not None
    assert group.deleted_at is None
    members = db.query(GroupMember).filter_by(group_id=group.id).all()
    assert {member.user_id for member in members} == {user.id, friend.id}


def test_invite_code_is_unique(db, user):
    make_group(db, user, invite_code="ABCD2345")

    with pytest.raises(IntegrityError) as error:
        make_group(db, user, invite_code="ABCD2345")
    assert isinstance(error.value.orig, UniqueViolation)


def test_same_person_has_one_row_per_group(db, user):
    group = make_group(db, user)

    db.add(GroupMember(group_id=group.id, user_id=user.id))
    with pytest.raises(IntegrityError) as error:
        db.flush()
    assert isinstance(error.value.orig, UniqueViolation)


def test_leaving_is_a_soft_delete(db, user):
    group = make_group(db, user)
    membership = db.query(GroupMember).filter_by(group_id=group.id).one()

    membership.deleted_at = datetime.now(UTC)
    db.flush()

    assert db.get(GroupMember, membership.id).deleted_at is not None


@pytest.mark.parametrize("goal", [0, 101])
def test_weekly_goal_must_be_between_1_and_100(db, user, goal):
    with pytest.raises(IntegrityError) as error:
        make_group(db, user, weekly_goal=goal)
    assert isinstance(error.value.orig, CheckViolation)


def test_member_must_be_a_real_user(db, user):
    group = make_group(db, user)

    db.add(GroupMember(group_id=group.id, user_id=2_000_000_000))
    with pytest.raises(IntegrityError) as error:
        db.flush()
    assert isinstance(error.value.orig, ForeignKeyViolation)


def test_group_table_avoids_the_reserved_word():
    assert Group.__tablename__ == "app_group"
