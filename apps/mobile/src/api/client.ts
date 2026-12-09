import appJson from "../../app.json";

import type { components, paths } from "./schema";

/**
 * Endereço da API. No celular (Expo Go) "localhost" é o próprio celular,
 * então use o IP do seu computador na rede: EXPO_PUBLIC_API_URL no .env.
 */
export const API_URL = process.env.EXPO_PUBLIC_API_URL ?? "http://localhost:8000";

const HEALTH_TIMEOUT_MS = 10_000;

/**
 * Quanto um pedido espera a resposta. A API grátis do Render leva cerca de 1 minuto para
 * acordar (ADR 0008), e a tela mostra o aviso de servidor acordando enquanto isso (#202).
 * Desistir antes mostraria erro com a API quase pronta. Sem internet, o pedido falha na
 * hora, sem esperar este prazo.
 */
export const API_WAKE_TIMEOUT_MS = 70_000;
const AUTH_TIMEOUT_MS = API_WAKE_TIMEOUT_MS;

/**
 * O app manda a própria versão (`expo.version` do app.json, que o Release Please atualiza)
 * em todo pedido. Com ela, a API responde 426 a quem está abaixo do MIN_APP_VERSION e pede
 * para atualizar (ADR 0018).
 */
export const APP_VERSION_HEADER = "X-App-Version";
const APP_VERSION: string = appJson.expo.version;

let authToken: string | null = null;

export function setAuthToken(token: string | null) {
  authToken = token;
}

export async function apiFetch(
  path: string,
  init: RequestInit = {},
  token: string | null = authToken,
): Promise<Response> {
  const headers = new Headers(init.headers);
  headers.set(APP_VERSION_HEADER, APP_VERSION);
  if (token) {
    headers.set("Authorization", `Bearer ${token}`);
  }
  return fetch(`${API_URL}${path}`, { ...init, headers });
}

type HealthResponse =
  paths["/health"]["get"]["responses"][200]["content"]["application/json"];

export async function getHealth(): Promise<{ status: string }> {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), HEALTH_TIMEOUT_MS);

  try {
    const response = await apiFetch("/health", {
      signal: controller.signal,
    });
    if (!response.ok) {
      throw new Error(`API respondeu ${response.status}`);
    }
    const body = (await response.json()) as HealthResponse;
    return { status: body.status ?? "desconhecido" };
  } finally {
    clearTimeout(timeoutId);
  }
}

export class ApiRequestError extends Error {
  readonly status: number;

  constructor(status: number) {
    super(`API respondeu ${status}`);
    this.status = status;
  }
}

const REQUEST_TIMEOUT_MS = API_WAKE_TIMEOUT_MS;

async function readApiResponse<T>(
  path: string,
  token: string | null,
  signal: AbortSignal,
  init: RequestInit,
  read: (response: Response) => Promise<T>,
): Promise<T> {
  const controller = new AbortController();
  const abort = () => controller.abort();
  if (signal.aborted) abort();
  signal.addEventListener("abort", abort, { once: true });
  const timeout = setTimeout(abort, REQUEST_TIMEOUT_MS);

  try {
    const response = await apiFetch(path, { ...init, signal: controller.signal }, token);
    if (!response.ok) throw new ApiRequestError(response.status);
    return await read(response);
  } finally {
    clearTimeout(timeout);
    signal.removeEventListener("abort", abort);
  }
}

export function requestJson<T>(
  path: string, token: string | null, signal: AbortSignal, init: RequestInit = {},
): Promise<T> {
  return readApiResponse(path, token, signal, init, (response) => response.json() as Promise<T>);
}

export function requestEmpty(path: string, token: string, signal: AbortSignal, init: RequestInit) {
  return readApiResponse(path, token, signal, init, async () => {});
}

export type AuthUser = components["schemas"]["UserOut"];
type LoginRequest = components["schemas"]["LoginRequest"];
type RegisterRequest = components["schemas"]["RegisterRequest"];
type TokenResponse = components["schemas"]["TokenResponse"];

async function authRequest<T>(path: string, token: string | null, init: RequestInit = {}) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), AUTH_TIMEOUT_MS);
  try {
    const response = await apiFetch(path, { ...init, signal: controller.signal }, token);
    if (!response.ok) throw new ApiRequestError(response.status);
    return (await response.json()) as T;
  } finally {
    clearTimeout(timeout);
  }
}

function submitCredentials(path: "/auth/login" | "/auth/register", data: LoginRequest | RegisterRequest) {
  return authRequest<TokenResponse>(path, null, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data),
  });
}

export function login(data: LoginRequest) {
  return submitCredentials("/auth/login", data);
}

export function register(data: RegisterRequest) {
  return submitCredentials("/auth/register", data);
}

export function getCurrentUser(token: string) {
  return authRequest<AuthUser>("/me", token);
}

/** Troca um token ainda válido por um novo, com o prazo inteiro (ADR 0024). */
export function refreshToken(token: string) {
  return authRequest<TokenResponse>("/auth/refresh", token, { method: "POST" });
}
