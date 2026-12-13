import { buildShareText, exerciseLines } from "@/workouts/share-text";
import type { WorkoutDraft } from "@/workouts/workout-draft";

const start = new Date("2026-12-12T10:00:00.000Z");
const set = (weight_kg: string, reps: number, completed = true) => ({
  set_type: "normal" as const, weight_kg, reps, completed,
});
const draft: WorkoutDraft = {
  client_id: "c1", name: "Treino A", start_time: start.toISOString(), routine_id: null,
  exercises: [
    { exercise_id: 1, load_mode: "total" as const, name: "Supino reto", sets: [set("40", 10), set("45", 8), set("50", 5, false)] },
    { exercise_id: 2, load_mode: "total" as const, name: "Remada curvada", sets: [set("30", 12, false)] },
    { exercise_id: 3, name: "Agachamento", load_mode: "per_side" as const, sets: [set("20", 10)] },
  ],
};

test("monta o texto com duração, volume, séries e só os exercícios com série feita", () => {
  const text = buildShareText(draft, start.getTime() + 45 * 60_000);
  expect(text).toBe([
    "Treino A",
    "Duração 45:00 · Volume 1.160 kg · 3 séries",
    "",
    "Supino reto: 2 séries, melhor 45 kg × 8",
    "Agachamento: 1 série, melhor 20 kg × 10",
    "",
    "Feito no RepSquad",
  ].join("\n"));
});

test("treino sem série feita não lista exercícios", () => {
  const empty = { ...draft, exercises: [draft.exercises[1]] };
  expect(buildShareText(empty, start.getTime() + 60_000)).toBe(
    "Treino A\nDuração 1:00 · Volume 0 kg · 0 séries\n\nFeito no RepSquad",
  );
});

test("série só com repetições ou só com carga não inventa zero nem deixa buraco", () => {
  const loose = (weight_kg: string | null, reps: number | null) => ({
    set_type: "normal" as const, weight_kg, reps, completed: true,
  });
  const mixed: WorkoutDraft = {
    ...draft,
    exercises: [
      { exercise_id: 1, load_mode: "total" as const, name: "Flexão", sets: [loose(null, 12), loose(null, 20)] },
      { exercise_id: 2, load_mode: "total" as const, name: "Farmer walk", sets: [loose("30", null)] },
      { exercise_id: 3, load_mode: "total" as const, name: "Prancha", sets: [loose(null, null)] },
    ],
  };
  expect(exerciseLines(mixed)).toEqual([
    "Flexão: 2 séries, melhor 20 reps",
    "Farmer walk: 1 série, melhor 30 kg",
    "Prancha: 1 série",
  ]);
});
