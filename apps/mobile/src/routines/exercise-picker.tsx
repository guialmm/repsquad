import Ionicons from "@expo/vector-icons/Ionicons";
import { useRef, useState } from "react";
import { Pressable, StyleSheet, View, type HostInstance } from "react-native";

import { AuthField } from "@/components/auth-field";
import { useExerciseLibrary } from "@/exercises/use-exercise-library";
import type { Exercise } from "@/exercises/types";
import { Text } from "@/components/text";
import { useTheme } from "@/theme";

import { useRevealOnMount } from "./focus-scroll";
import { RoutineButton, RoutineCard, RoutineText } from "./ui";
import { LoadingText } from "@/components/loading-text";

export function ExercisePicker({ onPick, onClose }: {
  onPick: (exercise: Exercise) => void;
  onClose: () => void;
}) {
  const [search, setSearch] = useState("");
  const library = useExerciseLibrary({ search, muscle: null, equipment: null });
  const { colors } = useTheme();
  const panel = useRef<HostInstance>(null);
  useRevealOnMount(panel);
  return (
    <View ref={panel}>
      <RoutineCard>
        <RoutineText heading>Biblioteca de exercícios</RoutineText>
        <AuthField label="Buscar exercício" accessibilityLabel="Buscar exercício" value={search} onChangeText={setSearch} />
        {library.loading ? <LoadingText>Carregando exercícios…</LoadingText> : null}
        {library.usingExamples ? (
          <>
            <RoutineText alert>Não foi possível carregar a biblioteca.</RoutineText>
            <RoutineButton label="Tentar de novo" onPress={library.retry} />
          </>
        ) : null}
        {library.page?.items.length === 0 ? <RoutineText>Nenhum exercício encontrado.</RoutineText> : null}
        <View>
          {library.page?.items.map((exercise, index) => (
            <Pressable
              key={exercise.id}
              accessibilityRole="button"
              accessibilityLabel={exercise.name}
              onPress={() => onPick(exercise)}
              style={({ pressed }) => [
                styles.item,
                { borderTopColor: colors.border, borderTopWidth: index ? StyleSheet.hairlineWidth : 0, opacity: pressed ? 0.6 : 1 },
              ]}
            >
              <View style={{ flex: 1 }}>
                <Text style={[styles.name, { color: colors.text }]}>{exercise.name}</Text>
                {exercise.equipment ? (
                  <Text style={{ color: colors.textMuted, fontSize: 13 }}>{exercise.equipment}</Text>
                ) : null}
              </View>
              <Ionicons name="add-circle" size={24} color={colors.accent} />
            </Pressable>
          ))}
        </View>
        {library.hasMore ? (
          <RoutineButton
            label={library.loadingMore ? "Carregando…" : library.pageError ? "Tentar carregar mais" : "Carregar mais"}
            onPress={() => void library.loadMore()}
            disabled={library.loadingMore}
          />
        ) : null}
        <RoutineButton label="Fechar biblioteca" quiet onPress={onClose} />
      </RoutineCard>
    </View>
  );
}

const styles = StyleSheet.create({
  item: { flexDirection: "row", alignItems: "center", gap: 12, minHeight: 56, paddingVertical: 8 },
  name: { fontSize: 16, fontWeight: "600" },
});
