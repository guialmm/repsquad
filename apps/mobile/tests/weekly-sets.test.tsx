import { fireEvent, render, screen } from "@testing-library/react-native";
import { Redirect } from "expo-router";

import { useAuth } from "@/auth/auth-context";
import { barFraction, formatSets, sortWeeksNewestFirst, weekLabel } from "@/stats/format";
import { WeeklySets } from "@/stats/weekly-sets";

import { mockApi, mockApiHanging, mockApiOffline } from "./helpers/mock-api";

jest.mock("@/auth/auth-context", () => ({ useAuth: jest.fn() }));
jest.mock("expo-router", () => ({ Redirect: jest.fn(() => null) }));

const URL = "GET /stats/weekly-sets";
const older = { week_start: "2026-11-23", groups: [{ group: "Costas", sets: 10 }] };
const latest = {
  week_start: "2026-11-30",
  groups: [{ group: "Peito", sets: 12 }, { group: "Tríceps", sets: 4.5 }],
};

beforeEach(() => {
  jest.mocked(useAuth).mockReturnValue({
    token: "token-da-conta", user: null, isLoading: false,
    signIn: jest.fn(), signUp: jest.fn(), signOut: jest.fn(),
  });
});

describe("funções do gráfico", () => {
  test.each([
    [12, "12 séries"],
    [1, "1 série"],
    [4.5, "4,5 séries"],
    [0.5, "0,5 série"],
  ])("formatSets(%d) = %j", (sets, expected) => {
    expect(formatSets(sets)).toBe(expected);
  });

  test("weekLabel mostra a segunda-feira sem passar por fuso", () => {
    expect(weekLabel("2026-11-30")).toBe("Semana de 30/11/2026");
  });

  test("sortWeeksNewestFirst põe a semana mais recente primeiro, sem mudar a lista original", () => {
    const weeks = [older, latest];
    expect(sortWeeksNewestFirst(weeks).map((week) => week.week_start)).toEqual(["2026-11-30", "2026-11-23"]);
    expect(weeks[0]).toBe(older);
  });

  test.each([
    [12, 12, 1],
    [6, 12, 0.5],
    [0, 12, 0],
    [3, 0, 0],
  ])("barFraction(%d de %d) = %d", (sets, max, expected) => {
    expect(barFraction(sets, max)).toBe(expected);
  });
});

test("sem login, manda para a tela de login", async () => {
  jest.mocked(useAuth).mockReturnValue({
    token: null, user: null, isLoading: false,
    signIn: jest.fn(), signUp: jest.fn(), signOut: jest.fn(),
  });
  await render(<WeeklySets />);
  expect(jest.mocked(Redirect).mock.calls[0][0]).toEqual({ href: "/login" });
});

test("mostra o carregamento", async () => {
  mockApiHanging();
  const { unmount } = await render(<WeeklySets />);
  expect(screen.getByText("Carregando estatísticas…")).toBeOnTheScreen();
  await unmount();
});

test("sem treinos, explica de onde vêm os números", async () => {
  mockApi({ [URL]: { body: [] } });
  await render(<WeeklySets />);
  expect(await screen.findByText("Finalize um treino para ver as séries por grupo muscular.")).toBeOnTheScreen();
});

test("sem internet, mostra o erro e tenta de novo", async () => {
  mockApiOffline();
  await render(<WeeklySets />);
  expect(await screen.findByText("Não foi possível carregar as estatísticas.")).toBeOnTheScreen();

  mockApi({ [URL]: { body: [latest] } });
  await fireEvent.press(screen.getByRole("button", { name: "Tentar novamente" }));
  expect(await screen.findByText("Peito")).toBeOnTheScreen();
});

test("mostra a semana mais recente com uma barra por grupo e navega para a anterior", async () => {
  mockApi({ [URL]: { body: [older, latest] } });
  await render(<WeeklySets />);

  expect(await screen.findByText("Semana de 30/11/2026")).toBeOnTheScreen();
  expect(screen.getByLabelText("Peito: 12 séries")).toBeOnTheScreen();
  expect(screen.getByLabelText("Tríceps: 4,5 séries")).toBeOnTheScreen();
  expect(screen.getByRole("button", { name: "Semana seguinte" })).toBeDisabled();

  await fireEvent.press(screen.getByRole("button", { name: "Semana anterior" }));

  expect(screen.getByText("Semana de 23/11/2026")).toBeOnTheScreen();
  expect(screen.getByLabelText("Costas: 10 séries")).toBeOnTheScreen();
  expect(screen.queryByText("Peito")).toBeNull();
  expect(screen.getByRole("button", { name: "Semana anterior" })).toBeDisabled();
});
