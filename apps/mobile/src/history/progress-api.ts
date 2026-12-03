import type { components } from "@/api/schema";

import { readPages, toSet } from "./api";
import { buildExerciseProgress } from "./formatters";
import type { LoadMode } from "./types";

type Schemas = components["schemas"];

export async function loadProgress(path: string, token: string, signal: AbortSignal) {
  const exerciseId = path.slice(path.lastIndexOf("/") + 1);
  const result = await readPages<
    Schemas["ExerciseHistorySession"], Schemas["ExerciseHistoryPage"]
  >(path, token, signal);
  const workouts = result.items.map((session) => ({
    id: String(session.workout_id),
    title: session.name,
    startedAt: session.start_time,
    exercises: [{
      exerciseId,
      exerciseName: result.exercise_name,
      sets: session.sets.map((set, index) => ({ ...toSet(set, index), loadMode: set.load_mode })),
    }],
  }));
  const modes = [...new Set<LoadMode>(workouts.flatMap((workout) =>
    workout.exercises[0].sets.map((set) => set.loadMode ?? "total"),
  ))];
  const total = buildExerciseProgress(workouts, exerciseId, "total");
  const byMode = {
    total,
    per_side: buildExerciseProgress(workouts, exerciseId, "per_side"),
  };
  return { exerciseName: total.exerciseName, history: total.history, modes, byMode };
}
