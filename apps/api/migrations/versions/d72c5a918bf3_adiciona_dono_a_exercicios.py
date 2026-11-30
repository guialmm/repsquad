"""Adiciona o dono dos exercícios personalizados.

Revision ID: d72c5a918bf3
Revises: 59671dbba94b
"""

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op

revision: str = "d72c5a918bf3"
down_revision: str | None = "59671dbba94b"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column("exercise", sa.Column("owner_id", sa.Integer(), nullable=True))
    op.create_foreign_key(
        "fk_exercise_owner_id_app_user", "exercise", "app_user", ["owner_id"], ["id"]
    )
    op.create_index(op.f("ix_exercise_owner_id"), "exercise", ["owner_id"])
    op.create_check_constraint(
        "ck_exercise_source_or_owner",
        "exercise",
        "(source_id IS NULL) <> (owner_id IS NULL)",
    )


def downgrade() -> None:
    op.drop_constraint("ck_exercise_source_or_owner", "exercise", type_="check")
    op.drop_index(op.f("ix_exercise_owner_id"), table_name="exercise")
    op.drop_constraint("fk_exercise_owner_id_app_user", "exercise", type_="foreignkey")
    op.drop_column("exercise", "owner_id")
