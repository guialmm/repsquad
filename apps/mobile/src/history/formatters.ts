import type {
  ExerciseChartPoint,
  ExerciseRepRecord,
  ExerciseSessionEntry,
  LoadMode,
  WorkoutRecord,
  WorkoutSetItem,
} from "./types";

const MONTHS_PT = [
  "jan",
  "fev",
  "mar",
  "abr",
  "mai",
  "jun",
  "jul",
  "ago",
  "set",
  "out",
  "nov",
  "dez",
];

function pad2(value: number): string {
  return String(value).padStart(2, "0");
}

export function formatWorkoutDate(isoDate: string): string {
  const date = new Date(isoDate);
  if (Number.isNaN(date.getTime())) return isoDate;
  const day = pad2(date.getDate());
  const month = MONTHS_PT[date.getMonth()] ?? "";
  const hours = pad2(date.getHours());
  const minutes = pad2(date.getMinutes());
  return `${day} ${month} · ${hours}:${minutes}`;
}

export function formatShortDate(isoDate: string): string {
  const date = new Date(isoDate);
  if (Number.isNaN(date.getTime())) return isoDate;
  return `${pad2(date.getDate())}/${pad2(date.getMonth() + 1)}`;
}

export function workoutDuration(start: string, end: string) {
  return Math.max(0, (Date.parse(end) - Date.parse(start)) / 1000);
}

export function formatDuration(seconds: number): string {
  const totalMinutes = Math.max(1, Math.round(seconds / 60));
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  if (hours === 0) return `${minutes} min`;
  return `${hours}h ${pad2(minutes)}min`;
}

type SetLoad = Pick<WorkoutSetItem, "weightKg" | "reps">;

export function calculateVolumeLoadKg(sets: readonly SetLoad[], loadMultiplier = 1): number {
  return sets.reduce((total, set) => total + (set.weightKg ?? 0) * (set.reps ?? 0), 0) * loadMultiplier;
}

export function calculateWorkoutVolumeKg(
  exercises: readonly { sets: readonly SetLoad[]; loadMultiplier?: number }[],
): number {
  return exercises.reduce(
    (total, exercise) => total + calculateVolumeLoadKg(exercise.sets, exercise.loadMultiplier), 0,
  );
}

export function formatVolumeKg(volumeKg: number): string {
  return `${volumeKg.toLocaleString("pt-BR", { maximumFractionDigits: 3 })} kg`;
}

export function calculateEstimated1RM(weightKg: number, reps: number): number {
  if (weightKg <= 0 || reps <= 0) return 0;
  if (reps === 1) return Math.round(weightKg * 10) / 10;
  return Math.round(weightKg * (1 + reps / 30) * 10) / 10;
}

export function buildExerciseProgress(
  workouts: Pick<WorkoutRecord, "id" | "title" | "startedAt" | "exercises">[],
  exerciseId: string,
  loadMode?: LoadMode,
): {
  exerciseName: string | null;
  points: ExerciseChartPoint[];
  repRecords: ExerciseRepRecord[];
  history: ExerciseSessionEntry[];
} {
  let exerciseName: string | null = null;
  const points: ExerciseChartPoint[] = [];
  const history: ExerciseSessionEntry[] = [];
  const bestByReps = new Map<number, ExerciseRepRecord>();

  const chronological = [...workouts].sort(
    (a, b) => new Date(a.startedAt).getTime() - new Date(b.startedAt).getTime(),
  );

  for (const workout of chronological) {
    const match = workout.exercises.find((ex) => ex.exerciseId === exerciseId);
    if (!match || match.sets.length === 0) continue;

    exerciseName = match.exerciseName;
    const dateLabel = formatShortDate(workout.startedAt);

    let best1RM = 0;
    let bestSetLabel = "";

    for (const set of match.sets) {
      if (set.setType === "warmup" || !set.weightKg || !set.reps) continue;
      if (loadMode && (set.loadMode ?? "total") !== loadMode) continue;
      const est1RM = calculateEstimated1RM(set.weightKg, set.reps);
      if (est1RM > best1RM) {
        best1RM = est1RM;
        bestSetLabel = `${set.weightKg} kg × ${set.reps}`;
      }

      const existing = bestByReps.get(set.reps);
      if (!existing || set.weightKg > existing.weightKg) {
        bestByReps.set(set.reps, {
          reps: set.reps,
          weightKg: set.weightKg,
          dateLabel,
        });
      }
    }

    if (best1RM > 0) {
      points.push({ workoutId: workout.id, dateLabel, estimated1RM: best1RM, bestSetLabel });
    }

    history.unshift({
      workoutId: workout.id,
      workoutTitle: workout.title,
      dateLabel: formatWorkoutDate(workout.startedAt),
      sets: match.sets,
    });
  }

  const repRecords = Array.from(bestByReps.values()).sort((a, b) => a.reps - b.reps);

  return { exerciseName, points, repRecords, history };
}

export function formatExerciseStats(sets: readonly SetLoad[]) {
  if (sets.length === 0) return { load: "—", setsAndReps: "—" };

  function formatRange(values: number[]) {
    const min = Math.min(...values);
    const max = Math.max(...values);
    const start = min.toLocaleString("pt-BR");
    return min === max ? start : `${start}–${max.toLocaleString("pt-BR")}`;
  }

  const weights = sets.flatMap(({ weightKg }) => weightKg == null ? [] : [weightKg]);
  const reps = sets.flatMap((set) => set.reps == null ? [] : [set.reps]);
  return {
    load: weights.length ? `${formatRange(weights)} kg` : "—",
    setsAndReps: `${sets.length} × ${reps.length ? formatRange(reps) : "—"}`,
  };
}
