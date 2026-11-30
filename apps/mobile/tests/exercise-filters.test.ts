/** Filtro, paginação e parâmetros de busca da biblioteca de exercícios. */
import {
  buildExerciseQueryParams,
  filterExercises,
  normalizeText,
  paginateExercises,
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

describe("paginateExercises", () => {
  const many = Array.from({ length: 5 }, (_, i) => exercise({ name: `E${i}` }));

  test("devolve as páginas carregadas até agora", () => {
    expect(paginateExercises(many, 2, 2)).toHaveLength(4);
  });

  test("página 0 ou negativa vira a primeira", () => {
    expect(paginateExercises(many, 0, 2)).toHaveLength(2);
  });
});

describe("buildExerciseQueryParams", () => {
  test("monta só os parâmetros preenchidos", () => {
    expect(buildExerciseQueryParams(NO_FILTERS)).toEqual({ page: "1", limit: "20" });
  });

  test("leva busca (sem espaços nas pontas), músculo e equipamento", () => {
    const filters = { search: "  supino ", muscle: "Peito" as const, equipment: "Barra" as const };
    expect(buildExerciseQueryParams(filters, 3, 10)).toEqual({
      page: "3",
      limit: "10",
      q: "supino",
      muscle: "Peito",
      equipment: "Barra",
    });
  });
});
