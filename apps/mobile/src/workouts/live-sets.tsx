import { useState } from "react";
import { View } from "react-native";

import {
  canGroupWithNext, groupWithNext, moveExercise, setInput, ungroup, type DraftSet,
} from "@/routines/draft";
import { ExercisePicker } from "@/routines/exercise-picker";
import { usePreferences } from "@/preferences/preferences-context";
import { SetFields } from "@/routines/targets";
import { RoutineButton, RoutineCard, RoutineText, routineStyles } from "@/routines/ui";

import { usePreviousSets, type PreviousSet } from "./use-previous-sets";
import { orderedExercises, pickWorkoutExercise, type WorkoutDraft } from "./workout-draft";

type LiveSet = WorkoutDraft["exercises"][number]["sets"][number];

export function LiveSets({ draft, ownerId, token, disabled, onChange }: {
  draft: WorkoutDraft;
  ownerId: number;
  token: string;
  disabled: boolean;
  onChange: (draft: WorkoutDraft, rest?: { exercise: string; seconds: number }) => void;
}) {
  const [picking, setPicking] = useState<"add" | number | null>(null);
  const { preferences } = usePreferences();
  const entries = orderedExercises(draft);
  const previous = usePreviousSets(draft, ownerId, token);
  const locked = disabled || picking !== null;

  function saveOrder(order: typeof entries) {
    onChange({
      ...draft,
      exercises: order.map(({ exercise, superset }) => ({ ...exercise, superset_id: superset })),
    });
  }

  function changeSets(position: number, change: (sets: LiveSet[]) => LiveSet[], startRest = false) {
    const exercise = draft.exercises[position];
    onChange({
      ...draft,
      exercises: draft.exercises.map((entry, index) =>
        index === position ? { ...entry, sets: change(entry.sets) } : entry,
      ),
    }, startRest ? { exercise: exercise.name, seconds: exercise.rest_seconds ?? preferences.default_rest_seconds } : undefined);
  }

  return (
    <>
      {draft.exercises.length === 0 && <RoutineText>Nenhum exercício no treino.</RoutineText>}
      {entries.map(({ exercise, superset }, position) => (
        <RoutineCard key={exercise.local_key}>
          <RoutineText heading>{exercise.name}</RoutineText>
          {superset !== null && <RoutineText>{`Superset ${superset}`}</RoutineText>}
          <View style={routineStyles.row}>
            {([-1, 1] as const).map((direction) => {
              const moved = moveExercise(entries, position, direction);
              return (
                <RoutineButton key={direction} label={direction === -1 ? "↑" : "↓"}
                  accessibilityLabel={`Mover ${exercise.name} para ${direction === -1 ? "cima" : "baixo"}`}
                  disabled={locked || moved === entries} onPress={() => saveOrder(moved)} />
              );
            })}
            <RoutineButton label="Trocar exercício" disabled={locked}
              accessibilityLabel={`Trocar ${exercise.name}`} onPress={() => setPicking(position)} />
          </View>
          {canGroupWithNext(entries, position) && (
            <RoutineButton label="Agrupar com o próximo" disabled={locked}
              accessibilityLabel={`Agrupar ${exercise.name} com o próximo`}
              onPress={() => saveOrder(groupWithNext(entries, position))} />
          )}
          {superset !== null && entries[position - 1]?.superset !== superset && (
            <RoutineButton label="Desfazer superset" disabled={locked}
              onPress={() => saveOrder(ungroup(entries, superset))} />
          )}
          {exercise.sets.map((set, index) => (
            <LiveSetRow key={index} set={set} index={index} name={exercise.name} disabled={locked}
              previous={previous?.[position]?.[index]}
              onSave={(next) => changeSets(position, (sets) =>
                sets.map((item, i) => i === index ? next : item), next.completed && !set.completed)} />
          ))}
          <RoutineButton label="Adicionar série" accessibilityLabel={`Adicionar série a ${exercise.name}`}
            disabled={locked} onPress={() => changeSets(position, (sets) =>
              [...sets, { set_type: "normal", completed: false }])} />
        </RoutineCard>
      ))}
      {picking !== null ? (
        <ExercisePicker onClose={() => setPicking(null)} onPick={(exercise) => {
          if (disabled) return;
          const next = pickWorkoutExercise(draft, exercise, picking);
          if (next !== draft) onChange(next);
          setPicking(null);
        }} />
      ) : <RoutineButton label="Adicionar exercício" disabled={disabled} onPress={() => setPicking("add")} />}
    </>
  );
}


function LiveSetRow({ set, index, name, previous, disabled, onSave }: {
  set: LiveSet;
  previous?: PreviousSet;
  index: number;
  name: string;
  disabled: boolean;
  onSave: (set: LiveSet) => void;
}) {
  const [fields, setFields] = useState<DraftSet>(() => ({
    key: index, type: set.set_type, weight: String(set.weight_kg ?? ""),
    reps: String(set.reps ?? ""), rpe: String(set.rpe ?? ""),
  }));
  const [error, setError] = useState<string | null>(null);
  const reference = `série ${index + 1} de ${name}`;

  function save(completed: boolean) {
    try {
      const data = setInput(fields, index);
      setError(null);
      onSave({ ...data, completed });
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Confira os dados da série.");
    }
  }

  return (
    <View style={routineStyles.section}>
      <RoutineText>{`Série ${index + 1}${set.completed ? " · Feita" : ""}`}</RoutineText>
      {previous && (previous.weight_kg !== null || previous.reps !== null) ? (
        <RoutineButton
          label={formatPrevious(previous)}
          accessibilityLabel={formatPrevious(previous) + " · Usar valores da " + reference}
          disabled={disabled}
          onPress={() => setFields((current) => ({
            ...current,
            weight: previous.weight_kg ?? "",
            reps: String(previous.reps ?? ""),
          }))} />
      ) : <RoutineText>Anterior —</RoutineText>}
      <SetFields set={fields} index={index} name={name} disabled={disabled}
        onChange={(patch) => setFields((current) => ({ ...current, ...patch }))} />
      {error && <RoutineText alert>{error}</RoutineText>}
      <View style={routineStyles.row}>
        <RoutineButton label="Salvar série" accessibilityLabel={`Salvar ${reference}`}
          disabled={disabled} onPress={() => save(set.completed)} />
        <RoutineButton label={set.completed ? "Desmarcar" : "Marcar como feita"}
          accessibilityLabel={`${set.completed ? "Desmarcar" : "Marcar"} ${reference}`}
          selected={set.completed} disabled={disabled} onPress={() => save(!set.completed)} />
      </View>
    </View>
  );
}

function formatPrevious({ weight_kg, reps }: PreviousSet) {
  const weight = weight_kg === null ? "—" : Number(weight_kg).toLocaleString("pt-BR", {
    maximumFractionDigits: 3, useGrouping: false,
  });
  return "Anterior: " + weight + " kg × " + (reps ?? "—");
}
