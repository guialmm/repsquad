/** JWT de mentira para os testes: só o `exp` importa para o app (a assinatura é da API). */
export function fakeJwt(expiresAt: Date, extra: Record<string, unknown> = {}): string {
  const part = (value: unknown) =>
    btoa(JSON.stringify(value)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  const payload = { sub: "17", sv: 0, exp: Math.floor(expiresAt.getTime() / 1000), ...extra };
  return `${part({ alg: "HS256", typ: "JWT" })}.${part(payload)}.assinatura`;
}

export function daysFromNow(days: number, now = new Date()): Date {
  return new Date(now.getTime() + days * 24 * 60 * 60 * 1000);
}
