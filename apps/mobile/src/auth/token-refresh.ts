/**
 * Quando renovar o login (ADR 0024). O token da API vale 30 dias; ao abrir o app, se
 * faltar menos de REFRESH_BEFORE_DAYS para vencer, o app troca por um novo.
 *
 * Aqui só se lê o vencimento (`exp`) do token, sem conferir a assinatura: quem decide se
 * o token vale é a API. Token que não dá para ler nunca é renovado; o /me cuida dele.
 */
export const REFRESH_BEFORE_DAYS = 7;

const DAY_MS = 24 * 60 * 60 * 1000;

function decodeBase64Url(part: string): string {
  const base64 = part.replace(/-/g, "+").replace(/_/g, "/");
  return atob(base64.padEnd(base64.length + ((4 - (base64.length % 4)) % 4), "="));
}

/** Quando o token vence, ou null se ele não for um JWT com `exp`. */
export function tokenExpiresAt(token: string): Date | null {
  const payload = token.split(".")[1];
  if (!payload) return null;
  try {
    const { exp } = JSON.parse(decodeBase64Url(payload)) as { exp?: unknown };
    return typeof exp === "number" && Number.isFinite(exp) ? new Date(exp * 1000) : null;
  } catch {
    return null;
  }
}

/** Renova se o token ainda vale e falta menos de REFRESH_BEFORE_DAYS para vencer. */
export function shouldRefreshToken(token: string, now: Date = new Date()): boolean {
  const expiresAt = tokenExpiresAt(token);
  if (!expiresAt) return false;
  const left = expiresAt.getTime() - now.getTime();
  return left > 0 && left < REFRESH_BEFORE_DAYS * DAY_MS;
}
