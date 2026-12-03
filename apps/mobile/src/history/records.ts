import type { components } from "@/api/schema";

import type { WorkoutSetItem } from "./types";

type RecordOut = components["schemas"]["RecordOut"];
type RecordSet = Pick<WorkoutSetItem, "weightKg" | "reps" | "setType">;

/** Diferença aceita entre o 1RM calculado aqui e o da API, que arredonda para gramas. */
const ONE_RM_TOLERANCE_KG = 0.000501;

/**
 * A série bateu algum dos recordes que a API devolveu para o treino?
 *
 * Segue as regras da API (`app/workouts/records.py`): aquecimento e séries sem carga ou
 * reps não contam; o 1RM estimado é pela fórmula de Epley.
 */
export function isRecordSet(set: RecordSet, exerciseId: number, records: readonly RecordOut[]): boolean {
  const { weightKg, reps } = set;
  if (weightKg == null || weightKg <= 0 || reps == null || reps <= 0 || set.setType === "warmup") {
    return false;
  }
  return records.some((record) => {
    if (record.exercise_id !== exerciseId) return false;
    const recordKg = Number(record.value_kg);
    if (record.kind === "estimated_1rm") {
      const estimate = reps === 1 ? weightKg : weightKg * (1 + reps / 30);
      return Math.abs(estimate - recordKg) <= ONE_RM_TOLERANCE_KG;
    }
    return weightKg === recordKg && (record.kind === "max_weight" || reps === record.reps);
  });
}
