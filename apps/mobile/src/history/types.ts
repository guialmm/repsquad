export type LoadMode = "total" | "per_side";

export type WorkoutSetItem = {
  id: string;
  setNumber: number;
  weightKg: number | null;
  reps: number | null;
  setType?: "normal" | "warmup" | "failure" | "drop";
  isPr?: boolean;
  loadMode?: LoadMode;
};

export type WorkoutExerciseItem = {
  exerciseId: string;
  exerciseName: string;
  sets: WorkoutSetItem[];
  loadMultiplier?: number;
};

export type WorkoutRecord = {
  id: string;
  title: string;
  startedAt: string;
  durationSeconds: number;
  exercises: WorkoutExerciseItem[];
};

export type ExerciseChartPoint = {
  workoutId: string;
  dateLabel: string;
  estimated1RM: number;
  bestSetLabel: string;
};

export type ExerciseRepRecord = {
  reps: number;
  weightKg: number;
  dateLabel: string;
};

export type ExerciseSessionEntry = {
  workoutId: string;
  workoutTitle: string;
  dateLabel: string;
  sets: WorkoutSetItem[];
};
