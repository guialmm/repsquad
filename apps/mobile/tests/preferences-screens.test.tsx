/**
 * Preferências (#66): ler e mudar no Perfil, unidade escolhida no cadastro e cópia offline.
 */
import { fireEvent, screen, userEvent, waitFor } from "@testing-library/react-native";
import { Pressable, Text } from "react-native";

import { API_URL } from "@/api/client";
import RegisterScreen from "@/app/(auth)/register";
import ProfileScreen from "@/app/(tabs)/profile";
import { useAuth } from "@/auth/auth-context";
import { PreferencesCard } from "@/preferences/preferences-card";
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

function preferenceCalls(api: jest.SpyInstance, method: string) {
  return api.mock.calls.filter(
    ([url, init]) => url === `${API_URL}/me/preferences` && (init?.method ?? "GET") === method,
  );
}

function patchBodies(api: jest.SpyInstance) {
  return preferenceCalls(api, "PATCH").map(([, init]) => JSON.parse(String(init?.body)));
}

/** Tokens de quem mandou cada PATCH, para saber em qual conta a unidade foi gravada. */
function patchTokens(api: jest.SpyInstance) {
  return preferenceCalls(api, "PATCH").map(([, init]) => (init?.headers as Headers).get("Authorization"));
}

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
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

test("uma leitura antiga que chega depois não desfaz a gravação", async () => {
  let answerGet: (response: Response) => void = () => {};
  const api = mockApi({
    ...base,
    "GET /me/preferences": () => new Promise((resolve) => { answerGet = resolve; }),
    "PATCH /me/preferences": { body: LB },
  });
  await renderProfile();
  await waitFor(() => expect(preferenceCalls(api, "GET")).toHaveLength(1));

  await userEvent.setup().press(screen.getByRole("button", { name: "Libras (lb)" }));
  await waitFor(() => expect(selected("Libras (lb)")).toBe(true));
  answerGet(json(KG));

  await waitFor(() => expect(JSON.parse(mockStorage.get("preferences:1")!)).toEqual(LB));
  await new Promise((resolve) => setTimeout(resolve, 0));
  expect(selected("Libras (lb)")).toBe(true);
  expect(JSON.parse(mockStorage.get("preferences:1")!)).toEqual(LB);
});

test("sem internet, usa a última cópia guardada no celular", async () => {
  mockStorage.set("preferences:1", JSON.stringify(LB));
  mockApiOffline();

  await renderProfile();

  await waitFor(() => expect(selected("Libras (lb)")).toBe(true));
});

const ANA = { id: 2, name: "Ana", email: "ana@exemplo.com" };

function SignUpView() {
  const { token, user, signIn, signOut } = useAuth();
  const { preferences } = usePreferences();
  if (token && user) {
    return (
      <>
        <Text>{`${user.name} em ${preferences.weight_unit}`}</Text>
        <PreferencesCard />
        <Pressable accessibilityRole="button" onPress={() => void signOut()}><Text>Sair</Text></Pressable>
      </>
    );
  }
  return (
    <>
      <RegisterScreen />
      <Pressable accessibilityRole="button" onPress={() => void signIn("x@exemplo.com", "senha-de-teste")}>
        <Text>Entrar</Text>
      </Pressable>
    </>
  );
}

async function fillRegister() {
  await fireEvent.changeText(await screen.findByPlaceholderText("Como quer ser chamado"), "Gui");
  await fireEvent.changeText(screen.getByPlaceholderText("voce@exemplo.com"), "gui@exemplo.com");
  await fireEvent.changeText(screen.getByPlaceholderText("Mínimo 8 caracteres"), "senha-de-teste");
}

test("a unidade escolhida no cadastro é enviada para a API", async () => {
  const user = userEvent.setup();
  const api = mockApi({
    "GET /health": { body: { status: "ok" } },
    "POST /auth/register": { status: 201, body: { access_token: "novo", token_type: "bearer", user: GUI } },
    "PATCH /me/preferences": { body: LB },
  });
  await renderScreen(<PreferencesProvider><SignUpView /></PreferencesProvider>);

  await fillRegister();
  await user.press(screen.getByRole("button", { name: "Carga em libras" }));
  await user.press(screen.getByRole("button", { name: "Criar conta" }));

  expect(await screen.findByText("Gui em lb")).toBeOnTheScreen();
  expect(patchBodies(api)).toEqual([{ weight_unit: "lb" }]);
});

