import { renderHook, waitFor } from "@testing-library/react-native";

import { API_URL, ApiRequestError } from "@/api/client";
import { createExercise, getExercise, getExercisePage } from "@/exercises/api";
import { useExerciseCatalog } from "@/exercises/use-exercise-catalog";

import { mockApi, mockApiHanging } from "./helpers/mock-api";

const catalog = {
  muscles: [{ code: "chest", label: "Peitoral", group: "Peito" }],
  equipment: [{ code: "barbell", label: "Barra", group: "Barra" }],
};
const entry = {
  id: 23, name: "Supino", equipment: "barbell",
  primary_muscles: ["chest"], secondary_muscles: [], image_url: null, is_custom: false,
};

test("carrega o catálogo e traduz o exercício retornado na página e no detalhe", async () => {
  mockApi({
    "GET /exercises/filters": { body: catalog },
    "GET /exercises?page=1": { body: { items: [entry], page: 1, limit: 20, total: 1 } },
    "GET /exercises/23": { body: entry },
  });
  const signal = new AbortController().signal;
  const page = await getExercisePage("page=1", catalog, null, signal);
  const detail = await getExercise("23", null, signal);

  expect(page.items).toEqual([detail]);
  expect(detail).toMatchObject({ id: "23", name: "Supino", primaryMuscles: ["Peitoral"] });
});

test("preserva o status de erro no cadastro autenticado", async () => {
  const fetch = mockApi({ "POST /exercises": { status: 401 } });
  await expect(createExercise(
    { name: "Supino", primary_muscles: ["chest"] },
    "token",
    new AbortController().signal,
  )).rejects.toBeInstanceOf(ApiRequestError);
  const [url, init] = fetch.mock.calls[0];
  expect(url).toBe(`${API_URL}/exercises`);
  expect(new Headers(init?.headers).get("Authorization")).toBe("Bearer token");
});

test("propaga o cancelamento de uma consulta em andamento", async () => {
  const fetch = mockApiHanging();
  const controller = new AbortController();
  const request = getExercisePage("page=1", catalog, null, controller.signal);
  controller.abort();
  await expect(request).rejects.toHaveProperty("name", "AbortError");
  expect(fetch.mock.calls[0][1]?.signal?.aborted).toBe(true);
});

test("permite tentar novamente quando o catálogo está indisponível", async () => {
  mockApi({ "GET /exercises/filters": { status: 503 } });
  const { result, rerender } = await renderHook<ReturnType<typeof useExerciseCatalog>, { attempt: number }>(({ attempt }) => useExerciseCatalog(attempt), {
    initialProps: { attempt: 0 },
  });
  await waitFor(() => expect(result.current).toBeNull());
  mockApi({ "GET /exercises/filters": { body: catalog } });
  await rerender({ attempt: 1 });
  await waitFor(() => expect(result.current).toEqual(catalog));
});
