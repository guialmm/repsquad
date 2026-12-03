import Ionicons from "@expo/vector-icons/Ionicons";
import { Redirect, router, Stack, useLocalSearchParams } from "expo-router";
import { Image, Pressable, ScrollView, StyleSheet, Text, View } from "react-native";

import { FlyerHeading } from "@/components/flyer-heading";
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
import { HistoryStatus } from "@/history/status";
import type { WorkoutExerciseItem } from "@/history/types";
import { useTheme } from "@/theme";
import { darkColors, lightColors } from "@/theme-colors";

const workoutCollage = require("../../../assets/images/workout-collage.png");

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
        <HistoryStatus message={message} retry={error === "failed" ? retry : undefined} />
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
      <FlyerHeading title={workout.title} subtitle={formatWorkoutDate(workout.startedAt)} compact />

      <View
        style={[
          styles.summaryCard,
          {
            backgroundColor: colors.surface,
            borderColor: colors.border,
            borderRadius: radius.md,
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
  const { colors, spacing, fontSize, radius, headingStyle } = useTheme();
  const { load, setsAndReps } = formatExerciseStats(exercise.sets);
  const volumeKg = calculateVolumeLoadKg(exercise.sets, exercise.loadMultiplier);
  const { surface, text, textMuted, border } = lightColors;
  const hasRecord = exercise.sets.some((set) => set.isPr);

  return (
    <View style={[styles.exerciseCard, { borderRadius: radius.md, padding: spacing.md }]}>
      <Image
        accessible={false}
        source={workoutCollage}
        resizeMode="cover"
        style={styles.collage}
      />
      <Pressable
        accessibilityRole="button"
        onPress={() => router.push(`/history/exercise/${exercise.exerciseId}`)}
        style={[styles.exerciseHeader, { backgroundColor: lightColors.surfaceAlt }]}
      >
        <Text style={[styles.exerciseTitle, headingStyle, { color: text, fontSize: fontSize.xl }]}>
          {exercise.exerciseName}
        </Text>
        <Ionicons name="stats-chart-outline" size={18} color={text} />
      </Pressable>

      <View style={{ backgroundColor: surface, padding: spacing.md, gap: spacing.md }}>
        <View style={styles.metrics}>
          <View style={styles.metric}>
            <Text style={[headingStyle, { color: text, fontSize: fontSize.title }]}>{load}</Text>
            <Text style={[styles.caption, { color: textMuted, fontSize: fontSize.xs }]}>Carga</Text>
          </View>
          <View style={[styles.metric, styles.secondMetric, { borderColor: border }]}>
            <Text style={[headingStyle, { color: text, fontSize: fontSize.title }]}>
              {setsAndReps}
            </Text>
            <Text style={[styles.caption, { color: textMuted, fontSize: fontSize.xs }]}>
              Séries × repetições
            </Text>
          </View>
        </View>

        <View style={[styles.volumeRow, { backgroundColor: lightColors.surfaceAlt }]}>
          <Text style={[styles.caption, { color: textMuted, fontSize: fontSize.xs }]}>
            Volume do exercício
          </Text>
          <Text style={[headingStyle, styles.volumeValue, { color: text, fontSize: fontSize.lg }]}>
            {formatVolumeKg(volumeKg)}
          </Text>
        </View>

        <View style={[styles.tableHeader, { borderBottomColor: border }]}>
          <Text style={[styles.colSet, { color: textMuted, fontSize: fontSize.xs }]}>Série</Text>
          <Text style={[styles.colVal, { color: textMuted, fontSize: fontSize.xs }]}>Carga</Text>
          <Text style={[styles.colVal, { color: textMuted, fontSize: fontSize.xs }]}>Reps</Text>
          <Text style={[styles.colVal, { color: textMuted, fontSize: fontSize.xs }]}>1RM est.</Text>
        </View>
        {exercise.sets.map((set) => (
          <View key={set.id} style={styles.tableRow}>
            <View style={styles.colSetRow}>
              <Text style={{ color: text, fontSize: fontSize.sm }}>{set.setNumber}</Text>
              {set.isPr ? (
                <Text style={[styles.prBadge, { backgroundColor: colors.accent, color: colors.accentText }]}>
                  PR
                </Text>
              ) : null}
            </View>
            <Text style={[styles.colVal, { color: text, fontSize: fontSize.sm }]}>
              {set.weightKg == null ? "—" : formatVolumeKg(set.weightKg)}
            </Text>
            <Text style={[styles.colVal, { color: text, fontSize: fontSize.sm }]}>{set.reps ?? "—"}</Text>
            <Text style={[styles.colVal, { color: textMuted, fontSize: fontSize.sm }]}>
              {set.weightKg && set.reps ? formatVolumeKg(calculateEstimated1RM(set.weightKg, set.reps)) : "—"}
            </Text>
          </View>
        ))}
      </View>

      {hasRecord ? (
        <Text
          style={[
            styles.recordSticker,
            headingStyle,
            { backgroundColor: colors.accent, color: colors.accentText, fontSize: fontSize.lg },
          ]}
        >
          Novo recorde
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    paddingBottom: 32,
  },
  summaryCard: {
    borderWidth: 1,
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
    backgroundColor: darkColors.background,
    overflow: "hidden",
  },
  collage: {
    position: "absolute",
    top: 0,
    width: "100%",
    height: 96,
  },
  exerciseHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 8,
    padding: 12,
    transform: [{ rotate: "-1deg" }],
    zIndex: 1,
  },
  exerciseTitle: {
    flex: 1,
    textTransform: "uppercase",
  },
  metrics: {
    flexDirection: "row",
  },
  metric: {
    flex: 1,
    paddingHorizontal: 4,
    alignItems: "center",
    justifyContent: "center",
  },
  secondMetric: {
    borderLeftWidth: 1,
  },
  caption: {
    textAlign: "center",
    textTransform: "uppercase",
  },
  volumeRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    flexWrap: "wrap",
    gap: 8,
    paddingHorizontal: 8,
    paddingVertical: 5,
  },
  volumeValue: {
    fontVariant: ["tabular-nums"],
  },
  recordSticker: {
    alignSelf: "center",
    marginTop: 12,
    paddingHorizontal: 10,
    paddingVertical: 3,
    textTransform: "uppercase",
    transform: [{ rotate: "-4deg" }],
  },
  tableHeader: {
    flexDirection: "row",
    borderBottomWidth: 1,
    paddingBottom: 6,
  },
  tableRow: {
    flexDirection: "row",
    alignItems: "center",
    paddingVertical: 4,
  },
  colSet: {
    width: 60,
  },
  colSetRow: {
    width: 60,
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
  },
  colVal: {
    flex: 1,
    textAlign: "right",
  },
  prBadge: {
    paddingHorizontal: 6,
    paddingVertical: 1,
  },
});
