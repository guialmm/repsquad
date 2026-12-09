import { useEffect, useState } from "react";

import { ApiRequestError } from "@/api/client";
import { useAuth } from "@/auth/auth-context";
import type { Exercise } from "@/exercises/types";

import {
  hasUnknownExercises,
  loadExerciseLibrary,
  loadRoutines,
  type Cached,
  type RoutineLibrary,
} from "./offline-cache";
import type { KeyValueStorage } from "./storage";

export type WorkoutStartData =
  | { status: "loading" }
  | { status: "signed-out" }
  /** A API recusou o login (401/403): nada do cache é mostrado, a pessoa entra de novo. */
  | { status: "unauthorized" }
  | {
      status: "ready";
      /** `null`: a API falhou e não havia cópia no celular (ou ainda está chegando). */
      exercises: Cached<Exercise[]> | null;
      /** A biblioteca ainda está chegando: os nomes dos exercícios aparecem depois. */
      loadingExercises: boolean;
      routines: Cached<RoutineLibrary> | null;
      /** As rotinas na tela são a cópia do celular (ou a busca anterior) e a API ainda vai responder. */
      refreshing: boolean;
      /** Alguma parte veio do cache porque a API não respondeu. */
      offline: boolean;
    };

type Options = { storage?: KeyValueStorage; now?: () => Date };

/** A biblioteca muda pouco: uma cópia com menos de 1 dia é usada sem baixar as ~9 páginas. */
export const LIBRARY_MAX_AGE_MS = 24 * 60 * 60 * 1000;

/** O que já chegou para uma sessão (pessoa + token). `undefined`: ainda não chegou. */
type Loaded = {
  session: string;
  exercises?: Cached<Exercise[]> | null;
  routines?: Cached<RoutineLibrary> | null;
  /** De qual tentativa é a resposta final (API ou reserva do cache) de cada parte. */
  exercisesAttempt?: number;
  routinesAttempt?: number;
  refused?: boolean;
};

function isRefusedSession(error: unknown) {
  return error instanceof ApiRequestError && (error.status === 401 || error.status === 403);
}

/**
 * O que a tela de começar treino (#11) precisa: a biblioteca e as rotinas da conta, da
 * API quando dá e do cache do celular quando não dá.
 *
 * As duas partes chegam separadas (#201): as rotinas não esperam a biblioteca, que tem
 * várias páginas. Com cópia das rotinas no celular, ela aparece na hora e é trocada pela
 * versão da API quando ela responder. Uma parte falhar não esconde a outra; a exceção é a
 * API recusar o login em qualquer uma das buscas: aí nada do cache da conta aparece.
 */
export function useWorkoutStartData(options: Options = {}) {
  const { user, token, isLoading } = useAuth();
  const [loadOptions] = useState(options);
  const [attempt, setAttempt] = useState(0);
  const [loaded, setLoaded] = useState<Loaded>();
  const userId = user?.id ?? null;
  const session = JSON.stringify([userId, token]);

  useEffect(() => {
    if (isLoading || userId === null || !token) return;
    const controller = new AbortController();
    const { signal } = controller;
    const update = (patch: Omit<Loaded, "session">) => {
      if (signal.aborted) return;
      setLoaded((previous) => ({
        ...(previous?.session === session ? previous : { session }),
        ...patch,
      }));
    };
    function settle<T>(promise: Promise<Cached<T>>, done: (value: Cached<T> | null) => void) {
      promise.then(done, (error: unknown) => {
        if (isRefusedSession(error)) update({ refused: true });
        else done(null);
      });
    }

    const library = loadExerciseLibrary(userId, token, signal, {
      ...loadOptions,
      maxAgeMs: LIBRARY_MAX_AGE_MS,
    });
    const routines = loadRoutines(userId, token, signal, {
      ...loadOptions,
      onCached: (cached) => update({ routines: cached }),
    });
    settle(library, (exercises) => update({ exercises, exercisesAttempt: attempt }));
    settle(routines, (value) => update({ routines: value, routinesAttempt: attempt }));

    // Cópia recente da biblioteca, mas sem algum exercício das rotinas: busca a biblioteca.
    Promise.all([library, routines]).then(([exercises, fresh]) => {
      if (!exercises.recent || fresh.fromCache) return;
      if (!hasUnknownExercises(exercises.data, fresh.data)) return;
      settle(loadExerciseLibrary(userId, token, signal, loadOptions), (value) => {
        if (value) update({ exercises: value });
      });
    }, () => {});

    return () => controller.abort();
  }, [isLoading, userId, token, session, attempt, loadOptions]);

  const retry = () => setAttempt((value) => value + 1);
  if (!isLoading && (userId === null || !token)) return { status: "signed-out" as const, retry };
  if (loaded?.session !== session) return { status: "loading" as const, retry };
  if (loaded.refused) return { status: "unauthorized" as const, retry };
  if (loaded.routines === undefined) return { status: "loading" as const, retry };

  const exercises = loaded.exercises ?? null;
  const routines = loaded.routines;
  const refreshing = loaded.routinesAttempt !== attempt;
  const data: WorkoutStartData = {
    status: "ready",
    exercises,
    loadingExercises: loaded.exercisesAttempt !== attempt,
    routines,
    refreshing,
    offline: Boolean((routines?.fromCache && !refreshing) || (exercises?.fromCache && !exercises.recent)),
  };
  return { ...data, retry };
}
