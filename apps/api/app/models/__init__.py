"""Todos os models ficam registrados aqui, para o Alembic enxergar as tabelas."""

from app.models.exercise import Exercise, ExerciseAlias, ExerciseMuscle, ExerciseTranslation
from app.models.group import Group, GroupMember
from app.models.login_attempt import LoginAttempt
from app.models.password_reset import PasswordReset
from app.models.routine import Routine, RoutineExercise, RoutineFolder, RoutineSet
from app.models.routine_share import RoutineShare
from app.models.user import User
from app.models.workout import PersonalRecord, Workout, WorkoutExercise, WorkoutSet

__all__ = [
    "Exercise",
    "ExerciseAlias",
    "ExerciseMuscle",
    "ExerciseTranslation",
    "Group",
    "GroupMember",
    "LoginAttempt",
    "PasswordReset",
    "PersonalRecord",
    "Routine",
    "RoutineExercise",
    "RoutineFolder",
    "RoutineSet",
    "RoutineShare",
    "User",
    "Workout",
    "WorkoutExercise",
    "WorkoutSet",
]
