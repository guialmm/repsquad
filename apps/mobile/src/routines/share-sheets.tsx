import { useEffect, useRef, useState } from "react";
import { Share } from "react-native";

import { ApiRequestError } from "@/api/client";
import { AuthField } from "@/components/auth-field";
import { LoadingText } from "@/components/loading-text";
import { ScreenHeader } from "@/components/screen-header";
import { countLabel } from "@/format";

import {
  getSharedRoutine, importSharedRoutine, shareRoutine, stopSharingRoutine, type SharedRoutine,
} from "./api";
import { RoutineButton, RoutineCard, RoutinePage, RoutineText } from "./ui";

/** Mostra o código da rotina (gerando se preciso), compartilha e permite parar de compartilhar. */
export function ShareRoutineSheet({ routineId, name, token, onClose }: {
  routineId: number; name: string; token: string; onClose: () => void;
}) {
  const [code, setCode] = useState<string | null>();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const request = useRef<AbortController | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    shareRoutine(routineId, token, controller.signal).then(
      ({ code: value }) => { if (!controller.signal.aborted) { setCode(value); setError(null); } },
      () => { if (!controller.signal.aborted) { setCode(null); setError("Não foi possível gerar o código. Tente novamente."); } },
    );
    return () => controller.abort();
  }, [routineId, token, attempt]);
  useEffect(() => () => request.current?.abort(), []);

  async function stop() {
    const controller = new AbortController();
    request.current = controller;
    setBusy(true);
    try {
      await stopSharingRoutine(routineId, token, controller.signal);
      if (!controller.signal.aborted) onClose();
    } catch {
      if (!controller.signal.aborted) { setError("Não foi possível parar de compartilhar. Tente novamente."); setBusy(false); }
    }
  }

  return (
    <RoutinePage>
      <ScreenHeader compact title="Compartilhar rotina" subtitle={name} />
      {code === undefined ? <LoadingText>Gerando código…</LoadingText> : null}
      {code ? (
        <>
          <RoutineCard>
            <RoutineText>Quem tiver este código pode copiar a rotina para a conta dele.</RoutineText>
            <RoutineText heading>{code}</RoutineText>
          </RoutineCard>
          <RoutineButton label="Compartilhar código" primary disabled={busy}
            onPress={() => void Share.share({
              message: `Copie minha rotina "${name}" no RepSquad: em Fichas, toque em "Importar por código" e digite ${code}`,
            }).catch(() => {})} />
          <RoutineButton label="Parar de compartilhar" danger disabled={busy} onPress={() => void stop()} />
        </>
      ) : null}
      {error ? <RoutineText alert>{error}</RoutineText> : null}
      {code === null ? <RoutineButton label="Tentar novamente" onPress={() => { setCode(undefined); setAttempt((value) => value + 1); }} /> : null}
      <RoutineButton label="Fechar" disabled={busy} onPress={onClose} />
    </RoutinePage>
  );
}

/** Digita o código de outra pessoa, vê a rotina e copia para a própria conta. */
export function ImportCodeSheet({ token, onSaved, onCancel, onBusyChange }: {
  token: string; onSaved: () => void; onCancel: () => void; onBusyChange?: (busy: boolean) => void;
}) {
  const [text, setText] = useState("");
  const [shared, setShared] = useState<SharedRoutine | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const request = useRef<AbortController | null>(null);
  const code = text.trim().toUpperCase();

  useEffect(() => () => request.current?.abort(), []);

  async function run<T>(
    action: (signal: AbortSignal) => Promise<T>, done: (value: T) => void, failure: string, writes = false,
  ) {
    if (request.current) return;
    const controller = new AbortController();
    request.current = controller;
    setBusy(true);
    setError(null);
    if (writes) onBusyChange?.(true); // gravar: a tela não pode fechar no meio, senão a cópia fica sem recarregar a lista
    try {
      const value = await action(controller.signal);
      if (!controller.signal.aborted) done(value);
    } catch (caught) {
      if (!controller.signal.aborted) {
        setError(caught instanceof ApiRequestError && (caught.status === 404 || caught.status === 422)
          ? "Código não encontrado. Confira com quem compartilhou." : failure);
      }
    } finally {
      request.current = null;
      if (writes) onBusyChange?.(false);
      if (!controller.signal.aborted) setBusy(false);
    }
  }

  if (shared) {
    return (
      <RoutinePage>
        <ScreenHeader compact title="Copiar rotina" />
        <RoutineCard>
          <RoutineText heading>{shared.name}</RoutineText>
          {shared.exercises.map((exercise, index) => (
            <RoutineText key={`${exercise.name}-${index}`}>
              {`${exercise.name}: ${countLabel(exercise.sets, "série", "séries")}${exercise.available ? "" : " (não disponível para você, não será copiado)"}`}
            </RoutineText>
          ))}
        </RoutineCard>
        {error ? <RoutineText alert>{error}</RoutineText> : null}
        <RoutineButton label="Copiar para minhas rotinas" primary disabled={busy}
          onPress={() => void run((signal) => importSharedRoutine(code, token, signal), onSaved,
            "Não foi possível copiar a rotina. Tente novamente.", true)} />
        <RoutineButton label="Voltar" disabled={busy} onPress={() => { setError(null); setShared(null); }} />
      </RoutinePage>
    );
  }

  return (
    <RoutinePage>
      <ScreenHeader compact title="Importar por código" subtitle="Digite o código que a pessoa compartilhou." />
      <AuthField label="Código da rotina" accessibilityLabel="Código da rotina" value={text} maxLength={8 + 2}
        autoCapitalize="characters" autoCorrect={false} editable={!busy} onChangeText={setText} />
      {error ? <RoutineText alert>{error}</RoutineText> : null}
      <RoutineButton label="Ver rotina" primary disabled={busy || !code}
        onPress={() => void run((signal) => getSharedRoutine(code, token, signal), setShared,
          "Não foi possível buscar a rotina. Tente novamente.")} />
      <RoutineButton label="Cancelar" disabled={busy} onPress={onCancel} />
    </RoutinePage>
  );
}
