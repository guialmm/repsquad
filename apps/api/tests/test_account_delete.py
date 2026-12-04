from datetime import UTC, datetime, timedelta

from sqlalchemy import select

from app.models import (
    Exercise,
    ExerciseAlias,
    ExerciseMuscle,
    ExerciseTranslation,
    Group,
    GroupMember,
    PasswordReset,
    PersonalRecord,
    Routine,
    RoutineExercise,
    RoutineFolder,
    RoutineSet,
    User,
    Workout,
    WorkoutExercise,
    WorkoutSet,
)
from app.security import create_access_token
from tests.factories import TEST_PASSWORD, make_exercise, make_group, make_user, make_workout

WHEN = datetime(2026, 12, 1, tzinfo=UTC)


def test_delete_requires_password_and_authentication(auth_client, client, db, user):
    assert client.request("DELETE", "/me", json={"password": TEST_PASSWORD}).status_code == 401
    assert auth_client.request("DELETE", "/me", json={}).status_code == 422
    response = auth_client.request("DELETE", "/me", json={"password": "senha-errada"})
    assert response.status_code == 403
    assert db.get(User, user.id) is not None


def test_delete_rate_limits_wrong_passwords(auth_client):
    for _ in range(5):
        assert (
            auth_client.request("DELETE", "/me", json={"password": "senha-errada"}).status_code
            == 403
        )
    response = auth_client.request("DELETE", "/me", json={"password": TEST_PASSWORD})
    assert response.status_code == 429
    assert int(response.headers["Retry-After"]) > 0
    assert auth_client.get("/me").status_code == 200


def test_delete_removes_profile_and_workouts_from_shared_group(auth_client, client, db, user):
    survivor = make_user(db)
    survivor_headers = {"Authorization": f"Bearer {create_access_token(survivor.id)}"}
    user_id, email = user.id, user.email
    group = make_group(db, user)
    empty_group = make_group(db, user)
    exercise = make_exercise(db)
    db.add(GroupMember(group_id=group.id, user_id=survivor.id))
    db.flush()
    group_id, empty_group_id = group.id, empty_group.id
    rank_url = f"/groups/{group_id}/ranking?exercise_id={exercise.id}"
    workout = auth_client.post(
        "/workouts",
        json={
            "client_id": "14b01978-4279-40f7-b672-62b1cfd3a909",
            "name": "Treino da conta",
            "start_time": WHEN.isoformat(),
            "end_time": (WHEN + timedelta(hours=1)).isoformat(),
            "exercises": [{"exercise_id": exercise.id, "sets": [{"weight_kg": "20", "reps": 5}]}],
        },
    )
    assert workout.status_code == 201
    assert [
        row["user_id"] for row in client.get(rank_url, headers=survivor_headers).json()["entries"]
    ] == [user_id]

    deleted = auth_client.request("DELETE", "/me", json={"password": TEST_PASSWORD})

    assert deleted.status_code == 204
    assert deleted.content == b""
    assert auth_client.get("/me").status_code == 401
    assert (
        client.post("/auth/login", json={"email": email, "password": TEST_PASSWORD}).status_code
        == 401
    )
    assert client.get(rank_url, headers=survivor_headers).json()["entries"] == []
    db.expire_all()
    assert db.get(User, user_id) is None
    assert db.get(Group, group_id).created_by_id == survivor.id
    assert db.get(Group, empty_group_id) is None


def test_delete_removes_owned_rows_even_if_previously_soft_deleted(auth_client, db, user):
    owner_id = user.id
    other = make_user(db)
    shared = make_exercise(db)
    own = make_exercise(
        db,
        source_id=None,
        owner_id=owner_id,
        name_pt="Meu exercício",
        aliases=["Variante"],
        primary_muscles=["chest"],
        deleted_at=WHEN,
    )
    folder = RoutineFolder(owner_id=owner_id, name="Minha pasta", position=0, deleted_at=WHEN)
    db.add(folder)
    db.flush()
    routine = Routine(owner_id=owner_id, folder_id=folder.id, name="Minha rotina", position=0)
    db.add(routine)
    db.flush()
    planned = RoutineExercise(routine_id=routine.id, exercise_id=own.id, position=0)
    workout = make_workout(db, user, WHEN, routine_id=routine.id, deleted_at=WHEN)
    survivor_workout = make_workout(db, other, WHEN)
    performed = WorkoutExercise(workout_id=workout.id, exercise_id=own.id, position=0)
    db.add_all([planned, performed])
    db.flush()
    db.add_all(
        [
            RoutineSet(routine_exercise_id=planned.id, position=0, reps=8),
            WorkoutSet(workout_exercise_id=performed.id, position=0, reps=8),
            PersonalRecord(
                owner_id=owner_id,
                workout_id=workout.id,
                exercise_id=own.id,
                kind="max_weight",
                value_kg=20,
                achieved_at=WHEN,
                deleted_at=WHEN,
            ),
            PasswordReset(user_id=owner_id, code_hash="0" * 64, expires_at=WHEN),
        ]
    )
    db.flush()
    own_id, shared_id, survivor_workout_id = own.id, shared.id, survivor_workout.id

    assert auth_client.request("DELETE", "/me", json={"password": TEST_PASSWORD}).status_code == 204

    db.expire_all()
    assert db.get(PasswordReset, owner_id) is None
    assert db.get(Exercise, own_id) is None
    assert db.get(Exercise, shared_id) is not None
    assert db.get(Workout, survivor_workout_id) is not None
    assert db.scalars(select(Workout.id)).all() == [survivor_workout_id]
    for model in (
        RoutineFolder,
        Routine,
        RoutineExercise,
        RoutineSet,
        WorkoutExercise,
        WorkoutSet,
        PersonalRecord,
    ):
        assert db.scalar(select(model.id)) is None
    for model in (ExerciseAlias, ExerciseMuscle, ExerciseTranslation):
        assert db.scalar(select(model.id).where(model.exercise_id == own_id)) is None
