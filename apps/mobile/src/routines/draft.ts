import type { components } from "@/api/schema";

import type { Routine, RoutineInput } from "./api";

type Target = components["schemas"]["SetInput-Input"];
export type SetType = NonNullable<Target["set_type"]>;
export type DraftSet = { key: number; type: SetType; weight: string; reps: string; rpe: string };
export type DraftExercise = {
  key: number;
  id: number;
  name: string;
  superset: number | null;
  rest: string;
  sets: DraftSet[];
};

export function emptySet(key: number): DraftSet {
  return { key, type: "normal", weight: "", reps: "", rpe: "" };
}

export function formatSetWeight(weight: Target["weight_kg"]): string {
  if (weight == null) return "";
  return Number(weight).toLocaleString("pt-BR", {
    maximumFractionDigits: 3,
    useGrouping: false,
  });
}

export function draftExercises(
  routine: Routine,
  names: ReadonlyMap<number, string>,
  nextKey: () => number,
): DraftExercise[] {
  return routine.exercises.map((entry) => ({
    key: nextKey(),
    id: entry.exercise_id,
    name: names.get(entry.exercise_id) ?? `Exercício #${entry.exercise_id}`,
    superset: entry.superset_id ?? null,
    rest: String(entry.rest_seconds ?? ""),
    sets: (entry.sets ?? []).map((set) => ({
      key: nextKey(),
      type: set.set_type ?? "normal",
      weight: formatSetWeight(set.weight_kg),
      reps: String(set.reps ?? ""),
      rpe: String(set.rpe ?? ""),
    })),
  }));
}

type ExerciseOrder = { superset: number | null };

function bounds(entries: ExerciseOrder[], index: number): [number, number] {
  const group = entries[index].superset;
  let start = index;
  let end = index + 1;
  if (group !== null) {
    while (entries[start - 1]?.superset === group) start--;
    while (entries[end]?.superset === group) end++;
  }
  return [start, end];
}

export function moveItem<T>(items: T[], index: number, direction: -1 | 1): T[] {
  const destination = index + direction;
  if (index < 0 || index >= items.length || destination < 0 || destination >= items.length) return items;
  const moved = [...items];
  [moved[index], moved[destination]] = [moved[destination], moved[index]];
  return moved;
}

export function moveExercise<T extends ExerciseOrder>(entries: T[], index: number, direction: -1 | 1) {
  const neighbor = index + direction;
  if (!entries[index] || !entries[neighbor]) return entries;
  if (entries[index].superset === entries[neighbor].superset && entries[index].superset !== null) {
    return moveItem(entries, index, direction);
  }
  const [start, end] = bounds(entries, index);
  const adjacent = direction === -1 ? start - 1 : end;
  if (!entries[adjacent]) return entries;
  const [otherStart, otherEnd] = bounds(entries, adjacent);
  const first = Math.min(start, otherStart);
  const middle = Math.max(start, otherStart);
  const last = Math.max(end, otherEnd);
  return [...entries.slice(0, first), ...entries.slice(middle, last),
    ...entries.slice(first, middle), ...entries.slice(last)];
}

export function groupWithNext<T extends ExerciseOrder>(entries: T[], index: number) {
  const [start, end] = bounds(entries, index);
  if (end === entries.length) return entries;
  const [, nextEnd] = bounds(entries, end);
  const used = new Set(entries.map((entry) => entry.superset));
  let id = entries[index].superset ?? entries[end].superset;
  if (id === null) {
    id = 1;
    while (used.has(id)) id++;
  }
  return entries.map((entry, position) =>
    position >= start && position < nextEnd ? { ...entry, superset: id } : entry,
  );
}

export function ungroup<T extends ExerciseOrder>(entries: T[], group: number) {
  return entries.map((entry) => entry.superset === group ? { ...entry, superset: null } : entry);
}

export function removeExercise(entries: DraftExercise[], index: number) {
  const group = entries[index].superset;
  const remaining = entries.filter((_, position) => position !== index);
  return group !== null && remaining.filter((entry) => entry.superset === group).length === 1
    ? ungroup(remaining, group)
    : remaining;
}

export function canGroupWithNext<T extends ExerciseOrder>(entries: T[], index: number) {
  const [start, end] = bounds(entries, index);
  return index === start && end < entries.length;
}

function readNumber(value: string, label: string, min: number, max: number, digits: number) {
  const text = value.trim().replace(",", ".");
  if (!text) return null;
  const valid = digits === 0 ? /^\d+$/.test(text) : /^\d+(\.\d+)?$/.test(text);
  const result = Number(text);
  if (!valid || result < min || result > max || (text.split(".")[1]?.length ?? 0) > digits) {
    throw new Error(`${label} inválido. Informe um valor entre ${min} e ${max}.`);
  }
  return result;
}

export function setInput(set: DraftSet, index: number): Target {
  return {
    set_type: set.type,
    reps: readNumber(set.reps, `Repetições da série ${index + 1}`, 0, 2147483647, 0),
    weight_kg: readNumber(set.weight, `Carga da série ${index + 1}`, 0, 99999.999, 3),
    rpe: readNumber(set.rpe, `RPE da série ${index + 1}`, 1, 10, 1),
  };
}


export function routineInput(
  name: string,
  folderId: number | null,
  entries: DraftExercise[],
): RoutineInput {
  const title = name.trim();
  if (!title) throw new Error("Informe o nome da rotina.");
  return {
    name: title,
    folder_id: folderId,
    exercises: entries.map((entry) => ({
      exercise_id: entry.id,
      superset_id: entry.superset,
      rest_seconds: readNumber(entry.rest, "Descanso", 0, 2147483647, 0),
      sets: entry.sets.map(setInput),
    })),
  };
}
