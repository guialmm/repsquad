import Ionicons from "@expo/vector-icons/Ionicons";
import { Redirect, router } from "expo-router";
import { FlatList, Pressable, StyleSheet, View } from "react-native";

import { ScreenHeader } from "@/components/screen-header";
import {
  formatDuration,
  formatVolumeKg,
  formatWorkoutDate,
  workoutDuration,
} from "@/history/formatters";
import { useWorkoutHistoryPages } from "@/history/api";
import { ScreenStatus } from "@/components/screen-status";
import { useTheme } from "@/theme";
import { Text } from "@/components/text";

export default function HistoryScreen() {
  const { colors, spacing, fontSize, radius } = useTheme();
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
            <ScreenHeader title="Histórico" />
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Séries por grupo muscular"
              onPress={() => router.push("/stats")}
              style={({ pressed }) => [
                styles.statsButton,
                styles.card,
                {
                  backgroundColor: colors.surface, borderColor: colors.border, borderRadius: radius.lg,
                  opacity: pressed ? 0.6 : 1, minHeight: 56,
                },
              ]}
            >
              <Ionicons name="bar-chart" size={18} color={colors.accent} />
              <Text style={{ flex: 1, color: colors.text, fontSize: fontSize.md, fontWeight: "600" }}>
                Séries por grupo muscular
              </Text>
              <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
            </Pressable>
          </View>
        }
        ListEmptyComponent={error && !items ? (
          <ScreenStatus loadingLabel="Carregando histórico" message="Não foi possível carregar os treinos." retry={loadMore} />
        ) : !items ? <ScreenStatus loadingLabel="Carregando histórico" /> : (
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
          <ScreenStatus loadingLabel="Carregando histórico" message="Não foi possível carregar mais treinos." retry={loadMore} />
        ) : (
          <Pressable accessibilityRole="button" onPress={loadMore} disabled={loading}
            style={[styles.statsButton, { alignSelf: "center" }]}>
            <Text style={{ color: colors.primary }}>{loading ? "Carregando…" : "Carregar mais treinos"}</Text>
          </Pressable>
        ) : undefined}
        renderItem={({ item }) => (
          <Pressable
            onPress={() => router.push(`/history/${item.id}`)}
            style={({ pressed }) => [{ opacity: pressed ? 0.7 : 1 },
              styles.card,
              {
                backgroundColor: colors.surface,
                borderColor: colors.border,
                borderRadius: radius.lg,
                padding: spacing.md,
                gap: spacing.sm,
              },
            ]}
          >
            <View style={styles.cardHeader}>
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={[styles.title, { color: colors.text, fontSize: fontSize.lg, letterSpacing: -0.3 }]}>
                  {item.name}
                </Text>
                <Text style={{ color: colors.textMuted, fontSize: fontSize.sm }}>
                  {formatWorkoutDate(item.start_time)}
                </Text>
              </View>
              <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
            </View>

            <View style={[styles.statsRow, { borderTopColor: colors.border, paddingTop: spacing.sm }]}>
              <View style={styles.stat}>
                <Text style={{ color: colors.textMuted, fontSize: 13 }}>Duração</Text>
                <Text style={[styles.statValue, { color: colors.text }]}>
                  {formatDuration(workoutDuration(item.start_time, item.end_time))}
                </Text>
              </View>
              <View style={styles.stat}>
                <Text style={{ color: colors.textMuted, fontSize: 13 }}>Volume</Text>
                <Text style={[styles.statValue, { color: colors.text }]}>
                  {formatVolumeKg(Number(item.volume_kg))}
                </Text>
              </View>
              <View style={styles.stat}>
                <Text style={{ color: colors.textMuted, fontSize: 13 }}>Exercícios</Text>
                <Text style={[styles.statValue, { color: colors.text }]}>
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
    borderWidth: StyleSheet.hairlineWidth,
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
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  stat: {
    flex: 1,
    gap: 2,
  },
  statValue: {
    fontSize: 17,
    fontWeight: "700",
    fontVariant: ["tabular-nums"],
  },
});
