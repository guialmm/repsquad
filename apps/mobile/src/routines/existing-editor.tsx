import { useEffect, useState } from "react";

import { getRoutine, type Folder, type RoutineInput } from "./api";
import { RoutineEditor } from "./editor";
import { RoutineButton, RoutinePage, RoutineText } from "./ui";
import { LoadingText } from "@/components/loading-text";

export function ExistingRoutine({ id, token, folders, saving, error, onCancel, onSave }: {
  id: number;
  token: string;
  folders: Folder[];
  saving: boolean;
  error: string | null;
  onCancel: () => void;
  onSave: (data: RoutineInput, id: number) => void;
}) {
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<{
    attempt: number; data: Awaited<ReturnType<typeof getRoutine>> | null;
  }>();
  const data = result?.attempt === attempt ? result.data : undefined;

  useEffect(() => {
    const controller = new AbortController();
    getRoutine(id, token, controller.signal).then(
      (routine) => { if (!controller.signal.aborted) setResult({ attempt, data: routine }); },
      () => { if (!controller.signal.aborted) setResult({ attempt, data: null }); },
    );
    return () => controller.abort();
  }, [id, token, attempt]);

  return data ? (
    <RoutineEditor initial={data.routine} names={data.names} folders={folders} defaultFolder={null}
      saving={saving} error={error} onSave={(input) => onSave(input, id)} onCancel={onCancel} />
  ) : (
    <RoutinePage>
      {data === null ? (
        <>
          <RoutineText alert>Não foi possível carregar a rotina.</RoutineText>
          <RoutineButton label="Tentar novamente" onPress={() => setAttempt((value) => value + 1)} />
        </>
      ) : <LoadingText>Carregando rotina…</LoadingText>}
      <RoutineButton label="Cancelar" onPress={onCancel} />
    </RoutinePage>
  );
}
