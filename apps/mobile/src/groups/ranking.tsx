import { useEffect, useState } from "react";

import type { Exercise } from "@/exercises/types";
import { ExercisePicker } from "@/routines/exercise-picker";
import { RoutineButton, RoutineCard, RoutineText } from "@/routines/ui";

import { getGroupRanking, type GroupRanking as Ranking } from "./api";
import { LoadingText } from "@/components/loading-text";

/** "101.333" (kg, texto da API) vira "101,3 kg". */
export function formatOneRepMax(valueKg: string): string {
  const value = Number(valueKg).toLocaleString("pt-BR", { maximumFractionDigits: 1 });
  return `${value} kg`;
}

type Picked = { id: number; name: string };
type Result = { key: string; ranking: Ranking | null };

export function GroupRanking({ groupId, token }: { groupId: number; token: string }) {
  const [picking, setPicking] = useState(false);
  const [exercise, setExercise] = useState<Picked | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<Result>();
  const key = exercise ? `${exercise.id}-${attempt}` : null;
  const ranking = result && result.key === key ? result.ranking : undefined;

  useEffect(() => {
    if (!exercise || key === null) return;
    const controller = new AbortController();
    getGroupRanking(groupId, exercise.id, token, controller.signal).then(
      (data) => { if (!controller.signal.aborted) setResult({ key, ranking: data }); },
      () => { if (!controller.signal.aborted) setResult({ key, ranking: null }); },
    );
    return () => controller.abort();
  }, [groupId, token, exercise, key]);

  function pick(chosen: Exercise) {
    setExercise({ id: Number(chosen.id), name: chosen.name });
    setPicking(false);
  }

  if (picking) return <ExercisePicker onPick={pick} onClose={() => setPicking(false)} />;

  return (
    <RoutineCard>
      <RoutineText heading>{exercise ? `Ranking: ${exercise.name}` : "Ranking"}</RoutineText>
      {!exercise ? (
        <RoutineText>Escolha um exercício para comparar o melhor 1RM estimado de cada um.</RoutineText>
      ) : ranking === undefined ? (
        <LoadingText>Carregando ranking…</LoadingText>
      ) : ranking === null ? (
        <>
          <RoutineText alert>Não foi possível carregar o ranking.</RoutineText>
          <RoutineButton label="Tentar o ranking de novo" onPress={() => setAttempt((value) => value + 1)} />
        </>
      ) : ranking.entries.length === 0 ? (
        <RoutineText>{`Ninguém do grupo fez ${exercise.name} ainda.`}</RoutineText>
      ) : (
        ranking.entries.map((entry) => (
          <RoutineText key={entry.user_id}>
            {`${entry.position}º ${entry.name} · ${formatOneRepMax(entry.estimated_1rm_kg)}`}
          </RoutineText>
        ))
      )}
      <RoutineButton label={exercise ? "Trocar exercício" : "Escolher exercício"}
        onPress={() => setPicking(true)} />
    </RoutineCard>
  );
}
