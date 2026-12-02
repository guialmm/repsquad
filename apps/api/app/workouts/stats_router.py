"""GET /stats/weekly-sets: séries por grupo muscular em cada semana (#17).

O cálculo (semana em Brasília, 1 para primário e 0,5 para secundário, sem aquecimento)
está em `app/workouts/stats.py`. Aqui só buscamos as séries da pessoa e trocamos cada
músculo pelo seu grupo ("Dorsais" e "Meio das costas" são do grupo "Costas").
"""

from collections import defaultdict
from datetime import date

from fastapi import APIRouter
from pydantic import BaseModel
from sqlalchemy import select

from app.auth.dependencies import CurrentUser
from app.exercises.catalog import MUSCLE_LABELS
from app.models import ExerciseMuscle, Workout, WorkoutExercise, WorkoutSet
from app.routines.folders import Db
from app.workouts.stats import StatSet, weekly_sets

router = APIRouter(prefix="/stats", tags=["estatísticas"])

OTHER_GROUP = "Outros"
_GROUPS = {muscle.value: group for muscle, (_label, group) in MUSCLE_LABELS.items()}


class GroupSets(BaseModel):
    group: str
    sets: float  # 0,5 é exato em float; a tela só mostra o número


class WeekSets(BaseModel):
    week_start: date  # a segunda-feira da semana, no horário de Brasília
    groups: list[GroupSets]  # do grupo com mais séries para o com menos


def _group(muscle: str) -> str:
    """Grupo do músculo; um código que o catálogo não conhece vai para "Outros"."""
    return _GROUPS.get(muscle, OTHER_GROUP)


def _exercise_groups(db: Db, exercise_ids: set[int]) -> dict[int, tuple[tuple, tuple]]:
    """Para cada exercício: (grupos primários, grupos só secundários). Cada grupo uma vez."""
    primary: dict[int, set[str]] = defaultdict(set)
    secondary: dict[int, set[str]] = defaultdict(set)
    rows = db.execute(
        select(ExerciseMuscle.exercise_id, ExerciseMuscle.muscle, ExerciseMuscle.is_primary).where(
            ExerciseMuscle.exercise_id.in_(exercise_ids), ExerciseMuscle.deleted_at.is_(None)
        )
    )
    for exercise_id, muscle, is_primary in rows:
        (primary if is_primary else secondary)[exercise_id].add(_group(muscle))
    return {
        exercise_id: (
            tuple(sorted(primary[exercise_id])),
            # Grupo que já é primário no exercício não conta de novo como secundário.
            tuple(sorted(secondary[exercise_id] - primary[exercise_id])),
        )
        for exercise_id in exercise_ids
    }


@router.get("/weekly-sets", response_model=list[WeekSets])
def weekly_sets_by_group(db: Db, user: CurrentUser):
    """Séries por grupo muscular em cada semana, de todo o histórico da pessoa."""
    rows = db.execute(
        select(Workout.start_time, WorkoutExercise.exercise_id, WorkoutSet.set_type)
        .join(WorkoutExercise, WorkoutExercise.workout_id == Workout.id)
        .join(WorkoutSet, WorkoutSet.workout_exercise_id == WorkoutExercise.id)
        .where(
            Workout.owner_id == user.id,
            Workout.deleted_at.is_(None),
            WorkoutExercise.deleted_at.is_(None),
            WorkoutSet.deleted_at.is_(None),
        )
    ).all()
    groups = _exercise_groups(db, {exercise_id for _start, exercise_id, _type in rows})

    weeks = weekly_sets(
        StatSet(
            start_time=start,
            primary_muscles=groups[exercise_id][0],
            secondary_muscles=groups[exercise_id][1],
            set_type=set_type,
        )
        for start, exercise_id, set_type in rows
    )
    return [
        WeekSets(
            week_start=week,
            groups=[
                GroupSets(group=group, sets=float(total))
                for group, total in sorted(totals.items(), key=lambda item: (-item[1], item[0]))
            ],
        )
        for week, totals in weeks.items()
    ]
