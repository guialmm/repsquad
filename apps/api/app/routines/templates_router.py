"""Endpoints das rotinas prontas (#68): listar os modelos e copiar um para a conta."""

from typing import Annotated

from fastapi import APIRouter, HTTPException, Path, status
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.orm import selectinload

from app.auth.dependencies import CurrentUser
from app.db import Db
from app.exercises.search import display_name
from app.models import Exercise, Routine, RoutineFolder
from app.routines.folders import FolderOut, lock_owner
from app.routines.ordering import ordered_folders
from app.routines.router import _add_children
from app.routines.schemas import ExerciseInput, RoutineSummary, SetInput
from app.routines.templates import RoutineTemplate, all_templates

router = APIRouter(prefix="/routine-templates", tags=["rotinas prontas"])

TEMPLATE_NOT_FOUND = "Rotina pronta não encontrada."
LIBRARY_MISSING = "A biblioteca de exercícios ainda não foi carregada no servidor."

TemplateId = Annotated[str, Path(pattern=r"^[a-z0-9]+(?:-[a-z0-9]+)*$", max_length=100)]


class TemplateExerciseOut(BaseModel):
    source_id: str
    exercise_id: int | None  # nulo se a biblioteca ainda não foi carregada
    name: str
    sets: int
    reps: int
    rest_seconds: int | None


class TemplateRoutineOut(BaseModel):
    name: str
    exercises: list[TemplateExerciseOut]


class TemplateOut(BaseModel):
    id: str
    name: str
    description: str
    routines: list[TemplateRoutineOut]


class UsedTemplateOut(BaseModel):
    folder: FolderOut
    routines: list[RoutineSummary]


def _library(db: Db, templates: tuple[RoutineTemplate, ...]) -> dict[str, Exercise]:
    """Os exercícios públicos que os modelos usam, por source_id."""
    source_ids = {e.source_id for t in templates for r in t.routines for e in r.exercises}
    exercises = db.scalars(
        select(Exercise)
        .where(Exercise.source_id.in_(source_ids), Exercise.deleted_at.is_(None))
        .options(selectinload(Exercise.translations))
    )
    return {exercise.source_id: exercise for exercise in exercises if exercise.source_id}


def _to_out(template: RoutineTemplate, library: dict[str, Exercise]) -> TemplateOut:
    return TemplateOut(
        id=template.id,
        name=template.name,
        description=template.description,
        routines=[
            TemplateRoutineOut(
                name=routine.name,
                exercises=[
                    TemplateExerciseOut(
                        source_id=item.source_id,
                        exercise_id=library[item.source_id].id
                        if item.source_id in library
                        else None,
                        name=display_name(library[item.source_id])
                        if item.source_id in library
                        else item.source_id,
                        sets=item.sets,
                        reps=item.reps,
                        rest_seconds=item.rest_seconds,
                    )
                    for item in routine.exercises
                ],
            )
            for routine in template.routines
        ],
    )


@router.get("", response_model=list[TemplateOut])
def list_templates(db: Db, user: CurrentUser):
    templates = all_templates()
    library = _library(db, templates)
    return [_to_out(template, library) for template in templates]


@router.post(
    "/{template_id}/use",
    status_code=201,
    response_model=UsedTemplateOut,
    responses={
        404: {"description": TEMPLATE_NOT_FOUND},
        503: {"description": LIBRARY_MISSING},
    },
)
def use_template(template_id: TemplateId, db: Db, user: CurrentUser):
    """Copia o modelo para a conta: uma pasta nova com as rotinas, na ordem do modelo."""
    template = next((t for t in all_templates() if t.id == template_id), None)
    if template is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, TEMPLATE_NOT_FOUND)
    library = _library(db, (template,))
    needed = {e.source_id for r in template.routines for e in r.exercises}
    if needed - library.keys():
        # Sem o seed rodado não dá para montar as rotinas: melhor não criar nada pela metade.
        raise HTTPException(status.HTTP_503_SERVICE_UNAVAILABLE, LIBRARY_MISSING)

    lock_owner(db, user.id)
    folder = RoutineFolder(
        owner_id=user.id, name=template.name, position=len(ordered_folders(db, user.id))
    )
    db.add(folder)
    db.flush()
    routines: list[Routine] = []
    for position, item in enumerate(template.routines):
        routine = Routine(owner_id=user.id, name=item.name, folder_id=folder.id, position=position)
        db.add(routine)
        db.flush()
        _add_children(
            db,
            routine.id,
            [
                ExerciseInput(
                    exercise_id=library[e.source_id].id,
                    rest_seconds=e.rest_seconds,
                    sets=[SetInput(reps=e.reps) for _ in range(e.sets)],
                )
                for e in item.exercises
            ],
        )
        routines.append(routine)
    db.flush()
    result = UsedTemplateOut(
        folder=FolderOut.model_validate(folder),
        routines=[RoutineSummary.model_validate(r) for r in routines],
    )
    db.commit()
    return result
