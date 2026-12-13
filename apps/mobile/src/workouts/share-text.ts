import { formatElapsed } from "@/format";
import { formatVolumeKg } from "@/history/formatters";
import { formatSetWeight } from "@/routines/draft";

import { summarizeWorkout, type WorkoutDraft } from "./workout-draft";

/** Uma linha por exercício com série feita: "Supino: 2 séries, melhor 45 kg × 8". */
export function exerciseLines(draft: WorkoutDraft): string[] {
  const lines: string[] = [];
  for (const { name, sets: all } of draft.exercises) {
    const done = all.filter(({ completed }) => completed);
    if (!done.length) continue;
    const best = done.reduce((a, b) => {
      const heavier = Number(b.weight_kg ?? 0) - Number(a.weight_kg ?? 0);
      return (heavier || (b.reps ?? 0) - (a.reps ?? 0)) > 0 ? b : a;
    });
    const weight = formatSetWeight(best.weight_kg);
    const bestText = weight && best.reps != null ? `${weight} kg × ${best.reps}` : weight ? `${weight} kg` : best.reps != null ? `${best.reps} reps` : "";
    lines.push(`${name}: ${done.length} ${done.length === 1 ? "série" : "séries"}${bestText ? `, melhor ${bestText}` : ""}`);
  }
  return lines;
}

/** Texto do treino para a folha de compartilhar do sistema (WhatsApp, Instagram, notas...). */
export function buildShareText(draft: WorkoutDraft, endTime: number): string {
  const { elapsed, volume, sets } = summarizeWorkout(draft, endTime);
  const lines = [
    draft.name,
    `Duração ${formatElapsed(elapsed)} · Volume ${formatVolumeKg(volume)} · ${sets} ${sets === 1 ? "série" : "séries"}`,
    "",
  ];
  lines.push(...exerciseLines(draft));
  if (lines[lines.length - 1] !== "") lines.push("");
  lines.push("Feito no RepSquad");
  return lines.join("\n");
}
