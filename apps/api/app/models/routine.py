from decimal import Decimal

from sqlalchemy import ForeignKey, ForeignKeyConstraint, Numeric, String, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column

from app.db import Base
from app.models.mixins import TimestampMixin


class RoutineFolder(TimestampMixin, Base):
    __tablename__ = "routine_folder"
    __table_args__ = (UniqueConstraint("id", "owner_id"),)

    id: Mapped[int] = mapped_column(primary_key=True)
    owner_id: Mapped[int] = mapped_column(ForeignKey("app_user.id"), index=True)
    name: Mapped[str] = mapped_column(String(100))
    position: Mapped[int]


class Routine(TimestampMixin, Base):
    __tablename__ = "routine"
    __table_args__ = (
        ForeignKeyConstraint(
            ["folder_id", "owner_id"], ["routine_folder.id", "routine_folder.owner_id"]
        ),
    )

    id: Mapped[int] = mapped_column(primary_key=True)
    owner_id: Mapped[int] = mapped_column(ForeignKey("app_user.id"), index=True)
    folder_id: Mapped[int | None] = mapped_column(index=True)
    name: Mapped[str] = mapped_column(String(100))
    position: Mapped[int]


class RoutineExercise(TimestampMixin, Base):
    __tablename__ = "routine_exercise"

    id: Mapped[int] = mapped_column(primary_key=True)
    routine_id: Mapped[int] = mapped_column(ForeignKey("routine.id"), index=True)
    exercise_id: Mapped[int] = mapped_column(ForeignKey("exercise.id"), index=True)
    position: Mapped[int]
    superset_id: Mapped[int | None]


class RoutineSet(TimestampMixin, Base):
    __tablename__ = "routine_set"

    id: Mapped[int] = mapped_column(primary_key=True)
    routine_exercise_id: Mapped[int] = mapped_column(ForeignKey("routine_exercise.id"), index=True)
    position: Mapped[int]
    set_type: Mapped[str] = mapped_column(String(20), default="normal")
    weight_kg: Mapped[Decimal | None] = mapped_column(Numeric(8, 3))
    reps: Mapped[int | None]
    rpe: Mapped[Decimal | None] = mapped_column(Numeric(3, 1))
