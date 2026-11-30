/**
 * Mock da API para testes: troca o `fetch` por respostas combinadas no próprio teste,
 * então nenhuma tela precisa de servidor. Ele é desfeito sozinho depois de cada teste.
 *
 *   const api = mockApi({ "GET /health": { body: { status: "ok" } } });
 *   ...
 *   expect(api).toHaveBeenCalledTimes(1);
 *
 * Uma chamada que não está na lista faz o teste falhar com a rota no erro, para
 * ninguém ficar caçando por que a tela mostrou "erro".
 */
import { API_URL } from "@/api/client";

type FakeResponse = { status?: number; body?: unknown };
type Routes = Record<string, FakeResponse | (() => Promise<Response>)>;

function jsonResponse({ status = 200, body = {} }: FakeResponse): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function routeKey(input: RequestInfo | URL, init?: RequestInit): string {
  const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
  const path = url.startsWith(API_URL) ? url.slice(API_URL.length) : url;
  return `${(init?.method ?? "GET").toUpperCase()} ${path}`;
}

export function mockApi(routes: Routes) {
  return jest.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const key = routeKey(input, init);
    const route = routes[key];
    if (route === undefined) {
      throw new Error(`mockApi: nenhuma resposta combinada para "${key}"`);
    }
    return typeof route === "function" ? route() : jsonResponse(route);
  });
}

/** Sem internet: o `fetch` falha como no celular em modo avião. */
export function mockApiOffline() {
  return jest
    .spyOn(globalThis, "fetch")
    .mockRejectedValue(new TypeError("Network request failed"));
}

/** Servidor que nunca responde (ex.: Render acordando); só para quando o app desiste. */
export function mockApiHanging() {
  return jest.spyOn(globalThis, "fetch").mockImplementation(
    (_input, init) =>
      new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () =>
          reject(new DOMException("A requisição foi cancelada.", "AbortError")),
        );
      }),
  );
}
