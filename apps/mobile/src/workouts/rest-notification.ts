import { AndroidImportance } from "expo-notifications";
import * as Notifications from "expo-notifications";
import { Platform } from "react-native";

const NOTICE_ID = "repsquad-workout-rest";
const CHANNEL_ID = "workout-rest";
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
let version = 0;
let queue: Promise<void> = Promise.resolve();

async function ensureRestChannel() {
  if (Platform.OS === "android") {
    await Notifications.setNotificationChannelAsync(CHANNEL_ID, {
      name: "Descanso do treino",
      importance: AndroidImportance.DEFAULT,
    });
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

    await Notifications.scheduleNotificationAsync({
      identifier: NOTICE_ID,
      content: { title: "Descanso concluído", body: "Hora da próxima série.", sound: "default" },
      trigger: { type: Notifications.SchedulableTriggerInputTypes.DATE, date: new Date(endsAt), channelId: CHANNEL_ID },
    });
  }).catch(() => {
    // O cronômetro continua visível mesmo quando o aparelho não aceita agendar o aviso.
  });
  return queue;
}