test("a unidade do cadastro fica só com a conta criada e é reenviada se o PATCH falhar", async () => {
  const user = userEvent.setup();
  let patchFails = true;
  let nextLogin = { access_token: "da-ana", token_type: "bearer", user: ANA };
  const api = mockApi({
    "GET /health": { body: { status: "ok" } },
    "POST /auth/register": { status: 201, body: { access_token: "do-gui", token_type: "bearer", user: GUI } },
    "POST /auth/login": async () => json(nextLogin),
    "GET /me/preferences": { body: KG },
    "PATCH /me/preferences": async () => (patchFails ? json({ detail: "erro" }, 500) : json(LB)),
  });
  await renderScreen(<PreferencesProvider><SignUpView /></PreferencesProvider>);

  // Cadastro em lb, mas a API falha: a unidade fica pendente para a conta 1.
  await fillRegister();
  await user.press(screen.getByRole("button", { name: "Carga em libras" }));
  await user.press(screen.getByRole("button", { name: "Criar conta" }));
  expect(await screen.findByText("Gui em kg")).toBeOnTheScreen();
  await waitFor(() => expect(patchTokens(api)).toEqual(["Bearer do-gui"]));
  expect(mockStorage.get("preferences-pending:1")).toBe("lb");

  // Outra conta entra no mesmo app: a unidade pendente não vai para ela.
  await user.press(screen.getByRole("button", { name: "Sair" }));
  await user.press(await screen.findByRole("button", { name: "Entrar" }));
  expect(await screen.findByText("Ana em kg")).toBeOnTheScreen();
  await waitFor(() => expect(preferenceCalls(api, "GET")).toHaveLength(1));
  expect(patchTokens(api)).toEqual(["Bearer do-gui"]);

  // A conta criada volta com a API no ar: a unidade é reenviada e deixa de ficar pendente.
  patchFails = false;
  nextLogin = { access_token: "do-gui-2", token_type: "bearer", user: GUI };
  await user.press(screen.getByRole("button", { name: "Sair" }));
  await user.press(await screen.findByRole("button", { name: "Entrar" }));
  expect(await screen.findByText("Gui em lb")).toBeOnTheScreen();
  expect(patchTokens(api)).toEqual(["Bearer do-gui", "Bearer do-gui-2"]);
  await waitFor(() => expect(mockStorage.has("preferences-pending:1")).toBe(false));
});

test("a escolha no Perfil substitui a unidade pendente do cadastro", async () => {
  const user = userEvent.setup();
  let patchFails = true;
  let server = { ...KG };
  const api: jest.SpyInstance = mockApi({
    "GET /health": { body: { status: "ok" } },
    "POST /auth/register": { status: 201, body: { access_token: "do-gui", token_type: "bearer", user: GUI } },
    "POST /auth/login": { body: { access_token: "do-gui-2", token_type: "bearer", user: GUI } },
    "GET /me/preferences": async () => json(server),
    "PATCH /me/preferences": async () => {
      if (patchFails) return json({ detail: "erro" }, 500);
      server = { ...server, ...JSON.parse(String(api.mock.calls.at(-1)?.[1]?.body)) };
      return json(server);
    },
  });
  await renderScreen(<PreferencesProvider><SignUpView /></PreferencesProvider>);

  await fillRegister();
  await user.press(screen.getByRole("button", { name: "Carga em libras" }));
  await user.press(screen.getByRole("button", { name: "Criar conta" }));
  expect(await screen.findByText("Gui em kg")).toBeOnTheScreen();
  await waitFor(() => expect(mockStorage.get("preferences-pending:1")).toBe("lb"));

  // Com a API de volta, a pessoa escolhe lb e depois volta para kg no Perfil.
  patchFails = false;
  await user.press(screen.getByRole("button", { name: "Libras (lb)" }));
  expect(await screen.findByText("Gui em lb")).toBeOnTheScreen();
  await user.press(screen.getByRole("button", { name: "Quilos (kg)" }));
  expect(await screen.findByText("Gui em kg")).toBeOnTheScreen();
  expect(mockStorage.has("preferences-pending:1")).toBe(false);

  // Ao entrar de novo, a unidade do cadastro não é reenviada e kg continua valendo.
  await user.press(screen.getByRole("button", { name: "Sair" }));
  await user.press(await screen.findByRole("button", { name: "Entrar" }));
  await waitFor(() => expect(preferenceCalls(api, "GET")).toHaveLength(1));
  expect(await screen.findByText("Gui em kg")).toBeOnTheScreen();
  expect(patchBodies(api)).toEqual([{ weight_unit: "lb" }, { weight_unit: "lb" }, { weight_unit: "kg" }]);
  expect(server.weight_unit).toBe("kg");
});
