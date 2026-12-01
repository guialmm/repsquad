import { useEffect, useState } from "react";

import { ApiRequestError } from "@/api/client";
import { useAuth } from "@/auth/auth-context";

import { getExercise } from "./api";
import { useExercises } from "./exercises-context";
import type { Exercise } from "./types";

type Detail = { exercise: Exercise } | { message: string; retryable: boolean };

export function useExerciseDetail(id?: string) {
  const { token, isLoading } = useAuth();
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<{ key: string; detail: Detail }>();
  const { getById } = useExercises();
  const localExercise = id ? getById(id) : undefined;
  const validId = id && /^[1-9]\d{0,9}$/.test(id) && Number(id) <= 2_147_483_647 ? id : null;
  const key = JSON.stringify([token, id, attempt]);

  useEffect(() => {
    if (!validId || isLoading) return;
    const controller = new AbortController();
    getExercise(validId, token, controller.signal).then(
      (exercise) => {
        if (!controller.signal.aborted) setResult({ key, detail: { exercise } });
      },
      (error: unknown) => {
        if (controller.signal.aborted) return;
        const missing = error instanceof ApiRequestError && error.status === 404;
        setResult({
          key,
          detail: {
            message: missing ? "Exercício não encontrado." : "Não foi possível carregar o exercício.",
            retryable: !missing,
          },
        });
      },
    );
    return () => controller.abort();
  }, [validId, token, key, isLoading]);

  const detail = localExercise
    ? { exercise: localExercise }
    : !validId
      ? { message: "Exercício não encontrado.", retryable: false }
      : result?.key === key
        ? result.detail
        : undefined;
  return { detail, retry: () => setAttempt((value) => value + 1) };
}
