import * as Sentry from "@sentry/react-native";

/**
 * Relatório de erros (Sentry) do app, sem dados pessoais. Decisão: ADR 0012
 * (docs/adr/0012-sentry-e-logs-em-json.md, no PR de documentação da issue #56).
 *
 * - Só liga com EXPO_PUBLIC_SENTRY_DSN no .env. Sem ele, nada é inicializado nem enviado.
 * - No Expo Go, só os erros de JavaScript chegam (travamentos nativos pedem o APK).
 * - Antes de cada envio, `scrubEvent` apaga senha, token, cabeçalhos, cookies,
 *   e-mail, a query string das URLs (na busca, é o texto que a pessoa digitou), os rastros
 *   do console e o usuário. É o mesmo filtro da API (apps/api/app/observability.py).
 */

export const REMOVED = "[removido]";

// Pedaços de nome de campo que indicam dado sensível (comparados em minúsculas).
const SENSITIVE_KEY_PARTS = [
  "password",
  "passwd",
  "senha",
  "token",
  "jwt",
  "secret",
  "authorization",
  "cookie",
  "email",
  "e-mail",
  "api_key",
  "api-key",
  "apikey",
  // query string: na busca de exercícios, é o texto que a pessoa digitou (`q`).
  "query",
];
const EMAIL_RE = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;
// "Bearer eyJ..." no meio de uma mensagem de erro.
const BEARER_RE = /bearer\s+[A-Za-z0-9._~+/=-]+/gi;

// Cabeçalhos (`headers`, `request_headers`, `response_headers`) saem inteiros: um
// cabeçalho de nome qualquer pode levar texto livre, que o filtro por nome não pega.
function isHeadersKey(key: string): boolean {
  return key.toLowerCase().includes("headers");
}

function isSensitiveKey(key: string): boolean {
  const name = key.toLowerCase();
  return SENSITIVE_KEY_PARTS.some((part) => name.includes(part));
}

/** Tira a query string e o fragmento: "/exercises?q=supino" vira "/exercises". */
export function stripQuery(url: string): string {
  return url.split("?", 1)[0].split("#", 1)[0];
}

function scrubField(key: string, value: unknown): unknown {
  if (isSensitiveKey(key)) return REMOVED;
  if (typeof value === "string" && key.toLowerCase().endsWith("url")) {
    return scrub(stripQuery(value));
  }
  return scrub(value);
}

/**
 * Copia `value` trocando dados pessoais por "[removido]", em qualquer profundidade.
 * Campo com nome sensível (inclusive a query string) perde o valor inteiro, e campo
 * terminado em "url" perde a query string (ex.: a URL de uma chamada à API que falhou).
 */
export function scrub<T>(value: T): T {
  if (typeof value === "string") {
    return value.replace(EMAIL_RE, REMOVED).replace(BEARER_RE, REMOVED) as T;
  }
  if (Array.isArray(value)) {
    // Headers podem vir como lista de pares: ["Authorization", "Bearer ..."].
    if (
      value.length === 2 &&
      typeof value[0] === "string" &&
      isSensitiveKey(value[0])
    ) {
      return [value[0], REMOVED] as T;
    }
    return value.map((item) => scrub(item)) as T;
  }
  if (value !== null && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value)
        .filter(([key]) => !isHeadersKey(key))
        .map(([key, item]) => [key, scrubField(key, item)]),
    ) as T;
  }
  return value;
}

/** Filtro `beforeSend` do Sentry: o último passo antes do erro sair do celular. */
// Rastros do console: `console.log("treino da", nome)` leva texto livre, sem rótulo que o
// filtro reconheça. Eles nunca saem do celular.
function isConsoleBreadcrumb(breadcrumb: Sentry.Breadcrumb): boolean {
  return breadcrumb.category === "console";
}

export function scrubEvent<T extends Sentry.Event>(event: T): T {
  const cleaned = scrub(event);
  if (cleaned.breadcrumbs) {
    cleaned.breadcrumbs = cleaned.breadcrumbs.filter(
      (crumb) => !isConsoleBreadcrumb(crumb),
    );
  }
  if (cleaned.request) {
    // Corpo e cookies nunca saem (os cabeçalhos já saíram no scrub), nem os campos que
    // não parecem sensíveis.
    delete cleaned.request.data;
    delete cleaned.request.cookies;
  }
  // Nenhum dado da conta sai, nem o id interno (é o que a política de privacidade promete).
  delete cleaned.user;
  return cleaned;
}

/**
 * Filtro `beforeBreadcrumb`: descarta os rastros do console e limpa os outros (chamadas à
 * API) assim que são gravados, inclusive a query string da URL da busca (`?q=`). O
 * `scrubEvent` confere de novo no envio.
 */
export function scrubBreadcrumb(
  breadcrumb: Sentry.Breadcrumb,
): Sentry.Breadcrumb | null {
  if (isConsoleBreadcrumb(breadcrumb)) return null;
  return scrub(breadcrumb);
}

/** Ambiente no Sentry: EXPO_PUBLIC_SENTRY_ENVIRONMENT, senão "dev" no Expo Go e "production" no APK. */
export function sentryEnvironment(
  configured: string | undefined,
  isDev: boolean,
): string {
  if (configured) return configured;
  return isDev ? "dev" : "production";
}

/**
 * Liga o Sentry se houver DSN. Os valores padrão precisam ser lidos assim, por extenso:
 * o Expo só troca `process.env.EXPO_PUBLIC_...` pelo valor quando o nome está escrito inteiro.
 */
export function initSentry(
  dsn: string | undefined = process.env.EXPO_PUBLIC_SENTRY_DSN,
  environment: string | undefined = process.env.EXPO_PUBLIC_SENTRY_ENVIRONMENT,
): boolean {
  if (!dsn) return false;
  Sentry.init({
    dsn,
    environment: sentryEnvironment(environment, __DEV__),
    beforeSend: scrubEvent,
    beforeBreadcrumb: scrubBreadcrumb,
    // Primeira barreira; o scrubEvent é a segunda. Sem IP, sem print da tela, sem a
    // árvore de telas (pode ter o e-mail digitado) e sem medição de desempenho.
    sendDefaultPii: false,
    attachScreenshot: false,
    attachViewHierarchy: false,
    tracesSampleRate: 0,
  });
  return true;
}
