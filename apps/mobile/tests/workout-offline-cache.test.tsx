/**
 * Cache offline da biblioteca e das rotinas (ADR 0008, issue #13): com internet, busca na
 * API e atualiza o cache; sem internet, usa a última cópia gravada no celular.
 *
 * O SQLite vira um mapa em memória (ele não existe no Jest).
 */
import { renderHook, waitFor } from "@testing-library/react-native";
import type { ReactNode } from "react";

import { AuthProvider } from "@/auth/auth-context";
import { saveSession } from "@/auth/storage";
import {
  cacheKey,
  loadExerciseLibrary,
  loadRoutines,
  withOfflineCache,
} from "@/workouts/offline-cache";
import type { KeyValueStorage } from "@/workouts/storage";
import { useWorkoutStartData } from "@/workouts/use-workout-start-data";

import { mockApi, mockApiOffline } from "./helpers/mock-api";

jest.mock("expo-sqlite/kv-store", () => ({ SQLiteStorage: class {} }));

const GUI = { id: 1, name: "Gui", email: "gui@exemplo.com" };
const LUIZ = 2;
const TOKEN = "token-do-gui";
const MONDAY = new Date("2026-11-30T07:00:00-03:00");
const TUESDAY = new Date("2026-12-01T07:00:00-03:00");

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
    "GET /exercises/filters": { body: catalog },
    "GET /exercises?page=1&limit=100": {
      body: { items: names.map((name, i) => exercise(i + 1, name)), page: 1, limit: 100, total: names.length },
    },
    "GET /routines": { body: [{ id: 7, name: "Treino A", folder_id: null, position: 0 }] },
    "GET /routines/7": { body: routine },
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
    expect(routines).toEqual({ data: [routine], savedAt: MONDAY.toISOString(), fromCache: false });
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
    expect(routines).toEqual({ data: [routine], savedAt: MONDAY.toISOString(), fromCache: true });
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
    const failing = () => Promise.reject(new Error("sem internet"));
    const isList = (data: unknown): data is string[] => Array.isArray(data);

    for (const raw of ["{nada", "null", '{"version":2,"savedAt":"x","data":[]}', '{"version":1,"savedAt":"x","data":{}}']) {
      storage.data.set("chave", raw);
      await expect(withOfflineCache(storage, "chave", failing, isList)).rejects.toThrow("sem internet");
    }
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
      routines: { data: [routine], fromCache: true },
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
      "GET /routines": { body: [] },
    });

    const { result } = await renderHook(() => useWorkoutStartData({ storage }), { wrapper });

    await waitFor(() => expect(result.current.status).toBe("ready"));
    expect(result.current).toMatchObject({ offline: false, routines: { data: [], fromCache: false } });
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

  test("sem login, não busca nada", async () => {
    const fetch = mockApiOffline();
    const { result } = await renderHook(() => useWorkoutStartData({ storage: fakeStorage() }), {
      wrapper,
    });

    await waitFor(() => expect(result.current.status).toBe("signed-out"));
    expect(fetch).not.toHaveBeenCalled();
  });
});
