/**
 * Cache offline do que é preciso para começar um treino (ADR 0008, issue #13): a
 * biblioteca de exercícios e as rotinas, gravadas no SQLite do celular por conta.
 *
 * Com internet, busca na API e atualiza o cache. Sem internet (ou com a API fora), usa
 * a última cópia gravada. Se não houver cópia, o erro da API segue para a tela.
 *
 * Enquanto a API demora (o Render grátis leva cerca de 1 minuto para acordar), a tela pode
 * mostrar a cópia antes (`onCached`), e a biblioteca, que muda pouco, nem é buscada de novo
 * se a cópia for recente (`maxAgeMs`). Issue #201.
 *
 * As séries da última sessão são buscadas por exercício em use-previous-sets.ts.
 */
import { ApiRequestError, requestJson as request } from "@/api/client";
import type { components } from "@/api/schema";
import { getExerciseCatalog, getExercisePage } from "@/exercises/api";
import { hasMoreExercises } from "@/exercises/filters";
import type { Exercise } from "@/exercises/types";

import { getLocalStorage, type KeyValueStorage } from "./storage";

export type Routine = components["schemas"]["RoutineOut"];
export type RoutineFolder = components["schemas"]["FolderOut"];
/** As pastas e todas as rotinas da conta (as soltas e as de dentro das pastas). */
export type RoutineLibrary = { folders: RoutineFolder[]; routines: Routine[] };
type RoutineSummary = components["schemas"]["RoutineSummary"];

/**
 * O que a tela recebe: os dados, de quando são e se vieram do cache. `recent`: a cópia
 * era nova o bastante e a API nem foi chamada (não quer dizer que a API está fora).
 */
export type Cached<T> = { data: T; savedAt: string; fromCache: boolean; recent?: boolean };

export type CacheOptions<T> = {
  /** Chamada com a cópia do celular se ela for lida antes de a API responder. */
  onCached?: (cached: Cached<T>) => void;
  /** Se a cópia tiver menos que isso (em ms), é usada sem chamar a API. */
  maxAgeMs?: number;
};

type CacheEntry<T> = { version: 1; savedAt: string; data: T };

const CACHE_VERSION = 1;
/** O máximo que a API aceita por página em GET /exercises. */
const LIBRARY_PAGE_SIZE = 100;

export function cacheKey(ownerId: number, name: "exercises" | "routines") {
  return `offline-cache:${ownerId}:${name}`;
}

async function readCache<T>(
  storage: KeyValueStorage,
  key: string,
  isValid: (data: unknown) => data is T,
): Promise<CacheEntry<T> | null> {
  try {
    const raw = await storage.getItemAsync(key);
    if (raw === null) return null;
    const entry = JSON.parse(raw) as Partial<CacheEntry<unknown>> | null;
    if (entry?.version !== CACHE_VERSION || typeof entry.savedAt !== "string") return null;
    if (!isValid(entry.data)) return null;
    return { version: CACHE_VERSION, savedAt: entry.savedAt, data: entry.data };
  } catch {
    // Cache ilegível é o mesmo que não ter cache: a próxima busca com internet grava outro.
    return null;
  }
}

/**
 * Falhas que passam sozinhas: sem internet, tempo esgotado e servidor fora do ar ou
 * ocupado. Uma recusa de login (401, 403) ou outro 4xx NÃO usa o cache, para uma sessão
 * vencida ou revogada não continuar vendo as rotinas guardadas da conta.
 */
export function isTemporaryFailure(error: unknown): boolean {
  if (error instanceof ApiRequestError) {
    return error.status === 408 || error.status === 429 || error.status >= 500;
  }
  // O fetch dá TypeError sem rede; o tempo limite da busca cancela com AbortError.
  return error instanceof TypeError || (error instanceof Error && error.name === "AbortError");
}

/**
 * Busca na API e grava no cache. Se a busca falhar por um motivo passageiro (sem internet,
 * API fora), devolve o que estava gravado. Veja `CacheOptions` para mostrar a cópia antes.
 */
export async function withOfflineCache<T>(
  storage: KeyValueStorage,
  key: string,
  fetcher: () => Promise<T>,
  isValid: (data: unknown) => data is T,
  now: () => Date = () => new Date(),
  signal?: AbortSignal,
  { onCached, maxAgeMs }: CacheOptions<T> = {},
): Promise<Cached<T>> {
  if (maxAgeMs !== undefined) {
    const cached = await readCache(storage, key, isValid);
    const age = cached ? now().getTime() - Date.parse(cached.savedAt) : Infinity;
    if (cached && age >= 0 && age < maxAgeMs) {
      return { data: cached.data, savedAt: cached.savedAt, fromCache: true, recent: true };
    }
  }

  // Com `onCached`, a cópia é lida enquanto a API é chamada; a mesma leitura serve de reserva.
  let answered = false;
  const reading = onCached ? readCache(storage, key, isValid) : null;
  void reading?.then((cached) => {
    if (cached && !answered && !signal?.aborted) {
      onCached?.({ data: cached.data, savedAt: cached.savedAt, fromCache: true });
    }
  });

  let data: T;
  try {
    data = await fetcher();
  } catch (error) {
    answered = true;
    // A tela saiu e cancelou a busca: ninguém vai usar o resultado, então nem lê o cache.
    if (signal?.aborted || !isTemporaryFailure(error)) throw error;
    const cached = await (reading ?? readCache(storage, key, isValid));
    if (!cached) throw error;
    return { data: cached.data, savedAt: cached.savedAt, fromCache: true };
  }
  answered = true;

  const savedAt = now().toISOString();
  const entry: CacheEntry<T> = { version: CACHE_VERSION, savedAt, data };
  try {
    await storage.setItemAsync(key, JSON.stringify(entry));
  } catch {
    // Não conseguir gravar o cache não estraga os dados que acabaram de chegar.
  }
  return { data, savedAt, fromCache: false };
}

