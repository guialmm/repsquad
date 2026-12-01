import type { Exercise, ExerciseCatalog, ExerciseFilters, ExercisePage, ExerciseSummary } from "./types";

export const DEFAULT_PAGE_SIZE = 20;

export function normalizeText(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

export function filterExercises(exercises: Exercise[], filters: ExerciseFilters): Exercise[] {
  const query = normalizeText(filters.search);

  return exercises.filter((exercise) => {
    if (filters.muscle) {
      const matchesMuscle =
        exercise.primaryMuscles.includes(filters.muscle) ||
        exercise.secondaryMuscles.includes(filters.muscle);
      if (!matchesMuscle) return false;
    }

    if (filters.equipment && exercise.equipment !== filters.equipment) {
      return false;
    }

    if (query) {
      const matchesName = normalizeText(exercise.name).includes(query);
      if (!matchesName) return false;
    }

    return true;
  });
}

export function getFilterGroups(options: ExerciseCatalog["muscles"]): string[] {
  return [...new Set(options.map(({ group }) => group))];
}

export function buildExerciseQueryParams(
  filters: ExerciseFilters,
  catalog: ExerciseCatalog,
  page: number = 1,
  pageSize: number = DEFAULT_PAGE_SIZE,
): URLSearchParams {
  const params = new URLSearchParams();
  params.set("page", String(Math.max(1, Math.trunc(page))));
  params.set("limit", String(Math.min(100, Math.max(1, Math.trunc(pageSize)))));

  const search = filters.search.trim();
  if (search) params.set("q", search);

  for (const option of catalog.muscles) {
    if (option.group === filters.muscle) params.append("muscle", option.code);
  }
  for (const option of catalog.equipment) {
    if (option.group === filters.equipment) params.append("equipment", option.code);
  }
  return params;
}

export function hasMoreExercises({ page, limit, total }: Pick<ExercisePage, "page" | "limit" | "total">) {
  return page * limit < total;
}

export function toExercise(item: ExerciseSummary, catalog: ExerciseCatalog): Exercise {
  function muscleLabels(codes: readonly string[]) {
    return [...new Set(codes.map((code) =>
      catalog.muscles.find((option) => option.code === code)?.label ?? code
    ))];
  }

  return {
    id: String(item.id),
    name: item.name,
    equipment: catalog.equipment.find((option) => option.code === item.equipment)?.label
      ?? item.equipment
      ?? "Não informado",
    primaryMuscles: muscleLabels(item.primary_muscles),
    secondaryMuscles: muscleLabels(item.secondary_muscles),
    imageUrl: item.image_url ?? undefined,
    isCustom: item.is_custom,
  };
}
