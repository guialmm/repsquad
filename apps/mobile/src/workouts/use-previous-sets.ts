import { useEffect, useState } from "react";

import { requestJson } from "@/api/client";
import type { components } from "@/api/schema";

import { withOfflineCache } from "./offline-cache";
import { useOutbox } from "./outbox-context";
import { getLocalStorage } from "./storage";
import type { WorkoutDraft } from "./workout-draft";

export type PreviousSet = components["schemas"]["PreviousSet"];

type PreviousOccurrence = components["schemas"]["PreviousExerciseOccurrence"];

function validOccurrences(value: unknown): value is PreviousOccurrence[] {
  return Array.isArray(value) && value.every((entry) =>
    Array.isArray(entry?.sets) && entry.sets.every((set: PreviousSet | null) =>
      set && (set.weight_kg === null || typeof set.weight_kg === "string")
        && (set.reps === null || typeof set.reps === "number")));
}

function previousKey(exercise: WorkoutDraft["exercises"][number]) {
  return `${exercise.exercise_id}/${exercise.load_mode}`;
}

export function usePreviousSets(draft: WorkoutDraft, ownerId: number, token: string) {
  const { revision } = useOutbox();
  const key = [...new Set(draft.exercises.map(previousKey))].sort().join(",");
  const [result, setResult] = useState<{
    key: string;
    token: string;
    sets: ReadonlyMap<string, PreviousOccurrence[]>;
  }>();

  useEffect(() => {
    if (!key) return;
    const controller = new AbortController();
    void Promise.all(key.split(",").map(async (exerciseKey) => {
      const [id, mode] = exerciseKey.split("/");
      try {
        const cached = await withOfflineCache(
          getLocalStorage(), `previous-occurrences:${ownerId}:${exerciseKey}`,
          () => requestJson<PreviousOccurrence[]>(`/workouts/previous-sets/${id}?load_mode=${mode}`, token, controller.signal),
          validOccurrences, undefined, controller.signal,
        );
        return [exerciseKey, cached.data] as const;
      } catch {
        return [exerciseKey, [] as PreviousOccurrence[]] as const;
      }
    })).then((entries) => {
      if (!controller.signal.aborted) {
        setResult({ key, token, sets: new Map(entries) });
      }
    });
    return () => controller.abort();
  }, [key, ownerId, token, revision]);
  if (result?.key !== key || result.token !== token) return undefined;
  const positions = new Map<string, number>();
  return draft.exercises.map((exercise) => {
    const entryKey = previousKey(exercise);
    const occurrence = positions.get(entryKey) ?? 0;
    positions.set(entryKey, occurrence + 1);
    return result.sets.get(entryKey)?.[occurrence]?.sets;
  });
}
