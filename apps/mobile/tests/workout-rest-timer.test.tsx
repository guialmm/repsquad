import { act, render, screen } from "@testing-library/react-native";
import * as Notifications from "expo-notifications";

import { syncRestNotification } from "@/workouts/rest-notification";
import { adjustRestEnd, RestTimer, secondsLeft } from "@/workouts/rest-timer";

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
  try {
    const { unmount } = await render(
      <RestTimer rest={{ exercise: "Supino", endsAt: Date.now() + 2000 }}
        onAdjust={jest.fn()} onSkip={jest.fn()} />,
    );
    expect(screen.getByText("0:02")).toBeOnTheScreen();
    await act(() => jest.advanceTimersByTime(2000));
    expect(screen.getByText("Descanso concluído")).toBeOnTheScreen();
    await unmount();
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
