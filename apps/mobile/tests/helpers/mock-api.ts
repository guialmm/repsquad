/**
 * Mock da API para testes: troca o `fetch` por respostas combinadas no próprio teste,
 * então nenhuma tela precisa de servidor. Ele é desfeito sozinho depois de cada teste.
 *
 *   const api = mockApi({ "GET /health": { body: { status: "ok" } } });
 *   ...
 *   expect(api).toHaveBeenCalledTimes(1);
 *
 * Uma chamada que não está na lista é rejeitada E anotada. O afterEach de tests/setup.ts
 * reprova o teste mostrando a rota, mesmo que a tela tenha tratado o erro e mostrado
 * "sem conexão" (senão o teste passaria com a rota errada).
 *
 * Resposta sem corpo (ex.: DELETE que deu certo): { status: 204 }.
 */
import { API_URL } from "@/api/client";

type FakeResponse = { status?: number; body?: unknown };
type Routes = Record<string, FakeResponse | ((init?: RequestInit) => Promise<Response>)>;

// Status que, pela regra do HTTP, nunca têm corpo (o Response recusa corpo neles).
const NO_BODY_STATUS = new Set([204, 205, 304]);

function jsonResponse({ status = 200, body = {} }: FakeResponse): Response {
  if (NO_BODY_STATUS.has(status)) {
    return new Response(null, { status });
  }
  return new Response(JSON.stringify(body), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

let unmatchedRequests: string[] = [];

/** Devolve as chamadas que nenhum teste combinou e limpa a lista (usado no tests/setup.ts). */
export function takeUnmatchedRequests(): string[] {
  const taken = unmatchedRequests;
  unmatchedRequests = [];
  return taken;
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
      unmatchedRequests.push(key);
      throw new Error(`mockApi: nenhuma resposta combinada para "${key}"`);
    }
    return typeof route === "function" ? route(init) : jsonResponse(route);
  });
}

/** Sem internet: o `fetch` falha como no celular em modo avião. */
export function mockApiOffline() {
  return jest
    .spyOn(globalThis, "fetch")
    .mockRejectedValue(new TypeError("Network request failed"));
}

/**
 * Rota que nunca responde (ex.: Render acordando); só para quando o app desiste. Serve
 * para uma rota só no mockApi: `{ "GET /exercises/filters": hangingRoute }`.
 */
export function hangingRoute(init?: RequestInit) {
  return new Promise<Response>((_resolve, reject) => {
    init?.signal?.addEventListener("abort", () =>
      reject(new DOMException("A requisição foi cancelada.", "AbortError")),
    );
  });
}

/** Servidor que nunca responde (ex.: Render acordando); só para quando o app desiste. */
export function mockApiHanging() {
  return jest.spyOn(globalThis, "fetch").mockImplementation((_input, init) => hangingRoute(init));
}
