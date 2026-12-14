import { Platform } from "react-native";

const mockNotifications = {
  AndroidImportance: { DEFAULT: 5, HIGH: 6 },
  SchedulableTriggerInputTypes: { DATE: "date" },
  setNotificationHandler: jest.fn(),
  cancelScheduledNotificationAsync: jest.fn(async () => {}),
  setNotificationChannelAsync: jest.fn(async () => null),
  deleteNotificationChannelAsync: jest.fn(async () => {}),
  getPermissionsAsync: jest.fn(async () => ({ granted: true, canAskAgain: true })),
  requestPermissionsAsync: jest.fn(async () => ({ granted: true, canAskAgain: true })),
  scheduleNotificationAsync: jest.fn(async () => "id"),
  getExactAlarmPermissionsAsync: jest.fn(async () => ({ granted: false, canAskAgain: false })),
  requestExactAlarmPermissionsAsync: jest.fn(async () => ({ granted: true, canAskAgain: false })),
};
jest.mock("expo-notifications", () => mockNotifications);
const mockStore = new Map<string, string>();
jest.mock("@/workouts/storage", () => ({
  getLocalStorage: () => ({
    getItemAsync: async (key: string) => mockStore.get(key) ?? null,
    setItemAsync: async (key: string, value: string) => { mockStore.set(key, value); },
  }),
}));

type Module = typeof import("@/workouts/rest-notification");

function load(os: "android" | "ios"): Module {
  jest.replaceProperty(Platform, "OS", os);
  let loaded!: Module;
  jest.isolateModules(() => { loaded = require("@/workouts/rest-notification"); });
  return loaded;
}

const ends = () => Date.now() + 60_000;

beforeEach(() => {
  jest.clearAllMocks();
  mockStore.clear();
  mockNotifications.getPermissionsAsync.mockResolvedValue({ granted: true, canAskAgain: true });
});
afterEach(() => jest.restoreAllMocks());

test("no Android, o canal novo vibra e tem importância alta, e o aviso sai na hora exata", async () => {
  const { syncRestNotification } = load("android");
  const endsAt = ends();
  await syncRestNotification(endsAt);

  expect(mockNotifications.setNotificationChannelAsync).toHaveBeenCalledWith("workout-rest-v2", expect.objectContaining({
    importance: mockNotifications.AndroidImportance.HIGH,
    enableVibrate: true,
    vibrationPattern: [0, 250, 250, 250],
  }));
  expect(mockNotifications.scheduleNotificationAsync).toHaveBeenCalledWith(expect.objectContaining({
    trigger: { type: "date", date: new Date(endsAt), channelId: "workout-rest-v2", delivery: "alarmClock" },
    content: expect.objectContaining({ sound: "default" }),
  }));
});

test("apaga o canal antigo, que não dá para mudar depois de criado", async () => {
  const { syncRestNotification } = load("android");
  await syncRestNotification(ends());
  expect(mockNotifications.deleteNotificationChannelAsync).toHaveBeenCalledWith("workout-rest");
});

test("se o canal antigo não existe e apagá-lo falha, o canal novo é criado do mesmo jeito", async () => {
  mockNotifications.deleteNotificationChannelAsync.mockRejectedValueOnce(new Error("NullPointerException"));
  const { requestRestNotificationPermission } = load("android");
  await expect(requestRestNotificationPermission()).resolves.toBeUndefined();
  expect(mockNotifications.setNotificationChannelAsync).toHaveBeenCalledWith("workout-rest-v2", expect.anything());
});

test("se criar o canal falhar (acontece no Expo Go), ainda pede a permissão de avisos", async () => {
  jest.spyOn(console, "warn").mockImplementation(() => {});
  mockNotifications.setNotificationChannelAsync.mockRejectedValueOnce(new Error("NullPointerException"));
  mockNotifications.getPermissionsAsync.mockResolvedValue({ granted: false, canAskAgain: true });
  const { requestRestNotificationPermission } = load("android");
  await expect(requestRestNotificationPermission()).resolves.toBeUndefined();
  expect(mockNotifications.requestPermissionsAsync).toHaveBeenCalled();
});

