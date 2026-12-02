"""Treino feito: mesma forma da rotina (exercício → séries), com horário e dono.

Só as séries marcadas como feitas chegam aqui. `weight_kg` é o que a pessoa digitou:
com `load_mode = 'per_side'` (halteres), é a carga de um lado só.
"""

from datetime import datetime
from decimal import Decimal
from uuid import UUID

from sqlalchemy import (
    CheckConstraint,
    DateTime,
    ForeignKey,
    ForeignKeyConstraint,
    Numeric,
    String,
    UniqueConstraint,
)
from sqlalchemy.orm import Mapped, mapped_column

from app.db import Base
from app.models.mixins import TimestampMixin


class Workout(TimestampMixin, Base):
    __tablename__ = "workout"
    __table_args__ = (
        # O app gera o client_id: reenviar o mesmo treino pela fila não duplica.
        UniqueConstraint("owner_id", "client_id"),
        CheckConstraint("end_time >= start_time", name="ck_workout_end_time"),
        # A rotina de origem precisa ser do mesmo dono do treino.
        ForeignKeyConstraint(["routine_id", "owner_id"], ["routine.id", "routine.owner_id"]),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    owner_id: Mapped[int] = mapped_column(ForeignKey("app_user.id"), index=True)
    routine_id: Mapped[int | None] = mapped_column(index=True)
    client_id: Mapped[UUID]
    name: Mapped[str] = mapped_column(String(100))
    start_time: Mapped[datetime] = mapped_column(DateTime(timezone=True), index=True)
    end_time: Mapped[datetime] = mapped_column(DateTime(timezone=True))


class WorkoutExercise(TimestampMixin, Base):
    __tablename__ = "workout_exercise"
    __table_args__ = (
        CheckConstraint("load_mode IN ('total', 'per_side')", name="ck_workout_exercise_load_mode"),
        CheckConstraint("position >= 0", name="ck_workout_exercise_position"),
        CheckConstraint("rest_seconds >= 0", name="ck_workout_exercise_rest_seconds"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    workout_id: Mapped[int] = mapped_column(ForeignKey("workout.id"), index=True)
    exercise_id: Mapped[int] = mapped_column(ForeignKey("exercise.id"), index=True)
    position: Mapped[int]
    load_mode: Mapped[str] = mapped_column(String(10), default="total")
    superset_id: Mapped[int | None]
    rest_seconds: Mapped[int | None]


class WorkoutSet(TimestampMixin, Base):
    __tablename__ = "workout_set"
    __table_args__ = (
        CheckConstraint(
            "set_type IN ('normal', 'warmup', 'failure', 'drop')", name="ck_workout_set_type"
        ),
        CheckConstraint("reps >= 0", name="ck_workout_set_reps"),
        CheckConstraint("weight_kg >= 0", name="ck_workout_set_weight_kg"),
        CheckConstraint("rpe BETWEEN 1 AND 10", name="ck_workout_set_rpe"),
        CheckConstraint("position >= 0", name="ck_workout_set_position"),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    workout_exercise_id: Mapped[int] = mapped_column(ForeignKey("workout_exercise.id"), index=True)
    position: Mapped[int]
    set_type: Mapped[str] = mapped_column(String(20), default="normal")
    weight_kg: Mapped[Decimal | None] = mapped_column(Numeric(8, 3))
    reps: Mapped[int | None]
    rpe: Mapped[Decimal | None] = mapped_column(Numeric(3, 1))
