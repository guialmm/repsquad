import { render, screen, userEvent, waitFor } from "@testing-library/react-native";
import { router } from "expo-router";
import { Text } from "react-native";

import { useAuth } from "@/auth/auth-context";
import { FirstRun } from "@/onboarding/first-run";
import { PreferencesProvider, usePreferences } from "@/preferences/preferences-context";
import { requestRestNotificationPermission } from "@/workouts/rest-notification";

import { mockApi } from "./helpers/mock-api";

const mockStorage = new Map<string, string>();
jest.mock("expo-router", () => ({ router: { navigate: jest.fn() } }));
jest.mock("@/auth/auth-context", () => ({ useAuth: jest.fn() }));
jest.mock("@/workouts/rest-notification", () => ({ requestRestNotificationPermission: jest.fn() }));
jest.mock("@/workouts/storage", () => ({
  getLocalStorage: () => ({
    getItemAsync: async (key: string) => mockStorage.get(key) ?? null,
    setItemAsync: async (key: string, value: string) => { mockStorage.set(key, value); },
    removeItemAsync: async (key: string) => mockStorage.delete(key),
  }),
}));

const KG = { weight_unit: "kg", default_rest_seconds: 120 };
const account = { id: 7, name: "Lia", email: "lia@example.com" };
const user = userEvent.setup({ advanceTimers: (ms) => jest.advanceTimersByTime(ms) });

function Main() {
  const { preferences } = usePreferences();
  return <Text>Treino em {preferences.weight_unit}</Text>;
}

function App() {
  return (
    <PreferencesProvider>
      <FirstRun ownerId={account.id} token="teste"><Main /></FirstRun>
    </PreferencesProvider>
  );
}

async function press(name: string) {
  await user.press(await screen.findByRole("button", { name }));
}

beforeEach(() => {
  jest.useFakeTimers();
  mockStorage.clear();
  jest.mocked(router.navigate).mockClear();
  jest.mocked(requestRestNotificationPermission).mockReset().mockResolvedValue(undefined);
  jest.mocked(useAuth).mockReturnValue({
    token: "teste", user: account, isLoading: false,
    signIn: jest.fn(), signUp: jest.fn(), signOut: jest.fn(),
  });
});

afterEach(() => jest.useRealTimers());

test("guarda a unidade mesmo sem sincronizar, pede avisos e abre a importação só na primeira vez", async () => {
  const api = mockApi({
    "GET /me/preferences": { body: KG },
    "PATCH /me/preferences": { status: 503, body: {} },
  });
  const { unmount } = await render(<App />);
  await press("Libras (lb)");
  await press("Continuar");
  expect(requestRestNotificationPermission).not.toHaveBeenCalled();
  await press("Permitir avisos");
  expect(requestRestNotificationPermission).toHaveBeenCalledTimes(1);
  await press("Importar ficha por texto");
  expect(await screen.findByText("Treino em lb")).toBeOnTheScreen();
  expect(router.navigate).toHaveBeenCalledWith({ pathname: "/routines", params: { action: "import" } });
  expect(JSON.parse(mockStorage.get("preferences:7") ?? "{}")).toEqual({ ...KG, weight_unit: "lb" });
  expect(mockStorage.get("preferences-pending:7")).toBe("lb");
  await waitFor(() => expect(api).toHaveBeenCalledWith(expect.stringContaining("/me/preferences"),
    expect.objectContaining({ method: "PATCH", body: '{"weight_unit":"lb"}' })));

  await unmount();
  await render(<App />);
  expect(await screen.findByText("Treino em lb")).toBeOnTheScreen();
  expect(screen.queryByText("Boas-vindas ao RepSquad")).toBeNull();
  expect(router.navigate).toHaveBeenCalledTimes(1);
});

test("pular as boas-vindas não pede permissão nem reabre o fluxo", async () => {
  mockApi({ "GET /me/preferences": { body: KG } });
  const { unmount } = await render(<App />);
  await press("Pular configuração");
  await screen.findByText("Treino em kg");
  await unmount();
  await render(<App />);
  expect(await screen.findByText("Treino em kg")).toBeOnTheScreen();
  expect(screen.queryByText("Boas-vindas ao RepSquad")).toBeNull();
  expect(requestRestNotificationPermission).not.toHaveBeenCalled();
});

test("mantém as opções quando a cópia do ABC falha e abre Fichas após uma cópia válida", async () => {
  let status = 503;
  mockApi({
    "GET /me/preferences": { body: KG },
    "POST /routine-templates/abc-iniciante/use": async () => new Response("{}", { status }),
  });
  await render(<App />);
  await press("Continuar");
  await press("Agora não");
  await press("Usar ficha ABC iniciante");
  expect(await screen.findByRole("alert")).toHaveTextContent(/Não foi possível copiar a ficha/);
  expect(mockStorage.has("onboarding:7")).toBe(false);
  expect(router.navigate).not.toHaveBeenCalled();

  status = 201;
  await press("Usar ficha ABC iniciante");
  await waitFor(() => expect(router.navigate).toHaveBeenCalledWith("/routines"));
  expect(mockStorage.get("onboarding:7")).toBe("done");
});
