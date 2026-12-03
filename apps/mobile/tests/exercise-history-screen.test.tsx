import { fireEvent, render, screen, within } from "@testing-library/react-native";

import ExerciseProgressScreen from "@/app/history/exercise/[id]";
import { useAuth } from "@/auth/auth-context";

import { mockApi } from "./helpers/mock-api";

jest.mock("@/auth/auth-context", () => ({ useAuth: jest.fn() }));
jest.mock("expo-router", () => ({
  Stack: { Screen: () => null },
  useLocalSearchParams: () => ({ id: "42" }),
  useFocusEffect: (effect: () => void) => require("react").useEffect(effect, [effect]),
}));

const URL = "GET /workouts/exercises/42?limit=100";
const makeSession = (day: number, weight: number, setType = "normal", loadMode = "total") => ({
  workout_id: day,
  name: "Treino " + day,
  start_time: "2026-10-" + String(day).padStart(2, "0") + "T12:00:00Z",
  sets: [{ weight_kg: String(weight), reps: 1, set_type: setType, load_mode: loadMode }],
});
const page = (items: ReturnType<typeof makeSession>[], has_more = false) => ({
  body: { items, has_more, exercise_name: "Supino" },
});

beforeEach(() => {
  jest.mocked(useAuth).mockReturnValue({
    token: "token", user: null, isLoading: false,
    signIn: jest.fn(), signUp: jest.fn(), signOut: jest.fn(),
  });
});

test("exibe um ponto de 1RM e a sessão de origem", async () => {
  mockApi({ [URL]: page([makeSession(1, 70)]) });
  await render(<ExerciseProgressScreen />);
  expect(await screen.findByText("Supino")).toBeOnTheScreen();
  expect(within(screen.getByTestId("history-chart-point")).getByText("70 kg")).toBeOnTheScreen();
  expect(screen.getByText("Treino 1")).toBeOnTheScreen();
});

test("ordena os pontos de todas as páginas e ignora aquecimento nos recordes", async () => {
  mockApi({
    [URL]: page([makeSession(8, 999, "warmup"), ...[7, 6, 5].map((day) => makeSession(day, 70 + day))], true),
    [URL + "&page=2"]: page([4, 3, 2, 1].map((day) => makeSession(day, 70 + day))),
  });
  await render(<ExerciseProgressScreen />);
  expect(await screen.findByText("Supino")).toBeOnTheScreen();
  const points = screen.getAllByTestId("history-chart-point");
  expect(points).toHaveLength(7);
  expect(within(points[0]).getByText("71 kg")).toBeOnTheScreen();
  expect(within(points[6]).getByText("77 kg")).toBeOnTheScreen();
  expect(screen.getAllByText("77 kg")).toHaveLength(2);
  expect(screen.getByText("Treino 8")).toBeOnTheScreen();
  expect(screen.getByText("Série 1: 999 kg × 1 rep · Total")).toBeOnTheScreen();
});

test("separa o gráfico e os recordes por modo sem esconder séries da sessão", async () => {
  const total = makeSession(1, 70);
  const perSide = makeSession(1, 40, "normal", "per_side");
  mockApi({ [URL]: page([{ ...total, sets: [...total.sets, ...perSide.sets] }]) });
  await render(<ExerciseProgressScreen />);
  expect(await screen.findByText("Supino")).toBeOnTheScreen();
  expect(within(screen.getByTestId("history-chart-point")).getByText("70 kg")).toBeOnTheScreen();
  expect(screen.getAllByText("70 kg")).toHaveLength(2);
  await fireEvent.press(screen.getByRole("button", { name: "Carga por lado" }));
  expect(within(screen.getByTestId("history-chart-point")).getByText("40 kg")).toBeOnTheScreen();
  expect(screen.getAllByText("40 kg")).toHaveLength(2);
  expect(screen.queryByText("70 kg")).toBeNull();
  expect(screen.getByText("Série 1: 70 kg × 1 rep · Total")).toBeOnTheScreen();
  expect(screen.getByText("Série 2: 40 kg × 1 rep · Por lado")).toBeOnTheScreen();
});
