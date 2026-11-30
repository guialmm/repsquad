"""Impede contadores negativos nas tentativas de login."""

from alembic import op

revision = "e4c8152f0bd7"
down_revision = "75e46209dcba"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_check_constraint("ck_login_attempt_failures", "login_attempt", "failures >= 0")


def downgrade() -> None:
    op.drop_constraint("ck_login_attempt_failures", "login_attempt", type_="check")
