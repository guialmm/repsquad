import { apiFetch } from "@/api/client";
import { errorMessage } from "@/format";

import {
  apiStatusMessage, MISSING_EXERCISE, MISSING_ROUTINE, type OutboxPayload, type SendResult, type WorkoutRecords,
} from "./outbox";

/**
 * O Render grátis dorme sem uso e leva cerca de 1 minuto para acordar (ADR 0008). O envio
 * espera esse tempo com folga, senão um treino finalizado com a API dormindo voltaria
 * para a fila mesmo com internet.
 */
const SEND_TIMEOUT_MS = 90_000;

/**
 * Respostas que podem dar certo numa próxima tentativa: login vencido (401, depois de
 * entrar de novo), tempo esgotado (408), muitas chamadas (429) e erro do servidor (5xx).
 */
function isRetryable(status: number) {
  return status === 401 || status === 408 || status === 429 || status >= 500;
}

/**
 * Envia um treino finalizado para a API (POST /workouts) e diz o que fazer com ele.
 * O `token` é o da conta dona do treino, e não o login atual do app: assim um treino
 * nunca sai em nome de outra pessoa que entrou no mesmo celular.
 */
export async function sendWorkout(payload: OutboxPayload, token: string): Promise<SendResult> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), SEND_TIMEOUT_MS);
  try {
    const response = await apiFetch(
      "/workouts",
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
        signal: controller.signal,
      },
      token,
    );
    // 409: a API já tinha salvo este client_id (a resposta do primeiro envio se perdeu).
    if (response.ok) {
      const body: { records?: WorkoutRecords } | null = await response.json().catch(() => null);
      return Array.isArray(body?.records) ? { kind: "sent", records: body.records } : { kind: "sent" };
    }
    if (response.status === 409) return { kind: "sent" };
    if (isRetryable(response.status)) {
      return { kind: "retry", reason: apiStatusMessage(response.status) };
    }
    if (response.status === 404) {
      const body = await response.json().catch(() => null);
      if (body?.detail === MISSING_ROUTINE || body?.detail === MISSING_EXERCISE) {
        return { kind: "rejected", status: 404, detail: body.detail };
      }
    }
    return { kind: "rejected", status: response.status };
  } catch (error) {
    return { kind: "retry", reason: errorMessage(error) };
  } finally {
    clearTimeout(timeout);
  }
}
