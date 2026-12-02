/**
 * Fila de envio (outbox) dos treinos finalizados: issue #13.
 * A gravação no celular e o envio à API são "de mentira" aqui; o SQLite entra no próximo PR.
 */
import { setAuthToken } from "@/api/client";
import {
  createOutbox,
  enqueue,
  flush,
  type OutboxItem,
  type OutboxStore,
  type SendResult,
} from "@/workouts/outbox";
import { sendWorkout } from "@/workouts/send-workout";

import { mockApi, mockApiOffline } from "./helpers/mock-api";

type Payload = { client_id: string; name: string };

const NOW = new Date("2026-12-01T10:00:00-03:00");

function workout(clientId: string): Payload {
  return { client_id: clientId, name: `Treino ${clientId}` };
}

function memoryStore(initial: OutboxItem<Payload>[] = []) {
  let saved = initial;
  const store: OutboxStore<Payload> = {
    load: jest.fn(async () => saved),
    save: jest.fn(async (items) => {
      saved = items;
    }),
  };
  return { store, current: () => saved };
}

describe("enqueue", () => {
  test("coloca o treino no fim da fila, esperando envio", () => {
    const items = enqueue(enqueue([], workout("a"), NOW), workout("b"), NOW);

    expect(items.map((item) => item.clientId)).toEqual(["a", "b"]);
    expect(items[1]).toEqual({
      clientId: "b",
      payload: workout("b"),
      queuedAt: NOW.toISOString(),
      attempts: 0,
      status: "pending",
      lastError: null,
    });
  });

  test("o mesmo treino duas vezes não duplica a fila", () => {
    const once = enqueue([], workout("a"), NOW);

    expect(enqueue(once, workout("a"), NOW)).toBe(once);
  });
});

describe("flush", () => {
  test("envia na ordem em que os treinos entraram e esvazia a fila", async () => {
    const sentOrder: string[] = [];
    const send = async (payload: Payload): Promise<SendResult> => {
      sentOrder.push(payload.client_id);
      return { kind: "sent" };
    };
    const items = ["a", "b", "c"].reduce<OutboxItem<Payload>[]>(
      (queue, id) => enqueue(queue, workout(id), NOW),
      [],
    );

    const result = await flush(items, send);

    expect(sentOrder).toEqual(["a", "b", "c"]);
    expect(result.items).toEqual([]);
    expect(result.sent).toEqual(["a", "b", "c"]);
  });

  test("sem internet, para no primeiro e mantém todos na mesma ordem", async () => {
    const send = jest.fn(async (): Promise<SendResult> => ({ kind: "retry", reason: "offline" }));
    const items = enqueue(enqueue([], workout("a"), NOW), workout("b"), NOW);

    const result = await flush(items, send);

    expect(send).toHaveBeenCalledTimes(1);
    expect(result.sent).toEqual([]);
    expect(result.items.map((item) => item.clientId)).toEqual(["a", "b"]);
    expect(result.items[0]).toMatchObject({ attempts: 1, status: "pending", lastError: "offline" });
    expect(result.items[1]).toMatchObject({ attempts: 0, lastError: null });
  });

  test("treino recusado pela API fica guardado e não trava os próximos", async () => {
    const send = async (payload: Payload): Promise<SendResult> =>
      payload.client_id === "a" ? { kind: "rejected", status: 422 } : { kind: "sent" };
    const items = enqueue(enqueue([], workout("a"), NOW), workout("b"), NOW);

    const result = await flush(items, send);

    expect(result.sent).toEqual(["b"]);
    expect(result.items).toHaveLength(1);
    expect(result.items[0]).toMatchObject({
      clientId: "a",
      status: "rejected",
      attempts: 1,
      lastError: "API respondeu 422",
    });
  });

  test("treino recusado não é reenviado sozinho", async () => {
    const send = jest.fn(async (): Promise<SendResult> => ({ kind: "sent" }));
    const [item] = enqueue([], workout("a"), NOW);
    const rejected: OutboxItem<Payload> = { ...item, status: "rejected" };

    const result = await flush([rejected], send);

    expect(send).not.toHaveBeenCalled();
    expect(result.items).toEqual([rejected]);
  });

  test("um erro inesperado no envio conta como tentar de novo, sem perder o treino", async () => {
    const send = async (): Promise<SendResult> => {
      throw new Error("quebrou");
    };

    const result = await flush(enqueue([], workout("a"), NOW), send);

    expect(result.items[0]).toMatchObject({ clientId: "a", attempts: 1, lastError: "quebrou" });
  });
});

