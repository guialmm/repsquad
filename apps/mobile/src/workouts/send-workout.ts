import { apiFetch } from "@/api/client";

import type { OutboxPayload, SendResult } from "./outbox";

const SEND_TIMEOUT_MS = 30_000;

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
    if (response.ok) return { kind: "sent" };
    if (isRetryable(response.status)) {
      return { kind: "retry", reason: `API respondeu ${response.status}` };
    }
    return { kind: "rejected", status: response.status };
  } catch (error) {
    return { kind: "retry", reason: error instanceof Error ? error.message : String(error) };
  } finally {
    clearTimeout(timeout);
  }
}
