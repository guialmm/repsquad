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
    Index,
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
        # Alvo da FK composta do recorde pessoal: o recorde é do mesmo dono do treino.
        UniqueConstraint("id", "owner_id", name="uq_workout_id_owner_id"),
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


class PersonalRecord(TimestampMixin, Base):
    """Recorde pessoal batido num treino (#14). Uma linha por recorde batido.

    A marca atual de cada (pessoa, exercício, tipo, reps) é a maior linha não apagada; as
    antigas ficam como histórico. `previous_kg` é a marca que foi superada (nula na 1ª vez).
    Os valores usam 16 dígitos: o 1RM estimado com a maior carga (99.999,999 kg) e o maior
    número de reps que a série aceita (2.147.483.647) dá ~7,2 trilhões de kg e ainda cabe.
    """

    __tablename__ = "personal_record"
    __table_args__ = (
        CheckConstraint(
            "kind IN ('max_weight', 'estimated_1rm', 'weight_for_reps')",
            name="ck_personal_record_kind",
        ),
        # Só o recorde de carga por número de repetições tem reps.
        CheckConstraint(
            "(kind = 'weight_for_reps') = (reps IS NOT NULL)", name="ck_personal_record_reps"
        ),
        CheckConstraint("reps > 0", name="ck_personal_record_reps_positive"),
        CheckConstraint("value_kg > 0", name="ck_personal_record_value_kg"),
        # Só é recorde o que supera a marca anterior (empatar não conta).
        CheckConstraint(
            "previous_kg IS NULL OR value_kg > previous_kg", name="ck_personal_record_beats"
        ),
        Index("ix_personal_record_lookup", "owner_id", "exercise_id", "kind", "reps"),
        # O treino do recorde precisa ser do mesmo dono do recorde.
        ForeignKeyConstraint(
            ["workout_id", "owner_id"],
            ["workout.id", "workout.owner_id"],
            name="fk_personal_record_workout_owner",
        ),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    owner_id: Mapped[int] = mapped_column(ForeignKey("app_user.id"))
    workout_id: Mapped[int] = mapped_column(index=True)
    exercise_id: Mapped[int] = mapped_column(ForeignKey("exercise.id"))
    kind: Mapped[str] = mapped_column(String(20))
    reps: Mapped[int | None]
    value_kg: Mapped[Decimal] = mapped_column(Numeric(16, 3))
    previous_kg: Mapped[Decimal | None] = mapped_column(Numeric(16, 3))
    achieved_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
