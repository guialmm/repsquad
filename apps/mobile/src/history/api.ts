import { useFocusEffect } from "expo-router";
import { useCallback, useRef, useState } from "react";

import { ApiRequestError, requestJson } from "@/api/client";
import type { components } from "@/api/schema";
import { useAuth } from "@/auth/auth-context";

import { workoutDuration } from "./formatters";
import type { WorkoutRecord, WorkoutSetItem } from "./types";

type Schemas = components["schemas"];
type SetData = Schemas["SetInput-Output"];
type Loader<T> = (path: string, token: string, signal: AbortSignal) => Promise<T>;

export async function readPages<T, P extends { items: T[]; has_more: boolean }>(
  path: string, token: string, signal: AbortSignal,
) {
  const first = await requestJson<P>(path + "?limit=100", token, signal);
  const items = [...first.items];
  let next = first;
  for (let page = 2; next.has_more; page++) {
    next = await requestJson<P>(path + "?limit=100&page=" + page, token, signal);
    items.push(...next.items);
  }
  return { ...first, items };
}

type WorkoutList = {
  token: string;
  items?: Schemas["WorkoutSummary"][];
  hasMore: boolean;
  loading: boolean;
  error: boolean;
};
type Pagination = { token: string; controller: AbortController; page: number; busy: boolean };

function olderWorkouts(items: Schemas["WorkoutSummary"][], firstPage: Schemas["WorkoutSummary"][]) {
  const boundary = firstPage.at(-1);
  if (!boundary) return [];
  const time = Date.parse(boundary.start_time);
  return items.filter((item) => {
    const startedAt = Date.parse(item.start_time);
    return startedAt < time || (startedAt === time && item.id < boundary.id);
  });
}

export function useWorkoutHistoryPages() {
  const { token, isLoading } = useAuth();
  const [state, setState] = useState<WorkoutList>();
  const pagination = useRef<Pagination | null>(null);

  const load = useCallback(async (refresh: boolean) => {
    const request = pagination.current;
    if (!request || request.busy || request.controller.signal.aborted) return;

    request.busy = true;
    const { signal } = request.controller;
    setState((current) => current && { ...current, loading: true, error: refresh && current.error });
    try {
      const page = await requestJson<Schemas["WorkoutPage"]>(
        "/workouts?limit=20&page=" + (refresh ? 1 : request.page), request.token, signal,
      );
      if (signal.aborted) return;
      const keepOlder = refresh && request.page > 2 && page.has_more;
      request.page = refresh ? (keepOlder ? request.page : 2) : request.page + 1;
      setState((current) => {
        const items = current?.items ?? [];
        const known = new Set(items.map((item) => item.id));
        const updated = refresh
          ? [...page.items, ...(keepOlder ? olderWorkouts(items, page.items) : [])]
          : [...items, ...page.items.filter((item) => !known.has(item.id))];
        return {
          token: request.token,
          items: updated,
          hasMore: keepOlder ? current?.hasMore ?? page.has_more : page.has_more,
          loading: false,
          error: keepOlder && Boolean(current?.error),
        };
      });
    } catch {
      if (!signal.aborted) {
        setState((current) => current && { ...current, loading: false, error: !refresh || current.error });
      }
    } finally {
      request.busy = false;
    }
  }, []);

  useFocusEffect(useCallback(() => {
    if (!token) {
      pagination.current = null;
      setState(undefined);
      return;
    }
    const controller = new AbortController();
    const previous = pagination.current;
    const page = previous?.token === token ? previous.page : 1;
    pagination.current = { token, controller, page, busy: false };
    if (page === 1) setState({ token, hasMore: false, loading: true, error: false });
    void load(page > 1);
    return () => controller.abort();
  }, [token, load]));

  const loadMore = useCallback(() => load(false), [load]);

  const current = state?.token === token ? state : undefined;
  return { ...current, loadMore, signedOut: !isLoading && !token };
}

export function toSet(set: SetData, index: number): WorkoutSetItem {
  return {
    id: String(index),
    setNumber: index + 1,
    weightKg: set.weight_kg == null ? null : Number(set.weight_kg),
    reps: set.reps ?? null,
    setType: set.set_type,
  };
}

export const loadWorkout: Loader<WorkoutRecord> = async (path, token, signal) => {
  const workout = await requestJson<Schemas["WorkoutHistoryDetail"]>(path, token, signal);
  return {
    id: String(workout.id),
    title: workout.name,
    startedAt: workout.start_time,
    durationSeconds: workoutDuration(workout.start_time, workout.end_time),
    exercises: workout.exercises.map((exercise) => ({
      exerciseId: String(exercise.exercise_id),
      exerciseName: workout.exercise_names[exercise.exercise_id] ?? "Exercício",
      sets: exercise.sets.map((series, index) => {
        const set = toSet(series, index);
        const { weightKg, reps } = set;
        const isPr = weightKg != null && weightKg > 0 && reps != null && reps > 0 &&
          set.setType !== "warmup" && workout.records.some((record) => {
            if (record.exercise_id !== exercise.exercise_id) return false;
            const recordKg = Number(record.value_kg);
            if (record.kind === "estimated_1rm") {
              const estimate = reps === 1 ? weightKg : weightKg * (1 + reps / 30);
              return Math.abs(estimate - recordKg) <= 0.000501;
            }
            return weightKg === recordKg && (record.kind === "max_weight" || reps === record.reps);
          });
        return { ...set, isPr };
      }),
      loadMultiplier: exercise.load_mode === "per_side" ? 2 : 1,
    })),
  };
};

export function historyPath(base: string, id: string | undefined) {
  return typeof id === "string" && /^[1-9][0-9]{0,9}$/.test(id) && Number(id) <= 2147483647
    ? base + "/" + id
    : null;
}

type Result<T> = { data: T } | { error: "missing" | "failed" };

export function useHistoryRequest<T>(path: string | null, load: Loader<T>) {
  const { token, isLoading } = useAuth();
  const [attempt, setAttempt] = useState(0);
  const [request, setRequest] = useState<{
    path: string; token: string; attempt: number; result: Result<T>;
  }>();
  const retry = () => setAttempt((value) => value + 1);

  useFocusEffect(useCallback(() => {
    if (!path || !token) return;
    const controller = new AbortController();
    const finish = (result: Result<T>) => {
      if (!controller.signal.aborted) setRequest({ path, token, attempt, result });
    };
    void load(path, token, controller.signal).then(
      (data) => finish({ data }),
      (error: unknown) => finish({
        error: error instanceof ApiRequestError && error.status === 404 ? "missing" : "failed",
      }),
    );
    return () => controller.abort();
  }, [path, token, attempt, load]));

  const result = request && request.token === token && request.path === path &&
    request.attempt === attempt ? request.result : undefined;
  return {
    data: result && "data" in result ? result.data : undefined,
    error: path === null ? "missing" : result && "error" in result ? result.error : undefined,
    signedOut: !isLoading && !token,
    retry,
  };
}
