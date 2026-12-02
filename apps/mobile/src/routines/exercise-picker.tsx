import { useState } from "react";

import { AuthField } from "@/components/auth-field";
import { useExerciseLibrary } from "@/exercises/use-exercise-library";
import type { Exercise } from "@/exercises/types";

import { RoutineButton, RoutineCard, RoutineText } from "./ui";

export function ExercisePicker({ onPick, onClose }: {
  onPick: (exercise: Exercise) => void;
  onClose: () => void;
}) {
  const [search, setSearch] = useState("");
  const library = useExerciseLibrary({ search, muscle: null, equipment: null });
  return (
    <RoutineCard>
      <RoutineText heading>Biblioteca de exercícios</RoutineText>
      <AuthField label="Buscar exercício" accessibilityLabel="Buscar exercício" value={search} onChangeText={setSearch} />
      {library.loading ? <RoutineText>Carregando exercícios…</RoutineText> : null}
      {library.usingExamples ? (
        <>
          <RoutineText alert>Não foi possível carregar a biblioteca.</RoutineText>
          <RoutineButton label="Tentar de novo" onPress={library.retry} />
        </>
      ) : null}
      {library.page?.items.length === 0 ? <RoutineText>Nenhum exercício encontrado.</RoutineText> : null}
      {library.page?.items.map((exercise) => (
        <RoutineButton key={exercise.id} label={exercise.name} onPress={() => onPick(exercise)} />
      ))}
      {library.hasMore ? (
        <RoutineButton
          label={library.loadingMore ? "Carregando…" : library.pageError ? "Tentar carregar mais" : "Carregar mais"}
          onPress={() => void library.loadMore()}
          disabled={library.loadingMore}
        />
      ) : null}
      <RoutineButton label="Fechar biblioteca" onPress={onClose} />
    </RoutineCard>
  );
}
