import Ionicons from "@expo/vector-icons/Ionicons";
import { router } from "expo-router";
import { useEffect, useState } from "react";
import { ActivityIndicator, FlatList, Pressable, StyleSheet, Text, TextInput, View } from "react-native";

import { FilterChips } from "@/components/filter-chips";
import { FlyerHeading } from "@/components/flyer-heading";
import { useExercises } from "@/exercises/exercises-context";
import { filterExercises, getFilterGroups } from "@/exercises/filters";
import { EQUIPMENT_LIST, MUSCLE_GROUPS } from "@/exercises/types";
import { useExerciseLibrary } from "@/exercises/use-exercise-library";
import { useTheme } from "@/theme";

const SEARCH_DEBOUNCE_MS = 300;

export default function ExercisesScreen() {
  const { exercises } = useExercises();
  const { colors, spacing, fontSize, radius, headingStyle } = useTheme();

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
  const localItems = filterExercises(
    library.usingExamples ? exercises : exercises.filter((exercise) => exercise.isCustom),
    filters,
  );
  const items = [...localItems, ...(library.page?.items ?? [])];
  const total = localItems.length + (library.page?.total ?? 0);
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
        contentContainerStyle={[styles.list, { padding: spacing.md, gap: spacing.sm }]}
        keyboardShouldPersistTaps="handled"
        ListHeaderComponent={
          <View style={[styles.controls, { gap: spacing.sm }]}>
            <FlyerHeading title="Exercícios" />
            <View style={[styles.searchRow, { gap: spacing.sm }]}>
              <View
                style={[
                  styles.searchBox,
                  {
                    backgroundColor: colors.surface,
                    borderColor: colors.border,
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
                    backgroundColor: colors.accent,
                    borderRadius: radius.md,
                    paddingHorizontal: spacing.md,
                  },
                ]}
              >
                <Ionicons name="add" size={20} color={colors.accentText} />
                <Text style={[styles.newButtonText, { color: colors.accentText, fontSize: fontSize.sm }]}>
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
                  {library.loading ? "Buscando…" : `${total} ${total === 1 ? "exercício" : "exercícios"}`}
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
          <ActivityIndicator color={colors.primary} accessibilityLabel="Carregando exercícios" />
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
        renderItem={({ item }) => (
          <Pressable
            onPress={() => router.push({ pathname: "/exercises/[id]", params: { id: item.id } })}
            style={[
              styles.card,
              {
                backgroundColor: colors.surface,
                borderColor: colors.border,
                borderLeftColor: colors.primary,
                borderRadius: radius.md,
                padding: spacing.md,
              },
            ]}
          >
            <View style={styles.cardBody}>
              <View style={styles.cardHeader}>
                <Text style={[headingStyle, { color: colors.text, fontSize: fontSize.lg }]}>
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
    paddingBottom: 8,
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
    borderWidth: 1,
    borderLeftWidth: 3,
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
