import { View } from "react-native";

import { AuthField } from "@/components/auth-field";

import type { DraftExercise, DraftSet, SetType } from "./draft";
import { RoutineButton, RoutineText, routineStyles } from "./ui";

const TYPES: { value: SetType; label: string }[] = [
  { value: "normal", label: "Normal" },
  { value: "warmup", label: "Aquecimento" },
  { value: "failure", label: "Falha" },
  { value: "drop", label: "Drop" },
];

const FIELDS = [
  { key: "reps", label: "Repetições", keyboard: "number-pad" },
  { key: "weight", label: "Carga (kg)", keyboard: "decimal-pad" },
  { key: "rpe", label: "RPE", keyboard: "decimal-pad" },
] as const;

export function SetFields({ set, index, name, onChange, disabled }: {
  set: DraftSet;
  index: number;
  name: string;
  onChange: (patch: Partial<DraftSet>) => void;
  disabled: boolean;
}) {
  return (
    <>
      <View style={routineStyles.row}>
        {TYPES.map(({ value, label }) => (
          <RoutineButton key={value} label={label} selected={set.type === value}
            accessibilityLabel={`${label}, série ${index + 1} de ${name}`}
            disabled={disabled} onPress={() => onChange({ type: value })} />
        ))}
      </View>
      {FIELDS.map(({ key, label, keyboard }) => (
        <AuthField key={key} label={label}
          accessibilityLabel={`${label} da série ${index + 1} de ${name}`}
          keyboardType={keyboard} value={set[key]} editable={!disabled}
          onChangeText={(text) => onChange({ [key]: text })} />
      ))}
    </>
  );
}


export function Targets({ exercise, onChange, onAdd, disabled }: {
  exercise: DraftExercise;
  onChange: (exercise: DraftExercise) => void;
  onAdd: () => void;
  disabled: boolean;
}) {
  function updateSet(key: number, data: Partial<DraftSet>) {
    onChange({
      ...exercise, sets: exercise.sets.map((set) => set.key === key ? { ...set, ...data } : set),
    });
  }

  return (
    <>
      <AuthField
        label="Descanso (segundos)"
        accessibilityLabel={`Descanso de ${exercise.name}`}
        keyboardType="number-pad"
        value={exercise.rest}
        editable={!disabled}
        onChangeText={(rest) => onChange({ ...exercise, rest })}
      />
      {exercise.sets.map((set, index) => (
        <View key={set.key} style={routineStyles.section}>
          <RoutineText>Série {index + 1}</RoutineText>
          <SetFields set={set} index={index} name={exercise.name} disabled={disabled}
            onChange={(patch) => updateSet(set.key, patch)} />
          <RoutineButton label="Remover série" disabled={disabled}
            accessibilityLabel={`Remover série ${index + 1} de ${exercise.name}`}
            onPress={() => onChange({ ...exercise, sets: exercise.sets.filter((item) => item.key !== set.key) })} />
        </View>
      ))}
      <RoutineButton label="Adicionar série" accessibilityLabel={`Adicionar série a ${exercise.name}`}
        disabled={disabled} onPress={onAdd} />
    </>
  );
}
