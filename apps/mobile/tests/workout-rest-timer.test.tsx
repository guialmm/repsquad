import { act, render, screen } from "@testing-library/react-native";
import { impactAsync } from "expo-haptics";
import * as Notifications from "expo-notifications";
import { AppState, type AppStateStatus } from "react-native";

import { syncRestNotification } from "@/workouts/rest-notification";
import { adjustRestEnd, RestTimer, secondsLeft } from "@/workouts/rest-timer";

jest.mock("expo-haptics", () => ({ impactAsync: jest.fn(async () => {}), ImpactFeedbackStyle: { Light: "light" } }));
jest.mock("expo-notifications", () => ({
  AndroidImportance: { DEFAULT: 3 },
  SchedulableTriggerInputTypes: { DATE: "date" },
  setNotificationHandler: jest.fn(),
  cancelScheduledNotificationAsync: jest.fn(),
  setNotificationChannelAsync: jest.fn(),
  getPermissionsAsync: jest.fn(async () => ({ granted: true })),
  scheduleNotificationAsync: jest.fn(),
}));

test("arredonda o tempo restante e limita o ajuste a zero", () => {
  expect(secondsLeft(1000, 999)).toBe(1);
  expect(secondsLeft(1000, 2000)).toBe(0);
  expect(adjustRestEnd(60_000, 1, 1000)).toBe(75_000);
  expect(adjustRestEnd(60_000, -1, 1000)).toBe(45_000);
  expect(adjustRestEnd(5000, -1, 1000)).toBe(1000);
});

test("mostra que o descanso terminou pelo relógio do aparelho", async () => {
  jest.useFakeTimers();
  const originalState = AppState.currentState;
  AppState.currentState = "active";
  try {
    const { unmount } = await render(
      <RestTimer rest={{ exercise: "Supino", endsAt: Date.now() + 2000, startedAt: Date.now() }}
        onAdjust={jest.fn()} onSkip={jest.fn()} />,
    );
    expect(screen.getByText("0:02")).toBeOnTheScreen();
    expect(impactAsync).not.toHaveBeenCalled();
    await act(() => jest.advanceTimersByTime(2000));
    expect(screen.getByText("Descanso concluído")).toBeOnTheScreen();
    await act(() => jest.advanceTimersByTime(3000));
    expect(impactAsync).toHaveBeenCalledTimes(1);
    await unmount();
  } finally {
    AppState.currentState = originalState;
    jest.useRealTimers();
  }
});

test("voltar ao app depois do prazo mostra o descanso concluído sem vibrar de novo", async () => {
  jest.useFakeTimers();
  jest.mocked(impactAsync).mockClear();
  const originalState = AppState.currentState;
  AppState.currentState = "background";
  let onStateChange: (state: AppStateStatus) => void = () => {};
  jest.spyOn(AppState, "addEventListener").mockImplementation((_, listener) => {
    onStateChange = listener;
    return { remove: jest.fn() };
  });
  try {
    const startedAt = Date.now();
    const { unmount } = await render(
      <RestTimer rest={{ exercise: "Supino", startedAt, endsAt: startedAt + 2000 }}
        onAdjust={jest.fn()} onSkip={jest.fn()} />,
    );
    await act(() => {
      jest.setSystemTime(startedAt + 3000);
      AppState.currentState = "active";
      onStateChange("active");
    });
    expect(screen.getByText("Descanso concluído")).toBeOnTheScreen();
    expect(impactAsync).not.toHaveBeenCalled();
    await unmount();
  } finally {
    AppState.currentState = originalState;
    jest.useRealTimers();
  }
});

test("a barra volta cheia quando começa outro descanso", async () => {
  jest.useFakeTimers();
  try {
    const props = { onAdjust: jest.fn(), onSkip: jest.fn() };
    const progress = () => screen.getByRole("progressbar").props.accessibilityValue.now;
    const first = { exercise: "Supino", endsAt: Date.now() + 180_000, startedAt: Date.now() };
    const { rerender } = await render(<RestTimer rest={first} {...props} />);
    expect(progress()).toBe(100);

    // Marca a próxima série (60 s) sem pular o descanso de 180 s.
    await act(() => jest.advanceTimersByTime(10_000));
    await rerender(<RestTimer rest={{ exercise: "Remada", endsAt: Date.now() + 60_000, startedAt: Date.now() }} {...props} />);
    expect(progress()).toBe(100);

    await act(() => jest.advanceTimersByTime(30_000));
    expect(progress()).toBe(50);
  } finally {
    jest.useRealTimers();
  }
});

test("a barra volta cheia quando o descanso anterior já tinha terminado", async () => {
  jest.useFakeTimers();
  try {
    const props = { onAdjust: jest.fn(), onSkip: jest.fn() };
    const progress = () => screen.getByRole("progressbar").props.accessibilityValue.now;
    const first = { exercise: "Supino", endsAt: Date.now() + 180_000, startedAt: Date.now() };
    const { rerender } = await render(<RestTimer rest={first} {...props} />);
    await act(() => jest.advanceTimersByTime(181_000));
    expect(screen.getByText("Descanso concluído")).toBeOnTheScreen();

    // "Descanso concluído" fica na tela por 2 min, sem tocar em Ok, e só então vem a próxima série.
    await act(() => jest.advanceTimersByTime(120_000));
    await rerender(<RestTimer rest={{ exercise: "Remada", endsAt: Date.now() + 60_000, startedAt: Date.now() }} {...props} />);
    expect(progress()).toBe(100);
    expect(screen.getByText("1:00")).toBeOnTheScreen();

    await act(() => jest.advanceTimersByTime(30_000));
    expect(progress()).toBe(50);
  } finally {
    jest.useRealTimers();
  }
});

test("agenda só o prazo mais recente e cancela o aviso ao pular", async () => {
  const deadline = Date.now() + 100_000;
  void syncRestNotification(deadline - 15_000);
  await syncRestNotification(deadline);
  expect(Notifications.scheduleNotificationAsync).toHaveBeenCalledTimes(1);
  expect(Notifications.scheduleNotificationAsync).toHaveBeenCalledWith(expect.objectContaining({
    identifier: "repsquad-workout-rest",
    trigger: expect.objectContaining({ date: new Date(deadline) }),
  }));
  await syncRestNotification(null);
  expect(Notifications.cancelScheduledNotificationAsync).toHaveBeenLastCalledWith("repsquad-workout-rest");
  expect(Notifications.scheduleNotificationAsync).toHaveBeenCalledTimes(1);
});
