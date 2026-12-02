import { ApiRequestError, apiFetch } from "@/api/client";
import type { components } from "@/api/schema";

import { toExercise } from "./filters";
import type { ExerciseCatalog, ExercisePage, ExerciseSummary } from "./types";

const REQUEST_TIMEOUT_MS = 15_000;

type ExerciseCreate = components["schemas"]["ExerciseCreate"];

export async function request<T>(
  path: string,
  token: string | null,
  signal: AbortSignal,
  init: RequestInit = {},
): Promise<T> {
  const controller = new AbortController();
  const abort = () => controller.abort();
  if (signal.aborted) abort();
  signal.addEventListener("abort", abort, { once: true });
  const timeout = setTimeout(abort, REQUEST_TIMEOUT_MS);

  try {
    const response = await apiFetch(path, { ...init, signal: controller.signal }, token);
    if (!response.ok) throw new ApiRequestError(response.status);
    return (await response.json()) as T;
  } finally {
    clearTimeout(timeout);
    signal.removeEventListener("abort", abort);
  }
}

export function getExerciseCatalog(signal: AbortSignal) {
  return request<ExerciseCatalog>("/exercises/filters", null, signal);
}

export async function getExercisePage(
  query: string,
  catalog: ExerciseCatalog,
  token: string | null,
  signal: AbortSignal,
) {
  const page = await request<ExercisePage>(`/exercises?${query}`, token, signal);
  return { ...page, items: page.items.map((exercise) => toExercise(exercise, catalog)) };
}

export async function getExercise(id: string, token: string | null, signal: AbortSignal) {
  const [exercise, catalog] = await Promise.all([
    request<ExerciseSummary>(`/exercises/${id}`, token, signal),
    getExerciseCatalog(signal),
  ]);
  return toExercise(exercise, catalog);
}

export function createExercise(data: ExerciseCreate, token: string, signal: AbortSignal) {
  return request<ExerciseSummary>("/exercises", token, signal, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data),
  });
}
