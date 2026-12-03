import { randomUUID } from "expo-crypto";
import { useIsFocused } from "expo-router";
import { useEffect, useRef, useState } from "react";

import { useAuth } from "@/auth/auth-context";
import { FlyerHeading } from "@/components/flyer-heading";
import type { Exercise } from "@/exercises/types";
import { RoutineButton, RoutineCard, RoutinePage, RoutineText } from "@/routines/ui";

import { createDraftStore } from "./draft";
import { LiveSets } from "./live-sets";
import type { Routine } from "./offline-cache";
import { syncRestNotification } from "./rest-notification";
import { adjustRestEnd, RestTimer, type ActiveRest } from "./rest-timer";
import { useWorkoutStartData } from "./use-workout-start-data";
import { buildWorkoutDraft, type WorkoutDraft } from "./workout-draft";

export function WorkoutStartScreen() {
  const { user, token, isLoading } = useAuth();
  if (user && token) return <WorkoutStart key={user.id} ownerId={user.id} />;
  return (
    <RoutinePage>
      <FlyerHeading title="Treino" />
      <RoutineText>{isLoading ? "Carregando…" : "Entre na sua conta para começar."}</RoutineText>
    </RoutinePage>
  );
}

function WorkoutStart({ ownerId }: { ownerId: number }) {
  const focused = useIsFocused();
  const [store] = useState(() => createDraftStore<WorkoutDraft>(ownerId));
  const [draft, setDraft] = useState<WorkoutDraft | null>();
  const [attempt, setAttempt] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const writing = useRef(false);
  const [rest, setRest] = useState<ActiveRest | null>(null);

  const deadline = rest?.endsAt ?? null;
  useEffect(() => {
    void syncRestNotification(deadline);
    return () => { void syncRestNotification(null); };
  }, [deadline]);

  useEffect(() => {
    let active = true;
    store.load().then(
      (saved) => { if (active) setDraft(saved); },
      () => { if (active) setError("Não foi possível ler o treino salvo."); },
    );
    return () => { active = false; };
  }, [attempt, store]);

  async function write(
    makeDraft: () => WorkoutDraft | null,
    failure: string,
    nextRest?: { exercise: string; seconds: number },
  ) {
    if (writing.current) return;
    writing.current = true;
    setBusy(true);
    setError(null);
    try {
      const next = makeDraft();
      if (next) await store.save(next);
      else await store.clear();
      if (!next) setRest(null);
      if (nextRest) setRest(nextRest.seconds > 0
        ? { exercise: nextRest.exercise, endsAt: Date.now() + nextRest.seconds * 1000 }
        : null);
      setDraft(next);
      setConfirmDiscard(false);
    } catch {
      setError(failure);
    } finally {
      writing.current = false;
      setBusy(false);
    }
  }

  return (
    <RoutinePage>
      <FlyerHeading title={draft ? "Treino em andamento" : "Treino"} />
      {error && <RoutineText alert>{error}</RoutineText>}
      {draft === undefined && (error ? (
        <RoutineButton label="Tentar novamente" onPress={() => {
          setError(null);
          setAttempt((value) => value + 1);
        }} />
      ) : <RoutineText>Verificando treino salvo…</RoutineText>)}
      {draft === null && focused && (
        <StartChoices
          busy={busy}
          onStart={(routine, library) => void write(
            () => buildWorkoutDraft(routine, library, randomUUID(), new Date()),
            "Não foi possível salvar o treino. Tente novamente.",
          )}
        />
      )}
      {draft && (
        <>
          <RoutineText heading>{draft.name}</RoutineText>
          {rest && (
            <RestTimer rest={rest} onSkip={() => setRest(null)}
              onAdjust={(direction) => setRest({
                ...rest, endsAt: adjustRestEnd(rest.endsAt, direction, Date.now()),
              })} />
          )}
          <LiveSets draft={draft} disabled={busy} onChange={(next, nextRest) => void write(
            () => next, "Não foi possível salvar as alterações. Tente novamente.", nextRest,
          )} />
          <RoutineCard>
            {confirmDiscard ? (
              <>
                <RoutineText>Descartar este treino?</RoutineText>
                <RoutineButton label="Manter treino" onPress={() => setConfirmDiscard(false)} disabled={busy} />
                <RoutineButton
                  label="Confirmar descarte"
                  onPress={() => void write(() => null, "Não foi possível descartar o treino. Tente novamente.")}
                  disabled={busy}
                />
              </>
            ) : <RoutineButton label="Descartar treino" onPress={() => setConfirmDiscard(true)} />}
          </RoutineCard>
        </>
      )}
    </RoutinePage>
  );
}

function StartChoices({ busy, onStart }: {
  busy: boolean;
  onStart: (routine: Routine | null, library: readonly Exercise[]) => void;
}) {
  const data = useWorkoutStartData();
  if (data.status === "unauthorized" || data.status === "signed-out") {
    return <RoutineText alert>Entre novamente na sua conta para começar.</RoutineText>;
  }
  const routines = data.status === "ready" ? data.routines : null;
  const library = data.status === "ready" ? data.exercises?.data ?? [] : [];

  return (
    <>
      <RoutineButton label="Começar treino vazio" primary onPress={() => onStart(null, [])} disabled={busy} />
      <RoutineText heading>Começar de uma rotina</RoutineText>
      {data.status === "loading" ? <RoutineText>Carregando rotinas…</RoutineText> : (
        <>
          {!routines && <RoutineText alert>Não foi possível carregar as rotinas.</RoutineText>}
          {routines?.fromCache && <RoutineText>Mostrando as rotinas salvas no celular.</RoutineText>}
          {routines?.data.routines.length === 0 && <RoutineText>Você ainda não tem rotinas.</RoutineText>}
          {routines?.data.routines.map((routine) => (
            <RoutineButton
              key={routine.id}
              label={routine.name}
              accessibilityLabel={`Começar ${routine.name}`}
              onPress={() => onStart(routine, library)}
              disabled={busy}
            />
          ))}
          <RoutineButton label="Atualizar rotinas" onPress={data.retry} disabled={busy} />
        </>
      )}
    </>
  );
}
