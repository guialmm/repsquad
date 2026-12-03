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
  type OutboxSession,
  type OutboxStore,
  type SendResult,
} from "@/workouts/outbox";
import { sendWorkout } from "@/workouts/send-workout";

import { mockApi, mockApiHanging, mockApiOffline } from "./helpers/mock-api";

type Payload = { client_id: string; name: string };

const NOW = new Date("2026-12-01T10:00:00-03:00");
const GUI: OutboxSession = { userId: 1, token: "token-do-gui" };
const LUIZ: OutboxSession = { userId: 2, token: "token-do-luiz" };

function workout(clientId: string): Payload {
  return { client_id: clientId, name: `Treino ${clientId}` };
}

function queueOf(ids: string[], ownerId = GUI.userId): OutboxItem<Payload>[] {
  return ids.reduce<OutboxItem<Payload>[]>(
    (queue, id) => enqueue(queue, workout(id), ownerId, NOW),
    [],
  );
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

/** Um envio que só responde quando o teste mandar. */
function pendingSend() {
  let finish: (result: SendResult) => void = () => {};
  const promise = new Promise<SendResult>((resolve) => {
    finish = resolve;
  });
  return { promise, finish: (result: SendResult) => finish(result) };
}

/** Espera (sem relógio) até a condição valer: deixa as promessas pendentes andarem. */
async function waitFor(condition: () => boolean) {
  for (let tries = 0; tries < 50 && !condition(); tries++) {
    await Promise.resolve();
  }
  expect(condition()).toBe(true);
}

describe("enqueue", () => {
  test("coloca o treino no fim da fila, esperando envio, com a conta dona dele", () => {
    const items = queueOf(["a", "b"]);

    expect(items.map((item) => item.clientId)).toEqual(["a", "b"]);
    expect(items[1]).toEqual({
      clientId: "b",
      ownerId: GUI.userId,
      payload: workout("b"),
      queuedAt: NOW.toISOString(),
      attempts: 0,
      status: "pending",
      lastError: null,
    });
  });

  test("o mesmo treino duas vezes não duplica a fila", () => {
    const once = queueOf(["a"]);

    expect(enqueue(once, workout("a"), GUI.userId, NOW)).toBe(once);
  });
});

describe("flush", () => {
  test("envia na ordem em que os treinos entraram e esvazia a fila", async () => {
    const sentOrder: string[] = [];
    const send = async (payload: Payload): Promise<SendResult> => {
      sentOrder.push(payload.client_id);
      return { kind: "sent" };
    };

    const result = await flush(queueOf(["a", "b", "c"]), send, GUI);

    expect(sentOrder).toEqual(["a", "b", "c"]);
    expect(result.items).toEqual([]);
    expect(result.sent).toEqual(["a", "b", "c"]);
  });

  test("envia com o token da conta dona da fila", async () => {
    const send = jest.fn(async (): Promise<SendResult> => ({ kind: "sent" }));

    await flush(queueOf(["a"]), send, GUI);

    expect(send).toHaveBeenCalledWith(workout("a"), GUI.token);
  });

  test("treinos de outra conta ficam guardados e não saem com o token de quem entrou", async () => {
    const send = jest.fn(async (): Promise<SendResult> => ({ kind: "sent" }));
    const items = [...queueOf(["do-gui"]), ...queueOf(["do-luiz"], LUIZ.userId)];

    const result = await flush(items, send, LUIZ);

    expect(send).toHaveBeenCalledTimes(1);
    expect(send).toHaveBeenCalledWith(workout("do-luiz"), LUIZ.token);
    expect(result.items.map((item) => item.clientId)).toEqual(["do-gui"]);
  });

  test("sem internet, para no primeiro e mantém todos na mesma ordem", async () => {
    const send = jest.fn(async (): Promise<SendResult> => ({ kind: "retry", reason: "offline" }));

    const result = await flush(queueOf(["a", "b"]), send, GUI);

    expect(send).toHaveBeenCalledTimes(1);
    expect(result.sent).toEqual([]);
    expect(result.items.map((item) => item.clientId)).toEqual(["a", "b"]);
    expect(result.items[0]).toMatchObject({ attempts: 1, status: "pending", lastError: "offline" });
    expect(result.items[1]).toMatchObject({ attempts: 0, lastError: null });
  });

  test("treino recusado pela API fica guardado e não trava os próximos", async () => {
    const send = async (payload: Payload): Promise<SendResult> =>
      payload.client_id === "a" ? { kind: "rejected", status: 422 } : { kind: "sent" };

    const result = await flush(queueOf(["a", "b"]), send, GUI);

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
    const rejected: OutboxItem<Payload> = { ...queueOf(["a"])[0], status: "rejected" };

    const result = await flush([rejected], send, GUI);

    expect(send).not.toHaveBeenCalled();
    expect(result.items).toEqual([rejected]);
  });

  test("um erro inesperado no envio conta como tentar de novo, sem perder o treino", async () => {
    const send = async (): Promise<SendResult> => {
      throw new Error("quebrou");
    };

    const result = await flush(queueOf(["a"]), send, GUI);

    expect(result.items[0]).toMatchObject({ clientId: "a", attempts: 1, lastError: "quebrou" });
  });
});

describe("createOutbox", () => {
  test("guarda no celular ao entrar na fila, antes de tentar enviar", async () => {
    const { store, current } = memoryStore();
    const outbox = createOutbox(store, async () => ({ kind: "retry", reason: "offline" }), () => GUI, () => NOW);

    await outbox.add(workout("a"), GUI.userId);

    expect(current().map((item) => item.clientId)).toEqual(["a"]);
  });

  test("reenvia quando a conexão volta e só tira da fila o que a API confirmou", async () => {
    const { store, current } = memoryStore();
    let online = false;
    const send = async (): Promise<SendResult> =>
      online ? { kind: "sent" } : { kind: "retry", reason: "offline" };
    const outbox = createOutbox(store, send, () => GUI, () => NOW);

    await outbox.add(workout("a"), GUI.userId);
    await outbox.add(workout("b"), GUI.userId);
    expect(await outbox.flush()).toEqual([]);
    expect(current()).toHaveLength(2);

    online = true;
    expect(await outbox.flush()).toEqual(["a", "b"]);
    expect(current()).toEqual([]);
  });

  test("sem ninguém logado, não envia nada", async () => {
    const { store, current } = memoryStore(queueOf(["a"]));
    const send = jest.fn(async (): Promise<SendResult> => ({ kind: "sent" }));
    const outbox = createOutbox(store, send, () => null, () => NOW);

    expect(await outbox.flush()).toEqual([]);
    expect(send).not.toHaveBeenCalled();
    expect(current()).toHaveLength(1);
  });

  test("dois envios ao mesmo tempo não mandam o treino duas vezes", async () => {
    const { store } = memoryStore(queueOf(["a"]));
    const send = jest.fn(async (): Promise<SendResult> => ({ kind: "sent" }));
    const outbox = createOutbox(store, send, () => GUI, () => NOW);

    const [first, second] = await Promise.all([outbox.flush(), outbox.flush()]);

    expect(send).toHaveBeenCalledTimes(1);
    expect(first).toEqual(["a"]);
    expect(second).toEqual(["a"]);
  });

  test("treino que entra durante um envio é gravado na hora, sem esperar a rede", async () => {
    const { store, current } = memoryStore(queueOf(["a"]));
    const sendingA = pendingSend();
    const send = jest.fn(async (payload: Payload) =>
      payload.client_id === "a" ? sendingA.promise : ({ kind: "retry", reason: "offline" } as const),
    );
    const outbox = createOutbox(store, send, () => GUI, () => NOW);

    const flushing = outbox.flush();
    await outbox.add(workout("b"), GUI.userId);

    // A ainda não respondeu, mas B já está gravado: se o app fechar agora, nada se perde.
    expect(current().map((item) => item.clientId)).toEqual(["a", "b"]);

    sendingA.finish({ kind: "sent" });
    await flushing;
    expect(current().map((item) => item.clientId)).toEqual(["b"]);
  });

  test("se a conta mudar no meio do envio, os próximos treinos não saem com o token novo", async () => {
    const { store, current } = memoryStore(queueOf(["a", "b"]));
    let session: OutboxSession | null = GUI;
    const send = jest.fn(async (): Promise<SendResult> => {
      // Enquanto A está a caminho da API, o Gui sai e o Luiz entra no mesmo celular.
      session = LUIZ;
      return { kind: "sent" };
    });
    const outbox = createOutbox(store, send, () => session, () => NOW);

    expect(await outbox.flush()).toEqual(["a"]);
    expect(send).toHaveBeenCalledTimes(1);
    expect(send).toHaveBeenCalledWith(workout("a"), GUI.token);
    expect(current().map((item) => item.clientId)).toEqual(["b"]);
  });

  test("se a conta mudar enquanto a fila é lida, nada sai com o token antigo", async () => {
    const items = queueOf(["a"]);
    let finishLoading: () => void = () => {};
    const store: OutboxStore<Payload> = {
      load: jest.fn(
        () =>
          new Promise<OutboxItem<Payload>[]>((resolve) => {
            finishLoading = () => resolve(items);
          }),
      ),
      save: jest.fn(async () => {}),
    };
    let session: OutboxSession | null = GUI;
    const send = jest.fn(async (): Promise<SendResult> => ({ kind: "sent" }));
    const outbox = createOutbox(store, send, () => session, () => NOW);

    const flushing = outbox.flush();
    await waitFor(() => (store.load as jest.Mock).mock.calls.length > 0);
    session = LUIZ;
    finishLoading();

    expect(await flushing).toEqual([]);
    expect(send).not.toHaveBeenCalled();
    expect(store.save).not.toHaveBeenCalled();
  });

  test("a conta nova que pede envio durante o envio da anterior tem a fila dela enviada", async () => {
    const { store, current } = memoryStore([...queueOf(["do-gui"]), ...queueOf(["do-luiz"], LUIZ.userId)]);
    let session: OutboxSession | null = GUI;
    const sendingGui = pendingSend();
    const send = jest.fn((payload: Payload) =>
      payload.client_id === "do-gui" ? sendingGui.promise : Promise.resolve<SendResult>({ kind: "sent" }),
    );
    const outbox = createOutbox(store, send, () => session, () => NOW);

    const guiFlush = outbox.flush();
    await waitFor(() => send.mock.calls.length > 0);
    session = LUIZ;
    const luizFlush = outbox.flush();
    sendingGui.finish({ kind: "sent" });

    expect(await guiFlush).toEqual(["do-gui"]);
    expect(await luizFlush).toEqual(["do-luiz"]);
    expect(send).toHaveBeenLastCalledWith(workout("do-luiz"), LUIZ.token);
    expect(current()).toEqual([]);
  });

  test("lista o que ainda está na fila", async () => {
    const { store } = memoryStore(queueOf(["a"]));
    const outbox = createOutbox(store, async () => ({ kind: "sent" }), () => GUI, () => NOW);

    expect((await outbox.pending()).map((item) => item.clientId)).toEqual(["a"]);
  });
});

describe("sendWorkout", () => {
  afterEach(() => {
    setAuthToken(null);
    jest.useRealTimers();
  });

  test("201 da API: enviado, com o token recebido e não o da sessão atual", async () => {
    const api = mockApi({ "POST /workouts": { status: 201, body: { id: 1 } } });
    setAuthToken("token-de-outra-conta");

    await expect(sendWorkout(workout("a"), GUI.token)).resolves.toEqual({ kind: "sent" });
    const [, init] = api.mock.calls[0];
    expect(JSON.parse(init?.body as string)).toEqual(workout("a"));
    expect(new Headers(init?.headers).get("Authorization")).toBe(`Bearer ${GUI.token}`);
  });

  test("sem internet: tentar de novo depois", async () => {
    mockApiOffline();

    await expect(sendWorkout(workout("a"), GUI.token)).resolves.toEqual({
      kind: "retry",
      reason: "Network request failed",
    });
  });

  test("espera o Render acordar (cerca de 1 minuto) antes de desistir", async () => {
    // Relógio de mentira: o teste "pula" o tempo em vez de esperar de verdade.
    jest.useFakeTimers();
    mockApiHanging();
    const finished = jest.fn();

    sendWorkout(workout("a"), GUI.token).then(finished);
    await jest.advanceTimersByTimeAsync(75_000);
    expect(finished).not.toHaveBeenCalled();

    await jest.advanceTimersByTimeAsync(15_000);
    expect(finished).toHaveBeenCalledWith({
      kind: "retry",
      reason: "A requisição foi cancelada.",
    });
  });

  test.each([500, 503, 401, 408, 429])("API respondeu %i: tentar de novo depois", async (status) => {
    mockApi({ "POST /workouts": { status, body: { detail: "erro" } } });

    await expect(sendWorkout(workout("a"), GUI.token)).resolves.toEqual({
      kind: "retry",
      reason: `API respondeu ${status}`,
    });
  });

  test("409: a API já tinha salvo este treino (reenvio), então conta como enviado", async () => {
    mockApi({ "POST /workouts": { status: 409, body: { detail: "Este treino já foi salvo." } } });

    await expect(sendWorkout(workout("a"), GUI.token)).resolves.toEqual({ kind: "sent" });
  });

  test.each(["Rotina não encontrada.", "Exercício não encontrado."])(
    "preserva o motivo da referência recusada: %s",
    async (detail) => {
      mockApi({ "POST /workouts": { status: 404, body: { detail } } });
      await expect(sendWorkout(workout("a"), GUI.token)).resolves.toEqual({
        kind: "rejected", status: 404, detail,
      });
    },
  );

  test.each([400, 404, 422])("API respondeu %i: recusado", async (status) => {
    mockApi({ "POST /workouts": { status, body: { detail: "erro" } } });

    await expect(sendWorkout(workout("a"), GUI.token)).resolves.toEqual({ kind: "rejected", status });
  });
});
