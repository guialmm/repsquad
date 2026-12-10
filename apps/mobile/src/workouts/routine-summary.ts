import type { Exercise } from "@/exercises/types";
import { countLabel } from "@/format";

import type { Routine } from "./offline-cache";

const MAX_MUSCLES = 3;

/**
 * Uma linha para o cartão da rotina: "7 exercícios · Peitoral, Ombros, Tríceps +1".
 * Os músculos são os principais dos exercícios, do mais usado para o menos usado. Sem a
 * biblioteca (ou sem músculo conhecido), mostra só o número de exercícios.
 */
export function routineSummary(routine: Routine, library: readonly Exercise[]): string {
  const total = countLabel(routine.exercises.length, "exercício", "exercícios");
  const byId = new Map(library.map((exercise) => [exercise.id, exercise]));

  const uses = new Map<string, number>();
  for (const { exercise_id } of routine.exercises) {
    for (const muscle of byId.get(String(exercise_id))?.primaryMuscles ?? []) {
      uses.set(muscle, (uses.get(muscle) ?? 0) + 1);
    }
  }
  // O sort do JS é estável: em empate, vale a ordem em que o músculo apareceu na rotina.
  const muscles = [...uses].sort((a, b) => b[1] - a[1]).map(([muscle]) => muscle);
  if (muscles.length === 0) return total;

  const hidden = muscles.length - MAX_MUSCLES;
  const list = muscles.slice(0, MAX_MUSCLES).join(", ");
  return `${total} · ${list}${hidden > 0 ? ` +${hidden}` : ""}`;
}
