import { goalProgress, streakText, weekRange, workoutsText } from "@/groups/week";

test("weekRange mostra segunda e domingo no formato dia/mês", () => {
  expect(weekRange("2026-11-30", "2026-12-06")).toBe("30/11 a 06/12");
});

test.each([
  [0, "0 treinos"],
  [1, "1 treino"],
  [2, "2 treinos"],
])("workoutsText(%d) = %j", (count, expected) => {
  expect(workoutsText(count)).toBe(expected);
});

test.each([
  [0, "Nenhuma semana seguida batendo a meta ainda."],
  [1, "1 semana seguida batendo a meta."],
  [5, "5 semanas seguidas batendo a meta."],
])("streakText(%d) = %j", (weeks, expected) => {
  expect(streakText(weeks)).toBe(expected);
});

test.each([
  [0, 6, 0],
  [3, 6, 0.5],
  [6, 6, 1],
  [9, 6, 1], // passou da meta: a barra fica cheia, não estoura
])("goalProgress(%d de %d) = %d", (done, goal, expected) => {
  expect(goalProgress(done, goal)).toBe(expected);
});
