"""Recordes pessoais: 1RM estimado, maior carga e melhor carga por número de repetições.

Funções puras, sem banco. O endpoint de finalizar treino (#14) busca as marcas anteriores,
chama `best_by_exercise` com as séries do treino e `broken_records` para saber o que é recorde.
"""

from collections.abc import Iterable, Mapping
from dataclasses import dataclass, field
from decimal import ROUND_HALF_UP, Decimal
from enum import StrEnum

# O banco guarda carga com 3 casas (gramas): Numeric(8, 3).
GRAMS = Decimal("0.001")


class RecordKind(StrEnum):
    MAX_WEIGHT = "max_weight"
    ESTIMATED_1RM = "estimated_1rm"
    WEIGHT_FOR_REPS = "weight_for_reps"


@dataclass(frozen=True)
class SetLog:
    """Uma série feita no treino, só com o que importa para os recordes."""

    exercise_id: int
    weight_kg: Decimal | None
    reps: int | None
    set_type: str = "normal"  # normal, warmup, failure ou drop
    completed: bool = True


@dataclass
class ExerciseBests:
    """As melhores marcas de um exercício. `weight_by_reps`: reps → maior carga com elas."""

    max_weight_kg: Decimal
    estimated_1rm_kg: Decimal
    weight_by_reps: dict[int, Decimal] = field(default_factory=dict)


@dataclass(frozen=True)
class BrokenRecord:
    """Um recorde batido. `reps` só vem no WEIGHT_FOR_REPS; `previous_kg` é None na 1ª vez."""

    exercise_id: int
    kind: RecordKind
    reps: int | None
    value_kg: Decimal
    previous_kg: Decimal | None


def estimated_1rm(weight_kg: Decimal, reps: int) -> Decimal:
    """1RM estimado pela fórmula de Epley: carga × (1 + reps/30), arredondado para gramas.

    Com 1 repetição, o 1RM é a própria carga (a fórmula daria 3% a mais).
    """
    if reps < 1 or weight_kg < 0:
        raise ValueError("O 1RM precisa de pelo menos 1 repetição e carga não negativa.")
    if reps == 1:
        return weight_kg.quantize(GRAMS, rounding=ROUND_HALF_UP)
    return (weight_kg * (30 + reps) / 30).quantize(GRAMS, rounding=ROUND_HALF_UP)


def counts_for_records(logged: SetLog) -> bool:
    """Série que vale recorde: feita (marcada), não é aquecimento e tem carga e reps."""
    return (
        logged.completed
        and logged.set_type != "warmup"
        and logged.weight_kg is not None
        and logged.weight_kg > 0
        and logged.reps is not None
        and logged.reps > 0
    )


def best_by_exercise(sets: Iterable[SetLog]) -> dict[int, ExerciseBests]:
    """As melhores marcas de cada exercício, olhando só as séries que contam."""
    bests: dict[int, ExerciseBests] = {}
    for logged in sets:
        weight, reps = logged.weight_kg, logged.reps
        if weight is None or reps is None or not counts_for_records(logged):
            continue
        one_rm = estimated_1rm(weight, reps)

        current = bests.get(logged.exercise_id)
        if current is None:
            bests[logged.exercise_id] = ExerciseBests(weight, one_rm, {reps: weight})
            continue
        current.max_weight_kg = max(current.max_weight_kg, weight)
        current.estimated_1rm_kg = max(current.estimated_1rm_kg, one_rm)
        current.weight_by_reps[reps] = max(current.weight_by_reps.get(reps, weight), weight)
    return bests


def broken_records(
    previous: Mapping[int, ExerciseBests],
    current: Mapping[int, ExerciseBests],
) -> list[BrokenRecord]:
    """Compara as marcas de hoje com as anteriores. Só é recorde o que SUPERA a marca anterior
    (empatar não conta). Na primeira vez que faz o exercício, toda marca é recorde.

    Ordem: por exercício; dentro dele, maior carga, 1RM e depois carga por reps (menos reps antes).
    """
    records: list[BrokenRecord] = []
    for exercise_id in sorted(current):
        today = current[exercise_id]
        before = previous.get(exercise_id)
        # (tipo, reps, marca de hoje, marca anterior)
        marks: list[tuple[RecordKind, int | None, Decimal, Decimal | None]] = [
            (
                RecordKind.MAX_WEIGHT,
                None,
                today.max_weight_kg,
                before.max_weight_kg if before else None,
            ),
            (
                RecordKind.ESTIMATED_1RM,
                None,
                today.estimated_1rm_kg,
                before.estimated_1rm_kg if before else None,
            ),
        ]
        for reps in sorted(today.weight_by_reps):
            old = before.weight_by_reps.get(reps) if before else None
            marks.append((RecordKind.WEIGHT_FOR_REPS, reps, today.weight_by_reps[reps], old))

        records.extend(
            BrokenRecord(exercise_id, kind, reps, value, old)
            for kind, reps, value, old in marks
            if old is None or value > old
        )
    return records


def _keep_best(running: dict[int, ExerciseBests], today: Mapping[int, ExerciseBests]) -> None:
    """Junta as marcas de hoje às acumuladas, ficando com a maior de cada uma."""
    for exercise_id, bests in today.items():
        current = running.get(exercise_id)
        if current is None:
            running[exercise_id] = ExerciseBests(
                bests.max_weight_kg, bests.estimated_1rm_kg, dict(bests.weight_by_reps)
            )
            continue
        current.max_weight_kg = max(current.max_weight_kg, bests.max_weight_kg)
        current.estimated_1rm_kg = max(current.estimated_1rm_kg, bests.estimated_1rm_kg)
        for reps, weight in bests.weight_by_reps.items():
            current.weight_by_reps[reps] = max(current.weight_by_reps.get(reps, weight), weight)


def replay_records(
    workouts: Iterable[tuple[int, Iterable[SetLog]]],
) -> list[tuple[int, BrokenRecord]]:
    """Refaz os recordes de um histórico (#67): cada treino contra todos os de antes dele.

    `workouts` vem em ordem cronológica, como (id do treino, séries). Serve para quando um
    treino é editado ou apagado e os recordes dos treinos seguintes podem mudar.
    """
    running: dict[int, ExerciseBests] = {}
    replayed: list[tuple[int, BrokenRecord]] = []
    for workout_id, sets in workouts:
        today = best_by_exercise(sets)
        replayed.extend((workout_id, record) for record in broken_records(running, today))
        _keep_best(running, today)
    return replayed
