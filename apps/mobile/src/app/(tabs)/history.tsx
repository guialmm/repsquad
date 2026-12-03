import Ionicons from "@expo/vector-icons/Ionicons";
import { Redirect, router } from "expo-router";
import { FlatList, Pressable, StyleSheet, Text, View } from "react-native";

import { FlyerHeading } from "@/components/flyer-heading";
import {
  formatDuration,
  formatVolumeKg,
  formatWorkoutDate,
  workoutDuration,
} from "@/history/formatters";
import { useWorkoutHistoryPages } from "@/history/api";
import { HistoryStatus } from "@/history/status";
import { useTheme } from "@/theme";

export default function HistoryScreen() {
  const { colors, spacing, fontSize, radius, headingStyle } = useTheme();
  const { items, hasMore, loading, error, loadMore, signedOut } = useWorkoutHistoryPages();
  if (signedOut) return <Redirect href="/login" />;

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <FlatList
        data={items}
        keyExtractor={(item) => String(item.id)}
        maintainVisibleContentPosition={{ minIndexForVisible: 0, autoscrollToTopThreshold: 32 }}
        contentContainerStyle={[styles.list, { padding: spacing.md, gap: spacing.sm }]}
        ListHeaderComponent={
          <View style={{ gap: spacing.sm }}>
            <FlyerHeading title="Histórico" />
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Séries por grupo muscular"
              onPress={() => router.push("/stats")}
              style={[styles.statsButton, { backgroundColor: colors.accent, borderRadius: radius.md }]}
            >
              <Ionicons name="bar-chart" size={18} color={colors.accentText} />
              <Text style={[headingStyle, { color: colors.accentText, fontSize: fontSize.sm }]}>
                Séries por grupo muscular
              </Text>
            </Pressable>
          </View>
        }
        ListEmptyComponent={error && !items ? (
          <HistoryStatus message="Não foi possível carregar os treinos." retry={loadMore} />
        ) : !items ? <HistoryStatus /> : (
          <View style={[styles.empty, { padding: spacing.xl, gap: spacing.sm }]}>
            <Ionicons name="time-outline" size={32} color={colors.textMuted} />
            <Text style={[styles.emptyTitle, { color: colors.text, fontSize: fontSize.md }]}>
              Nenhum treino registrado ainda
            </Text>
            <Text style={[styles.emptyText, { color: colors.textMuted, fontSize: fontSize.sm }]}>
              Seus treinos finalizados aparecerão aqui.
            </Text>
          </View>
        )}
        ListFooterComponent={items && hasMore ? error ? (
          <HistoryStatus message="Não foi possível carregar mais treinos." retry={loadMore} />
        ) : (
          <Pressable accessibilityRole="button" onPress={loadMore} disabled={loading}
            style={[styles.statsButton, { alignSelf: "center" }]}>
            <Text style={{ color: colors.primary }}>{loading ? "Carregando…" : "Carregar mais treinos"}</Text>
          </Pressable>
        ) : undefined}
        renderItem={({ item }) => (
          <Pressable
            onPress={() => router.push(`/history/${item.id}`)}
            style={[
              styles.card,
              {
                backgroundColor: colors.surface,
                borderColor: colors.border,
                borderLeftColor: colors.primary,
                borderRadius: radius.md,
                padding: spacing.md,
                gap: spacing.sm,
              },
            ]}
          >
            <View style={styles.cardHeader}>
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={[styles.title, headingStyle, { color: colors.text, fontSize: fontSize.lg }]}>
                  {item.name}
                </Text>
                <Text style={{ color: colors.textMuted, fontSize: fontSize.xs }}>
                  {formatWorkoutDate(item.start_time)}
                </Text>
              </View>
              <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
            </View>

            <View style={[styles.statsRow, { borderTopColor: colors.border, paddingTop: spacing.sm }]}>
              <View style={styles.stat}>
                <Text style={{ color: colors.textMuted, fontSize: fontSize.xs }}>Duração</Text>
                <Text style={[headingStyle, { color: colors.text, fontSize: fontSize.lg }]}>
                  {formatDuration(workoutDuration(item.start_time, item.end_time))}
                </Text>
              </View>
              <View style={styles.stat}>
                <Text style={{ color: colors.textMuted, fontSize: fontSize.xs }}>Volume</Text>
                <Text style={[headingStyle, { color: colors.text, fontSize: fontSize.lg }]}>
                  {formatVolumeKg(Number(item.volume_kg))}
                </Text>
              </View>
              <View style={styles.stat}>
                <Text style={{ color: colors.textMuted, fontSize: fontSize.xs }}>Exercícios</Text>
                <Text style={[headingStyle, { color: colors.text, fontSize: fontSize.lg }]}>
                  {item.exercise_count}
                </Text>
              </View>
            </View>
          </Pressable>
        )}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  statsButton: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    minHeight: 44,
    paddingHorizontal: 12,
  },
  container: {
    flex: 1,
  },
  list: {
    paddingBottom: 24,
  },
  empty: {
    alignItems: "center",
    justifyContent: "center",
  },
  emptyTitle: {
    fontWeight: "700",
    textAlign: "center",
  },
  emptyText: {
    textAlign: "center",
  },
  card: {
    borderWidth: 1,
    borderLeftWidth: 3,
  },
  cardHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  title: {
    fontWeight: "700",
  },
  statsRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    borderTopWidth: 1,
  },
  stat: {
    gap: 2,
  },
});
