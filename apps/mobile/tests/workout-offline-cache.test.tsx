/**
 * Cache offline da biblioteca e das rotinas (ADR 0008, issue #13): com internet, busca na
 * API e atualiza o cache; sem internet, usa a última cópia gravada no celular.
 *
 * O SQLite vira um mapa em memória (ele não existe no Jest).
 */
import { act, renderHook, waitFor } from "@testing-library/react-native";

import { ApiRequestError } from "@/api/client";
import type { ReactNode } from "react";

import { AuthProvider } from "@/auth/auth-context";
import { saveSession } from "@/auth/storage";
import {
  cacheKey,
  hasUnknownExercises,
  loadExerciseLibrary,
  loadRoutines,
  isTemporaryFailure,
  withOfflineCache,
} from "@/workouts/offline-cache";
import type { Exercise } from "@/exercises/types";
import type { KeyValueStorage } from "@/workouts/storage";
import { useWorkoutStartData } from "@/workouts/use-workout-start-data";

import { hangingRoute, mockApi, mockApiOffline } from "./helpers/mock-api";

jest.mock("expo-sqlite/kv-store", () => ({ SQLiteStorage: class {} }));

const GUI = { id: 1, name: "Gui", email: "gui@exemplo.com" };
const LUIZ = 2;
const TOKEN = "token-do-gui";
const MONDAY = new Date("2026-11-30T07:00:00-03:00");
const TUESDAY = new Date("2026-12-01T07:00:00-03:00");
const ONE_DAY = 24 * 60 * 60 * 1000;

const catalog = {
  muscles: [{ code: "chest", label: "Peitoral", group: "Peito" }],
  equipment: [{ code: "barbell", label: "Barra reta", group: "Barra" }],
};
function exercise(id: number, name: string) {
  return {
    id, name, equipment: "barbell", primary_muscles: ["chest"], secondary_muscles: [],
    image_url: null, is_custom: false,
  };
}
const routine = {
  id: 7, name: "Treino A", folder_id: null, position: 0,
  exercises: [{ exercise_id: 1, rest_seconds: 90, sets: [] }],
};
const folder = { id: 3, name: "Hipertrofia", position: 0 };
const routineInFolder = {
  id: 8, name: "Treino B", folder_id: 3, position: 0,
  exercises: [{ exercise_id: 1, rest_seconds: 60, sets: [] }],
};
const library = { folders: [folder], routines: [routine, routineInFolder] };

function fakeStorage(): KeyValueStorage & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return {
    data,
    getItemAsync: async (key) => data.get(key) ?? null,
    setItemAsync: async (key, value) => void data.set(key, value),
    removeItemAsync: async (key) => data.delete(key),
  };
}

function onlineApi(names: string[] = ["Supino reto"]) {
  return mockApi({
    "GET /me": { body: GUI },
    "GET /exercises/filters": { body: catalog },
    "GET /exercises?page=1&limit=100": {
      body: { items: names.map((name, i) => exercise(i + 1, name)), page: 1, limit: 100, total: names.length },
    },
    "GET /routine-folders": { body: [folder] },
    "GET /routines": { body: [{ id: 7, name: "Treino A", folder_id: null, position: 0 }] },
    "GET /routines?folder_id=3": { body: [{ id: 8, name: "Treino B", folder_id: 3, position: 0 }] },
    "GET /routines/7": { body: routine },
    "GET /routines/8": { body: routineInFolder },
  });
}

const signal = () => new AbortController().signal;

