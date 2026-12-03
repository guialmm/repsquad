import {
  canGroupWithNext, draftExercises, emptySet, groupWithNext, moveExercise, moveItem,
  removeExercise, routineInput, ungroup, type DraftExercise,
} from "@/routines/draft";

const entry = (id: number, superset: number | null = null): DraftExercise => ({
  key: id, id, name: `Exercício ${id}`, superset, rest: "", sets: [emptySet(id)],
});

test("reordena rotinas sem alterar a lista original ou passar do limite", () => {
  const ids = [1, 2, 3];
  expect(moveItem(ids, 1, -1)).toEqual([2, 1, 3]);
  expect(moveItem(ids, 0, -1)).toBe(ids);
  expect(ids).toEqual([1, 2, 3]);
});

test("reordena exercícios dentro do superset e move o bloco para outra posição", () => {
  const list = [entry(1), entry(2, 7), entry(3, 7), entry(4)];
  expect(moveExercise(list, 1, 1).map(({ id }) => id)).toEqual([1, 3, 2, 4]);
  expect(moveExercise(list, 2, 1).map(({ id }) => id)).toEqual([1, 4, 2, 3]);
  expect(moveExercise(list, 3, -1).map(({ id }) => id)).toEqual([1, 4, 2, 3]);
  expect(moveExercise(list, 0, -1)).toBe(list);
});

test("agrupa exercícios consecutivos, une blocos e desfaz o superset ao ficar só um", () => {
  const list = [entry(1), entry(2), entry(3, 1), entry(4, 1)];
  const grouped = groupWithNext(list, 0);
  expect(grouped.map(({ superset }) => superset)).toEqual([2, 2, 1, 1]);
  expect(canGroupWithNext(grouped, 0)).toBe(true);
  expect(canGroupWithNext(grouped, 1)).toBe(false);
  expect(groupWithNext(grouped, 0).map(({ superset }) => superset)).toEqual([2, 2, 2, 2]);
  expect(groupWithNext(grouped, 2)).toBe(grouped);
  expect(removeExercise(grouped, 1).map(({ superset }) => superset)).toEqual([null, 1, 1]);
  expect(ungroup(grouped, 2).map(({ superset }) => superset)).toEqual([null, null, 1, 1]);
});

test("preserva os campos da API ao editar e aceita vírgula decimal nas séries", () => {
  const [exercise] = draftExercises({
    id: 1, name: "A", folder_id: 2, position: 0,
    exercises: [{
      exercise_id: 10, rest_seconds: 90, superset_id: null,
      sets: [{ set_type: "failure", weight_kg: "42.500", reps: 8, rpe: "9.5" }],
    }],
  }, new Map([[10, "Supino"]]), () => 1);
  expect(exercise.sets[0].weight).toBe("42,5");
  const input = routineInput(" A ", 2, [{
    ...exercise, sets: [{ ...exercise.sets[0], weight: "47,5" }, emptySet(2)],
  }]);
  expect(input).toEqual({
    name: "A", folder_id: 2, exercises: [{
      exercise_id: 10, superset_id: null, rest_seconds: 90,
      sets: [
        { set_type: "failure", weight_kg: 47.5, reps: 8, rpe: 9.5 },
        { set_type: "normal", weight_kg: null, reps: null, rpe: null },
      ],
    }],
  });
});

test("não envia nome vazio ou valores fora dos limites da API", () => {
  expect(() => routineInput(" ", null, [])).toThrow("Informe o nome da rotina.");
  expect(() => routineInput("A", null, [{ ...entry(1), rest: "-3" }])).toThrow("Descanso inválido");
  expect(() => routineInput("A", null, [{
    ...entry(1), sets: [{ ...emptySet(1), reps: "5,5" }],
  }])).toThrow("Repetições da série 1");
  expect(() => routineInput("A", null, [{
    ...entry(1), sets: [{ ...emptySet(1), weight: "3,0001" }],
  }])).toThrow("Carga da série 1");
});
