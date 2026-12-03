import { useEffect, useState } from "react";
import { AppState, View } from "react-native";

import { RoutineButton, RoutineCard, RoutineText, routineStyles } from "@/routines/ui";

export const DEFAULT_REST_SECONDS = 90;
const STEP_SECONDS = 15;

export type ActiveRest = { exercise: string; endsAt: number };

export function secondsLeft(endsAt: number, now: number) {
  return Math.max(0, Math.ceil((endsAt - now) / 1000));
}

export function adjustRestEnd(endsAt: number, direction: -1 | 1, now: number) {
  if (endsAt <= now) return endsAt;
  return Math.max(now, endsAt + direction * STEP_SECONDS * 1000);
}

export function RestTimer({ rest, onAdjust, onSkip }: {
  rest: ActiveRest;
  onAdjust: (direction: -1 | 1) => void;
  onSkip: () => void;
}) {
  const [now, setNow] = useState(Date.now);
  const running = now < rest.endsAt;

  useEffect(() => {
    if (!running) return;
    const tick = () => setNow(Date.now());
    const interval = setInterval(tick, 250);
    const appState = AppState.addEventListener("change", tick);
    return () => {
      clearInterval(interval);
      appState.remove();
    };
  }, [running]);

  const remaining = secondsLeft(rest.endsAt, now);
  const time = `${Math.floor(remaining / 60)}:${String(remaining % 60).padStart(2, "0")}`;
  return (
    <RoutineCard>
      <RoutineText heading>{remaining > 0 ? "Descanso" : "Descanso concluído"}</RoutineText>
      <RoutineText>{rest.exercise}</RoutineText>
      {remaining > 0 && (
        <View style={routineStyles.row}>
          <RoutineText heading>{time}</RoutineText>
          <RoutineButton label="−15 s" accessibilityLabel="Diminuir descanso em 15 segundos" onPress={() => onAdjust(-1)} />
          <RoutineButton label="+15 s" accessibilityLabel="Aumentar descanso em 15 segundos" onPress={() => onAdjust(1)} />
          <RoutineButton label="Pular descanso" onPress={onSkip} />
        </View>
      )}
    </RoutineCard>
  );
}
