import { requestEmpty, requestJson as request } from "@/api/client";
import type { components } from "@/api/schema";
import type { ExerciseSummary } from "@/exercises/types";

type Schemas = components["schemas"];
export type Folder = Schemas["FolderOut"];
export type Routine = Schemas["RoutineOut"];
export type RoutineInput = Schemas["RoutineInput"];
export type RoutineSummary = Schemas["RoutineSummary"];

export type SharedRoutine = Schemas["SharedRoutineOut"];

export type RoutineList = { folder: Folder | null; routines: RoutineSummary[] };

export async function getRoutineLists(token: string, signal: AbortSignal): Promise<RoutineList[]> {
  const [folders, routines] = await Promise.all([
    request<Folder[]>("/routine-folders", token, signal),
    request<RoutineSummary[]>("/routines", token, signal),
  ]);
  const filed = await Promise.all(folders.map(async (folder) => ({
    folder,
    routines: await request<RoutineSummary[]>(`/routines?folder_id=${folder.id}`, token, signal),
  })));
  return [...filed, { folder: null, routines }];
}

export function getRoutineData(id: number, token: string, signal: AbortSignal) {
  return request<Routine>(`/routines/${id}`, token, signal);
}

export async function getRoutine(id: number, token: string, signal: AbortSignal) {
  const routine = await getRoutineData(id, token, signal);
  const ids = [...new Set(routine.exercises.map((entry) => entry.exercise_id))];
  const results = await Promise.allSettled(
    ids.map((exerciseId) => request<ExerciseSummary>(`/exercises/${exerciseId}`, token, signal)),
  );
  const names = new Map<number, string>();
  for (const [index, result] of results.entries()) {
    if (result.status === "fulfilled") names.set(ids[index], result.value.name);
  }
  return { routine, names };
}

function json(method: "POST" | "PUT" | "PATCH", body: object): RequestInit {
  return {
    method,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  };
}

export function saveRoutine(id: number | null, data: RoutineInput, token: string, signal: AbortSignal) {
  return request<Routine>(
    id === null ? "/routines" : `/routines/${id}`,
    token,
    signal,
    json(id === null ? "POST" : "PUT", data),
  );
}

export function saveFolder(id: number | null, name: string, token: string, signal: AbortSignal) {
  return request<Folder>(
    id === null ? "/routine-folders" : `/routine-folders/${id}`,
    token,
    signal,
    json(id === null ? "POST" : "PATCH", { name }),
  );
}

export function reorderRoutines(
  folderId: number | null,
  ids: number[],
  token: string,
  signal: AbortSignal,
) {
  return request<RoutineSummary[]>(
    "/routines/order", token, signal, json("PUT", { folder_id: folderId, ids }),
  );
}

export function deleteItem(
  resource: "routine-folders" | "routines",
  id: number,
  token: string,
  signal: AbortSignal,
) {
  return requestEmpty(`/${resource}/${id}`, token, signal, { method: "DELETE" });
}

export function shareRoutine(id: number, token: string, signal: AbortSignal) {
  return request<Schemas["ShareOut"]>(`/routines/${id}/share`, token, signal, { method: "POST" });
}

export function stopSharingRoutine(id: number, token: string, signal: AbortSignal) {
  return requestEmpty(`/routines/${id}/share`, token, signal, { method: "DELETE" });
}

export function getSharedRoutine(code: string, token: string, signal: AbortSignal) {
  return request<SharedRoutine>(`/routine-shares/${code}`, token, signal);
}

export function importSharedRoutine(code: string, token: string, signal: AbortSignal) {
  return request<Routine>(`/routine-shares/${code}/import`, token, signal, { method: "POST" });
}
