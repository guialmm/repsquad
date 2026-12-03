/** Textos da meta semanal e da sequência do grupo (GET /groups/{id}/week). */
import { countLabel } from "@/format";

function dayMonth(isoDate: string): string {
  const [, month, day] = isoDate.split("-");
  return `${day}/${month}`;
}

/** As datas já vêm em Brasília pela API: só troca o formato, sem passar por fuso. */
export function weekRange(start: string, end: string): string {
  return `${dayMonth(start)} a ${dayMonth(end)}`;
}

export function workoutsText(count: number): string {
  return countLabel(count, "treino", "treinos");
}

export function streakText(weeks: number): string {
  if (weeks === 0) return "Nenhuma semana seguida batendo a meta ainda.";
  return weeks === 1
    ? "1 semana seguida batendo a meta."
    : `${weeks} semanas seguidas batendo a meta.`;
}

/** Fração da meta feita, de 0 a 1, para a barra de progresso. */
export function goalProgress(done: number, goal: number): number {
  return goal > 0 ? Math.min(done / goal, 1) : 0;
}
