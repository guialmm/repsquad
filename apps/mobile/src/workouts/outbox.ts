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

/** Todo treino da fila tem um `client_id` gerado no celular: reenviar não duplica na API. */
export type OutboxPayload = { client_id: string };

export type OutboxItem<T extends OutboxPayload> = {
  clientId: string;
  payload: T;
  queuedAt: string;
  attempts: number;
  /** "rejected": a API recusou (ex.: 422). Fica guardado, mas não é reenviado sozinho. */
  status: "pending" | "rejected";
  lastError: string | null;
};

/** Resposta do envio de um treino. */
export type SendResult =
  | { kind: "sent" }
  /** Sem internet, servidor fora do ar ou login vencido: tenta de novo mais tarde. */
  | { kind: "retry"; reason: string }
  /** A API disse que o treino tem problema: tentar de novo daria o mesmo erro. */
  | { kind: "rejected"; status: number };

export type SendWorkout<T> = (payload: T) => Promise<SendResult>;

export type OutboxStore<T extends OutboxPayload> = {
  load(): Promise<OutboxItem<T>[]>;
  save(items: OutboxItem<T>[]): Promise<void>;
};

/** Põe o treino no fim da fila. Se ele já estiver lá, devolve a mesma fila. */
export function enqueue<T extends OutboxPayload>(
  items: OutboxItem<T>[],
  payload: T,
  now: Date,
): OutboxItem<T>[] {
  if (items.some((item) => item.clientId === payload.client_id)) {
    return items;
  }
  return [
    ...items,
    {
      clientId: payload.client_id,
      payload,
      queuedAt: now.toISOString(),
      attempts: 0,
      status: "pending",
      lastError: null,
    },
  ];
}

async function trySend<T>(send: SendWorkout<T>, payload: T): Promise<SendResult> {
  try {
    return await send(payload);
  } catch (error) {
    return { kind: "retry", reason: error instanceof Error ? error.message : String(error) };
  }
}

/**
 * Envia a fila em ordem. Para no primeiro "tenta de novo" para não passar um treino
 * na frente do outro. Devolve a fila que sobrou e os `client_id` enviados.
 */
export async function flush<T extends OutboxPayload>(
  items: OutboxItem<T>[],
  send: SendWorkout<T>,
): Promise<{ items: OutboxItem<T>[]; sent: string[] }> {
  const remaining: OutboxItem<T>[] = [];
  const sent: string[] = [];

  for (let index = 0; index < items.length; index++) {
    const item = items[index];
    if (item.status === "rejected") {
      remaining.push(item);
      continue;
    }

    const result = await trySend(send, item.payload);
    if (result.kind === "sent") {
      sent.push(item.clientId);
    } else if (result.kind === "rejected") {
      remaining.push({
        ...item,
        attempts: item.attempts + 1,
        status: "rejected",
        lastError: `API respondeu ${result.status}`,
      });
    } else {
      remaining.push(
        { ...item, attempts: item.attempts + 1, lastError: result.reason },
        ...items.slice(index + 1),
      );
      break;
    }
  }

  return { items: remaining, sent };
}

export type Outbox<T extends OutboxPayload> = {
  /** Grava o treino na fila do celular (não envia: chame `flush` depois). */
  add(payload: T): Promise<void>;
  /** Tenta enviar a fila. Devolve os `client_id` que a API confirmou. */
  flush(): Promise<string[]>;
  pending(): Promise<OutboxItem<T>[]>;
};

/**
 * Junta a fila com onde ela fica gravada. As operações rodam uma de cada vez, então um
 * treino que entra durante um envio não se perde, e dois `flush` ao mesmo tempo (ex.: a
 * conexão volta duas vezes seguidas) viram um envio só.
 */
export function createOutbox<T extends OutboxPayload>(
  store: OutboxStore<T>,
  send: SendWorkout<T>,
  now: () => Date = () => new Date(),
): Outbox<T> {
  let last: Promise<unknown> = Promise.resolve();
  let flushing: Promise<string[]> | null = null;

  function exclusive<R>(task: () => Promise<R>): Promise<R> {
    const run = last.then(task, task);
    last = run.catch(() => undefined);
    return run;
  }

  return {
    add(payload) {
      return exclusive(async () => {
        await store.save(enqueue(await store.load(), payload, now()));
      });
    },
    flush() {
      flushing ??= exclusive(async () => {
        const result = await flush(await store.load(), send);
        await store.save(result.items);
        return result.sent;
      }).finally(() => {
        flushing = null;
      });
      return flushing;
    },
    pending() {
      return exclusive(() => store.load());
    },
  };
}
