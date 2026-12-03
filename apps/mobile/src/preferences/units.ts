/**
 * Unidade de carga (#66). O banco guarda sempre em kg; a conversão acontece só na tela.
 *
 * Em kg mostramos até 3 casas (o que o banco guarda). Em lb mostramos até 2 casas: o erro
 * de guardar com 3 casas em kg é de no máximo 0,0011 lb, então um valor digitado em lb
 * (45, 47,5, anilha de 2,5) volta igual quando a tela converte de novo.
 */
export type WeightUnit = "kg" | "lb";

export const KG_PER_LB = 0.45359237;

function round(value: number, decimals: number) {
  const factor = 10 ** decimals;
  return Math.round((value + Number.EPSILON * Math.sign(value)) * factor) / factor;
}

/** Carga guardada (kg) → número mostrado na unidade da pessoa. */
export function toDisplayWeight(kg: number, unit: WeightUnit): number {
  return unit === "kg" ? round(kg, 3) : round(kg / KG_PER_LB, 2);
}

/** Número digitado na unidade da pessoa → carga para guardar (kg, 3 casas). */
export function toStoredKg(value: number, unit: WeightUnit): number {
  return round(unit === "kg" ? value : value * KG_PER_LB, 3);
}

/** Ex.: `formatWeight(20.412, "lb")` → "45 lb". */
export function formatWeight(kg: number, unit: WeightUnit): string {
  const value = toDisplayWeight(kg, unit);
  const digits = unit === "kg" ? 3 : 2;
  return `${value.toLocaleString("pt-BR", { maximumFractionDigits: digits })} ${unit}`;
}
