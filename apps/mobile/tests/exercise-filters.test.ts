/** Filtro, paginação e parâmetros de busca da biblioteca de exercícios. */
import {
  buildExerciseQueryParams,
  filterExercises,
  normalizeText,
  getFilterGroups,
  hasMoreExercises,
  toExercise,
} from "@/exercises/filters";
import type { Exercise } from "@/exercises/types";

function exercise(overrides: Partial<Exercise>): Exercise {
  return {
    id: overrides.name ?? "x",
    name: "Exercício",
    equipment: "Barra",
    primaryMuscles: ["Peito"],
    secondaryMuscles: [],
    isCustom: false,
    ...overrides,
  };
}

const SUPINO = exercise({ name: "Supino reto com barra", primaryMuscles: ["Peito"], secondaryMuscles: ["Tríceps"] });
const ELEVACAO = exercise({ name: "Elevação lateral", equipment: "Halter", primaryMuscles: ["Ombros"] });
const AGACHAMENTO = exercise({ name: "Agachamento livre", primaryMuscles: ["Pernas"] });
const ALL = [SUPINO, ELEVACAO, AGACHAMENTO];
const NO_FILTERS = { search: "", muscle: null, equipment: null };

test("normalizeText tira acento, espaços nas pontas e maiúsculas", () => {
  expect(normalizeText("  ELEVAÇÃO Pélvica ")).toBe("elevacao pelvica");
});

describe("filterExercises", () => {
  test("sem filtro devolve todos", () => {
    expect(filterExercises(ALL, NO_FILTERS)).toEqual(ALL);
  });

  test("busca pelo nome sem ligar para acento nem maiúscula", () => {
    expect(filterExercises(ALL, { ...NO_FILTERS, search: "ELEVACAO" })).toEqual([ELEVACAO]);
  });

  test("músculo vale como primário ou secundário", () => {
    expect(filterExercises(ALL, { ...NO_FILTERS, muscle: "Tríceps" })).toEqual([SUPINO]);
  });

  test("equipamento e busca juntos precisam bater os dois", () => {
    const filters = { search: "supino", muscle: null, equipment: "Halter" as const };
    expect(filterExercises(ALL, filters)).toEqual([]);
  });
});

const catalog = {
  muscles: [
    { code: "chest", label: "Peitoral", group: "Peito" },
    { code: "quadriceps", label: "Quadríceps", group: "Pernas" },
    { code: "glutes", label: "Glúteos", group: "Pernas" },
  ],
  equipment: [
    { code: "barbell", label: "Barra", group: "Barra" },
    { code: "e-z curl bar", label: "Barra W", group: "Barra" },
  ],
};

test("envia os códigos de todos os filtros do grupo e conserva a busca", () => {
  const query = buildExerciseQueryParams(
    { search: "  elevação pélvica  ", muscle: "Pernas", equipment: "Barra" },
    catalog,
    2,
  );
  expect(query.get("q")).toEqual("elevação pélvica");
  expect(query.getAll("muscle")).toEqual(["quadriceps", "glutes"]);
  expect(query.getAll("equipment")).toEqual(["barbell", "e-z curl bar"]);
  expect(query.get("page")).toEqual("2");
  expect(query.get("limit")).toEqual("20");
  expect(getFilterGroups(catalog.muscles)).toEqual(["Peito", "Pernas"]);
});

test("ignora filtros sem seleção e aplica os limites da API", () => {
  const query = buildExerciseQueryParams({ search: " ", muscle: null, equipment: null }, catalog, 0, 500);
  expect(query.toString()).toEqual("page=1&limit=100");
  expect(hasMoreExercises({ page: 2, limit: 20, total: 41 })).toEqual(true);
  expect(hasMoreExercises({ page: 2, limit: 20, total: 40 })).toEqual(false);
  expect(hasMoreExercises({ page: 1, limit: 20, total: 0 })).toEqual(false);
});

test("traduz os rótulos do detalhe, preserva a imagem e converte o ID da API", () => {
  const exercise = toExercise({
    id: 123,
    name: "Agachamento",
    equipment: "e-z curl bar",
    primary_muscles: ["quadriceps", "quadriceps"],
    secondary_muscles: ["glutes"],
    image_url: "https://example.com/exercise.jpg",
    is_custom: false,
  }, catalog);

  expect(exercise).toEqual({
    id: "123",
    name: "Agachamento",
    equipment: "Barra W",
    primaryMuscles: ["Quadríceps"],
    secondaryMuscles: ["Glúteos"],
    imageUrl: "https://example.com/exercise.jpg",
    isCustom: false,
  });
});

test("trata equipamento e imagem ausentes", () => {
  const exercise = toExercise({
    id: 2,
    name: "Exercício",
    equipment: null,
    primary_muscles: [],
    secondary_muscles: [],
    image_url: null,
    is_custom: false,
  }, catalog);
  expect(exercise.equipment).toEqual("Não informado");
  expect(exercise.imageUrl).toEqual(undefined);
});