describe("createOutbox", () => {
  test("guarda no celular ao entrar na fila, antes de tentar enviar", async () => {
    const { store, current } = memoryStore();
    const outbox = createOutbox(store, async () => ({ kind: "retry", reason: "offline" }), () => NOW);

    await outbox.add(workout("a"));

    expect(current().map((item) => item.clientId)).toEqual(["a"]);
  });

  test("reenvia quando a conexão volta e só tira da fila o que a API confirmou", async () => {
    const { store, current } = memoryStore();
    let online = false;
    const send = async (): Promise<SendResult> =>
      online ? { kind: "sent" } : { kind: "retry", reason: "offline" };
    const outbox = createOutbox(store, send, () => NOW);

    await outbox.add(workout("a"));
    await outbox.add(workout("b"));
    expect(await outbox.flush()).toEqual([]);
    expect(current()).toHaveLength(2);

    online = true;
    expect(await outbox.flush()).toEqual(["a", "b"]);
    expect(current()).toEqual([]);
  });

  test("dois envios ao mesmo tempo não mandam o treino duas vezes", async () => {
    const { store } = memoryStore();
    const send = jest.fn(async (): Promise<SendResult> => ({ kind: "sent" }));
    const outbox = createOutbox(store, send, () => NOW);
    await store.save(enqueue([], workout("a"), NOW));

    const [first, second] = await Promise.all([outbox.flush(), outbox.flush()]);

    expect(send).toHaveBeenCalledTimes(1);
    expect(first).toEqual(["a"]);
    expect(second).toEqual(["a"]);
  });

  test("treino que entra durante um envio não se perde", async () => {
    const { store, current } = memoryStore();
    let finishSendingA: (result: SendResult) => void = () => {};
    const sendingA = new Promise<SendResult>((resolve) => {
      finishSendingA = resolve;
    });
    const send = async (payload: Payload): Promise<SendResult> =>
      payload.client_id === "a" ? sendingA : { kind: "retry", reason: "offline" };
    const outbox = createOutbox(store, send, () => NOW);
    await store.save(enqueue([], workout("a"), NOW));

    const flushing = outbox.flush();
    const adding = outbox.add(workout("b"));
    finishSendingA({ kind: "sent" });
    await Promise.all([flushing, adding]);

    expect(current().map((item) => item.clientId)).toEqual(["b"]);
  });

  test("lista o que ainda está na fila", async () => {
    const { store } = memoryStore(enqueue([], workout("a"), NOW));
    const outbox = createOutbox(store, async () => ({ kind: "sent" }), () => NOW);

    expect((await outbox.pending()).map((item) => item.clientId)).toEqual(["a"]);
  });
});

describe("sendWorkout", () => {
  afterEach(() => setAuthToken(null));

  test("201 da API: enviado", async () => {
    const api = mockApi({ "POST /workouts": { status: 201, body: { id: 1 } } });
    setAuthToken("token-de-teste");

    await expect(sendWorkout(workout("a"))).resolves.toEqual({ kind: "sent" });
    const [, init] = api.mock.calls[0];
    expect(JSON.parse(init?.body as string)).toEqual(workout("a"));
    expect(new Headers(init?.headers).get("Authorization")).toBe("Bearer token-de-teste");
  });

  test("sem internet: tentar de novo depois", async () => {
    mockApiOffline();

    await expect(sendWorkout(workout("a"))).resolves.toEqual({
      kind: "retry",
      reason: "Network request failed",
    });
  });

  test.each([500, 503, 401, 408, 429])("API respondeu %i: tentar de novo depois", async (status) => {
    mockApi({ "POST /workouts": { status, body: { detail: "erro" } } });

    await expect(sendWorkout(workout("a"))).resolves.toEqual({
      kind: "retry",
      reason: `API respondeu ${status}`,
    });
  });

  test.each([400, 404, 422])("API respondeu %i: recusado", async (status) => {
    mockApi({ "POST /workouts": { status, body: { detail: "erro" } } });

    await expect(sendWorkout(workout("a"))).resolves.toEqual({ kind: "rejected", status });
  });
});
