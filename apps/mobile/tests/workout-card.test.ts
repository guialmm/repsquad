/** Resumo de carga, séries e repetições do cartão de treino no Histórico. */
import { formatExerciseStats } from "@/history/formatters";

test("mostra a carga, o total de séries e as repetições por série", () => {
  const sets = Array.from({ length: 4 }, () => ({ weightKg: 110, reps: 8 }));

  expect(formatExerciseStats(sets)).toEqual({ load: "110 kg", setsAndReps: "4 × 8" });
});

test("mostra a variação quando as séries têm cargas ou repetições diferentes", () => {
  const sets = [
    { weightKg: 82.5, reps: 10 },
    { weightKg: 90, reps: 8 },
  ];

  expect(formatExerciseStats(sets)).toEqual({ load: "82,5–90 kg", setsAndReps: "2 × 8–10" });
});

test("trata exercícios sem séries", () => {
  expect(formatExerciseStats([])).toEqual({ load: "—", setsAndReps: "—" });
});