test("sem permissão, não agenda nada", async () => {
  mockNotifications.getPermissionsAsync.mockResolvedValue({ granted: false, canAskAgain: false });
  const { syncRestNotification } = load("android");
  await syncRestNotification(ends());
  expect(mockNotifications.scheduleNotificationAsync).not.toHaveBeenCalled();
});

test("se não conseguir agendar, deixa o erro no log em vez de engolir", async () => {
  const warn = jest.spyOn(console, "warn").mockImplementation(() => {});
  mockNotifications.scheduleNotificationAsync.mockRejectedValueOnce(new Error("sem alarme"));
  const { syncRestNotification } = load("android");
  await syncRestNotification(ends());
  expect(warn).toHaveBeenCalledWith(expect.stringContaining("descanso"), expect.any(Error));
});

test("sem prazo, só cancela o aviso agendado", async () => {
  const { syncRestNotification } = load("android");
  await syncRestNotification(null);
  expect(mockNotifications.cancelScheduledNotificationAsync).toHaveBeenCalledWith("repsquad-workout-rest");
  expect(mockNotifications.scheduleNotificationAsync).not.toHaveBeenCalled();
});

test("no iPhone não mexe em canal", async () => {
  const { syncRestNotification } = load("ios");
  await syncRestNotification(ends());
  expect(mockNotifications.setNotificationChannelAsync).not.toHaveBeenCalled();
  expect(mockNotifications.scheduleNotificationAsync).toHaveBeenCalled();
});

test("no Android, a permissão de alarmes e lembretes é pedida junto com a de avisos, uma vez só", async () => {
  const { requestRestNotificationPermission } = load("android");
  await requestRestNotificationPermission();
  expect(mockNotifications.requestExactAlarmPermissionsAsync).toHaveBeenCalledTimes(1);
});

test("com o acesso a alarmes já liberado, a tela de ajustes não abre", async () => {
  mockNotifications.getExactAlarmPermissionsAsync.mockResolvedValueOnce({ granted: true, canAskAgain: false });
  const { requestRestNotificationPermission } = load("android");
  await requestRestNotificationPermission();
  expect(mockNotifications.requestExactAlarmPermissionsAsync).not.toHaveBeenCalled();
});

test("se o pedido de alarmes falhar, o aviso continua valendo (agendamento aproximado)", async () => {
  mockNotifications.requestExactAlarmPermissionsAsync.mockRejectedValueOnce(new Error("sem tela"));
  jest.spyOn(console, "warn").mockImplementation(() => {});
  const { requestRestNotificationPermission } = load("android");
  await expect(requestRestNotificationPermission()).resolves.toBeUndefined();
});

test("no iPhone não se pede acesso a alarmes", async () => {
  const { requestRestNotificationPermission } = load("ios");
  await requestRestNotificationPermission();
  expect(mockNotifications.getExactAlarmPermissionsAsync).not.toHaveBeenCalled();
});

test("conta que já passou pelo onboarding recebe o pedido de alarmes no primeiro descanso, e só nele", async () => {
  const { syncRestNotification } = load("android");
  await syncRestNotification(ends());
  await syncRestNotification(ends());
  expect(mockNotifications.requestExactAlarmPermissionsAsync).toHaveBeenCalledTimes(1);
  expect(mockNotifications.scheduleNotificationAsync).toHaveBeenCalledTimes(2);
});

test("o pedido de alarmes não se repete depois de reabrir o app", async () => {
  await load("android").requestRestNotificationPermission();
  await load("android").syncRestNotification(ends());
  expect(mockNotifications.requestExactAlarmPermissionsAsync).toHaveBeenCalledTimes(1);
});
