from fastapi import APIRouter

from app.exercises.catalog import EQUIPMENT_LABELS, MUSCLE_LABELS
from app.exercises.schemas import ExerciseFilters, FilterOption

router = APIRouter(prefix="/exercises", tags=["exercícios"])


@router.get("/filters", response_model=ExerciseFilters)
def list_filters() -> ExerciseFilters:
    """Códigos aceitos em `muscle` e `equipment`, com o rótulo em pt-BR e o grupo da tela."""
    return ExerciseFilters(
        muscles=[FilterOption(code=c, label=lb, group=g) for c, (lb, g) in MUSCLE_LABELS.items()],
        equipment=[
            FilterOption(code=c, label=lb, group=g) for c, (lb, g) in EQUIPMENT_LABELS.items()
        ],
    )
