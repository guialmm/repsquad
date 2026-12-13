const mockKit = {
  createChannel: jest.fn(async () => "workout-rest-live"),
  displayNotification: jest.fn(async () => "id"),
  cancelNotification: jest.fn(async () => {}),
  onForegroundEvent: jest.fn(),
  onBackgroundEvent: jest.fn(),
};
jest.mock("react-native-notify-kit", () => ({
  __esModule: true,
  default: mockKit,
  AndroidImportance: { LOW: 2 },
  EventType: { ACTION_PRESS: 2 },
}), { virtual: true });

let mockEnvironment = "standalone";
jest.mock("expo-constants", () => ({
  __esModule: true,
  default: { get executionEnvironment() { return mockEnvironment; } },
  ExecutionEnvironment: { StoreClient: "storeClient", Standalone: "standalone", Bare: "bare" },
}));

function load(os: "android" | "ios", env = "standalone") {
  mockEnvironment = env;
  let module!: typeof import("@/workouts/live-rest");
  jest.isolateModules(() => {
    // O módulo é carregado numa cópia isolada do react-native: o Platform trocado tem de ser o dela.
    jest.replaceProperty(require("react-native").Platform, "OS", os);
    module = require("@/workouts/live-rest");
  });
  return module;
}

beforeEach(() => jest.clearAllMocks());

test("no Android, mostra a notificação com contagem regressiva e os três botões", async () => {
  const { showLiveRest } = load("android");
  await showLiveRest("Supino reto", 1_800_000_000_000);

  expect(mockKit.createChannel).toHaveBeenCalledWith(expect.objectContaining({ id: "workout-rest-live", importance: 2 }));
  const [notification] = mockKit.displayNotification.mock.calls[0] as unknown as [{
    id: string; title: string; body: string; android: Record<string, unknown> & { actions: { title: string; pressAction: { id: string } }[] };
  }];
  expect(notification).toMatchObject({
    id: "repsquad-live-rest",
    title: "Descanso",
    body: "Supino reto",
    android: {
      channelId: "workout-rest-live", ongoing: true, onlyAlertOnce: true, autoCancel: false,
      showChronometer: true, chronometerDirection: "down", timestamp: 1_800_000_000_000,
      timeoutAfter: expect.any(Number),
    },
  });
  expect(notification.android.actions.map((a) => [a.title, a.pressAction.id])).toEqual([
    ["−15 s", "rest-less"], ["+15 s", "rest-more"], ["Pular", "rest-skip"],
  ]);
});

test("hideLiveRest remove a notificação", async () => {
  const { hideLiveRest } = load("android");
  await hideLiveRest();
  expect(mockKit.cancelNotification).toHaveBeenCalledWith("repsquad-live-rest");
});

test("os botões viram ações para a tela, em primeiro e em segundo plano", () => {
  const { onRestAction } = load("android");
  const received: string[] = [];
  const stop = onRestAction((action) => received.push(action));
  const [foreground] = mockKit.onForegroundEvent.mock.calls[0] as unknown as [(e: unknown) => void];
  const [background] = mockKit.onBackgroundEvent.mock.calls[0] as unknown as [(e: unknown) => Promise<void>];
  foreground({ type: 2, detail: { pressAction: { id: "rest-less" } } });
  void background({ type: 2, detail: { pressAction: { id: "rest-skip" } } });
  foreground({ type: 2, detail: { pressAction: { id: "outro" } } });
  expect(received).toEqual(["less", "skip"]);
  stop();
  foreground({ type: 2, detail: { pressAction: { id: "rest-more" } } });
  expect(received).toHaveLength(2);
});

test.each([["ios", "standalone"], ["android", "storeClient"]] as const)(
  "não faz nada no %s / %s (sem módulo nativo)", async (os, env) => {
    const { showLiveRest, hideLiveRest } = load(os, env);
    await showLiveRest("Supino reto", Date.now() + 1000);
    await hideLiveRest();
    expect(mockKit.displayNotification).not.toHaveBeenCalled();
    expect(mockKit.cancelNotification).not.toHaveBeenCalled();
  },
);

test("falha da biblioteca não derruba o treino", async () => {
  jest.spyOn(console, "warn").mockImplementation(() => {});
  mockKit.displayNotification.mockRejectedValueOnce(new Error("boom"));
  const { showLiveRest } = load("android");
  await expect(showLiveRest("Supino reto", Date.now() + 1000)).resolves.toBeUndefined();
});

test("pular o descanso enquanto o canal ainda é criado não deixa o aviso antigo aparecer", async () => {
  let finishChannel: (id: string) => void = () => {};
  mockKit.createChannel.mockImplementationOnce(() => new Promise<string>((resolve) => { finishChannel = resolve; }));
  const { showLiveRest, hideLiveRest } = load("android");
  const showing = showLiveRest("Supino reto", Date.now() + 60_000);
  const hiding = hideLiveRest();
  await new Promise((resolve) => setTimeout(resolve, 0));
  finishChannel("workout-rest-live");
  await Promise.all([showing, hiding]);

  expect(mockKit.displayNotification).not.toHaveBeenCalled();
  expect(mockKit.cancelNotification).toHaveBeenCalledWith("repsquad-live-rest");
});

test("ajustes rápidos mostram só o prazo mais recente", async () => {
  let finishChannel: (id: string) => void = () => {};
  mockKit.createChannel.mockImplementationOnce(() => new Promise<string>((resolve) => { finishChannel = resolve; }));
  const { showLiveRest } = load("android");
  const first = showLiveRest("Supino reto", 1_800_000_000_000);
  const second = showLiveRest("Supino reto", 1_800_000_015_000);
  await new Promise((resolve) => setTimeout(resolve, 0));
  finishChannel("workout-rest-live");
  await Promise.all([first, second]);

  expect(mockKit.displayNotification).toHaveBeenCalledTimes(1);
  expect(mockKit.displayNotification).toHaveBeenCalledWith(
    expect.objectContaining({ android: expect.objectContaining({ timestamp: 1_800_000_015_000 }) }),
  );
});
