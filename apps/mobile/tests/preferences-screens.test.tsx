/**
 * Preferências (#66): ler e mudar no Perfil, unidade escolhida no cadastro e cópia offline.
 */
import { fireEvent, screen, userEvent, waitFor } from "@testing-library/react-native";
import { Text } from "react-native";

import { API_URL } from "@/api/client";
import RegisterScreen from "@/app/(auth)/register";
import ProfileScreen from "@/app/(tabs)/profile";
import { useAuth } from "@/auth/auth-context";
import { PreferencesProvider, usePreferences } from "@/preferences/preferences-context";

import { mockApi, mockApiOffline } from "./helpers/mock-api";
import { renderScreen } from "./helpers/render-screen";

jest.mock("expo-router", () => ({ router: { push: jest.fn() }, Link: () => null }));
jest.mock("expo-sqlite/kv-store", () => ({
  SQLiteStorage: class {
    getItemAsync = async (key: string) => mockStorage.get(key) ?? null;
    setItemAsync = async (key: string, value: string) => void mockStorage.set(key, value);
    removeItemAsync = async (key: string) => mockStorage.delete(key);
  },
}));

const mockStorage = new Map<string, string>();
const GUI = { id: 1, name: "Gui", email: "gui@exemplo.com" };
const KG = { weight_unit: "kg", default_rest_seconds: 90 };
const LB = { weight_unit: "lb", default_rest_seconds: 90 };
const base = { "GET /health": { body: { status: "ok" } }, "GET /me": { body: GUI } };

beforeEach(() => mockStorage.clear());

function renderProfile() {
  return renderScreen(<PreferencesProvider><ProfileScreen /></PreferencesProvider>, { user: GUI });
}

function patchBodies(api: jest.SpyInstance) {
  return api.mock.calls
    .filter(([url, init]) => url === `${API_URL}/me/preferences` && init?.method === "PATCH")
    .map(([, init]) => JSON.parse(String(init?.body)));
}

const selected = (name: string) => screen.getByRole("button", { name }).props.accessibilityState?.selected;

test("mostra as preferências da conta e troca a unidade para lb", async () => {
  const user = userEvent.setup();
  const api = mockApi({
    ...base,
    "GET /me/preferences": { body: { weight_unit: "kg", default_rest_seconds: 120 } },
    "PATCH /me/preferences": { body: { weight_unit: "lb", default_rest_seconds: 120 } },
  });
  await renderProfile();
  await waitFor(() => expect(selected("Descanso padrão de 2 min")).toBe(true));
  expect(selected("Quilos (kg)")).toBe(true);

  await user.press(screen.getByRole("button", { name: "Libras (lb)" }));

  await waitFor(() => expect(selected("Libras (lb)")).toBe(true));
  expect(patchBodies(api)).toEqual([{ weight_unit: "lb" }]);
  expect(JSON.parse(mockStorage.get("preferences:1")!)).toEqual({ ...LB, default_rest_seconds: 120 });
});

test("se a API recusar, avisa e mantém a preferência anterior", async () => {
  mockApi({
    ...base, "GET /me/preferences": { body: KG }, "PATCH /me/preferences": { status: 422 },
  });
  await renderProfile();
  await waitFor(() => expect(mockStorage.get("preferences:1")).toBeDefined());

  await userEvent.setup().press(screen.getByRole("button", { name: "Descanso padrão de 3 min" }));

  expect(await screen.findByText("Não foi possível salvar a preferência. Tente novamente.")).toBeOnTheScreen();
  expect(selected("Descanso padrão de 1 min 30 s")).toBe(true);
});

test("sem internet, usa a última cópia guardada no celular", async () => {
  mockStorage.set("preferences:1", JSON.stringify(LB));
  mockApiOffline();

  await renderProfile();

  await waitFor(() => expect(selected("Libras (lb)")).toBe(true));
});

function SignUpView() {
  const { token, user } = useAuth();
  const { preferences } = usePreferences();
  if (token && user) return <Text>{`${user.name} em ${preferences.weight_unit}`}</Text>;
  return <RegisterScreen />;
}

test("a unidade escolhida no cadastro é enviada para a API", async () => {
  const user = userEvent.setup();
  const api = mockApi({
    "GET /health": { body: { status: "ok" } },
    "POST /auth/register": { status: 201, body: { access_token: "novo", token_type: "bearer", user: GUI } },
    "PATCH /me/preferences": { body: LB },
  });
  await renderScreen(<PreferencesProvider><SignUpView /></PreferencesProvider>);

  await fireEvent.changeText(await screen.findByPlaceholderText("Como quer ser chamado"), "Gui");
  await fireEvent.changeText(screen.getByPlaceholderText("voce@exemplo.com"), "gui@exemplo.com");
  await fireEvent.changeText(screen.getByPlaceholderText("Mínimo 8 caracteres"), "senha-de-teste");
  await user.press(screen.getByRole("button", { name: "Carga em libras" }));
  await user.press(screen.getByRole("button", { name: "Criar conta" }));

  expect(await screen.findByText("Gui em lb")).toBeOnTheScreen();
  expect(patchBodies(api)).toEqual([{ weight_unit: "lb" }]);
});
