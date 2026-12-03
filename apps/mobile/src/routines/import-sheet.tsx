import { useEffect, useRef, useState } from "react";

import { requestJson } from "@/api/client";
import type { components } from "@/api/schema";
import { AuthField } from "@/components/auth-field";
import { ScreenHeader } from "@/components/screen-header";
import { countLabel } from "@/format";

import { RoutineButton, RoutineCard, RoutinePage, RoutineText } from "./ui";

type Schemas = components["schemas"];
type ImportResult = Schemas["ImportOut"];
type ImportedSet = Schemas["SetInput-Output"];

const DEFAULT_FOLDER_NAME = "Ficha importada";
const MAX_SHEET_LENGTH = 20_000;

/** "4 séries de 10 reps", "3 séries até a falha", "2 séries (12, 10 reps)". */
export function describeSets(sets: ImportedSet[]): string {
  const count = countLabel(sets.length, "série", "séries");
  if (sets.length > 0 && sets.every((set) => set.set_type === "failure" && set.reps === null)) {
    return `${count} até a falha`;
  }
  const reps = sets.flatMap((set) => (set.reps === null || set.reps === undefined ? [] : [set.reps]));
  if (reps.length === 0) return count;
  const distinct = [...new Set(reps)];
  return distinct.length === 1 ? `${count} de ${distinct[0]} reps` : `${count} (${reps.join(", ")} reps)`;
}

function importRequest(path: string, data: object, token: string, signal: AbortSignal) {
  return requestJson<ImportResult>(path, token, signal, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data),
  });
}

export function ImportSheet({ token, onSaved, onCancel, onBusyChange }: {
  token: string;
  onSaved: () => void;
  onCancel: () => void;
  /** Avisa quem abriu a tela, para o Voltar do Android não fechar no meio do envio. */
  onBusyChange?: (busy: boolean) => void;
}) {
  const [folderName, setFolderName] = useState(DEFAULT_FOLDER_NAME);
  const [text, setText] = useState("");
  const [review, setReview] = useState<ImportResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const request = useRef<AbortController | null>(null);
  const data = { text, folder_name: folderName.trim() || DEFAULT_FOLDER_NAME };

  useEffect(() => () => request.current?.abort(), []);

  async function send(path: string, failure: string, done: (result: ImportResult) => void) {
    if (request.current) return;
    const controller = new AbortController();
    request.current = controller;
    // Avisa na hora, sem esperar a tela atualizar: o Voltar pode chegar junto com o envio.
    onBusyChange?.(true);
    setBusy(true);
    setError(null);
    try {
      const result = await importRequest(path, data, token, controller.signal);
      if (!controller.signal.aborted) done(result);
    } catch {
      if (!controller.signal.aborted) setError(failure);
    } finally {
      request.current = null;
      onBusyChange?.(false);
      if (!controller.signal.aborted) setBusy(false);
    }
  }

  if (review) {
    const recognized = review.routines.some((routine) => routine.exercises.length > 0);
    return (
      <RoutinePage>
        <ScreenHeader compact title="Revisar ficha" subtitle={data.folder_name} />
        {review.routines.map((routine, index) => (
          <RoutineCard key={`${routine.name}-${index}`}>
            <RoutineText heading>{routine.name}</RoutineText>
            {routine.exercises.length === 0 ? <RoutineText>Nenhum exercício reconhecido aqui.</RoutineText> : null}
            {routine.exercises.map((exercise, position) => (
              <RoutineText key={`${exercise.exercise_id}-${position}`}>
                {`${exercise.name}: ${describeSets(exercise.sets)}`}
              </RoutineText>
            ))}
          </RoutineCard>
        ))}
        {review.unrecognized.length > 0 ? (
          <RoutineCard>
            <RoutineText heading>Não reconhecidos (não serão salvos)</RoutineText>
            {review.unrecognized.map((item, index) => (
              <RoutineText key={`${item.text}-${index}`} alert>{item.text}</RoutineText>
            ))}
            <RoutineText>Escreva o nome como na biblioteca de exercícios e revise de novo.</RoutineText>
          </RoutineCard>
        ) : null}
        {!recognized ? (
          <RoutineText alert>Nenhum exercício reconhecido. Corrija o texto e revise de novo.</RoutineText>
        ) : null}
        {error ? <RoutineText alert>{error}</RoutineText> : null}
        <RoutineButton label="Salvar ficha" primary disabled={busy || !recognized}
          onPress={() => void send("/routines/import", "Não foi possível salvar a ficha. Tente novamente.", onSaved)} />
        <RoutineButton label="Corrigir o texto" disabled={busy}
          onPress={() => { setError(null); setReview(null); }} />
      </RoutinePage>
    );
  }

  return (
    <RoutinePage>
      <ScreenHeader compact title="Importar ficha" subtitle="Cole o texto da ficha, como veio do professor." />
      <AuthField label="Nome da ficha" accessibilityLabel="Nome da ficha" value={folderName}
        maxLength={100} editable={!busy} onChangeText={setFolderName} />
      <AuthField label="Texto da ficha" accessibilityLabel="Texto da ficha" value={text}
        multiline textAlignVertical="top" style={{ minHeight: 180 }} maxLength={MAX_SHEET_LENGTH}
        placeholder={"Treino A - Peito\nSupino reto 4x8-10\nCrucifixo 3x12"}
        editable={!busy} onChangeText={setText} />
      {error ? <RoutineText alert>{error}</RoutineText> : null}
      <RoutineButton label="Revisar ficha" primary disabled={busy || !text.trim()}
        onPress={() => void send("/routines/import/preview", "Não foi possível ler a ficha. Tente novamente.", setReview)} />
      <RoutineButton label="Cancelar" disabled={busy} onPress={onCancel} />
    </RoutinePage>
  );
}
