/**
 * Regras dos campos do modo turma, iguais às da API (app/groups/schemas.py), para avisar
 * na hora em vez de esperar o 422.
 */

// Sem 0, O, 1, I e L: letras e números que se confundem quando alguém dita o código.
const INVITE_CODE = /^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{8}$/;

export const GROUP_NAME_MAX_LENGTH = 50;
export const MIN_WEEKLY_GOAL = 1;
export const MAX_WEEKLY_GOAL = 100;
export const DEFAULT_WEEKLY_GOAL = 6;

/** Aceita o código como a pessoa digitou ou colou: com espaços, hífen ou minúsculas. */
export function normalizeInviteCode(typed: string): string {
  return typed.replace(/[\s-]/g, "").toUpperCase();
}

export function isValidInviteCode(code: string): boolean {
  return INVITE_CODE.test(code);
}

/** Meta de treinos do grupo por semana: número inteiro de 1 a 100, ou null. */
export function parseWeeklyGoal(typed: string): number | null {
  const text = typed.trim();
  if (!/^\d+$/.test(text)) return null;
  const goal = Number(text);
  return goal >= MIN_WEEKLY_GOAL && goal <= MAX_WEEKLY_GOAL ? goal : null;
}
