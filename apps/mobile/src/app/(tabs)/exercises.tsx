import Ionicons from "@expo/vector-icons/Ionicons";
import { router } from "expo-router";
import { useEffect, useState } from "react";
import { ActivityIndicator, FlatList, Pressable, StyleSheet, TextInput, View } from "react-native";

import { FilterChips } from "@/components/filter-chips";
import { ScreenHeader } from "@/components/screen-header";
import { filterExercises, getFilterGroups } from "@/exercises/filters";
import { SAMPLE_EXERCISES } from "@/exercises/sample-data";
import { EQUIPMENT_LIST, MUSCLE_GROUPS } from "@/exercises/types";
import { countLabel } from "@/format";
import { useExerciseLibrary } from "@/exercises/use-exercise-library";
import { useTheme } from "@/theme";
import { Text } from "@/components/text";
import { WakingIndicator } from "@/components/waking-indicator";

const SEARCH_DEBOUNCE_MS = 300;

export default function ExercisesScreen() {
  const { colors, spacing, fontSize, radius } = useTheme();

  const [searchInput, setSearchInput] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [muscle, setMuscle] = useState<string | null>(null);
  const [equipment, setEquipment] = useState<string | null>(null);

  useEffect(() => {
    const timer = setTimeout(() => setDebouncedSearch(searchInput), SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [searchInput]);

  const filters = { search: debouncedSearch, muscle, equipment };
  const library = useExerciseLibrary(filters);
  const items = library.usingExamples
    ? filterExercises(SAMPLE_EXERCISES, filters)
    : (library.page?.items ?? []);
  const total = library.page?.total ?? items.length;
  const muscleOptions = library.catalog ? getFilterGroups(library.catalog.muscles) : MUSCLE_GROUPS;
  const equipmentOptions = library.catalog ? getFilterGroups(library.catalog.equipment) : EQUIPMENT_LIST;

  const hasActiveFilters = Boolean(searchInput || muscle || equipment);

  function clearFilters() {
    setSearchInput("");
    setDebouncedSearch("");
    setMuscle(null);
    setEquipment(null);
  }

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <FlatList
        data={items}
        keyExtractor={(item) => item.id}
        contentContainerStyle={[styles.list, { padding: spacing.md }]}
        keyboardShouldPersistTaps="handled"
        ListHeaderComponent={
          <View style={[styles.controls, { gap: spacing.sm }]}>
            <ScreenHeader title="Exercícios" />
            <View style={[styles.searchRow, { gap: spacing.sm }]}>
              <View
                style={[
                  styles.searchBox,
                  {
                    backgroundColor: colors.surface,
                    borderColor: colors.controlBorder,
                    borderRadius: radius.md,
                    paddingHorizontal: spacing.sm + 4,
                  },
                ]}
              >
                <Ionicons name="search-outline" size={18} color={colors.textMuted} />
                <TextInput
                  value={searchInput}
                  onChangeText={setSearchInput}
                  accessibilityLabel="Buscar exercício"
                  maxLength={100}
                  placeholder="Buscar exercício..."
                  placeholderTextColor={colors.textMuted}
                  style={[styles.searchInput, { color: colors.text, fontSize: fontSize.md }]}
                  autoCorrect={false}
                />
                {searchInput ? (
                  <Pressable onPress={() => setSearchInput("")} hitSlop={8}>
                    <Ionicons name="close-circle" size={18} color={colors.textMuted} />
                  </Pressable>
                ) : null}
              </View>

              <Pressable
                onPress={() => router.push("/exercises/new")}
                style={[
                  styles.newButton,
                  {
                    backgroundColor: colors.primary,
                    borderRadius: radius.md,
                    paddingHorizontal: spacing.md,
                  },
                ]}
              >
                <Ionicons name="add" size={20} color={colors.primaryText} />
                <Text style={[styles.newButtonText, { color: colors.primaryText, fontSize: fontSize.sm }]}>
                  Novo
                </Text>
              </Pressable>
            </View>

            <FilterChips
              options={muscleOptions}
              selected={muscle}
              onSelect={setMuscle}
              allLabel="Todos os músculos"
            />
            <FilterChips
              options={equipmentOptions}
              selected={equipment}
              onSelect={setEquipment}
              allLabel="Todos os equipamentos"
            />

            {hasActiveFilters ? (
              <View style={styles.filterStatusRow}>
                <Text style={{ color: colors.textMuted, fontSize: fontSize.xs }}>
                  {library.loading ? "Buscando…" : countLabel(total, "exercício", "exercícios")}
                </Text>
                <Pressable onPress={clearFilters} hitSlop={8}>
                  <Text style={{ color: colors.primary, fontSize: fontSize.xs, fontWeight: "700" }}>
                    Limpar filtros
                  </Text>
                </Pressable>
              </View>
            ) : null}
            {library.usingExamples ? (
              <View style={styles.filterStatusRow}>
                <Text style={{ color: colors.textMuted, fontSize: fontSize.xs }}>
                  Biblioteca indisponível. Exibindo exercícios de exemplo.
                </Text>
                <Pressable accessibilityRole="button" onPress={library.retry} hitSlop={8}>
                  <Text style={{ color: colors.primary, fontSize: fontSize.xs, fontWeight: "700" }}>
                    Tentar novamente
                  </Text>
                </Pressable>
              </View>
            ) : null}
          </View>
        }
        ListFooterComponent={library.hasMore ? (
          <View style={[styles.empty, { padding: spacing.md }]}>
            {library.loadingMore ? (
              <ActivityIndicator color={colors.primary} accessibilityLabel="Carregando exercícios" />
            ) : (
              <Pressable accessibilityRole="button" onPress={library.loadMore} hitSlop={8}>
                <Text style={{ color: colors.primary, fontSize: fontSize.sm, fontWeight: "700" }}>
                  {library.pageError ? "Falha ao carregar. Tentar novamente" : "Carregar mais"}
                </Text>
              </Pressable>
            )}
          </View>
        ) : undefined}
        ListEmptyComponent={library.loading ? (
          <WakingIndicator label="Carregando exercícios" />
        ) : (
          <View style={[styles.empty, { padding: spacing.xl, gap: spacing.sm }]}>
            <Ionicons name="barbell-outline" size={32} color={colors.textMuted} />
            <Text style={[styles.emptyText, { color: colors.textMuted, fontSize: fontSize.md }]}>
              Nenhum exercício encontrado.
            </Text>
            {hasActiveFilters ? (
              <Pressable
                onPress={clearFilters}
                style={[
                  styles.clearButton,
                  {
                    backgroundColor: colors.surfaceAlt,
                    borderRadius: radius.sm,
                    paddingVertical: spacing.xs + 2,
                    paddingHorizontal: spacing.md,
                  },
                ]}
              >
                <Text style={{ color: colors.text, fontSize: fontSize.sm, fontWeight: "600" }}>
                  Limpar filtros
                </Text>
              </Pressable>
            ) : null}
          </View>
        )}
        renderItem={({ item, index }) => (
          <Pressable
            onPress={() => router.push({ pathname: "/exercises/[id]", params: { id: item.id } })}
            style={({ pressed }) => [
              styles.card,
              {
                // Uma lista só, com divisórias: os cantos arredondam só no primeiro e no último.
                backgroundColor: pressed ? colors.surfaceAlt : colors.surface,
                borderColor: colors.border,
                borderTopWidth: index === 0 ? StyleSheet.hairlineWidth : 0,
                borderTopLeftRadius: index === 0 ? radius.lg : 0,
                borderTopRightRadius: index === 0 ? radius.lg : 0,
                borderBottomLeftRadius: index === items.length - 1 ? radius.lg : 0,
                borderBottomRightRadius: index === items.length - 1 ? radius.lg : 0,
                paddingHorizontal: spacing.md,
                paddingVertical: spacing.sm + 6,
              },
            ]}
          >
            <View style={styles.cardBody}>
              <View style={styles.cardHeader}>
                <Text style={{ color: colors.text, fontSize: fontSize.md, fontWeight: "600" }}>
                  {item.name}
                </Text>
                {item.isCustom ? (
                  <View
                    style={[
                      styles.badge,
                      {
                        backgroundColor: colors.surfaceAlt,
                        borderRadius: radius.full,
                        paddingHorizontal: spacing.sm,
                        paddingVertical: 2,
                      },
                    ]}
                  >
                    <Text style={{ color: colors.primary, fontSize: fontSize.xs, fontWeight: "600" }}>
                      Personalizado
                    </Text>
                  </View>
                ) : null}
              </View>
              <Text style={{ color: colors.textMuted, fontSize: fontSize.sm }}>
                {[item.primaryMuscles.join(", "), item.equipment].filter(Boolean).join(" · ")}
              </Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
          </Pressable>
        )}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  controls: {
    paddingBottom: 16,
  },
  searchRow: {
    flexDirection: "row",
    alignItems: "stretch",
  },
  searchBox: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    borderWidth: 1,
    gap: 8,
    minHeight: 44,
  },
  searchInput: {
    flex: 1,
    paddingVertical: 8,
  },
  newButton: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    minHeight: 44,
  },
  newButtonText: {
    fontWeight: "700",
  },
  filterStatusRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingTop: 2,
  },
  list: {
    paddingBottom: 24,
  },
  card: {
    borderWidth: StyleSheet.hairlineWidth,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
  },
  cardBody: {
    flex: 1,
    gap: 4,
  },
  cardHeader: {
    flexDirection: "row",
    alignItems: "center",
    flexWrap: "wrap",
    gap: 8,
  },
  badge: {
    alignSelf: "flex-start",
  },
  empty: {
    alignItems: "center",
    justifyContent: "center",
  },
  emptyText: {
    textAlign: "center",
  },
  clearButton: {
    marginTop: 4,
  },
});
