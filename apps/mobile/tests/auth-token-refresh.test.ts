import { REFRESH_BEFORE_DAYS, shouldRefreshToken, tokenExpiresAt } from "@/auth/token-refresh";

import { daysFromNow, fakeJwt } from "./helpers/jwt";

const now = new Date("2026-12-05T12:00:00Z");

test("lê o vencimento do token", () => {
  expect(tokenExpiresAt(fakeJwt(daysFromNow(10, now)))).toEqual(daysFromNow(10, now));
});

test.each([
  ["faltam 5 dias", 5, true],
  ["falta menos de 1 hora", 0.01, true],
  ["faltam pouco menos de 7 dias", REFRESH_BEFORE_DAYS - 0.01, true],
  ["faltam exatamente 7 dias", REFRESH_BEFORE_DAYS, false],
  ["faltam 20 dias", 20, false],
  ["já venceu", -1, false],
])("renova quando falta pouco para vencer: %s", (_case, days, expected) => {
  expect(shouldRefreshToken(fakeJwt(daysFromNow(days, now)), now)).toBe(expected);
});

test.each([
  ["texto que não é JWT", "token-de-teste"],
  ["payload que não é JSON", "a.bm9wZQ.c"],
  ["sem exp", fakeJwt(daysFromNow(1, now), { exp: undefined })],
  ["exp que não é número", fakeJwt(daysFromNow(1, now), { exp: "amanhã" })],
])("não renova um token que não dá para ler: %s", (_case, token) => {
  expect(tokenExpiresAt(token)).toBeNull();
  expect(shouldRefreshToken(token, now)).toBe(false);
});
