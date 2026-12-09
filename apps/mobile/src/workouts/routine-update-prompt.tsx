import { useCallback, useEffect, useRef, useState } from "react";
import { View } from "react-native";

import { useReloadable } from "@/api/use-reloadable";
import { getRoutineData, saveRoutine, type RoutineInput } from "@/routines/api";
import { RoutineButton, RoutineCard, RoutineText, routineStyles } from "@/routines/ui";

import { routineSignature } from "./routine-signature";

export function RoutineUpdatePrompt({ id, token, original, exercises }: {
  id: number;
  token: string;
  original?: string;
  exercises: NonNullable<RoutineInput["exercises"]>;
}) {
  const load = useCallback(async (signal: AbortSignal) =>
    original ?? routineSignature((await getRoutineData(id, token, signal)).exercises), [id, original, token]);
  const { data: loaded, reload } = useReloadable(load);
  const baseline = original ?? loaded;
  const [decision, setDecision] = useState<"skip" | "saved">();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string>();
  const request = useRef<AbortController | null>(null);
  useEffect(() => () => request.current?.abort(), [id, token]);

  async function update() {
    if (request.current || !baseline) return;
    const controller = new AbortController();
    request.current = controller;
    setSaving(true);
    setError(undefined);
    try {
      const current = await getRoutineData(id, token, controller.signal);
      const currentSignature = routineSignature(current.exercises);
      if (currentSignature === routineSignature(exercises)) {
        if (!controller.signal.aborted) setDecision("saved");
        return;
      }
      if (currentSignature !== baseline) {
        if (!controller.signal.aborted) setError("A rotina foi alterada desde o início do treino. Confira as mudanças em Fichas.");
        return;
      }
      await saveRoutine(id, { name: current.name, folder_id: current.folder_id, exercises }, token, controller.signal);
      if (!controller.signal.aborted) setDecision("saved");
    } catch {
      if (!controller.signal.aborted) setError("Não foi possível atualizar a rotina. Tente novamente.");
    } finally {
      request.current = null;
      if (!controller.signal.aborted) setSaving(false);
    }
  }

  if (decision === "saved") return <RoutineText>Rotina atualizada.</RoutineText>;
  if (baseline === null) return (
    <RoutineCard>
      <RoutineText>Não foi possível verificar a rotina.</RoutineText>
      <RoutineButton label="Verificar novamente" onPress={reload} />
    </RoutineCard>
  );
  if (!baseline || decision === "skip" || baseline === routineSignature(exercises)) return null;

  return (
    <RoutineCard>
      <RoutineText heading>Atualizar a rotina com o que você fez hoje?</RoutineText>
      {error && <RoutineText alert>{error}</RoutineText>}
      <View style={routineStyles.row}>
        <RoutineButton label="Atualizar rotina" primary disabled={saving} onPress={() => void update()} />
        <RoutineButton label="Manter rotina" quiet disabled={saving} onPress={() => setDecision("skip")} />
      </View>
    </RoutineCard>
  );
}