function isExerciseList(data: unknown): data is Exercise[] {
  return (
    Array.isArray(data) &&
    data.every((item) => typeof item?.id === "string" && typeof item?.name === "string")
  );
}

/**
 * Alguma rotina usa um exercício que não está na biblioteca (por exemplo, um exercício
 * próprio criado depois da cópia): aí a cópia recente não serve e a biblioteca é buscada.
 */
export function hasUnknownExercises(library: readonly Exercise[], routines: RoutineLibrary) {
  const known = new Set(library.map(({ id }) => id));
  return routines.routines.some((routine) =>
    routine.exercises.some(({ exercise_id }) => !known.has(String(exercise_id))),
  );
}

/** Nome de exercício: o que o rascunho do treino precisa da biblioteca. */
export type ExerciseName = Pick<Exercise, "id" | "name">;

/** Quanto o toque em "Começar rotina" espera pelos nomes que faltam (a API pode estar dormindo). */
export const ROUTINE_NAMES_TIMEOUT_MS = 3_000;

/**
 * A biblioteca para começar uma rotina: se a biblioteca ainda não chegou (ou não tem algum
 * exercício da rotina), busca só os nomes que faltam, um pedido por exercício. Espera no
 * máximo `timeoutMs`: o que não chegou (ou falhou) fica como "Exercício #id" no rascunho.
 */
export async function withRoutineNames(
  routine: Routine,
  library: readonly ExerciseName[],
  token: string,
  timeoutMs = ROUTINE_NAMES_TIMEOUT_MS,
): Promise<ExerciseName[]> {
  const known = new Set(library.map(({ id }) => id));
  const missing = [...new Set(routine.exercises.map(({ exercise_id }) => String(exercise_id)))]
    .filter((id) => !known.has(id));
  if (missing.length === 0) return [...library];

  const controller = new AbortController();
  const found: ExerciseName[] = [];
  const lookups = Promise.all(
    missing.map((id) =>
      request<{ id: number; name: string }>(`/exercises/${id}`, token, controller.signal).then(
        ({ name }) => { found.push({ id, name }); },
        () => {},
      ),
    ),
  );
  let timer: ReturnType<typeof setTimeout> | undefined;
  const deadline = new Promise<void>((resolve) => { timer = setTimeout(resolve, timeoutMs); });
  await Promise.race([lookups, deadline]);
  clearTimeout(timer);
  controller.abort();
  return [...library, ...found];
}

function isRoutineLibrary(data: unknown): data is RoutineLibrary {
  if (typeof data !== "object" || data === null) return false;
  const { folders, routines } = data as Partial<Record<keyof RoutineLibrary, unknown>>;
  return (
    Array.isArray(folders) &&
    folders.every((item) => typeof item?.id === "number" && typeof item?.name === "string") &&
    Array.isArray(routines) &&
    routines.every(
      (item) =>
        typeof item?.id === "number" &&
        typeof item?.name === "string" &&
        Array.isArray(item?.exercises),
    )
  );
}

/** A biblioteca inteira (todas as páginas), com os nomes de músculo e equipamento já prontos. */
export async function fetchExerciseLibrary(token: string | null, signal: AbortSignal) {
  const catalog = await getExerciseCatalog(signal);
  const exercises: Exercise[] = [];
  for (let page = 1; ; page += 1) {
    const query = `page=${page}&limit=${LIBRARY_PAGE_SIZE}`;
    const result = await getExercisePage(query, catalog, token, signal);
    exercises.push(...result.items);
    if (!hasMoreExercises(result) || result.items.length === 0) return exercises;
  }
}

/**
 * As pastas e as rotinas da conta, cada rotina com os exercícios e as séries. O
 * `GET /routines` sem `folder_id` só traz as rotinas soltas, então cada pasta é buscada
 * também. A ordem é: as soltas primeiro, depois as de cada pasta, na ordem das pastas.
 */
export async function fetchRoutines(token: string, signal: AbortSignal): Promise<RoutineLibrary> {
  const folders = await request<RoutineFolder[]>("/routine-folders", token, signal);
  const paths = ["/routines", ...folders.map((folder) => `/routines?folder_id=${folder.id}`)];
  const lists = await Promise.all(
    paths.map((path) => request<RoutineSummary[]>(path, token, signal)),
  );
  const routines = await Promise.all(
    lists.flat().map((routine) => request<Routine>(`/routines/${routine.id}`, token, signal)),
  );
  return { folders, routines };
}

type LoadOptions<T> = { storage?: KeyValueStorage; now?: () => Date } & CacheOptions<T>;

export function loadExerciseLibrary(
  ownerId: number,
  token: string,
  signal: AbortSignal,
  { storage = getLocalStorage(), now, ...options }: LoadOptions<Exercise[]> = {},
) {
  return withOfflineCache(
    storage,
    cacheKey(ownerId, "exercises"),
    () => fetchExerciseLibrary(token, signal),
    isExerciseList,
    now,
    signal,
    options,
  );
}

export function loadRoutines(
  ownerId: number,
  token: string,
  signal: AbortSignal,
  { storage = getLocalStorage(), now, ...options }: LoadOptions<RoutineLibrary> = {},
) {
  return withOfflineCache(
    storage,
    cacheKey(ownerId, "routines"),
    () => fetchRoutines(token, signal),
    isRoutineLibrary,
    now,
    signal,
    options,
  );
}