describe("loadExerciseLibrary e loadRoutines", () => {
  test("com internet, busca na API e grava o cache da conta", async () => {
    const storage = fakeStorage();
    onlineApi();

    const exercises = await loadExerciseLibrary(GUI.id, TOKEN, signal(), { storage, now: () => MONDAY });
    const routines = await loadRoutines(GUI.id, TOKEN, signal(), { storage, now: () => MONDAY });

    expect(exercises.fromCache).toBe(false);
    expect(exercises.data.map((item) => item.name)).toEqual(["Supino reto"]);
    expect(exercises.data[0].primaryMuscles).toEqual(["Peitoral"]);
    expect(routines).toEqual({ data: library, savedAt: MONDAY.toISOString(), fromCache: false });
    expect(storage.data.has(cacheKey(GUI.id, "exercises"))).toBe(true);
    expect(storage.data.has(cacheKey(GUI.id, "routines"))).toBe(true);
  });

  test("sem internet, usa a última cópia gravada", async () => {
    const storage = fakeStorage();
    onlineApi();
    await loadExerciseLibrary(GUI.id, TOKEN, signal(), { storage, now: () => MONDAY });
    await loadRoutines(GUI.id, TOKEN, signal(), { storage, now: () => MONDAY });
    jest.restoreAllMocks();

    mockApiOffline();
    const exercises = await loadExerciseLibrary(GUI.id, TOKEN, signal(), { storage });
    const routines = await loadRoutines(GUI.id, TOKEN, signal(), { storage });

    expect(exercises).toMatchObject({ fromCache: true, savedAt: MONDAY.toISOString() });
    expect(exercises.data.map((item) => item.name)).toEqual(["Supino reto"]);
    expect(routines).toEqual({ data: library, savedAt: MONDAY.toISOString(), fromCache: true });
  });

  test("com a internet de volta, troca o cache pela versão nova", async () => {
    const storage = fakeStorage();
    onlineApi(["Supino reto"]);
    await loadExerciseLibrary(GUI.id, TOKEN, signal(), { storage, now: () => MONDAY });
    jest.restoreAllMocks();

    onlineApi(["Supino reto", "Remada curvada"]);
    await loadExerciseLibrary(GUI.id, TOKEN, signal(), { storage, now: () => TUESDAY });
    jest.restoreAllMocks();

    mockApiOffline();
    const cached = await loadExerciseLibrary(GUI.id, TOKEN, signal(), { storage });
    expect(cached.savedAt).toBe(TUESDAY.toISOString());
    expect(cached.data.map((item) => item.name)).toEqual(["Supino reto", "Remada curvada"]);
  });

  test("busca todas as páginas da biblioteca", async () => {
    const storage = fakeStorage();
    const first = Array.from({ length: 100 }, (_, i) => exercise(i + 1, `Exercício ${i + 1}`));
    mockApi({
      "GET /exercises/filters": { body: catalog },
      "GET /exercises?page=1&limit=100": { body: { items: first, page: 1, limit: 100, total: 101 } },
      "GET /exercises?page=2&limit=100": {
        body: { items: [exercise(101, "Crucifixo")], page: 2, limit: 100, total: 101 },
      },
    });

    const result = await loadExerciseLibrary(GUI.id, TOKEN, signal(), { storage });

    expect(result.data).toHaveLength(101);
    expect(result.data.at(-1)?.name).toBe("Crucifixo");
  });

  test("guarda também as rotinas que estão dentro de pastas", async () => {
    const storage = fakeStorage();
    onlineApi();
    await loadRoutines(GUI.id, TOKEN, signal(), { storage });
    jest.restoreAllMocks();

    mockApiOffline();
    const cached = await loadRoutines(GUI.id, TOKEN, signal(), { storage });

    expect(cached.data.folders).toEqual([folder]);
    expect(cached.data.routines.map((item) => item.name)).toEqual(["Treino A", "Treino B"]);
  });

  test("cache antigo, só com a lista de rotinas, conta como sem cache", async () => {
    const storage = fakeStorage();
    storage.data.set(
      cacheKey(GUI.id, "routines"),
      JSON.stringify({ version: 1, savedAt: MONDAY.toISOString(), data: [routine] }),
    );
    mockApiOffline();

    await expect(loadRoutines(GUI.id, TOKEN, signal(), { storage })).rejects.toThrow(
      "Network request failed",
    );
  });

  test("o cache de uma conta não aparece para outra", async () => {
    const storage = fakeStorage();
    onlineApi();
    await loadRoutines(GUI.id, TOKEN, signal(), { storage });
    jest.restoreAllMocks();

    mockApiOffline();
    await expect(loadRoutines(LUIZ, "token-do-luiz", signal(), { storage })).rejects.toThrow(
      "Network request failed",
    );
  });

  test("sem internet e sem cache, o erro chega para a tela", async () => {
    mockApiOffline();
    await expect(loadExerciseLibrary(GUI.id, TOKEN, signal(), { storage: fakeStorage() })).rejects.toThrow(
      "Network request failed",
    );
  });

  test("cache estragado ou de outro formato conta como sem cache", async () => {
    const storage = fakeStorage();
    const failing = () => Promise.reject(new TypeError("sem internet"));
    const isList = (data: unknown): data is string[] => Array.isArray(data);

    for (const raw of ["{nada", "null", '{"version":2,"savedAt":"x","data":[]}', '{"version":1,"savedAt":"x","data":{}}']) {
      storage.data.set("chave", raw);
      await expect(withOfflineCache(storage, "chave", failing, isList)).rejects.toThrow("sem internet");
    }
  });

  test.each([401, 403])("a API recusando o login (%i) não entrega a cópia gravada", async (status) => {
    const storage = fakeStorage();
    onlineApi();
    await loadRoutines(GUI.id, TOKEN, signal(), { storage, now: () => MONDAY });
    jest.restoreAllMocks();

    mockApi({ "GET /routine-folders": { status, body: { detail: "Não autenticado" } } });

    await expect(loadRoutines(GUI.id, TOKEN, signal(), { storage })).rejects.toMatchObject({ status });
  });

  test("com a API fora do ar (503), usa a cópia gravada", async () => {
    const storage = fakeStorage();
    onlineApi();
    await loadRoutines(GUI.id, TOKEN, signal(), { storage, now: () => MONDAY });
    jest.restoreAllMocks();

    mockApi({ "GET /routine-folders": { status: 503, body: {} } });

    expect(await loadRoutines(GUI.id, TOKEN, signal(), { storage })).toMatchObject({ fromCache: true });
  });

  test("isTemporaryFailure: só rede, tempo esgotado, 408, 429 e 5xx", () => {
    expect(isTemporaryFailure(new TypeError("Network request failed"))).toBe(true);
    expect(isTemporaryFailure(new DOMException("tempo esgotado", "AbortError"))).toBe(true);
    for (const status of [408, 429, 500, 503]) {
      expect(isTemporaryFailure(new ApiRequestError(status))).toBe(true);
    }
    for (const status of [400, 401, 403, 404, 422]) {
      expect(isTemporaryFailure(new ApiRequestError(status))).toBe(false);
    }
    expect(isTemporaryFailure(new Error("outro erro"))).toBe(false);
    expect(isTemporaryFailure("texto")).toBe(false);
  });

  test("busca cancelada (a tela saiu) não lê o cache", async () => {
    const storage = fakeStorage();
    const read = jest.spyOn(storage, "getItemAsync");
    const controller = new AbortController();
    controller.abort();
    const cancelled = () => Promise.reject(new DOMException("cancelada", "AbortError"));
    const isList = (data: unknown): data is string[] => Array.isArray(data);

    await expect(
      withOfflineCache(storage, "chave", cancelled, isList, undefined, controller.signal),
    ).rejects.toThrow("cancelada");
    expect(read).not.toHaveBeenCalled();
  });

  test("com cópia no celular, entrega a cópia na hora e depois a versão da API", async () => {
    const storage = fakeStorage();
    storage.data.set("chave", JSON.stringify({ version: 1, savedAt: MONDAY.toISOString(), data: ["antigo"] }));
    const isList = (data: unknown): data is string[] => Array.isArray(data);
    let answer!: (value: string[]) => void;
    const slowApi = () => new Promise<string[]>((resolve) => { answer = resolve; });
    const onCached = jest.fn();

    const loading = withOfflineCache(storage, "chave", slowApi, isList, () => TUESDAY, undefined, { onCached });

    // A API ainda não respondeu (Render acordando), mas a cópia já chegou na tela.
    await waitFor(() =>
      expect(onCached).toHaveBeenCalledWith({ data: ["antigo"], savedAt: MONDAY.toISOString(), fromCache: true }),
    );
    answer(["novo"]);
    expect(await loading).toEqual({ data: ["novo"], savedAt: TUESDAY.toISOString(), fromCache: false });
    expect(onCached).toHaveBeenCalledTimes(1);
  });

  test("se a API responde antes de ler a cópia, a cópia não aparece", async () => {
    const storage = fakeStorage();
    storage.data.set("chave", JSON.stringify({ version: 1, savedAt: MONDAY.toISOString(), data: ["antigo"] }));
    const isList = (data: unknown): data is string[] => Array.isArray(data);
    const onCached = jest.fn();

    await withOfflineCache(storage, "chave", async () => ["novo"], isList, () => TUESDAY, undefined, { onCached });

    expect(onCached).not.toHaveBeenCalled();
  });

  test("com cópia recente da biblioteca, não chama a API", async () => {
    const storage = fakeStorage();
    onlineApi(["Supino reto"]);
    await loadExerciseLibrary(GUI.id, TOKEN, signal(), { storage, now: () => MONDAY });
    jest.restoreAllMocks();

    const fetch = mockApiOffline();
    const twelveHoursLater = new Date(MONDAY.getTime() + 12 * 60 * 60 * 1000);
    const result = await loadExerciseLibrary(GUI.id, TOKEN, signal(), {
      storage, now: () => twelveHoursLater, maxAgeMs: ONE_DAY,
    });

    expect(fetch).not.toHaveBeenCalled();
    expect(result).toMatchObject({ savedAt: MONDAY.toISOString(), fromCache: true, recent: true });
    expect(result.data.map((item) => item.name)).toEqual(["Supino reto"]);
  });

  test("com cópia velha da biblioteca, busca de novo na API", async () => {
    const storage = fakeStorage();
    onlineApi(["Supino reto"]);
    await loadExerciseLibrary(GUI.id, TOKEN, signal(), { storage, now: () => MONDAY });
    jest.restoreAllMocks();

    onlineApi(["Supino reto", "Remada curvada"]);
    const result = await loadExerciseLibrary(GUI.id, TOKEN, signal(), {
      storage, now: () => TUESDAY, maxAgeMs: ONE_DAY,
    });

    expect(result).toMatchObject({ savedAt: TUESDAY.toISOString(), fromCache: false });
    expect(result.data).toHaveLength(2);
  });

  test("rotina com exercício fora da biblioteca pede a biblioteca de novo", () => {
    const names = [{ id: "1", name: "Supino reto" }] as Exercise[];
    expect(hasUnknownExercises(names, library)).toBe(false);
    const newRoutine = { ...routine, exercises: [{ exercise_id: 99, rest_seconds: 60, sets: [] }] };
    expect(hasUnknownExercises(names, { folders: [], routines: [newRoutine] })).toBe(true);
  });

  test("não conseguir gravar o cache não estraga os dados que chegaram", async () => {
    const storage = fakeStorage();
    storage.setItemAsync = () => Promise.reject(new Error("disco cheio"));
    const isList = (data: unknown): data is string[] => Array.isArray(data);

    const result = await withOfflineCache(storage, "chave", async () => ["ok"], isList, () => MONDAY);

    expect(result).toEqual({ data: ["ok"], savedAt: MONDAY.toISOString(), fromCache: false });
  });
});

