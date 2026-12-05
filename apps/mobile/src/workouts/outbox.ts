/**
 * Fila de envio (outbox) dos treinos finalizados: ADR 0008 e issue #13.
 *
 * Ao finalizar, o treino é gravado primeiro no celular e só sai da fila quando a API
 * confirma. Assim nenhum treino se perde sem internet, com o servidor dormindo ou com
 * o app fechado no meio do envio.
 *
 * Esta parte não sabe onde a fila fica gravada nem como o treino chega à API: quem usa
 * passa um `OutboxStore` (o SQLite entra no próximo PR) e uma função `send`.
 */

import type { components } from "@/api/schema";
import { errorMessage } from "@/format";

/** Todo treino da fila tem um `client_id` gerado no celular: reenviar não duplica na API. */
export type OutboxPayload = { client_id: string; routine_id?: number | null; name?: string };

export const MISSING_ROUTINE = "Rotina não encontrada.";
export const MISSING_EXERCISE = "Exercício não encontrado.";

export type OutboxItem<T extends OutboxPayload> = {
  clientId: string;
  /** Conta que fez o treino: ele só é enviado com o login dela. */
  ownerId: number;
  payload: T;
  queuedAt: string;
  attempts: number;
  /** "rejected": a API recusou (ex.: 422). Fica guardado, mas não é reenviado sozinho. */
  status: "pending" | "rejected";
  lastError: string | null;
};

/** Quem está logado no celular agora. */
export type OutboxSession = { userId: number; token: string };

/** Resposta do envio de um treino. */
export type WorkoutRecords = components["schemas"]["RecordOut"][];

export type SendResult =
  | { kind: "sent"; records?: WorkoutRecords }
  /** Sem internet, servidor fora do ar ou login vencido: tenta de novo mais tarde. */
  | { kind: "retry"; reason: string }
  /** A API disse que o treino tem problema: tentar de novo daria o mesmo erro. */
  | { kind: "rejected"; status: number; detail?: string };

/** Envia um treino com o token recebido (nunca com o login "da vez" do app). */
export type SendWorkout<T> = (payload: T, token: string) => Promise<SendResult>;

export type OutboxStore<T extends OutboxPayload> = {
  load(): Promise<OutboxItem<T>[]>;
  save(items: OutboxItem<T>[]): Promise<void>;
};

/** Põe o treino no fim da fila. Se ele já estiver lá, devolve a mesma fila. */
export function enqueue<T extends OutboxPayload>(
  items: OutboxItem<T>[],
  payload: T,
  ownerId: number,
  now: Date,
): OutboxItem<T>[] {
  if (items.some((item) => item.clientId === payload.client_id)) {
    return items;
  }
  return [
    ...items,
    {
      clientId: payload.client_id,
      ownerId,
      payload,
      queuedAt: now.toISOString(),
      attempts: 0,
      status: "pending",
      lastError: null,
    },
  ];
}

export function canRetryWithoutRoutine(item: OutboxItem<OutboxPayload>): boolean {
  return item.status === "rejected" && typeof item.payload.routine_id === "number" &&
    // Versões anteriores guardavam somente o status HTTP.
    (item.lastError === MISSING_ROUTINE || item.lastError === "API respondeu 404");
}

/** O próximo treino da conta que pode ser enviado, na ordem em que entrou na fila. */
/** Texto guardado na fila quando a API responde com erro sem um `detail` conhecido. */
export function apiStatusMessage(status: number): string {
  return `API respondeu ${status}`;
}

function nextToSend<T extends OutboxPayload>(items: OutboxItem<T>[], ownerId: number) {
  return items.find((item) => item.status === "pending" && item.ownerId === ownerId);
}

/** Aplica a resposta da API na fila atual, que pode ter ganhado treinos durante o envio. */
function applyResult<T extends OutboxPayload>(
  items: OutboxItem<T>[],
  clientId: string,
  result: SendResult,
): OutboxItem<T>[] {
  if (result.kind === "sent") {
    return items.filter((item) => item.clientId !== clientId);
  }
  return items.map((item) => {
    if (item.clientId !== clientId) return item;
    const attempts = item.attempts + 1;
    return result.kind === "rejected"
      ? { ...item, attempts, status: "rejected", lastError: result.detail ?? apiStatusMessage(result.status) }
      : { ...item, attempts, lastError: result.reason };
  });
}

async function trySend<T>(send: SendWorkout<T>, payload: T, token: string): Promise<SendResult> {
  try {
    return await send(payload, token);
  } catch (error) {
    return { kind: "retry", reason: errorMessage(error) };
  }
}

