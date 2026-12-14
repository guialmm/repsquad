import { AndroidImportance } from "expo-notifications";
import * as Notifications from "expo-notifications";
import { Platform } from "react-native";

import { getLocalStorage } from "./storage";

const NOTICE_ID = "repsquad-workout-rest";
// O Android não deixa mudar um canal depois de criado: som e vibração novos pedem um id novo.
const CHANNEL_ID = "workout-rest-v2";
const OLD_CHANNEL_ID = "workout-rest";
const native = Platform.OS === "android" || Platform.OS === "ios";

if (native) {
  Notifications.setNotificationHandler({
    handleNotification: async ({ request }) => {
      const rest = request.identifier === NOTICE_ID;
      return { shouldShowBanner: rest, shouldShowList: rest, shouldPlaySound: rest, shouldSetBadge: false };
    },
  });
}

let requestedPermission = false;
const EXACT_ALARM_KEY = "exact-alarm-asked";
let version = 0;
let queue: Promise<void> = Promise.resolve();

async function ensureRestChannel() {
  if (Platform.OS !== "android") return;
  try {
    // Só limpeza: em aparelhos sem o canal antigo, o Android responde com erro, e isso não pode barrar o canal novo.
    await Notifications.deleteNotificationChannelAsync(OLD_CHANNEL_ID).catch(() => {});
    await Notifications.setNotificationChannelAsync(CHANNEL_ID, {
      name: "Descanso do treino",
      importance: AndroidImportance.HIGH,
      enableVibrate: true,
      vibrationPattern: [0, 250, 250, 250],
    });
  } catch (error) {
    // No Expo Go o Android recusa criar canais; sem o canal o aviso ainda sai, só sem a vibração própria.
    console.warn("[descanso] não foi possível criar o canal de avisos", error);
  }
}

export async function requestRestNotificationPermission() {
  if (!native) return;
  await ensureRestChannel();
  const permission = await Notifications.getPermissionsAsync();
  if (!permission.granted && permission.canAskAgain) {
    requestedPermission = true;
    await Notifications.requestPermissionsAsync();
  }
  await requestExactAlarmAccess();
}

/** Android 14+ nega "Alarmes e lembretes" por padrão; sem isso o aviso sai aproximado, e o app segue funcionando. */
async function requestExactAlarmAccess() {
  if (Platform.OS !== "android") return;
  try {
    const access = await Notifications.getExactAlarmPermissionsAsync();
    // O Android não diferencia "negou" de "nunca pediu": o pedido é lembrado para não repetir a cada abertura.
    if (!access.granted && !(await getLocalStorage().getItemAsync(EXACT_ALARM_KEY))) {
      await getLocalStorage().setItemAsync(EXACT_ALARM_KEY, "asked");
      await Notifications.requestExactAlarmPermissionsAsync();
    }
  } catch (error) {
    console.warn("[descanso] não foi possível pedir o acesso a alarmes", error);
  }
}

/** Só o prazo mais recente ganha um aviso, mesmo quando vários ajustes chegam juntos. */
export function syncRestNotification(endsAt: number | null) {
  if (!native) return;
  const current = ++version;
  queue = queue.then(async () => {
    if (current !== version) return;
    await Notifications.cancelScheduledNotificationAsync(NOTICE_ID);
    if (endsAt === null || endsAt <= Date.now()) return;

    await ensureRestChannel();
    let permission = await Notifications.getPermissionsAsync();
    if (current !== version || endsAt <= Date.now()) return;
    if (!permission.granted && permission.canAskAgain && !requestedPermission) {
      requestedPermission = true;
      permission = await Notifications.requestPermissionsAsync();
    }
    if (!permission.granted || current !== version || endsAt <= Date.now()) return;

    // Contas que já passaram pelo onboarding recebem o pedido aqui, no primeiro descanso (uma vez só).
    await requestExactAlarmAccess();
    if (current !== version || endsAt <= Date.now()) return;

    await Notifications.scheduleNotificationAsync({
      identifier: NOTICE_ID,
      content: { title: "Descanso concluído", body: "Hora da próxima série.", sound: "default" },
      // "alarmClock" evita atraso por economia de bateria; sem a permissão de alarme exato, o expo cai sozinho no agendamento aproximado.
      trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: new Date(endsAt), channelId: CHANNEL_ID, delivery: "alarmClock" },
    });
  }).catch((error) => {
    // O cronômetro continua visível mesmo quando o aparelho não aceita agendar o aviso; o erro fica no log.
    console.warn("[descanso] não foi possível agendar o aviso", error);
  });
  return queue;
}
