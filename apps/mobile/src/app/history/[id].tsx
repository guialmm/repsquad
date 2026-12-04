import Ionicons from "@expo/vector-icons/Ionicons";
import { Redirect, router, Stack, useLocalSearchParams } from "expo-router";
import { Pressable, ScrollView, StyleSheet, View } from "react-native";

import { ScreenHeader } from "@/components/screen-header";
import {
  calculateEstimated1RM,
  calculateVolumeLoadKg,
  calculateWorkoutVolumeKg,
  formatDuration,
  formatExerciseStats,
  formatVolumeKg,
  formatWorkoutDate,
} from "@/history/formatters";
import { historyPath, loadWorkout, useHistoryRequest } from "@/history/api";
import { ScreenStatus } from "@/components/screen-status";
import type { WorkoutExerciseItem } from "@/history/types";
import { useTheme } from "@/theme";
import { Text } from "@/components/text";

export default function WorkoutDetailScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { colors, spacing, fontSize, radius } = useTheme();

  const { data: workout, error, retry, signedOut } = useHistoryRequest(
    historyPath("/workouts", id), loadWorkout,
  );
  if (signedOut) return <Redirect href="/login" />;
  if (!workout) {
    const message = error === "missing" ? "Treino não encontrado." :
      error === "failed" ? "Não foi possível carregar o treino." : undefined;
    return (
      <>
        <Stack.Screen options={{ title: "Treino" }} />
        <ScreenStatus loadingLabel="Carregando histórico" message={message} retry={error === "failed" ? retry : undefined} />
      </>
    );
  }

  const totalSets = workout.exercises.reduce((acc, ex) => acc + ex.sets.length, 0);

  return (
    <ScrollView
      style={{ backgroundColor: colors.background }}
      contentContainerStyle={[styles.container, { padding: spacing.md, gap: spacing.md }]}
    >
      <Stack.Screen options={{ title: "Treino registrado" }} />
      <ScreenHeader title={workout.title} subtitle={formatWorkoutDate(workout.startedAt)} compact />

      <View
        style={[
          styles.summaryCard,
          {
            backgroundColor: colors.surface,
            borderColor: colors.border,
            borderRadius: radius.lg,
            padding: spacing.md,
            gap: spacing.sm,
          },
        ]}
      >
        <View style={styles.summaryRow}>
          <View style={styles.summaryItem}>
            <Text style={{ color: colors.textMuted, fontSize: fontSize.xs }}>Duração</Text>
            <Text style={[styles.summaryValue, { color: colors.text, fontSize: fontSize.md }]}>
              {formatDuration(workout.durationSeconds)}
            </Text>
          </View>
          <View style={styles.summaryItem}>
            <Text style={{ color: colors.textMuted, fontSize: fontSize.xs }}>Volume total</Text>
            <Text style={[styles.summaryValue, { color: colors.text, fontSize: fontSize.md }]}>
              {formatVolumeKg(calculateWorkoutVolumeKg(workout.exercises))}
            </Text>
          </View>
          <View style={styles.summaryItem}>
            <Text style={{ color: colors.textMuted, fontSize: fontSize.xs }}>Séries</Text>
            <Text style={[styles.summaryValue, { color: colors.text, fontSize: fontSize.md }]}>
              {totalSets}
            </Text>
          </View>
        </View>
      </View>

      {workout.exercises.map((exercise, index) => (
        <ExerciseCard key={exercise.exerciseId + ":" + index} exercise={exercise} />
      ))}
    </ScrollView>
  );
}

