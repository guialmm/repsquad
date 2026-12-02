/**
 * Reenvio automático da fila de envio (ADR 0008, issue #13): quando o app abre, quando
 * volta para a tela e quando a internet volta.
 *
 * A fila fica num mapa em memória (o SQLite não existe no Jest), o envio é um jest.fn
 * e os avisos de "voltou para a tela" e "a internet voltou" são disparados pelo teste.
 */
import { act, render, screen, waitFor } from "@testing-library/react-native";
import { useEffect, useState, type ReactNode } from "react";
import { AppState, Text } from "react-native";

import { AuthProvider, useAuth } from "@/auth/auth-context";
import { saveSession } from "@/auth/storage";
import type { OutboxPayload, OutboxStore, SendResult, SendWorkout } from "@/workouts/outbox";
import { OutboxProvider, useOutbox } from "@/workouts/outbox-context";
import { deviceTriggers, isOnline, type SyncTriggers } from "@/workouts/outbox-sync";
import { createOutboxStore, type KeyValueStorage } from "@/workouts/storage";

import { mockApi } from "./helpers/mock-api";

// O nome começa com "mock" porque o jest.mock só aceita variáveis assim.
const mockNetworkListeners: ((state: object) => void)[] = [];

jest.mock("expo-network", () => ({
  addNetworkStateListener: (listener: (state: object) => void) => {
    mockNetworkListeners.push(listener);
    return {
      remove: () => mockNetworkListeners.splice(mockNetworkListeners.indexOf(listener), 1),
    };
  },
}));

jest.mock("expo-sqlite/kv-store", () => ({ SQLiteStorage: class {} }));

const GUI = { id: 1, name: "Gui", email: "gui@exemplo.com" };
const WORKOUT = { client_id: "4f1c0b8e-2d7a-4f3e-9b1a-6c5d4e3f2a10" };

/** A fila num mapa em memória. `queued()` lê o que está gravado sem esperar nada. */
function memoryStore(): OutboxStore<OutboxPayload> & { queued(): unknown[] } {
  const data = new Map<string, string>();
  const storage: KeyValueStorage = {
    getItemAsync: async (key) => data.get(key) ?? null,
    setItemAsync: async (key, value) => void data.set(key, value),
    removeItemAsync: async (key) => data.delete(key),
  };
  return {
    ...createOutboxStore(storage),
    queued: () => JSON.parse(data.get("workout-outbox") ?? "[]") as unknown[],
  };
}

/** Gatilhos de mentira: o teste diz quando o app voltou e quando a internet voltou. */
function fakeTriggers() {
  const foreground = new Set<() => void>();
  const reconnect = new Set<() => void>();
  const triggers: SyncTriggers = {
    onForeground: (listener) => {
      foreground.add(listener);
      return () => foreground.delete(listener);
    },
    onReconnect: (listener) => {
      reconnect.add(listener);
      return () => reconnect.delete(listener);
    },
  };
  return {
    triggers,
    appCameBack: () => foreground.forEach((listener) => listener()),
    internetCameBack: () => reconnect.forEach((listener) => listener()),
  };
}

let outbox: ReturnType<typeof useOutbox>;
let signOut: () => Promise<void>;

function Probe() {
  outbox = useOutbox();
  const auth = useAuth();
  const { user } = auth;
  signOut = auth.signOut;
  return <Text>{user ? `logado: ${user.name}` : "sem login"}</Text>;
}

async function renderApp(options: {
  store: OutboxStore<OutboxPayload>;
  send: SendWorkout<OutboxPayload>;
  triggers: SyncTriggers;
  loggedIn: boolean;
}) {
  if (options.loggedIn) {
    mockApi({ "GET /me": { body: GUI } });
    await saveSession({ token: "token-do-gui", user: GUI });
  }
  function Providers({ children }: { children: ReactNode }) {
    return (
      <AuthProvider>
        <OutboxProvider store={options.store} send={options.send} triggers={options.triggers}>
          {children}
        </OutboxProvider>
      </AuthProvider>
    );
  }
  await render(<Probe />, { wrapper: Providers });
  await screen.findByText(options.loggedIn ? "logado: Gui" : "sem login");
}

