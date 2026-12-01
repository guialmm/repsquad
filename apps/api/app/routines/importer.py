"""Importar ficha por texto: liga o parser (`sheet_parser`) aos exercícios do banco."""

from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from app.exercises.search import display_name, visible_exercises
from app.models import Exercise
from app.routines.schemas import (
    ImportedExercise,
    ImportedRoutine,
    ImportOut,
    SetInput,
    UnrecognizedItem,
)
from app.routines.sheet_parser import SetTarget, build_name_index, parse_sheet

ROUTINE_NAME_LIMIT = 100  # mesmo limite da coluna routine.name


def read_sheet(db: Session, owner_id: int, text: str) -> ImportOut:
    """Lê a ficha casando os nomes com os exercícios que a pessoa enxerga. Não grava nada."""
    exercises = db.scalars(
        select(Exercise)
        .where(visible_exercises(owner_id), Exercise.deleted_at.is_(None))
        .options(selectinload(Exercise.translations), selectinload(Exercise.aliases))
    ).all()
    # Personalizados primeiro: se o nome deles bater com o de um público, o da pessoa vence.
    exercises = sorted(exercises, key=lambda e: (e.owner_id is None, e.id))
    names = {
        e.id: [
            display_name(e),
            *(a.alias for a in e.aliases if a.deleted_at is None),
            e.name,  # nome original (em inglês nos da base aberta)
        ]
        for e in exercises
    }
    labels = {e.id: display_name(e) for e in exercises}

    result = parse_sheet(text, build_name_index(names))
    return ImportOut(
        folder=None,
        routines=[
            ImportedRoutine(
                id=None,
                name=routine.name[:ROUTINE_NAME_LIMIT].strip(),
                exercises=[
                    ImportedExercise(
                        exercise_id=item.exercise,
                        name=labels[item.exercise],
                        text=item.text,
                        sets=[_to_set(target) for target in item.sets],
                    )
                    for item in routine.exercises
                ],
            )
            for routine in result.routines
        ],
        unrecognized=[
            UnrecognizedItem(text=item.text, routine_index=item.routine_index)
            for item in result.unrecognized
        ],
    )


def _to_set(target: SetTarget) -> SetInput:
    """O banco guarda um número de reps por série: na faixa "8-10", fica o maior (10)."""
    if target.to_failure:
        return SetInput(set_type="failure")
    return SetInput(reps=target.reps_max)