/**
 * Envia, em ordem, os treinos da conta logada. Para no primeiro "tenta de novo" para não
 * passar um treino na frente do outro. Devolve a fila que sobrou e os `client_id` enviados.
 */
export async function flush<T extends OutboxPayload>(
  items: OutboxItem<T>[],
  send: SendWorkout<T>,
  session: OutboxSession,
): Promise<{ items: OutboxItem<T>[]; sent: string[] }> {
  let remaining = items;
  const sent: string[] = [];

  for (let item = nextToSend(remaining, session.userId); item; ) {
    const result = await trySend(send, item.payload, session.token);
    remaining = applyResult(remaining, item.clientId, result);
    if (result.kind === "sent") sent.push(item.clientId);
    if (result.kind === "retry") break;
    item = nextToSend(remaining, session.userId);
  }

  return { items: remaining, sent };
}

export type Outbox<T extends OutboxPayload> = {
  /** Grava o treino na fila do celular (não envia: chame `flush` depois). */
  add(payload: T, ownerId: number): Promise<void>;
  /** Tenta enviar a fila da conta logada. Devolve os `client_id` que a API confirmou. */
  flush(): Promise<string[]>;
  pending(): Promise<OutboxItem<T>[]>;
  retryWithoutRoutine(clientId: string, ownerId: number): Promise<void>;
};

function sameSession(a: OutboxSession | null, b: OutboxSession) {
  return a !== null && a.userId === b.userId && a.token === b.token;
}

/**
 * Junta a fila com onde ela fica gravada.
 *
 * - Ler e gravar a fila acontece um de cada vez, mas a trava é solta enquanto a rede
 *   responde: um treino finalizado durante um envio é gravado na hora.
 * - Dois `flush` da mesma conta ao mesmo tempo (ex.: a conexão volta duas vezes seguidas)
 *   viram um só. O `flush` de outra conta espera o envio anterior terminar e então envia
 *   a fila dela.
 * - O envio usa o login de quando ele começou e confere esse login logo antes de cada
 *   treino sair. Se a conta mudar no meio, ele para, e os treinos que faltam esperam a
 *   dona deles entrar de novo.
 */
export function createOutbox<T extends OutboxPayload>(
  store: OutboxStore<T>,
  send: SendWorkout<T>,
  getSession: () => OutboxSession | null,
  now: () => Date = () => new Date(),
): Outbox<T> {
  let last: Promise<unknown> = Promise.resolve();
  let flushing: { session: OutboxSession; run: Promise<string[]> } | null = null;

  function exclusive<R>(task: () => Promise<R>): Promise<R> {
    const run = last.then(task, task);
    last = run.catch(() => undefined);
    return run;
  }

  async function sendAll(session: OutboxSession): Promise<string[]> {
    const sent: string[] = [];
    while (sameSession(getSession(), session)) {
      const item = await exclusive(async () => nextToSend(await store.load(), session.userId));
      // A leitura é assíncrona: a conta pode ter mudado enquanto a fila era lida.
      if (!item || !sameSession(getSession(), session)) break;

      const result = await trySend(send, item.payload, session.token);
      await exclusive(async () => {
        await store.save(applyResult(await store.load(), item.clientId, result));
      });

      if (result.kind === "sent") sent.push(item.clientId);
      if (result.kind === "retry") break;
    }
    return sent;
  }

  return {
    add(payload, ownerId) {
      return exclusive(async () => {
        await store.save(enqueue(await store.load(), payload, ownerId, now()));
      });
    },
    flush() {
      const session = getSession();
      if (!session) return Promise.resolve([]);
      if (flushing && sameSession(flushing.session, session)) return flushing.run;

      // Outra conta (ou nenhum envio): começa depois do envio anterior, se houver.
      const previous = flushing?.run.catch(() => []) ?? Promise.resolve([]);
      const run: Promise<string[]> = previous
        .then(() => sendAll(session))
        .finally(() => {
          if (flushing?.run === run) flushing = null;
        });
      flushing = { session, run };
      return run;
    },
    pending() {
      return exclusive(() => store.load());
    },
    retryWithoutRoutine(clientId, ownerId) {
      return exclusive(async () => {
        const items = await store.load();
        if (getSession()?.userId !== ownerId) {
          throw new Error("Entre na conta dona do treino para reenviá-lo.");
        }
        const item = items.find((entry) => entry.clientId === clientId && entry.ownerId === ownerId);
        if (!item || !canRetryWithoutRoutine(item)) {
          throw new Error("Este treino não está disponível para reenvio sem rotina.");
        }
        await store.save(items.map((entry) => entry === item ? {
          ...entry, payload: { ...entry.payload, routine_id: null },
          status: "pending", lastError: null,
        } : entry));
      });
    },
  };
}
