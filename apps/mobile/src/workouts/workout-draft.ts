import type { components } from "@/api/schema";
import type { Exercise } from "@/exercises/types";
import type { RoutineInput } from "@/routines/api";

import type { ExerciseName, Routine } from "./offline-cache";
import { routineSignature } from "./routine-signature";

type WorkoutInput = components["schemas"]["WorkoutInput"];
type PlannedExercise = Omit<components["schemas"]["WorkoutExerciseInput-Input"], "sets"> & {
  name: string;
  local_key?: number;
  sets: (components["schemas"]["SetInput-Input"] & { completed: boolean })[];
};

export type WorkoutDraft = Pick<WorkoutInput, "client_id" | "name" | "start_time"> & {
  routine_id: number | null;
  routine_signature?: string;
  finalized_at?: string;
  exercises: PlannedExercise[];
};

export function buildWorkoutDraft(
  routine: Routine | null,
  library: readonly ExerciseName[],
  clientId: string,
  startedAt: Date,
): WorkoutDraft {
  const names = new Map(library.map(({ id, name }) => [id, name]));
  return {
    client_id: clientId,
    routine_id: routine?.id ?? null,
    ...(routine ? { routine_signature: routineSignature(routine.exercises) } : {}),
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

export function orderedExercises(draft: WorkoutDraft) {
  return draft.exercises.map((exercise, index) => ({
    exercise: { ...exercise, local_key: exercise.local_key ?? index },
    superset: exercise.superset_id ?? null,
  }));
}

export function pickWorkoutExercise(draft: WorkoutDraft, picked: Exercise, position: "add" | number): WorkoutDraft {
  const exercises = orderedExercises(draft).map(({ exercise }) => exercise);
  const original = position === "add" ? undefined : exercises[position];
  const exerciseId = Number(picked.id);
  if (original?.exercise_id === exerciseId) return draft;

  const key = exercises.reduce((last, exercise) => Math.max(last, exercise.local_key), -1) + 1;
  const pending = original?.sets.filter((set) => !set.completed) ?? [];
  const replacement: PlannedExercise = {
    local_key: key,
    exercise_id: exerciseId,
    name: picked.name,
    load_mode: "total",
    rest_seconds: original?.rest_seconds,
    superset_id: original?.superset_id,
    sets: pending.length
      ? pending.map((set) => ({ ...set, weight_kg: null, rpe: null }))
      : [{ set_type: "normal", completed: false }],
  };
  if (position === "add" || !original) return { ...draft, exercises: [...exercises, replacement] };

  const done = original.sets.filter((set) => set.completed);
  const keep = done.length ? [{ ...original, local_key: key + 1, sets: done }] : [];
  return {
    ...draft,
    exercises: [...exercises.slice(0, position), ...keep, replacement, ...exercises.slice(position + 1)],
  };
}

export function routineExercisesFromDraft(draft: WorkoutDraft): NonNullable<RoutineInput["exercises"]> {
  return draft.exercises.map(({ exercise_id, rest_seconds, superset_id, sets }) => ({
    exercise_id,
    rest_seconds,
    superset_id,
    sets: sets.map(({ set_type, reps, weight_kg, rpe }) => ({ set_type, reps, weight_kg, rpe })),
  }));
}

export function workoutToSend(draft: WorkoutDraft, endTime: string): WorkoutInput {
  const exercises = draft.exercises.flatMap((entry) => {
    const sets = entry.sets.filter((set) => set.completed)
      .map(({ set_type, reps, weight_kg, rpe }) => ({ set_type, reps, weight_kg, rpe }));
    if (sets.length === 0) return [];
    return [{
      exercise_id: entry.exercise_id,
      load_mode: entry.load_mode,
      rest_seconds: entry.rest_seconds,
      superset_id: entry.superset_id,
      sets,
    }];
  });
  const counts = new Map<number, number>();
  for (const { superset_id } of exercises) {
    if (superset_id != null) counts.set(superset_id, (counts.get(superset_id) ?? 0) + 1);
  }
  return {
    client_id: draft.client_id, name: draft.name, start_time: draft.start_time,
    routine_id: draft.routine_id, end_time: endTime,
    exercises: exercises.map((entry) => ({
      ...entry,
      superset_id: entry.superset_id != null && (counts.get(entry.superset_id) ?? 0) > 1
        ? entry.superset_id : null,
    })),
  };
}

export function summarizeWorkout(draft: WorkoutDraft, endTime: number) {
  let sets = 0;
  let volume = 0;
  for (const exercise of draft.exercises) {
    const multiplier = exercise.load_mode === "per_side" ? 2 : 1;
    for (const set of exercise.sets) {
      if (!set.completed) continue;
      sets += 1;
      volume += Number(set.weight_kg ?? 0) * (set.reps ?? 0) * multiplier;
    }
  }
  return { sets, volume, elapsed: Math.max(0, Math.floor((endTime - Date.parse(draft.start_time)) / 1000)) };
}
