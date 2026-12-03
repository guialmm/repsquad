/** Textos e medidas do gráfico de séries por grupo muscular (GET /stats/weekly-sets). */
import type { components } from "@/api/schema";

export type WeekSets = components["schemas"]["WeekSets"];

/** Secundário vale 0,5 série, então o total pode ter meia série. */
export function formatSets(sets: number): string {
  const value = sets.toLocaleString("pt-BR", { maximumFractionDigits: 1 });
  return `${value} ${sets <= 1 ? "série" : "séries"}`;
}

/** A API manda a segunda-feira já em Brasília ("2026-11-30"): só troca o formato. */
export function weekLabel(weekStart: string): string {
  const [year, month, day] = weekStart.split("-");
  return `Semana de ${day}/${month}/${year}`;
}

export function sortWeeksNewestFirst(weeks: WeekSets[]): WeekSets[] {
  return [...weeks].sort((a, b) => b.week_start.localeCompare(a.week_start));
}

/** Largura da barra, de 0 a 1, em relação ao grupo com mais séries na semana. */
export function barFraction(sets: number, max: number): number {
  return max > 0 ? Math.min(sets / max, 1) : 0;
}