/**
 * Só para conferir que algo NÃO aconteceu (ex.: nada foi enviado): dá uma folga para as
 * promessas pendentes. Para o que deve acontecer, os testes usam o `waitFor`.
 */
async function settle() {
  await act(async () => {
    for (let i = 0; i < 10; i += 1) await Promise.resolve();
  });
}

const sent: SendResult = { kind: "sent" };
const offline: SendResult = { kind: "retry", reason: "Network request failed" };

describe("OutboxProvider", () => {
  test("envia a fila guardada quando o app abre com login", async () => {
    const store = memoryStore();
    await store.save([
      {
        clientId: WORKOUT.client_id,
        ownerId: GUI.id,
        payload: WORKOUT,
        queuedAt: "2026-12-01T13:00:00.000Z",
        attempts: 0,
        status: "pending",
        lastError: null,
      },
    ]);
    const send = jest.fn<Promise<SendResult>, [OutboxPayload, string]>(async () => sent);

    await renderApp({ store, send, triggers: fakeTriggers().triggers, loggedIn: true });

    await waitFor(() => expect(store.queued()).toEqual([]));
    expect(send).toHaveBeenCalledWith(WORKOUT, "token-do-gui");
  });

  test("reenvia quando a internet volta", async () => {
    const store = memoryStore();
    const send = jest.fn<Promise<SendResult>, [OutboxPayload, string]>(async () => offline);
    const fake = fakeTriggers();
    await renderApp({ store, send, triggers: fake.triggers, loggedIn: true });

    // Finalizou o treino sem internet: fica na fila.
    await act(() => outbox.add(WORKOUT));
    await waitFor(() => expect(store.queued()).toMatchObject([{ attempts: 1 }]));

    send.mockImplementation(async () => sent);
    await act(async () => fake.internetCameBack());

    await waitFor(() => expect(store.queued()).toEqual([]));
    expect(send).toHaveBeenLastCalledWith(WORKOUT, "token-do-gui");
  });

  test("reenvia quando o app volta para a tela", async () => {
    const store = memoryStore();
    const send = jest.fn<Promise<SendResult>, [OutboxPayload, string]>(async () => offline);
    const fake = fakeTriggers();
    await renderApp({ store, send, triggers: fake.triggers, loggedIn: true });
    await act(() => outbox.add(WORKOUT));
    await waitFor(() => expect(store.queued()).toMatchObject([{ attempts: 1 }]));

    send.mockImplementation(async () => sent);
    await act(async () => fake.appCameBack());

    await waitFor(() => expect(store.queued()).toEqual([]));
  });

  test("uma tela pode pôr o treino na fila no próprio useEffect logo depois do login", async () => {
    // Os efeitos dos filhos rodam antes dos efeitos do provider: a sessão já tem de estar lá.
    const store = memoryStore();
    const send = jest.fn<Promise<SendResult>, [OutboxPayload, string]>(async () => offline);
    mockApi({ "GET /me": { body: GUI } });
    await saveSession({ token: "token-do-gui", user: GUI });
    function FinishOnLogin() {
      const { add } = useOutbox();
      const { user } = useAuth();
      const [message, setMessage] = useState("esperando");
      useEffect(() => {
        if (!user) return;
        add(WORKOUT).then(
          () => setMessage("na fila"),
          (error: Error) => setMessage(error.message),
        );
      }, [user, add]);
      return <Text>{message}</Text>;
    }

    await render(
      <AuthProvider>
        <OutboxProvider store={store} send={send} triggers={fakeTriggers().triggers}>
          <FinishOnLogin />
        </OutboxProvider>
      </AuthProvider>,
    );

    expect(await screen.findByText("na fila")).toBeOnTheScreen();
    await waitFor(() => expect(send).toHaveBeenCalledWith(WORKOUT, "token-do-gui"));
    expect(store.queued()).toMatchObject([{ ownerId: GUI.id, status: "pending" }]);
  });

  test("a internet voltando durante um envio não se perde", async () => {
    const store = memoryStore();
    const answers: ((result: SendResult) => void)[] = [];
    const send = jest.fn<Promise<SendResult>, [OutboxPayload, string]>(
      () => new Promise((resolve) => answers.push(resolve)),
    );
    const fake = fakeTriggers();
    await renderApp({ store, send, triggers: fake.triggers, loggedIn: true });

    // O treino sai, mas a resposta demora (sinal fraco)...
    await act(() => outbox.add(WORKOUT));
    await waitFor(() => expect(send).toHaveBeenCalledTimes(1));
    // ...a internet volta de verdade enquanto isso...
    await act(async () => fake.internetCameBack());
    // ...e só depois o primeiro envio termina com "tenta de novo".
    await act(async () => answers[0]({ kind: "retry", reason: "Network request failed" }));

    // O aviso guardado roda um envio novo, que dá certo.
    await waitFor(() => expect(send).toHaveBeenCalledTimes(2));
    await act(async () => answers[1](sent));
    await waitFor(() => expect(store.queued()).toEqual([]));
  });

  test("pending mostra só os treinos da conta logada", async () => {
    const store = memoryStore();
    const item = (clientId: string, ownerId: number) => ({
      clientId, ownerId, payload: { client_id: clientId }, queuedAt: "2026-12-01T13:00:00.000Z",
      attempts: 1, status: "pending" as const, lastError: "Network request failed",
    });
    await store.save([item("do-gui", GUI.id), item("do-luiz", 2)]);
    const send = jest.fn<Promise<SendResult>, [OutboxPayload, string]>(async () => offline);
    await renderApp({ store, send, triggers: fakeTriggers().triggers, loggedIn: true });

    expect((await outbox.pending()).map((entry) => entry.clientId)).toEqual(["do-gui"]);

    await act(() => signOut());
    await screen.findByText("sem login");
    expect(await outbox.pending()).toEqual([]);
  });

  test("pending não devolve nada se a conta sair durante a leitura", async () => {
    const memory = memoryStore();
    // Só a leitura feita com a trava fechada espera o teste liberar.
    let gate: Promise<void> | null = null;
    let release: () => void = () => {};
    const store: OutboxStore<OutboxPayload> = {
      load: async () => {
        if (gate) await gate;
        return memory.load();
      },
      save: (items) => memory.save(items),
    };
    await memory.save([
      {
        clientId: WORKOUT.client_id, ownerId: GUI.id, payload: WORKOUT,
        queuedAt: "2026-12-01T13:00:00.000Z", attempts: 1, status: "pending", lastError: null,
      },
    ]);
    const send = jest.fn<Promise<SendResult>, [OutboxPayload, string]>(async () => offline);
    await renderApp({ store, send, triggers: fakeTriggers().triggers, loggedIn: true });
    await waitFor(() => expect(send).toHaveBeenCalled());
    await settle();

    gate = new Promise<void>((resolve) => (release = resolve));
    let reading: Promise<unknown> = Promise.resolve();
    await act(async () => {
      reading = outbox.pending();
    });
    await act(() => signOut());
    await screen.findByText("sem login");
    await act(async () => release());

    expect(await reading).toEqual([]);
    expect(await memory.load()).toHaveLength(1);
  });

  test("não envia nada sem login, nem quando a internet volta", async () => {
    const store = memoryStore();
    const send = jest.fn<Promise<SendResult>, [OutboxPayload, string]>(async () => sent);
    const fake = fakeTriggers();
    await renderApp({ store, send, triggers: fake.triggers, loggedIn: false });

    await act(async () => {
      fake.internetCameBack();
      fake.appCameBack();
    });
    await settle();

    expect(send).not.toHaveBeenCalled();
    await expect(outbox.add(WORKOUT)).rejects.toThrow("Entre na sua conta");
  });

  test("dois gatilhos juntos enviam o treino uma vez só", async () => {
    const store = memoryStore();
    let answer: (result: SendResult) => void = () => {};
    const send = jest.fn<Promise<SendResult>, [OutboxPayload, string]>(async () => offline);
    const fake = fakeTriggers();
    await renderApp({ store, send, triggers: fake.triggers, loggedIn: true });
    await act(() => outbox.add(WORKOUT));
    await waitFor(() => expect(store.queued()).toMatchObject([{ attempts: 1 }]));
    send.mockClear();

    // O servidor demora (Render acordando) enquanto chegam os dois avisos.
    send.mockImplementation(() => new Promise((resolve) => (answer = resolve)));
    await act(async () => {
      fake.internetCameBack();
      fake.appCameBack();
    });
    await waitFor(() => expect(send).toHaveBeenCalledTimes(1));
    await act(async () => fake.internetCameBack());
    await settle();

    expect(send).toHaveBeenCalledTimes(1);
    await act(async () => answer(sent));
    await waitFor(() => expect(store.queued()).toEqual([]));
    expect(send).toHaveBeenCalledTimes(1);
  });

  test("não quebra o app se a fila gravada estiver estragada", async () => {
    const warn = jest.spyOn(console, "warn").mockImplementation(() => {});
    const broken: OutboxStore<OutboxPayload> = {
      load: async () => {
        throw new Error("A fila de envio gravada no celular está estragada.");
      },
      save: async () => {},
    };
    const send = jest.fn<Promise<SendResult>, [OutboxPayload, string]>(async () => sent);

    await renderApp({ store: broken, send, triggers: fakeTriggers().triggers, loggedIn: true });

    await waitFor(() => expect(warn).toHaveBeenCalled());
    expect(await outbox.flush()).toEqual([]);
    expect(send).not.toHaveBeenCalled();
  });

  test("useOutbox fora do provider avisa o erro", async () => {
    jest.spyOn(console, "error").mockImplementation(() => {});
    function Orphan() {
      useOutbox();
      return null;
    }
    await expect(render(<Orphan />)).rejects.toThrow("OutboxProvider");
  });
});

