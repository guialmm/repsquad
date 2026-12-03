import type { components } from "@/api/schema";
import type { Exercise } from "@/exercises/types";

import type { Routine } from "./offline-cache";

type WorkoutInput = components["schemas"]["WorkoutInput"];
type PlannedExercise = Omit<components["schemas"]["WorkoutExerciseInput-Input"], "sets"> & {
  name: string;
  sets: (components["schemas"]["SetInput-Input"] & { completed: boolean })[];
};

export type WorkoutDraft = Pick<WorkoutInput, "client_id" | "name" | "start_time"> & {
  routine_id: number | null;
  exercises: PlannedExercise[];
};

export function buildWorkoutDraft(
  routine: Routine | null,
  library: readonly Exercise[],
  clientId: string,
  startedAt: Date,
): WorkoutDraft {
  const names = new Map(library.map(({ id, name }) => [id, name]));
  return {
    client_id: clientId,
    routine_id: routine?.id ?? null,
    name: routine?.name ?? "Treino livre",
    start_time: startedAt.toISOString(),
    exercises: routine?.exercises.map(({ exercise_id, superset_id, rest_seconds, sets = [] }) => ({
      exercise_id,
      name: names.get(String(exercise_id)) ?? `Exercício #${exercise_id}`,
      load_mode: "total",
      superset_id,
      rest_seconds,
      sets: sets.map((set) => ({ ...set, completed: false })),
    })) ?? [],
  };
}
