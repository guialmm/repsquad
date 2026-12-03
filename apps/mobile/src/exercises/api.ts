import { requestJson as request } from "@/api/client";
import type { components } from "@/api/schema";

import { toExercise } from "./filters";
import type { ExerciseCatalog, ExercisePage, ExerciseSummary } from "./types";

type ExerciseCreate = components["schemas"]["ExerciseCreate"];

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
