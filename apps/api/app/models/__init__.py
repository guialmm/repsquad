"""Todos os models ficam registrados aqui, para o Alembic enxergar as tabelas."""

from app.models.exercise import Exercise, ExerciseAlias, ExerciseMuscle, ExerciseTranslation
from app.models.login_attempt import LoginAttempt
from app.models.routine import Routine, RoutineExercise, RoutineFolder, RoutineSet
from app.models.user import User

__all__ = [
    "Exercise",
    "ExerciseAlias",
    "ExerciseMuscle",
    "ExerciseTranslation",
    "LoginAttempt",
    "Routine",
    "RoutineExercise",
    "RoutineFolder",
    "RoutineSet",
    "User",
]