function ExerciseCard({ exercise }: { exercise: WorkoutExerciseItem }) {
  const { colors, spacing, fontSize, radius } = useTheme();
  const { load, setsAndReps } = formatExerciseStats(exercise.sets);
  const volumeKg = calculateVolumeLoadKg(exercise.sets, exercise.loadMultiplier);
  const hasRecord = exercise.sets.some((set) => set.isPr);
  const muted = { color: colors.textMuted, fontSize: fontSize.xs };

  return (
    <View
      style={[
        styles.exerciseCard,
        { backgroundColor: colors.surface, borderColor: colors.border, borderRadius: radius.lg, gap: spacing.sm + 4 },
      ]}
    >
      <Pressable
        accessibilityRole="button"
        onPress={() => router.push(`/history/exercise/${exercise.exerciseId}`)}
        style={[styles.exerciseHeader, { paddingHorizontal: spacing.md }]}
      >
        <Text style={[styles.exerciseTitle, { color: colors.primary, fontSize: fontSize.md + 1 }]}>
          {exercise.exerciseName}
        </Text>
        <Ionicons name="stats-chart-outline" size={18} color={colors.textMuted} />
      </Pressable>

      <View style={[styles.metrics, { paddingHorizontal: spacing.md }]}>
        <Metric label="Carga" value={load} />
        <Metric label="Séries × repetições" value={setsAndReps} />
        <Metric label="Volume do exercício" value={formatVolumeKg(volumeKg)} />
      </View>

      {hasRecord ? (
        <View style={[styles.recordRow, { marginHorizontal: spacing.md }]}>
          <Ionicons name="trophy" size={14} color={colors.warning} />
          <Text style={{ color: colors.warning, fontSize: fontSize.sm, fontWeight: "600" }}>Novo recorde</Text>
        </View>
      ) : null}

      <View>
        <View style={[styles.tableRow, { paddingHorizontal: spacing.md }]}>
          <Text style={[styles.colSet, muted]}>SÉRIE</Text>
          <Text style={[styles.colVal, muted]}>CARGA</Text>
          <Text style={[styles.colVal, muted]}>REPS</Text>
          <Text style={[styles.colVal, muted]}>1RM EST.</Text>
        </View>
        {exercise.sets.map((set, index) => (
          <View
            key={set.id}
            style={[
              styles.tableRow,
              { paddingHorizontal: spacing.md, backgroundColor: index % 2 === 0 ? colors.surfaceAlt : "transparent" },
            ]}
          >
            <View
              style={styles.colSetRow}
              accessible
              accessibilityLabel={`Série ${set.setNumber}${set.isPr ? ", recorde" : ""}`}
            >
              <Text style={{ color: colors.text, fontSize: fontSize.sm, fontWeight: "600" }}>{set.setNumber}</Text>
              {set.isPr ? <Ionicons name="trophy" size={14} color={colors.warning} /> : null}
            </View>
            <Text style={[styles.colVal, { color: colors.text, fontSize: fontSize.sm }]}>
              {set.weightKg == null ? "—" : formatVolumeKg(set.weightKg)}
            </Text>
            <Text style={[styles.colVal, { color: colors.text, fontSize: fontSize.sm }]}>{set.reps ?? "—"}</Text>
            <Text style={[styles.colVal, { color: colors.textMuted, fontSize: fontSize.sm }]}>
              {set.weightKg && set.reps ? formatVolumeKg(calculateEstimated1RM(set.weightKg, set.reps)) : "—"}
            </Text>
          </View>
        ))}
      </View>
    </View>
  );
}

function Metric({ label, value }: { label: string; value: string }) {
  const { colors, fontSize } = useTheme();
  return (
    <View style={styles.metric}>
      <Text style={{ color: colors.textMuted, fontSize: fontSize.xs }}>{label}</Text>
      <Text style={{ color: colors.text, fontSize: fontSize.md, fontWeight: "700" }}>{value}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    paddingBottom: 32,
  },
  summaryCard: {
    borderWidth: StyleSheet.hairlineWidth,
  },
  summaryRow: {
    flexDirection: "row",
    justifyContent: "space-between",
  },
  summaryItem: {
    gap: 2,
  },
  summaryValue: {
    fontWeight: "700",
  },
  exerciseCard: {
    borderWidth: StyleSheet.hairlineWidth,
    paddingTop: 14,
    paddingBottom: 8,
    overflow: "hidden",
  },
  exerciseHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
  },
  exerciseTitle: {
    flex: 1,
    fontWeight: "600",
  },
  metrics: {
    flexDirection: "row",
    gap: 12,
  },
  metric: {
    flex: 1,
    gap: 2,
  },
  recordRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  tableRow: {
    flexDirection: "row",
    alignItems: "center",
    minHeight: 36,
  },
  colSet: {
    width: 56,
  },
  colSetRow: {
    width: 56,
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
  },
  colVal: {
    flex: 1,
    textAlign: "right",
    fontVariant: ["tabular-nums"],
  },
});
