import assert from "node:assert/strict";
import test from "node:test";

import { formatExerciseStats } from "../src/history/formatters.ts";

test("mostra a carga, o total de séries e as repetições por série", () => {
  const sets = Array.from({ length: 4 }, () => ({ weightKg: 110, reps: 8 }));
  assert.deepEqual(formatExerciseStats(sets), { load: "110 kg", setsAndReps: "4 × 8" });
});

test("mostra a variação quando as séries têm cargas ou repetições diferentes", () => {
  const sets = [{ weightKg: 82.5, reps: 10 }, { weightKg: 90, reps: 8 }];
  assert.deepEqual(formatExerciseStats(sets), { load: "82,5–90 kg", setsAndReps: "2 × 8–10" });
});

test("trata exercícios sem séries", () => {
  assert.deepEqual(formatExerciseStats([]), { load: "—", setsAndReps: "—" });
});