describe("useWorkoutStartData", () => {
  function wrapper({ children }: { children: ReactNode }) {
    return <AuthProvider>{children}</AuthProvider>;
  }

  test("sem internet, usa a biblioteca e as rotinas do cache", async () => {
    const storage = fakeStorage();
    onlineApi();
    await loadExerciseLibrary(GUI.id, TOKEN, signal(), { storage, now: () => MONDAY });
    await loadRoutines(GUI.id, TOKEN, signal(), { storage, now: () => MONDAY });
    jest.restoreAllMocks();
    await saveSession({ token: TOKEN, user: GUI });

    // O app abre sem internet: o login fica com a última sessão e o treino usa o cache.
    mockApiOffline();
    const { result } = await renderHook(() => useWorkoutStartData({ storage }), { wrapper });

    await waitFor(() => expect(result.current.status).toBe("ready"));
    expect(result.current).toMatchObject({
      status: "ready",
      offline: true,
      routines: { data: library, fromCache: true },
    });
  });

  test("com internet, mostra os dados novos e sem a marca de offline", async () => {
    const storage = fakeStorage();
    await saveSession({ token: TOKEN, user: GUI });
    mockApi({
      "GET /me": { body: GUI },
      "GET /exercises/filters": { body: catalog },
      "GET /exercises?page=1&limit=100": {
        body: { items: [exercise(1, "Supino reto")], page: 1, limit: 100, total: 1 },
      },
      "GET /routine-folders": { body: [] },
      "GET /routines": { body: [] },
    });

    const { result } = await renderHook(() => useWorkoutStartData({ storage }), { wrapper });

    await waitFor(() => expect(result.current.status).toBe("ready"));
    expect(result.current).toMatchObject({
      offline: false,
      routines: { data: { folders: [], routines: [] }, fromCache: false },
    });
  });

  test("sem cache das rotinas, ainda entrega a biblioteca", async () => {
    const storage = fakeStorage();
    onlineApi();
    await loadExerciseLibrary(GUI.id, TOKEN, signal(), { storage, now: () => MONDAY });
    jest.restoreAllMocks();
    await saveSession({ token: TOKEN, user: GUI });

    mockApiOffline();
    const { result } = await renderHook(() => useWorkoutStartData({ storage }), { wrapper });

    await waitFor(() => expect(result.current.status).toBe("ready"));
    expect(result.current).toMatchObject({ routines: null, exercises: { fromCache: true } });
  });

  test("recusa de login nas rotinas vale mais que a biblioteca do cache", async () => {
    const storage = fakeStorage();
    onlineApi();
    await loadExerciseLibrary(GUI.id, TOKEN, signal(), { storage, now: () => MONDAY });
    await loadRoutines(GUI.id, TOKEN, signal(), { storage, now: () => MONDAY });
    jest.restoreAllMocks();
    await saveSession({ token: TOKEN, user: GUI });

    // A biblioteca cai (tempo esgotado: usaria o cache) e as rotinas recebem 401.
    mockApi({
      "GET /me": { status: 500, body: {} },
      "GET /exercises/filters": () =>
        Promise.reject(new DOMException("tempo esgotado", "AbortError")),
      "GET /routine-folders": { status: 401, body: { detail: "Não autenticado" } },
    });
    const { result } = await renderHook(() => useWorkoutStartData({ storage }), { wrapper });

    await waitFor(() => expect(result.current.status).toBe("unauthorized"));
    expect(result.current).not.toHaveProperty("exercises");
  });

  test("só falhas passageiras: ainda entrega o que há no cache", async () => {
    const storage = fakeStorage();
    onlineApi();
    await loadExerciseLibrary(GUI.id, TOKEN, signal(), { storage, now: () => MONDAY });
    jest.restoreAllMocks();
    await saveSession({ token: TOKEN, user: GUI });

    mockApi({
      "GET /me": { status: 500, body: {} },
      "GET /exercises/filters": { status: 503, body: {} },
      "GET /routine-folders": { status: 503, body: {} },
    });
    const { result } = await renderHook(() => useWorkoutStartData({ storage }), { wrapper });

    await waitFor(() => expect(result.current.status).toBe("ready"));
    expect(result.current).toMatchObject({ exercises: { fromCache: true }, routines: null });
  });

  test("com rotinas no celular, mostra a cópia na hora, sem esperar a API acordar", async () => {
    const storage = fakeStorage();
    onlineApi();
    await loadRoutines(GUI.id, TOKEN, signal(), { storage, now: () => MONDAY });
    jest.restoreAllMocks();
    await saveSession({ token: TOKEN, user: GUI });

    mockApi({
      "GET /me": { body: GUI },
      "GET /exercises/filters": hangingRoute,
      "GET /routine-folders": hangingRoute,
    });
    const { result, unmount } = await renderHook(() => useWorkoutStartData({ storage }), { wrapper });

    await waitFor(() => expect(result.current.status).toBe("ready"));
    expect(result.current).toMatchObject({
      routines: { data: library, fromCache: true },
      refreshing: true,
      exercises: null,
      loadingExercises: true,
    });
    await unmount();
  });

  test("as rotinas chegam sem esperar a biblioteca inteira", async () => {
    const storage = fakeStorage();
    await saveSession({ token: TOKEN, user: GUI });
    mockApi({
      "GET /me": { body: GUI },
      // A biblioteca não responde (9 páginas com a API acordando).
      "GET /exercises/filters": hangingRoute,
      "GET /routine-folders": { body: [folder] },
      "GET /routines": { body: [{ id: 7, name: "Treino A", folder_id: null, position: 0 }] },
      "GET /routines?folder_id=3": { body: [{ id: 8, name: "Treino B", folder_id: 3, position: 0 }] },
      "GET /routines/7": { body: routine },
      "GET /routines/8": { body: routineInFolder },
    });

    const { result, unmount } = await renderHook(() => useWorkoutStartData({ storage }), { wrapper });

    await waitFor(() => expect(result.current.status).toBe("ready"));
    expect(result.current).toMatchObject({
      routines: { data: library, fromCache: false },
      refreshing: false,
      loadingExercises: true,
    });
    await unmount();
  });

  test("com a biblioteca recente no celular, não baixa as páginas de novo", async () => {
    const storage = fakeStorage();
    onlineApi();
    await loadExerciseLibrary(GUI.id, TOKEN, signal(), { storage, now: () => new Date() });
    jest.restoreAllMocks();
    await saveSession({ token: TOKEN, user: GUI });

    const fetch = mockApi({
      "GET /me": { body: GUI },
      "GET /routine-folders": { body: [] },
      "GET /routines": { body: [{ id: 7, name: "Treino A", folder_id: null, position: 0 }] },
      "GET /routines/7": { body: routine },
    });
    const { result } = await renderHook(() => useWorkoutStartData({ storage }), { wrapper });

    await waitFor(() => expect(result.current).toMatchObject({ status: "ready", loadingExercises: false }));
    expect(result.current).toMatchObject({ exercises: { fromCache: true, recent: true } });
    const paths = fetch.mock.calls.map(([input]) => String(input));
    expect(paths.some((path) => path.includes("/exercises"))).toBe(false);
  });

  test("biblioteca recente sem um exercício da rotina é baixada de novo", async () => {
    const storage = fakeStorage();
    onlineApi(["Supino reto"]);
    await loadExerciseLibrary(GUI.id, TOKEN, signal(), { storage, now: () => new Date() });
    jest.restoreAllMocks();
    await saveSession({ token: TOKEN, user: GUI });

    // O Treino A usa o exercício 2, criado depois da cópia (um exercício próprio novo).
    const withNewExercise = { ...routine, exercises: [{ exercise_id: 2, rest_seconds: 90, sets: [] }] };
    mockApi({
      "GET /me": { body: GUI },
      "GET /routine-folders": { body: [] },
      "GET /routines": { body: [{ id: 7, name: "Treino A", folder_id: null, position: 0 }] },
      "GET /routines/7": { body: withNewExercise },
      "GET /exercises/filters": { body: catalog },
      "GET /exercises?page=1&limit=100": {
        body: { items: [exercise(1, "Supino reto"), exercise(2, "Meu agachamento")], page: 1, limit: 100, total: 2 },
      },
    });
    const { result } = await renderHook(() => useWorkoutStartData({ storage }), { wrapper });

    await waitFor(() => expect(result.current).toMatchObject({ exercises: { fromCache: false } }));
    if (result.current.status !== "ready") throw new Error("esperava ready");
    expect(result.current.exercises?.data.map((item) => item.name)).toEqual(["Supino reto", "Meu agachamento"]);
  });

  test("'Atualizar rotinas' mantém a lista na tela enquanto busca de novo", async () => {
    const storage = fakeStorage();
    await saveSession({ token: TOKEN, user: GUI });
    onlineApi();
    const { result } = await renderHook(() => useWorkoutStartData({ storage }), { wrapper });
    await waitFor(() => expect(result.current).toMatchObject({ status: "ready", loadingExercises: false }));

    await act(() => result.current.retry());

    expect(result.current).toMatchObject({ status: "ready", routines: { data: library } });
  });

  test("sem login, não busca nada", async () => {
    const fetch = mockApiOffline();
    const { result } = await renderHook(() => useWorkoutStartData({ storage: fakeStorage() }), {
      wrapper,
    });

    await waitFor(() => expect(result.current.status).toBe("signed-out"));
    expect(fetch).not.toHaveBeenCalled();
  });
});
