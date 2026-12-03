"""Adiciona as preferências do usuário: unidade de carga e descanso padrão (#66)."""

import sqlalchemy as sa
from alembic import op

revision = "411702888d68"
down_revision = "79ec51a40b28"
branch_labels = None
depends_on = None


def upgrade() -> None:
    # server_default preenche as contas que já existem: todas começam em kg e 90 s.
    op.add_column(
        "app_user",
        sa.Column("weight_unit", sa.String(2), server_default=sa.text("'kg'"), nullable=False),
    )
    op.add_column(
        "app_user",
        sa.Column(
            "default_rest_seconds", sa.Integer(), server_default=sa.text("90"), nullable=False
        ),
    )
    op.create_check_constraint("ck_app_user_weight_unit", "app_user", "weight_unit IN ('kg', 'lb')")
    op.create_check_constraint(
        "ck_app_user_default_rest_seconds", "app_user", "default_rest_seconds BETWEEN 0 AND 3600"
    )


def downgrade() -> None:
    op.drop_constraint("ck_app_user_default_rest_seconds", "app_user", type_="check")
    op.drop_constraint("ck_app_user_weight_unit", "app_user", type_="check")
    op.drop_column("app_user", "default_rest_seconds")
    op.drop_column("app_user", "weight_unit")
