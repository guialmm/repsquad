import type { components } from "@/api/schema";

export type ExerciseCatalog = components["schemas"]["ExerciseFilters"];
export type ExercisePage = components["schemas"]["ExercisePage"];
export type ExerciseSummary = components["schemas"]["ExerciseSummary"];

export const MUSCLE_GROUPS = [
  "Peito",
  "Costas",
  "Pernas",
  "Ombros",
  "Bíceps",
  "Tríceps",
  "Core",
] as const;

export const EQUIPMENT_LIST = [
  "Barra",
  "Halter",
  "Máquina",
  "Cabo",
  "Peso corporal",
] as const;

export type MuscleGroup = (typeof MUSCLE_GROUPS)[number];
export type Equipment = (typeof EQUIPMENT_LIST)[number];

export type Exercise = {
  id: string;
  name: string;
  equipment: string;
  primaryMuscles: string[];
  secondaryMuscles: string[];
  imageUrl?: string;
  isCustom: boolean;
  instructions?: string[];
};

export type ExerciseFilters = {
  search: string;
  muscle: string | null;
  equipment: string | null;
};
