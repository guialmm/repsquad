import { useState } from "react";
import { View } from "react-native";

import { setInput, type DraftSet } from "@/routines/draft";
import { ExercisePicker } from "@/routines/exercise-picker";
import { SetFields } from "@/routines/targets";
import { RoutineButton, RoutineCard, RoutineText, routineStyles } from "@/routines/ui";

import { DEFAULT_REST_SECONDS } from "./rest-timer";
import type { WorkoutDraft } from "./workout-draft";

type LiveSet = WorkoutDraft["exercises"][number]["sets"][number];

export function LiveSets({ draft, disabled, onChange }: {
  draft: WorkoutDraft;
  disabled: boolean;
  onChange: (draft: WorkoutDraft, rest?: { exercise: string; seconds: number }) => void;
}) {
  const [picking, setPicking] = useState(false);

  function changeExercise(position: number, change: (sets: LiveSet[]) => LiveSet[], startRest = false) {
    const exercise = draft.exercises[position];
    onChange({
      ...draft,
      exercises: draft.exercises.map((entry, index) =>
        index === position ? { ...entry, sets: change(entry.sets) } : entry,
      ),
    }, startRest ? { exercise: exercise.name, seconds: exercise.rest_seconds ?? DEFAULT_REST_SECONDS } : undefined);
  }

  return (
    <>
      {draft.exercises.length === 0 && <RoutineText>Nenhum exercício no treino.</RoutineText>}
      {draft.exercises.map((exercise, position) => (
        <RoutineCard key={`${exercise.exercise_id}:${position}`}>
          <RoutineText heading>{exercise.name}</RoutineText>
          {exercise.sets.map((set, index) => (
            <LiveSetRow key={index} set={set} index={index} name={exercise.name} disabled={disabled}
              onSave={(next) => changeExercise(position, (sets) =>
                sets.map((item, i) => i === index ? next : item), next.completed && !set.completed)} />
          ))}
          <RoutineButton label="Adicionar série" accessibilityLabel={`Adicionar série a ${exercise.name}`}
            disabled={disabled} onPress={() => changeExercise(position, (sets) =>
              [...sets, { set_type: "normal", completed: false }])} />
        </RoutineCard>
      ))}
      {picking ? (
        <ExercisePicker onClose={() => setPicking(false)} onPick={(exercise) => {
          onChange({
            ...draft,
            exercises: [...draft.exercises, {
              exercise_id: Number(exercise.id), name: exercise.name, load_mode: "total",
              sets: [{ set_type: "normal", completed: false }],
            }],
          });
          setPicking(false);
        }} />
      ) : <RoutineButton label="Adicionar exercício" disabled={disabled} onPress={() => setPicking(true)} />}
    </>
  );
}

function LiveSetRow({ set, index, name, disabled, onSave }: {
  set: LiveSet;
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
