import {
  API_URL,
  API_WAKE_TIMEOUT_MS,
  ApiRequestError,
  getCurrentUser,
  login,
  refreshToken,
  register,
  requestJson,
  setAuthToken,
} from "@/api/client";
import { translateAuthError } from "@/auth/validation";

import { mockApi } from "./helpers/mock-api";

const user = { id: 17, email: "pessoa@example.com", name: "Pessoa Teste" };
const credentials = { email: user.email, password: "senha-de-teste" };
const session = { access_token: "token-ficticio", token_type: "bearer", user };

afterEach(() => {
  setAuthToken(null);
});

test("envia cadastro e login como JSON sem carregar um token anterior", async () => {
  const api = mockApi({
    "POST /auth/register": { status: 201, body: session },
    "POST /auth/login": { body: session },
  });
  setAuthToken("token-antigo");
  const registration = { ...credentials, name: user.name };

  await expect(register(registration)).resolves.toEqual(session);
  await expect(login(credentials)).resolves.toEqual(session);

  expect(api.mock.calls.map(([url]) => url)).toEqual([
    `${API_URL}/auth/register`,
    `${API_URL}/auth/login`,
  ]);
  const [registerRequest, loginRequest] = api.mock.calls.map(([, init]) => init);
  expect(registerRequest?.body).toBe(JSON.stringify(registration));
  expect(loginRequest?.body).toBe(JSON.stringify(credentials));
  for (const [, init] of api.mock.calls) {
    const headers = new Headers(init?.headers);
    expect(headers.get("Content-Type")).toBe("application/json");
    expect(headers.has("Authorization")).toBe(false);
  }
});

test("valida a sessão salva em /me com o token explícito", async () => {
  const api = mockApi({ "GET /me": { body: user } });
  setAuthToken("token-distinto");

  await expect(getCurrentUser("token-salvo")).resolves.toEqual(user);

  expect(api).toHaveBeenCalledTimes(1);
  expect(new Headers(api.mock.calls[0][1]?.headers).get("Authorization")).toBe("Bearer token-salvo");
});

test("renova o login em /auth/refresh com o token explícito", async () => {
  const renewed = { access_token: "token-novo", token_type: "bearer", user };
  const api = mockApi({ "POST /auth/refresh": { body: renewed } });
  setAuthToken("token-distinto");

  await expect(refreshToken("token-salvo")).resolves.toEqual(renewed);

  expect(api).toHaveBeenCalledTimes(1);
  expect(new Headers(api.mock.calls[0][1]?.headers).get("Authorization")).toBe("Bearer token-salvo");
});

test.each([
  [401, "E-mail ou senha incorretos."],
  [409, "Este e-mail já está cadastrado."],
  [422, "Dados inválidos. Confira os campos e tente novamente."],
])("traduz o HTTP %i sem mostrar o corpo da resposta", async (status, message) => {
  mockApi({ "POST /auth/login": { status, body: { detail: "mensagem interna" } } });

  const result = login(credentials);
  await expect(result).rejects.toBeInstanceOf(ApiRequestError);
  await expect(result).rejects.toMatchObject({ status });
  await expect(result.catch(translateAuthError)).resolves.toBe(message);
});

describe("API acordando (#202)", () => {
  /** Resposta que só chega depois de `ms`, como o Render saindo do sono. */
  function answerAfter(ms: number, body: unknown) {
    return (init?: RequestInit) => new Promise<Response>((resolve, reject) => {
      const timer = setTimeout(() => resolve(Response.json(body)), ms);
      init?.signal?.addEventListener("abort", () => {
        clearTimeout(timer);
        reject(new DOMException("A requisição foi cancelada.", "AbortError"));
      });
    });
  }

  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  test("login e cadastro esperam a API acordar, com um pedido só", async () => {
    const api = mockApi({
      "POST /auth/login": answerAfter(25_000, session),
      "POST /auth/register": answerAfter(25_000, session),
    });

    const pending = Promise.all([login(credentials), register({ ...credentials, name: user.name })]);
    await jest.advanceTimersByTimeAsync(25_000);

    await expect(pending).resolves.toEqual([session, session]);
    expect(api).toHaveBeenCalledTimes(2);
  });

  test("pedido com login espera a API acordar", async () => {
    mockApi({ "GET /routine-folders": answerAfter(25_000, []) });

    const pending = requestJson("/routine-folders", "token", new AbortController().signal);
    await jest.advanceTimersByTimeAsync(25_000);

    await expect(pending).resolves.toEqual([]);
  });

  test("desiste se a API não responder nem depois do prazo para acordar", async () => {
    mockApi({ "POST /auth/login": answerAfter(10 * 60_000, session) });

    const pending = login(credentials);
    const failed = expect(pending).rejects.toThrow();
    await jest.advanceTimersByTimeAsync(API_WAKE_TIMEOUT_MS);

    await failed;
  });
});
