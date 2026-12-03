/**
 * Exemplo de teste unitário com a API "de mentira" (tests/helpers/mock-api.ts).
 * Modelo para copiar: monte as respostas, chame a função, confira o resultado.
 */
import { API_URL, APP_VERSION_HEADER, apiFetch, getHealth, setAuthToken } from "@/api/client";

import appJson from "../app.json";

import { mockApi, mockApiHanging, mockApiOffline, takeUnmatchedRequests } from "./helpers/mock-api";

afterEach(() => {
  setAuthToken(null);
  jest.useRealTimers();
});

describe("getHealth", () => {
  test("devolve o status quando a API responde", async () => {
    const api = mockApi({ "GET /health": { body: { status: "ok" } } });

    await expect(getHealth()).resolves.toEqual({ status: "ok" });
    expect(api).toHaveBeenCalledTimes(1);
  });

  test("falha com o código quando a API responde erro", async () => {
    mockApi({ "GET /health": { status: 503, body: { detail: "Banco fora do ar" } } });

    await expect(getHealth()).rejects.toThrow("API respondeu 503");
  });

  test("falha sem internet", async () => {
    mockApiOffline();

    await expect(getHealth()).rejects.toThrow("Network request failed");
  });

  test("desiste depois de 10 segundos sem resposta", async () => {
    // Relógio de mentira: o teste "pula" os 10 s em vez de esperar de verdade.
    jest.useFakeTimers();
    mockApiHanging();
    const finished = jest.fn();

    getHealth().then(finished, finished);

    await jest.advanceTimersByTimeAsync(9_999);
    expect(finished).not.toHaveBeenCalled(); // ainda esperando

    await jest.advanceTimersByTimeAsync(1);
    expect(finished).toHaveBeenCalledWith(expect.objectContaining({ name: "AbortError" }));
  });
});

describe("apiFetch", () => {
  test("manda o token de login quando a pessoa está logada", async () => {
    const api = mockApi({ "GET /me": { body: {} } });
    setAuthToken("token-de-teste");

    await apiFetch("/me");

    const headers = new Headers(api.mock.calls[0][1]?.headers);
    expect(headers.get("Authorization")).toBe("Bearer token-de-teste");
    expect(api.mock.calls[0][0]).toBe(`${API_URL}/me`);
  });

  test("não manda token quando ninguém está logado", async () => {
    const api = mockApi({ "GET /me": { body: {} } });

    await apiFetch("/me");

    expect(new Headers(api.mock.calls[0][1]?.headers).has("Authorization")).toBe(false);
  });

  test("manda a versão do app em todo pedido, logado ou não", async () => {
    // A API usa a versão para pedir "atualize o app" a quem ficou para trás (ADR 0018).
    const api = mockApi({ "GET /me": { body: {} }, "POST /auth/login": { body: {} } });

    await apiFetch("/auth/login", { method: "POST" }, null);
    setAuthToken("token-de-teste");
    await apiFetch("/me", { headers: { Accept: "application/json" } });

    expect(APP_VERSION_HEADER).toBe("X-App-Version");
    for (const [, init] of api.mock.calls) {
      expect(new Headers(init?.headers).get("X-App-Version")).toBe(appJson.expo.version);
    }
    expect(new Headers(api.mock.calls[1][1]?.headers).get("Accept")).toBe("application/json");
  });

  test("uma rota que o teste não combinou falha avisando qual foi", async () => {
    mockApi({});

    await expect(apiFetch("/rota-esquecida")).rejects.toThrow(
      'nenhuma resposta combinada para "GET /rota-esquecida"',
    );
    // Retirada de propósito, senão o afterEach de tests/setup.ts reprova este teste.
    expect(takeUnmatchedRequests()).toEqual(["GET /rota-esquecida"]);
  });
});
