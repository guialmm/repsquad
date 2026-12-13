"""Cria a tabela de códigos para compartilhar rotinas."""

import sqlalchemy as sa
from alembic import op

revision = "3b7d9e1a5c42"
down_revision = "411702888d68"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "routine_share",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("routine_id", sa.Integer(), nullable=False),
        sa.Column("code", sa.String(length=12), nullable=False),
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
        sa.ForeignKeyConstraint(["routine_id"], ["routine.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("code"),
    )
    op.create_index(
        "uq_routine_share_active",
        "routine_share",
        ["routine_id"],
        unique=True,
        postgresql_where=sa.text("deleted_at IS NULL"),
    )


def downgrade() -> None:
    op.drop_index("uq_routine_share_active", table_name="routine_share")
    op.drop_table("routine_share")
