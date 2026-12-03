import { fireEvent, render, screen, within } from "@testing-library/react-native";
import { router } from "expo-router";

import HistoryScreen from "@/app/(tabs)/history";
import WorkoutDetailScreen from "@/app/history/[id]";
import { useAuth } from "@/auth/auth-context";

import { mockApi } from "./helpers/mock-api";

jest.mock("@/auth/auth-context", () => ({ useAuth: jest.fn() }));
let mockFocused = true;

jest.mock("expo-router", () => ({
  router: { push: jest.fn() },
  Stack: { Screen: () => null },
  useLocalSearchParams: () => ({ id: "7" }),
  useFocusEffect: (effect: () => void) => require("react").useEffect(
    () => mockFocused ? effect() : undefined, [effect, mockFocused],
  ),
}));

const LIST = "GET /workouts?limit=20&page=1";
const workout = {
  id: 7, name: "Peito", start_time: "2026-10-02T12:00:00Z", end_time: "2026-10-02T12:45:00Z",
};

beforeEach(() => {
  mockFocused = true;
  jest.mocked(useAuth).mockReturnValue({
    token: "token", user: null, isLoading: false,
    signIn: jest.fn(), signUp: jest.fn(), signOut: jest.fn(),
  });
});

test("histórico vazio mantém o atalho de séries por grupo muscular", async () => {
  mockApi({ [LIST]: { body: { items: [], has_more: false } } });
  await render(<HistoryScreen />);
  expect(await screen.findByText("Nenhum treino registrado ainda")).toBeOnTheScreen();
  await fireEvent.press(screen.getByRole("button", { name: "Séries por grupo muscular" }));
  expect(router.push).toHaveBeenCalledWith("/stats");
});

test("acrescenta a próxima página e preserva a primeira após falha", async () => {
  const summary = { ...workout, exercise_count: 1, volume_kg: "360" };
  const nextPage = jest.fn()
    .mockResolvedValueOnce(new Response("{}", { status: 503 }))
    .mockResolvedValueOnce(new Response(JSON.stringify({
      items: [{ ...summary, id: 8, name: "Costas" }], has_more: false,
    })));
  mockApi({
    [LIST]: { body: { items: [summary], has_more: true } },
    "GET /workouts?limit=20&page=2": nextPage,
  });
  await render(<HistoryScreen />);
  expect(await screen.findByText("Peito")).toBeOnTheScreen();
  expect(nextPage).not.toHaveBeenCalled();
  await fireEvent.press(screen.getByRole("button", { name: "Carregar mais treinos" }));
  expect(await screen.findByText("Não foi possível carregar mais treinos.")).toBeOnTheScreen();
  expect(screen.getByText("Peito")).toBeOnTheScreen();
  await fireEvent.press(screen.getByRole("button", { name: "Tentar novamente" }));
  expect(await screen.findByText("Costas")).toBeOnTheScreen();
  expect(screen.getAllByText("45 min")).toHaveLength(2);
  expect(screen.getAllByText("360 kg")).toHaveLength(2);
  await fireEvent.press(screen.getByText("Peito"));
  expect(router.push).toHaveBeenCalledWith("/history/7");
});

test("detalhe usa nome, volume bilateral e recorde gravados", async () => {
  mockApi({ "GET /workouts/7": { body: {
    ...workout, exercise_names: { 42: "Supino" },
    exercises: [{ exercise_id: 42, load_mode: "per_side",
      sets: [{ weight_kg: "22.5", reps: 8, set_type: "normal" }] }],
    records: [{ exercise_id: 42, kind: "max_weight", value_kg: "22.5" }],
  } } });
  await render(<WorkoutDetailScreen />);
  expect(await screen.findByText("Supino")).toBeOnTheScreen();
  expect(screen.getAllByText("360 kg").length).toBeGreaterThan(0);
  expect(screen.getByText("Novo recorde")).toBeOnTheScreen();
});

test("voltar do detalhe atualiza só a primeira página e mantém as páginas carregadas", async () => {
  const newest = { ...workout, exercise_count: 1, volume_kg: "360" };
  const firstPage = jest.fn()
    .mockResolvedValueOnce(new Response(JSON.stringify({ items: [newest], has_more: true })))
    .mockResolvedValueOnce(new Response(JSON.stringify({
      items: [{ ...newest, id: 8, name: "Pernas" }, newest], has_more: true,
    })));
  const secondPage = jest.fn(async () => new Response(JSON.stringify({
    items: [{ ...newest, id: 6, name: "Costas" }], has_more: true,
  })));
  const thirdPage = jest.fn(async () => new Response(JSON.stringify({
    items: [{ ...newest, id: 5, name: "Ombros" }], has_more: false,
  })));
  mockApi({
    [LIST]: firstPage,
    "GET /workouts?limit=20&page=2": secondPage,
    "GET /workouts?limit=20&page=3": thirdPage,
  });
  const { rerender } = await render(<HistoryScreen />);
  await fireEvent.press(await screen.findByRole("button", { name: "Carregar mais treinos" }));
  expect(await screen.findByText("Costas")).toBeOnTheScreen();

  mockFocused = false;
  await rerender(<HistoryScreen />);
  mockFocused = true;
  await rerender(<HistoryScreen />);

  expect(screen.getByText("Costas")).toBeOnTheScreen();
  expect(await screen.findByText("Pernas")).toBeOnTheScreen();
  expect(screen.getAllByText("Peito")).toHaveLength(1);
  expect(firstPage).toHaveBeenCalledTimes(2);
  expect(secondPage).toHaveBeenCalledTimes(1);

  await fireEvent.press(screen.getByRole("button", { name: "Carregar mais treinos" }));
  expect(await screen.findByText("Ombros")).toBeOnTheScreen();
  expect(thirdPage).toHaveBeenCalledTimes(1);
});

test("detalhe mantém o número de cada série que bateu recorde", async () => {
  mockApi({ "GET /workouts/7": { body: {
    ...workout, exercise_names: { 42: "Supino" },
    exercises: [{ exercise_id: 42, load_mode: "total", sets: [
      { weight_kg: "100", reps: 5, set_type: "normal" },
      { weight_kg: "90", reps: 5, set_type: "normal" },
      { weight_kg: "100", reps: 5, set_type: "normal" },
    ] }],
    records: [{ exercise_id: 42, kind: "max_weight", value_kg: "100" }],
  } } });
  await render(<WorkoutDetailScreen />);
  // O troféu fica ao lado do número, sem tomar o lugar dele.
  expect(within(await screen.findByLabelText("Série 1, recorde")).getByText("1")).toBeOnTheScreen();
  expect(within(screen.getByLabelText("Série 2")).getByText("2")).toBeOnTheScreen();
  expect(within(screen.getByLabelText("Série 3, recorde")).getByText("3")).toBeOnTheScreen();
});
