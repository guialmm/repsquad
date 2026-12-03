import { isValidInviteCode, normalizeInviteCode, parseWeeklyGoal } from "@/groups/form";

describe("normalizeInviteCode", () => {
  test.each([
    ["abcd2345", "ABCD2345"],
    ["  ABCD 2345 ", "ABCD2345"],
    ["abcd-2345", "ABCD2345"],
    ["", ""],
  ])("%j vira %j", (typed, expected) => {
    expect(normalizeInviteCode(typed)).toBe(expected);
  });
});

describe("isValidInviteCode", () => {
  test("aceita 8 caracteres do alfabeto do convite", () => {
    expect(isValidInviteCode("ABCD2345")).toBe(true);
  });

  test.each([
    ["curto", "ABCD234"],
    ["longo", "ABCD23456"],
    ["letra O, que confunde com zero", "ABCDO234"],
    ["letra I, que confunde com um", "ABCDI234"],
    ["número 0", "ABCD0234"],
    ["número 1", "ABCD1234"],
    ["minúscula (normalize antes)", "abcd2345"],
  ])("recusa código %s", (_reason, code) => {
    expect(isValidInviteCode(code)).toBe(false);
  });
});

describe("parseWeeklyGoal", () => {
  test.each([
    ["6", 6],
    [" 12 ", 12],
    ["1", 1],
    ["100", 100],
  ])("%j vira %d", (typed, expected) => {
    expect(parseWeeklyGoal(typed)).toBe(expected);
  });

  test.each(["", "0", "101", "-3", "2.5", "seis", "6a"])("recusa %j", (typed) => {
    expect(parseWeeklyGoal(typed)).toBeNull();
  });
});
