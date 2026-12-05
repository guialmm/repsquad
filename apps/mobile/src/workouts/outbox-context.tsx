/**
 * A fila de envio pronta para o app usar (ADR 0008, issue #13).
 *
 * O provider cria uma única fila, gravada no SQLite do celular, que envia com o login de
 * quem está no app. Ele tenta enviar a fila quando o app abre (ou alguém entra), quando o
 * app volta para a tela e quando a internet volta. A tela do treino (#12) só precisa de
 * `useOutbox().add(treino)` ao finalizar.
 */
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";

import { useAuth } from "@/auth/auth-context";

import {
  createOutbox,
  type Outbox,
  type OutboxItem,
  type OutboxPayload,
  type OutboxSession,
  type OutboxStore,
  type SendWorkout,
  type WorkoutRecords,
} from "./outbox";
import { deviceTriggers, startOutboxSync, type SyncTriggers } from "./outbox-sync";
import { sendWorkout } from "./send-workout";
import { createOutboxStore } from "./storage";

type WorkoutReceipt = { clientId: string; token: string; records?: WorkoutRecords };

type OutboxContextValue = {
  /** Grava o treino finalizado na fila da conta logada e já tenta enviar. */
  add(payload: OutboxPayload, expectedOwnerId?: number): Promise<void>;
  /** Tenta enviar agora. Nunca dá erro: o que não foi fica na fila para a próxima vez. */
  flush(): Promise<string[]>;
  /** Os treinos da conta logada que ainda estão na fila (vazio sem login). */
  pending(): Promise<OutboxItem<OutboxPayload>[]>;
  revision: number;
  receipt?: WorkoutReceipt;
  retryWithoutRoutine(clientId: string, ownerId: number): Promise<void>;
};

const OutboxContext = createContext<OutboxContextValue | null>(null);

type OutboxProviderProps = {
  children: ReactNode;
  /** Só nos testes: onde a fila fica gravada, como ela é enviada e o que dispara o envio. */
  store?: OutboxStore<OutboxPayload>;
  send?: SendWorkout<OutboxPayload>;
  triggers?: SyncTriggers;
};

/** A fila com o login "da vez", que o provider atualiza quando alguém entra ou sai. */
function createSessionOutbox(
  store: OutboxStore<OutboxPayload>,
  send: SendWorkout<OutboxPayload>,
) {
  let current: OutboxSession | null = null;
  const session = {
    get: () => current,
    set: (next: OutboxSession | null) => {
      current = next;
    },
  };
  const outbox: Outbox<OutboxPayload> = createOutbox(store, send, session.get);

  // Um aviso (internet voltou, app voltou) que chega durante um envio não pode se perder:
  // o envio em andamento pode terminar com "tenta de novo" logo antes da internet voltar.
  // O pedido fica guardado e roda uma vez quando o envio atual terminar.
  let running: Promise<string[]> | null = null;
  let again = false;
  function flush(): Promise<string[]> {
    if (running) {
      again = true;
      return running;
    }
    const run = (async () => {
      const sent: string[] = [];
      do {
        again = false;
        sent.push(...(await outbox.flush()));
      } while (again);
      return sent;
    })().finally(() => {
      running = null;
    });
    running = run;
    return run;
  }

  /** Só os treinos da conta logada, e nada se a conta mudar durante a leitura. */
  async function pending(): Promise<OutboxItem<OutboxPayload>[]> {
    const owner = session.get();
    if (!owner) return [];
    const items = await outbox.pending();
    if (session.get()?.userId !== owner.userId) return [];
    return items.filter((item) => item.ownerId === owner.userId);
  }

  return { outbox, session, flush, pending };
}

export function OutboxProvider({
  children,
  store,
  send = sendWorkout,
  triggers = deviceTriggers,
}: OutboxProviderProps) {
  const { user, token } = useAuth();
  const userId = user?.id ?? null;
  const [revision, setRevision] = useState(0);
  const [receipt, setReceipt] = useState<WorkoutReceipt>();
  const [{ outbox, session, flush: flushQueue, pending }] = useState(() =>
    createSessionOutbox(store ?? createOutboxStore(), async (payload, sendToken) => {
      const result = await send(payload, sendToken);
      if (result.kind === "sent") {
        setReceipt({ clientId: payload.client_id, token: sendToken, records: result.records });
      }
      return result;
    }),
  );

  const flush = useCallback(
    () =>
      flushQueue().catch((error: unknown) => {
        // Ex.: a fila gravada está estragada. Ela fica como está (não é apagada).
        console.warn("Não foi possível enviar a fila de treinos.", error);
        return [];
      }).finally(() => setRevision((value) => value + 1)),
    [flushQueue],
  );

  // A sessão é atualizada já no render, e não num efeito: os efeitos das telas (filhas)
  // rodam antes dos efeitos do provider, e um `add` chamado num efeito da tela logo depois
  // do login veria a sessão antiga. A sessão fica fora do estado do React, então isso não
  // provoca outro render.
  session.set(userId !== null && token ? { userId, token } : null);

  // Alguém entrou (ou o app abriu já com login): envia o que ficou na fila.
  useEffect(() => {
    if (userId !== null && token) void flush();
  }, [userId, token, flush]);

  useEffect(() => startOutboxSync(() => void flush(), triggers), [flush, triggers]);

  const add = useCallback(
    async (payload: OutboxPayload, expectedOwnerId?: number) => {
      const current = session.get();
      if (!current) throw new Error("Entre na sua conta para salvar o treino.");
      if (expectedOwnerId !== undefined && expectedOwnerId !== current.userId) {
        throw new Error("Entre na conta dona do treino para salvá-lo.");
      }
      await outbox.add(payload, current.userId);
      void flush();
    },
    [outbox, session, flush],
  );

  const retryWithoutRoutine = useCallback(async (clientId: string, ownerId: number) => {
    await outbox.retryWithoutRoutine(clientId, ownerId);
    setRevision((value) => value + 1);
    void flush();
  }, [outbox, flush]);

  const value = useMemo(
    () => ({ add, flush, pending, revision, retryWithoutRoutine, receipt: receipt?.token === token ? receipt : undefined }),
    [add, flush, pending, revision, retryWithoutRoutine, receipt, token],
  );

  return <OutboxContext.Provider value={value}>{children}</OutboxContext.Provider>;
}

export function useOutbox(): OutboxContextValue {
  const value = useContext(OutboxContext);
  if (!value) throw new Error("useOutbox precisa estar dentro do OutboxProvider.");
  return value;
}
