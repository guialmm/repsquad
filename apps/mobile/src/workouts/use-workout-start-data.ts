import { useEffect, useState } from "react";

import { useAuth } from "@/auth/auth-context";
import type { Exercise } from "@/exercises/types";

import {
  loadExerciseLibrary,
  loadRoutines,
  type Cached,
  type RoutineLibrary,
} from "./offline-cache";
import type { KeyValueStorage } from "./storage";

export type WorkoutStartData =
  | { status: "loading" }
  | { status: "signed-out" }
  | {
      status: "ready";
      /** `null`: a API falhou e não havia cópia no celular. */
      exercises: Cached<Exercise[]> | null;
      routines: Cached<RoutineLibrary> | null;
      /** Alguma parte veio do cache (sem internet ou com a API fora). */
      offline: boolean;
    };

type Options = { storage?: KeyValueStorage; now?: () => Date };

/**
 * O que a tela de começar treino (#12) precisa: a biblioteca e as rotinas da conta, da
 * API quando dá e do cache do celular quando não dá. Uma parte falhar não esconde a outra:
 * sem rotinas no cache, ainda dá para começar um treino vazio com a biblioteca.
 */
export function useWorkoutStartData(options: Options = {}) {
  const { user, token, isLoading } = useAuth();
  const [loadOptions] = useState(options);
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<{ key: string; data: WorkoutStartData }>();
  const userId = user?.id ?? null;
  const key = JSON.stringify([userId, token, attempt]);

  useEffect(() => {
    if (isLoading || userId === null || !token) return;
    const controller = new AbortController();
    Promise.allSettled([
      loadExerciseLibrary(userId, token, controller.signal, loadOptions),
      loadRoutines(userId, token, controller.signal, loadOptions),
    ]).then(([exercises, routines]) => {
      if (controller.signal.aborted) return;
      const ok = <T,>(settled: PromiseSettledResult<Cached<T>>) =>
        settled.status === "fulfilled" ? settled.value : null;
      const data = { exercises: ok(exercises), routines: ok(routines) };
      setResult({
        key,
        data: {
          status: "ready",
          ...data,
          offline: Boolean(data.exercises?.fromCache || data.routines?.fromCache),
        },
      });
    });
    return () => controller.abort();
  }, [isLoading, userId, token, key, loadOptions]);

  const data: WorkoutStartData =
    !isLoading && (userId === null || !token)
      ? { status: "signed-out" }
      : result?.key === key
        ? result.data
        : { status: "loading" };
  return { ...data, retry: () => setAttempt((value) => value + 1) };
}
