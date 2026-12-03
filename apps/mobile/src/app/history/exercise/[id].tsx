import { Redirect, Stack, useLocalSearchParams } from "expo-router";
import { useState } from "react";
import { ScrollView, StyleSheet, View } from "react-native";

import { ScreenHeader } from "@/components/screen-header";
import { countLabel } from "@/format";
import { historyPath, useHistoryRequest } from "@/history/api";
import { loadProgress } from "@/history/progress-api";
import { formatVolumeKg } from "@/history/formatters";
import { ScreenStatus } from "@/components/screen-status";
import type { LoadMode } from "@/history/types";
import { RoutineButton } from "@/routines/ui";
import { useTheme } from "@/theme";
import { Text } from "@/components/text";

const CHART_MAX_HEIGHT = 120;
const LOAD_LABELS: Record<LoadMode, string> = { total: "Carga total", per_side: "Carga por lado" };

export default function ExerciseProgressScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { colors, spacing, fontSize, radius, headingStyle } = useTheme();
  const [selectedMode, selectMode] = useState<LoadMode>("total");

  const { data, error, retry, signedOut } = useHistoryRequest(
    historyPath("/workouts/exercises", id), loadProgress,
  );
  if (signedOut) return <Redirect href="/login" />;
  if (!data?.exerciseName) {
    const message = error === "failed" ? "Não foi possível carregar a evolução." :
      error === "missing" || data ? "Nenhum registro encontrado para este exercício." : undefined;
    return (
      <>
        <Stack.Screen options={{ title: "Evolução" }} />
        <ScreenStatus loadingLabel="Carregando histórico" message={message} retry={error === "failed" ? retry : undefined} />
      </>
    );
  }

  const { exerciseName, history, modes, byMode } = data;
  const mode = modes.includes(selectedMode) ? selectedMode : modes[0] ?? "total";
  const { points, repRecords } = byMode[mode];
  const max1RM = points.reduce((max, point) => Math.max(max, point.estimated1RM), 1);

  return (
    <ScrollView
      style={{ backgroundColor: colors.background }}
      contentContainerStyle={[styles.container, { padding: spacing.md, gap: spacing.md }]}
    >
      <Stack.Screen options={{ title: "Evolução" }} />
      <ScreenHeader title={exerciseName} compact />
      {modes.length > 1 ? (
        <View style={{ flexDirection: "row", gap: spacing.sm }}>
          {modes.map((option) => (
            <RoutineButton key={option} label={LOAD_LABELS[option]}
              selected={mode === option} onPress={() => selectMode(option)} />
          ))}
        </View>
      ) : <Text style={{ color: colors.textMuted }}>{LOAD_LABELS[mode]}</Text>}

      <View
        style={[
          styles.card,
          {
            backgroundColor: colors.surface,
            borderColor: colors.border,
            borderRadius: radius.md,
            padding: spacing.md,
            gap: spacing.md,
          },
        ]}
      >
        <View>
          <Text style={[headingStyle, { color: colors.text, fontSize: fontSize.lg }]}>
            1RM estimado ao longo do tempo
          </Text>
          <Text style={{ color: colors.textMuted, fontSize: fontSize.xs }}>
            Fórmula de Epley com base na melhor série de cada treino
          </Text>
        </View>

        {points.length === 0 ? (
          <Text style={{ color: colors.textMuted }}>Sem séries com carga e repetições para o gráfico.</Text>
        ) : (
          <ScrollView horizontal contentContainerStyle={styles.chartArea}>
            {points.map((point) => {
              const barHeight = Math.max(20, Math.round((point.estimated1RM / max1RM) * CHART_MAX_HEIGHT));
              return (
                <View key={point.workoutId} testID="history-chart-point" style={styles.barColumn}>
                  <Text style={{ color: colors.text, fontSize: fontSize.xs, fontWeight: "700" }}>
                    {point.estimated1RM} kg
                  </Text>
                  <View
                    style={[
                      styles.bar,
                      {
                        height: barHeight,
                        backgroundColor: colors.accent,
                        borderRadius: radius.sm,
                      },
                    ]}
                  />
                  <Text style={{ color: colors.textMuted, fontSize: fontSize.xs }}>
                    {point.dateLabel}
                  </Text>
                </View>
              );
            })}
          </ScrollView>
        )}
      </View>

      <View
        style={[
          styles.card,
          {
            backgroundColor: colors.surface,
            borderColor: colors.border,
            borderRadius: radius.md,
            padding: spacing.md,
            gap: spacing.sm,
          },
        ]}
      >
        <Text style={[headingStyle, { color: colors.text, fontSize: fontSize.lg }]}>
          Recordes por repetições
        </Text>
        {repRecords.map((record) => (
          <View key={record.reps} style={styles.recordRow}>
            <Text style={{ color: colors.text, fontSize: fontSize.sm, fontWeight: "600" }}>
              {countLabel(record.reps, "rep", "reps")}
            </Text>
            <Text style={{ color: colors.textMuted, fontSize: fontSize.xs }}>{record.dateLabel}</Text>
            <Text style={{ color: colors.primary, fontSize: fontSize.sm, fontWeight: "700" }}>
              {record.weightKg} kg
            </Text>
          </View>
        ))}
      </View>

      <View
        style={[
          styles.card,
          {
            backgroundColor: colors.surface,
            borderColor: colors.border,
            borderRadius: radius.md,
            padding: spacing.md,
            gap: spacing.sm,
          },
        ]}
      >
        <Text style={[headingStyle, { color: colors.text, fontSize: fontSize.lg }]}>
          Histórico completo
        </Text>
        {history.map((entry) => (
          <View
            key={entry.workoutId}
            style={[styles.historyEntry, { borderTopColor: colors.border, paddingTop: spacing.sm }]}
          >
            <Text style={{ color: colors.text, fontSize: fontSize.sm, fontWeight: "600" }}>
              {entry.workoutTitle}
            </Text>
            <Text style={{ color: colors.textMuted, fontSize: fontSize.xs, marginBottom: 4 }}>
              {entry.dateLabel}
            </Text>
            {entry.sets.map((set) => (
              <Text key={set.id} style={{ color: colors.textMuted, fontSize: fontSize.sm }}>
                Série {set.setNumber}: {set.weightKg == null ? "—" : formatVolumeKg(set.weightKg)} × {set.reps ?? "—"} {set.reps === 1 ? "rep" : "reps"}
                {set.loadMode === "per_side" ? " · Por lado" : " · Total"}
              </Text>
            ))}
          </View>
        ))}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    paddingBottom: 32,
  },
  card: {
    borderWidth: StyleSheet.hairlineWidth,
  },
  chartArea: {
    flexGrow: 1,
    flexDirection: "row",
    alignItems: "flex-end",
    justifyContent: "space-around",
    minHeight: CHART_MAX_HEIGHT + 44,
    paddingTop: 8,
  },
  barColumn: {
    alignItems: "center",
    gap: 6,
    minWidth: 64,
    paddingHorizontal: 6,
  },
  bar: {
    width: 28,
  },
  recordRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingVertical: 4,
  },
  historyEntry: {
    borderTopWidth: 1,
    gap: 2,
  },
});
