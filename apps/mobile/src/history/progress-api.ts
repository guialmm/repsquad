import type { components } from "@/api/schema";

import { readPages, toSet } from "./api";
import { buildExerciseProgress } from "./formatters";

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
    exercises: [{ exerciseId, exerciseName: result.exercise_name, sets: session.sets.map(toSet) }],
  }));
  return buildExerciseProgress(workouts, exerciseId);
}
