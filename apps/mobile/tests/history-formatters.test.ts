/**
 * Datas, duração, volume, 1RM estimado e progresso de um exercício no Histórico.
 * O fuso dos testes é fixo em America/Sao_Paulo (tests/global-setup.js).
 */
import {
  buildExerciseProgress,
  calculateEstimated1RM,
  calculateVolumeLoadKg,
  calculateWorkoutVolumeKg,
  formatDuration,
  formatShortDate,
  formatVolumeKg,
  formatWorkoutDate,
} from "@/history/formatters";
import type { WorkoutRecord } from "@/history/types";

describe("datas", () => {
  // 21:30 em UTC é 18:30 em São Paulo.
  test("formatWorkoutDate mostra dia, mês e hora no fuso local", () => {
    expect(formatWorkoutDate("2026-11-24T21:30:00Z")).toBe("24 nov · 18:30");
  });

  test("formatShortDate mostra dia/mês", () => {
    expect(formatShortDate("2026-03-05T12:00:00Z")).toBe("05/03");
  });

  test.each([formatWorkoutDate, formatShortDate])("data inválida volta como veio", (format) => {
    expect(format("ontem")).toBe("ontem");
  });
});

test.each([
  [30, "1 min"], // nunca mostra "0 min"
  [45 * 60, "45 min"],
  [65 * 60, "1h 05min"],
])("formatDuration(%i s) = %s", (seconds, expected) => {
  expect(formatDuration(seconds)).toBe(expected);
});

test("formatVolumeKg preserva a fração e separa milhar no padrão brasileiro", () => {
  expect(formatVolumeKg(12345.6)).toBe("12.345,6 kg");
});

test("calcula o volume de cada série com a carga e as repetições realizadas", () => {
  expect(calculateVolumeLoadKg([
    { weightKg: 50, reps: 10 },
    { weightKg: 50, reps: 10 },
    { weightKg: 50, reps: 10 },
  ])).toBe(1500);
});

test("soma todos os exercícios da sessão, incluindo séries com cargas diferentes", () => {
  expect(calculateWorkoutVolumeKg([
    { sets: [{ weightKg: 40, reps: 10 }, { weightKg: 50, reps: 8 }] },
    { sets: [{ weightKg: 12.5, reps: 12 }] },
    { sets: [] },
  ])).toBe(950);
  expect(calculateWorkoutVolumeKg([])).toBe(0);
});

describe("calculateEstimated1RM (fórmula de Epley)", () => {
  test.each([
    [100, 1, 100],
    [100, 10, 133.3],
    [60, 8, 76],
  ])("%i kg × %i reps ≈ %f kg", (weight, reps, expected) => {
    expect(calculateEstimated1RM(weight, reps)).toBe(expected);
  });

  test.each([
    [0, 10],
    [100, 0],
  ])("carga ou reps zerada dá 0 (%i kg × %i)", (weight, reps) => {
    expect(calculateEstimated1RM(weight, reps)).toBe(0);
  });
});

describe("buildExerciseProgress", () => {
  const workout = (id: string, startedAt: string, sets: [number, number][]): WorkoutRecord => ({
    id,
    title: `Treino ${id}`,
    startedAt,
    durationSeconds: 3600,
    exercises: [
      {
        exerciseId: "supino",
        exerciseName: "Supino reto",
        sets: sets.map(([weightKg, reps], i) => ({ id: `${id}-${i}`, setNumber: i + 1, weightKg, reps })),
      },
    ],
  });

  // Fora de ordem de propósito: a função ordena por data.
  const workouts = [
    workout("B", "2026-11-20T12:00:00Z", [[80, 8], [85, 5]]),
    workout("A", "2026-11-10T12:00:00Z", [[70, 8]]),
  ];

  test("monta o gráfico em ordem cronológica com o melhor 1RM de cada treino", () => {
    const { exerciseName, points } = buildExerciseProgress(workouts, "supino");

    expect(exerciseName).toBe("Supino reto");
    expect(points.map((p) => [p.dateLabel, p.estimated1RM, p.bestSetLabel])).toEqual([
      ["10/11", 88.7, "70 kg × 8"],
      ["20/11", 101.3, "80 kg × 8"],
    ]);
  });

  test("guarda o recorde de carga por número de repetições", () => {
    const { repRecords } = buildExerciseProgress(workouts, "supino");

    expect(repRecords).toEqual([
      { reps: 5, weightKg: 85, dateLabel: "20/11" },
      { reps: 8, weightKg: 80, dateLabel: "20/11" },
    ]);
  });

  test("o histórico vem do mais recente para o mais antigo", () => {
    const { history } = buildExerciseProgress(workouts, "supino");

    expect(history.map((h) => h.workoutId)).toEqual(["B", "A"]);
  });

  test("exercício que não aparece em nenhum treino volta vazio", () => {
    expect(buildExerciseProgress(workouts, "agachamento")).toEqual({
      exerciseName: null,
      points: [],
      repRecords: [],
      history: [],
    });
  });
});
