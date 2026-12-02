"""cria tabelas de treino

Revision ID: bdf4d750cc30
Revises: e4c8152f0bd7
Create Date: 2026-12-01 21:08:35.919708

"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

# revision identifiers, used by Alembic.
revision: str = "bdf4d750cc30"
down_revision: str | Sequence[str] | None = "e4c8152f0bd7"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    """Upgrade schema."""
    # A FK (routine_id, owner_id) do treino precisa desta chave única na rotina.
    op.create_unique_constraint("routine_id_owner_id_key", "routine", ["id", "owner_id"])
    op.create_table(
        "workout",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("owner_id", sa.Integer(), nullable=False),
        sa.Column("routine_id", sa.Integer(), nullable=True),
        sa.Column("client_id", sa.Uuid(), nullable=False),
        sa.Column("name", sa.String(length=100), nullable=False),
        sa.Column("start_time", sa.DateTime(timezone=True), nullable=False),
        sa.Column("end_time", sa.DateTime(timezone=True), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.Column("deleted_at", sa.DateTime(timezone=True), nullable=True),
        sa.CheckConstraint("end_time >= start_time", name="ck_workout_end_time"),
        sa.ForeignKeyConstraint(
            ["owner_id"],
            ["app_user.id"],
        ),
        sa.ForeignKeyConstraint(
            ["routine_id", "owner_id"],
            ["routine.id", "routine.owner_id"],
        ),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("owner_id", "client_id"),
    )
    op.create_index(op.f("ix_workout_owner_id"), "workout", ["owner_id"], unique=False)
    op.create_index(op.f("ix_workout_routine_id"), "workout", ["routine_id"], unique=False)
    op.create_index(op.f("ix_workout_start_time"), "workout", ["start_time"], unique=False)
    op.create_table(
        "workout_exercise",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("workout_id", sa.Integer(), nullable=False),
        sa.Column("exercise_id", sa.Integer(), nullable=False),
        sa.Column("position", sa.Integer(), nullable=False),
        sa.Column("load_mode", sa.String(length=10), nullable=False),
        sa.Column("superset_id", sa.Integer(), nullable=True),
        sa.Column("rest_seconds", sa.Integer(), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.Column("deleted_at", sa.DateTime(timezone=True), nullable=True),
        sa.CheckConstraint(
            "load_mode IN ('total', 'per_side')", name="ck_workout_exercise_load_mode"
        ),
        sa.CheckConstraint("position >= 0", name="ck_workout_exercise_position"),
        sa.CheckConstraint("rest_seconds >= 0", name="ck_workout_exercise_rest_seconds"),
        sa.ForeignKeyConstraint(
            ["exercise_id"],
            ["exercise.id"],
        ),
        sa.ForeignKeyConstraint(
            ["workout_id"],
            ["workout.id"],
        ),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        op.f("ix_workout_exercise_exercise_id"), "workout_exercise", ["exercise_id"], unique=False
    )
    op.create_index(
        op.f("ix_workout_exercise_workout_id"), "workout_exercise", ["workout_id"], unique=False
    )
    op.create_table(
        "workout_set",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("workout_exercise_id", sa.Integer(), nullable=False),
        sa.Column("position", sa.Integer(), nullable=False),
        sa.Column("set_type", sa.String(length=20), nullable=False),
        sa.Column("weight_kg", sa.Numeric(precision=8, scale=3), nullable=True),
        sa.Column("reps", sa.Integer(), nullable=True),
        sa.Column("rpe", sa.Numeric(precision=3, scale=1), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.Column("deleted_at", sa.DateTime(timezone=True), nullable=True),
        sa.CheckConstraint(
            "set_type IN ('normal', 'warmup', 'failure', 'drop')", name="ck_workout_set_type"
        ),
        sa.CheckConstraint("position >= 0", name="ck_workout_set_position"),
        sa.CheckConstraint("reps >= 0", name="ck_workout_set_reps"),
        sa.CheckConstraint("rpe BETWEEN 1 AND 10", name="ck_workout_set_rpe"),
        sa.CheckConstraint("weight_kg >= 0", name="ck_workout_set_weight_kg"),
        sa.ForeignKeyConstraint(
            ["workout_exercise_id"],
            ["workout_exercise.id"],
        ),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        op.f("ix_workout_set_workout_exercise_id"),
        "workout_set",
        ["workout_exercise_id"],
        unique=False,
    )


def downgrade() -> None:
    """Downgrade schema."""
    op.drop_index(op.f("ix_workout_set_workout_exercise_id"), table_name="workout_set")
    op.drop_table("workout_set")
    op.drop_index(op.f("ix_workout_exercise_workout_id"), table_name="workout_exercise")
    op.drop_index(op.f("ix_workout_exercise_exercise_id"), table_name="workout_exercise")
    op.drop_table("workout_exercise")
    op.drop_index(op.f("ix_workout_start_time"), table_name="workout")
    op.drop_index(op.f("ix_workout_routine_id"), table_name="workout")
    op.drop_index(op.f("ix_workout_owner_id"), table_name="workout")
    op.drop_table("workout")
    op.drop_constraint("routine_id_owner_id_key", "routine", type_="unique")
