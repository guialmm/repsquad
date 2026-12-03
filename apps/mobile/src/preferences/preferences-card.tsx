import { useState } from "react";
import { View } from "react-native";

import { RoutineButton, RoutineCard, RoutineText, routineStyles } from "@/routines/ui";

import { usePreferences, type Preferences } from "./preferences-context";
import type { WeightUnit } from "./units";

const UNITS: { value: WeightUnit; label: string }[] = [
  { value: "kg", label: "Quilos (kg)" },
  { value: "lb", label: "Libras (lb)" },
];
const REST_OPTIONS = [60, 90, 120, 180];

function restLabel(seconds: number) {
  const minutes = Math.floor(seconds / 60);
  const rest = seconds % 60;
  if (minutes === 0) return `${rest} s`;
  return rest === 0 ? `${minutes} min` : `${minutes} min ${rest} s`;
}

/** Unidade de carga e descanso padrão, no Perfil (#66). */
export function PreferencesCard() {
  const { preferences, save } = usePreferences();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(false);

  async function change(patch: Partial<Preferences>) {
    setSaving(true);
    setError(false);
    try {
      await save(patch);
    } catch {
      setError(true);
    } finally {
      setSaving(false);
    }
  }

  return (
    <RoutineCard>
      <RoutineText heading>Preferências</RoutineText>
      <RoutineText>Unidade de carga</RoutineText>
      <View style={routineStyles.row}>
        {UNITS.map(({ value, label }) => (
          <RoutineButton key={value} compact label={label} disabled={saving}
            selected={preferences.weight_unit === value}
            onPress={() => void change({ weight_unit: value })} />
        ))}
      </View>
      <RoutineText>Descanso padrão entre séries</RoutineText>
      <View style={routineStyles.row}>
        {REST_OPTIONS.map((seconds) => (
          <RoutineButton key={seconds} compact label={restLabel(seconds)} disabled={saving}
            accessibilityLabel={`Descanso padrão de ${restLabel(seconds)}`}
            selected={preferences.default_rest_seconds === seconds}
            onPress={() => void change({ default_rest_seconds: seconds })} />
        ))}
      </View>
      {error && <RoutineText alert>Não foi possível salvar a preferência. Tente novamente.</RoutineText>}
    </RoutineCard>
  );
}
