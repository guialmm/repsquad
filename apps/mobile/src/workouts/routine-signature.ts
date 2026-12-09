import type { RoutineInput } from "@/routines/api";

type RoutineExercises = NonNullable<RoutineInput["exercises"]>;

export function routineSignature(exercises: RoutineExercises) {
  const groups = new Map<number, number>();
  return JSON.stringify(exercises.map(({ exercise_id, rest_seconds, superset_id, sets }) => {
    if (superset_id != null && !groups.has(superset_id)) groups.set(superset_id, groups.size + 1);
    return [
      exercise_id,
      rest_seconds ?? null,
      superset_id == null ? null : groups.get(superset_id),
      (sets ?? []).map(({ set_type, weight_kg, reps, rpe }) => [
        set_type,
        weight_kg == null ? null : Number(weight_kg),
        reps ?? null,
        rpe == null ? null : Number(rpe),
      ]),
    ];
  }));
}
