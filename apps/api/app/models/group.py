"""Modo turma: grupo privado com código de convite, meta semanal coletiva e membros.

A tabela do grupo se chama `app_group` porque `group` é palavra reservada no Postgres
(mesmo motivo do `app_user`, ADR 0005). Decisões do modelo: ADR 0009.
"""

from sqlalchemy import CheckConstraint, ForeignKey, String, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column

from app.db import Base
from app.models.mixins import TimestampMixin


class Group(TimestampMixin, Base):
    __tablename__ = "app_group"
    __table_args__ = (
        CheckConstraint("weekly_goal BETWEEN 1 AND 100", name="ck_app_group_weekly_goal"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(50))
    # Código que a pessoa digita para entrar. Único para sempre: nunca é reaproveitado.
    invite_code: Mapped[str] = mapped_column(String(12), unique=True)
    # Meta coletiva: quantos treinos o grupo todo quer fazer por semana (segunda a domingo).
    weekly_goal: Mapped[int]
    created_by_id: Mapped[int] = mapped_column(ForeignKey("app_user.id"), index=True)


class GroupMember(TimestampMixin, Base):
    """Quem está no grupo. Sair = preencher `deleted_at`; voltar = limpar `deleted_at`.

    Uma linha só por pessoa e grupo: entrar duas vezes nunca duplica.
    """

    __tablename__ = "group_member"
    __table_args__ = (UniqueConstraint("group_id", "user_id"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    group_id: Mapped[int] = mapped_column(ForeignKey("app_group.id"), index=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("app_user.id"), index=True)