describe("gatilhos do celular", () => {
  afterEach(() => {
    mockNetworkListeners.length = 0;
  });

  test("isOnline: conectado e sem o sistema dizer que a internet está fora", () => {
    expect(isOnline({ isConnected: true, isInternetReachable: true })).toBe(true);
    expect(isOnline({ isConnected: true })).toBe(true);
    expect(isOnline({ isConnected: true, isInternetReachable: false })).toBe(false);
    expect(isOnline({ isConnected: false })).toBe(false);
    expect(isOnline({})).toBe(false);
  });

  test("avisa só quando a internet volta, não a cada mudança de rede", () => {
    const listener = jest.fn();
    const stop = deviceTriggers.onReconnect(listener);
    const emit = (state: object) => mockNetworkListeners.forEach((notify) => notify(state));

    emit({ isConnected: false });
    expect(listener).not.toHaveBeenCalled();
    emit({ isConnected: true, isInternetReachable: true });
    expect(listener).toHaveBeenCalledTimes(1);
    emit({ isConnected: true, isInternetReachable: true, type: "WIFI" });
    expect(listener).toHaveBeenCalledTimes(1);
    emit({ isConnected: false });
    emit({ isConnected: true, isInternetReachable: true });
    expect(listener).toHaveBeenCalledTimes(2);

    stop();
    expect(mockNetworkListeners).toHaveLength(0);
  });

  test("avisa quando o app volta do segundo plano", () => {
    let onChange: (state: string) => void = () => {};
    const remove = jest.fn();
    jest.spyOn(AppState, "addEventListener").mockImplementation((_type, handler) => {
      onChange = handler as (state: string) => void;
      return { remove } as unknown as ReturnType<typeof AppState.addEventListener>;
    });
    const listener = jest.fn();
    const stop = deviceTriggers.onForeground(listener);

    onChange("background");
    expect(listener).not.toHaveBeenCalled();
    onChange("active");
    expect(listener).toHaveBeenCalledTimes(1);
    onChange("active");
    expect(listener).toHaveBeenCalledTimes(1);

    stop();
    expect(remove).toHaveBeenCalled();
  });
});
