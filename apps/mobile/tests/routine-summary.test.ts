import type { Exercise } from "@/exercises/types";
import type { Routine } from "@/workouts/offline-cache";
import { routineSummary } from "@/workouts/routine-summary";

function exercise(id: number, primaryMuscles: string[], secondaryMuscles: string[] = []): Exercise {
  return { id: String(id), name: `Exercício ${id}`, equipment: "Máquina", primaryMuscles, secondaryMuscles, isCustom: false };
}

function routineWith(...ids: number[]) {
  return { exercises: ids.map((exercise_id) => ({ exercise_id })) } as unknown as Routine;
}

test("mostra o número de exercícios e os músculos principais, do mais usado para o menos", () => {
  const library = [
    exercise(1, ["Peitoral"]), exercise(2, ["Peitoral"]), exercise(3, ["Ombros"]),
    exercise(4, ["Tríceps"]), exercise(5, ["Tríceps"]), exercise(6, ["Tríceps"]),
  ];
  expect(routineSummary(routineWith(1, 2, 3, 4, 5, 6), library)).toBe(
    "6 exercícios · Tríceps, Peitoral, Ombros",
  );
});

test("com mais de três músculos, mostra três e quantos ficaram de fora", () => {
  const library = [
    exercise(1, ["Peitoral"]), exercise(2, ["Ombros"]), exercise(3, ["Tríceps"]),
    exercise(4, ["Bíceps"]), exercise(5, ["Dorsais"]),
  ];
  expect(routineSummary(routineWith(1, 2, 3, 4, 5), library)).toBe(
    "5 exercícios · Peitoral, Ombros, Tríceps +2",
  );
});

test("usa só o músculo principal e não repete o mesmo músculo", () => {
  const library = [exercise(1, ["Peitoral", "Ombros"], ["Tríceps"]), exercise(2, ["Peitoral"])];
  expect(routineSummary(routineWith(1, 2), library)).toBe("2 exercícios · Peitoral, Ombros");
});

test("usa o singular com um exercício", () => {
  expect(routineSummary(routineWith(1), [exercise(1, ["Peitoral"])])).toBe("1 exercício · Peitoral");
});

test("sem a biblioteca ou sem músculo conhecido, mostra só o número de exercícios", () => {
  expect(routineSummary(routineWith(1, 2), [])).toBe("2 exercícios");
  expect(routineSummary(routineWith(1, 2), [exercise(1, []), exercise(2, [])])).toBe("2 exercícios");
});

test("rotina sem exercícios", () => {
  expect(routineSummary(routineWith(), [])).toBe("0 exercícios");
});
