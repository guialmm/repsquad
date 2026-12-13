import Constants, { ExecutionEnvironment } from "expo-constants";
import { Platform } from "react-native";

import type NotifyKit from "react-native-notify-kit";

type Kit = typeof import("react-native-notify-kit");
export type RestAction = "less" | "more" | "skip";

const NOTICE_ID = "repsquad-live-rest";
const CHANNEL_ID = "workout-rest-live";
const ACTIONS: Record<string, RestAction> = { "rest-less": "less", "rest-more": "more", "rest-skip": "skip" };
const listeners = new Set<(action: RestAction) => void>();

/** A biblioteca é nativa: só existe no APK do Android, nunca no Expo Go nem no iPhone. */
function loadKit(): Kit | null {
  if (Platform.OS !== "android" || Constants.executionEnvironment === ExecutionEnvironment.StoreClient) return null;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports -- carga tardia: no Expo Go o módulo nativo não existe
    return require("react-native-notify-kit") as Kit;
  } catch {
    return null;
  }
}

const kit = loadKit();
const notifee: typeof NotifyKit | undefined = kit?.default;

function dispatch({ type, detail }: { type: number; detail: { pressAction?: { id: string } } }) {
  const action = ACTIONS[detail.pressAction?.id ?? ""];
  if (kit && type === kit.EventType.ACTION_PRESS && action) listeners.forEach((listener) => listener(action));
}

if (notifee) {
  notifee.onForegroundEvent(dispatch);
  // O botão pode ser tocado com o app em segundo plano; a tela do treino segue montada e recebe a ação.
  notifee.onBackgroundEvent(async (event) => dispatch(event));
}

/** Recebe os toques nos botões da notificação (−15 s, +15 s, Pular). Devolve como parar de ouvir. */
export function onRestAction(listener: (action: RestAction) => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

let version = 0;
let queue: Promise<void> = Promise.resolve();

/** Mostrar e remover usam o mesmo id: rodam em fila, e só a última chamada vale (a antiga é descartada). */
function enqueue(task: (current: number) => Promise<void>, failure: string) {
  const current = ++version;
  queue = queue.then(() => task(current)).catch((error) => console.warn(failure, error));
  return queue;
}

/** Notificação fixa com a contagem regressiva ao vivo (o Android desenha o relógio sozinho). */
export function showLiveRest(exercise: string, endsAt: number) {
  if (!kit || !notifee) return Promise.resolve();
  return enqueue(async (current) => {
    await notifee.createChannel({ id: CHANNEL_ID, name: "Descanso ao vivo", importance: kit.AndroidImportance.LOW });
    if (current !== version) return;
    await notifee.displayNotification({
      id: NOTICE_ID,
      title: "Descanso",
      body: exercise,
      android: {
        channelId: CHANNEL_ID,
        ongoing: true,
        onlyAlertOnce: true,
        autoCancel: false,
        showChronometer: true,
        chronometerDirection: "down",
        timestamp: endsAt,
        // O próprio Android remove o aviso quando o descanso acaba, mesmo com o app dormindo.
        timeoutAfter: Math.max(1, endsAt - Date.now()),
        pressAction: { id: "default" },
        actions: [
          { title: "−15 s", pressAction: { id: "rest-less" } },
          { title: "+15 s", pressAction: { id: "rest-more" } },
          { title: "Pular", pressAction: { id: "rest-skip" } },
        ],
      },
    });
  }, "[descanso] não foi possível mostrar a contagem ao vivo");
}

export function hideLiveRest() {
  if (!notifee) return Promise.resolve();
  return enqueue(() => notifee.cancelNotification(NOTICE_ID), "[descanso] não foi possível remover a contagem ao vivo");
}
