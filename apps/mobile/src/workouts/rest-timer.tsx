import { useEffect, useRef, useState } from "react";
import { AppState, Pressable, StyleSheet, View } from "react-native";

import { Text } from "@/components/text";
import { formatClock } from "@/format";
import { useTheme } from "@/theme";

import { playWorkoutHaptic } from "./haptics";

const STEP_SECONDS = 15;

/** `startedAt` identifica cada descanso: uma série nova começa outro, e a barra volta cheia. */
export type ActiveRest = { exercise: string; endsAt: number; startedAt: number };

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
  const lastCompleted = useRef<number | null>(null);
  const { endsAt, startedAt } = rest;

  useEffect(() => {
    if (!running) return;
    const tick = () => setNow(Date.now());
    const interval = setInterval(tick, 250);
    const appState = AppState.addEventListener("change", (state) => {
      // A notificação do sistema já cuida do descanso que venceu fora do app.
      if (state === "active" && Date.now() >= endsAt) lastCompleted.current = startedAt;
      tick();
    });
    return () => {
      clearInterval(interval);
      appState.remove();
    };
  }, [endsAt, running, startedAt]);

  // Com o descanso anterior já concluído, o relógio parou num instante antigo: nunca contamos antes do início.
  const remaining = secondsLeft(rest.endsAt, Math.max(now, rest.startedAt));
  const time = formatClock(remaining);
  useEffect(() => {
    if (remaining > 0 || lastCompleted.current === rest.startedAt) return;
    lastCompleted.current = rest.startedAt;
    if (AppState.currentState === "active") playWorkoutHaptic();
  }, [remaining, rest.startedAt]);
  const { colors, radius } = useTheme();
  // Referência da barra: a duração do descanso atual (fim − início). O +15 s só aumenta a referência.
  const duration = Math.max(1, secondsLeft(rest.endsAt, rest.startedAt));
  const [base, setBase] = useState({ startedAt: rest.startedAt, total: duration });
  const current = base.startedAt === rest.startedAt ? base.total : duration;
  const total = Math.max(current, remaining);
  if (base.startedAt !== rest.startedAt || base.total !== total) setBase({ startedAt: rest.startedAt, total });
  const progress = Math.min(1, remaining / total);

  return (
    <View
      style={[styles.bar, { backgroundColor: colors.primary, borderRadius: radius.lg }]}
      accessibilityLiveRegion="polite"
    >
      <View
        accessible
        accessibilityRole="progressbar"
        accessibilityLabel="Tempo de descanso restante"
        accessibilityValue={{ min: 0, max: 100, now: Math.round(progress * 100) }}
        style={[styles.track, { backgroundColor: colors.primaryText + "26" }]}
      >
        <View style={[styles.fill, { width: `${progress * 100}%`, backgroundColor: colors.accent }]} />
      </View>
      <View style={styles.captionRow}>
        <Text style={[styles.caption, { color: colors.primaryText }]}>
          {remaining > 0 ? "Descanso" : "Descanso concluído"}
        </Text>
        <Text style={[styles.caption, styles.exercise, { color: colors.primaryText }]} numberOfLines={1}>
          {rest.exercise}
        </Text>
      </View>
      <View style={styles.row}>
        {remaining > 0 ? (
          <>
            <Text style={[styles.time, { color: colors.primaryText }]}>{time}</Text>
            <Step label="−15" accessibilityLabel="Diminuir descanso em 15 segundos" onPress={() => onAdjust(-1)} />
            <Step label="+15" accessibilityLabel="Aumentar descanso em 15 segundos" onPress={() => onAdjust(1)} />
          </>
        ) : <View style={{ flex: 1 }} />}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Pular descanso"
          onPress={onSkip}
          style={({ pressed }) => [styles.skip, { backgroundColor: colors.accent, opacity: pressed ? 0.75 : 1 }]}
        >
          <Text style={[styles.skipText, { color: colors.accentText }]}>{remaining > 0 ? "Pular" : "Ok"}</Text>
        </Pressable>
      </View>
    </View>
  );
}

function Step({ label, accessibilityLabel, onPress }: {
  label: string;
  accessibilityLabel: string;
  onPress: () => void;
}) {
  const { colors } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      onPress={onPress}
      hitSlop={8}
      style={({ pressed }) => [styles.step, { backgroundColor: colors.primaryText + "1F", opacity: pressed ? 0.7 : 1 }]}
    >
      <Text style={[styles.stepText, { color: colors.primaryText }]}>{label}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  bar: {
    position: "absolute",
    left: 12,
    right: 12,
    bottom: 12,
    overflow: "hidden",
    paddingHorizontal: 14,
    paddingTop: 16,
    paddingBottom: 14,
  },
  track: { position: "absolute", top: 0, left: 0, right: 0, height: 4 },
  fill: { height: 4 },
  row: { flexDirection: "row", alignItems: "center", gap: 8 },
  captionRow: { flexDirection: "row", gap: 8, marginBottom: 6 },
  caption: { fontSize: 13, fontWeight: "500", opacity: 0.75 },
  exercise: { flex: 1, fontWeight: "600", opacity: 1 },
  time: { flex: 1, fontSize: 30, fontWeight: "700", letterSpacing: -1, fontVariant: ["tabular-nums"] },
  step: { minWidth: 48, height: 40, borderRadius: 10, alignItems: "center", justifyContent: "center", paddingHorizontal: 8 },
  stepText: { fontSize: 13, fontWeight: "600" },
  skip: { height: 40, minWidth: 72, borderRadius: 10, paddingHorizontal: 14, alignItems: "center", justifyContent: "center" },
  skipText: { fontSize: 14, fontWeight: "700" },
});
