import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import { Redirect, router } from "expo-router";

import { API_URL } from "@/api/client";
import GroupsScreen from "@/app/groups/index";
import { useAuth } from "@/auth/auth-context";

import { mockApi, mockApiHanging, mockApiOffline } from "./helpers/mock-api";

jest.mock("@/auth/auth-context", () => ({ useAuth: jest.fn() }));
// O foco roda uma vez, como ao abrir a tela.
jest.mock("expo-router", () => ({
  router: { push: jest.fn() },
  Redirect: jest.fn(() => null),
  Stack: { Screen: () => null },
  useFocusEffect: (effect: () => void) => require("react").useEffect(effect, [effect]),
}));

const group = { id: 7, name: "Os três", invite_code: "ABCD2345", weekly_goal: 6 };
const created = { ...group, members: [{ user_id: 1, name: "Gui" }] };
const LIST = "GET /groups";

beforeEach(() => {
  jest.mocked(router.push).mockClear();
  jest.mocked(useAuth).mockReturnValue({
    token: "token-da-conta", user: null, isLoading: false,
    signIn: jest.fn(), signUp: jest.fn(), signOut: jest.fn(),
  });
});

function button(name: string) {
  return screen.getByRole("button", { name });
}

function sent(fetch: ReturnType<typeof mockApi>, path: string) {
  const call = fetch.mock.calls.find(([url, init]) => url === `${API_URL}${path}` && init?.method === "POST");
  return JSON.parse(String(call?.[1]?.body));
}

test("sem login, manda para a tela de login", async () => {
  jest.mocked(useAuth).mockReturnValue({
    token: null, user: null, isLoading: false,
    signIn: jest.fn(), signUp: jest.fn(), signOut: jest.fn(),
  });
  await render(<GroupsScreen />);
  expect(jest.mocked(Redirect).mock.calls[0][0]).toEqual({ href: "/login" });
});

test("mostra o carregamento enquanto os grupos não chegam", async () => {
  mockApiHanging();
  const { unmount } = await render(<GroupsScreen />);
  expect(screen.getByText("Carregando grupos…")).toBeOnTheScreen();
  await unmount();
});

test("sem grupo, explica o modo turma e mostra as duas opções", async () => {
  mockApi({ [LIST]: { body: [] } });
  await render(<GroupsScreen />);
  expect(await screen.findByText("Você ainda não está em nenhum grupo.")).toBeOnTheScreen();
  expect(button("Criar grupo")).toBeOnTheScreen();
  expect(button("Entrar com código")).toBeOnTheScreen();
});

test("sem internet, mostra o erro e tenta de novo", async () => {
  mockApiOffline();
  await render(<GroupsScreen />);
  expect(await screen.findByText("Não foi possível carregar os grupos.")).toBeOnTheScreen();

  mockApi({ [LIST]: { body: [group] } });
  await fireEvent.press(button("Tentar novamente"));
  expect(await screen.findByText("Os três")).toBeOnTheScreen();
});

test("lista os grupos com a meta e o código de convite", async () => {
  mockApi({ [LIST]: { body: [group] } });
  await render(<GroupsScreen />);
  expect(await screen.findByText("Os três")).toBeOnTheScreen();
  expect(screen.getByText("Meta: 6 treinos por semana · Convite: ABCD2345")).toBeOnTheScreen();
});

test("cria um grupo com nome e meta e abre o grupo criado", async () => {
  const fetch = mockApi({ [LIST]: { body: [] }, "POST /groups": { status: 201, body: created } });
  await render(<GroupsScreen />);
  await screen.findByText("Você ainda não está em nenhum grupo.");

  await fireEvent.press(button("Criar grupo"));
  await fireEvent.changeText(screen.getByLabelText("Nome do grupo"), "  Os três ");
  await fireEvent.changeText(screen.getByLabelText("Meta de treinos por semana"), "8");
  await fireEvent.press(button("Salvar grupo"));

  await waitFor(() => expect(router.push).toHaveBeenCalledWith("/groups/7"));
  expect(sent(fetch, "/groups")).toEqual({ name: "Os três", weekly_goal: 8 });
});

test("tocar no grupo abre o detalhe", async () => {
  mockApi({ [LIST]: { body: [group] } });
  await render(<GroupsScreen />);
  await fireEvent.press(await screen.findByRole("button", { name: "Abrir grupo Os três" }));
  expect(router.push).toHaveBeenCalledWith("/groups/7");
});

test("não deixa salvar com meta fora de 1 a 100", async () => {
  mockApi({ [LIST]: { body: [] } });
  await render(<GroupsScreen />);
  await screen.findByText("Você ainda não está em nenhum grupo.");
  await fireEvent.press(button("Criar grupo"));
  await fireEvent.changeText(screen.getByLabelText("Nome do grupo"), "Os três");
  await fireEvent.changeText(screen.getByLabelText("Meta de treinos por semana"), "0");

  expect(screen.getByText("A meta vai de 1 a 100 treinos.")).toBeOnTheScreen();
  expect(button("Salvar grupo")).toBeDisabled();
});

test("entra num grupo pelo código, mesmo digitado em minúsculas", async () => {
  const fetch = mockApi({ [LIST]: { body: [] }, "POST /groups/join": { body: created } });
  await render(<GroupsScreen />);
  await screen.findByText("Você ainda não está em nenhum grupo.");

  await fireEvent.press(button("Entrar com código"));
  await fireEvent.changeText(screen.getByLabelText("Código de convite"), "abcd-2345");
  await fireEvent.press(button("Entrar no grupo"));

  await waitFor(() => expect(router.push).toHaveBeenCalledWith("/groups/7"));
  expect(sent(fetch, "/groups/join")).toEqual({ invite_code: "ABCD2345" });
});

test.each([
  [404, "Código não encontrado. Confira com quem te convidou."],
  [409, "Esse grupo está cheio."],
  [500, "Não foi possível entrar no grupo. Tente novamente."],
])("ao entrar, o %d vira uma mensagem clara", async (status, message) => {
  mockApi({ [LIST]: { body: [] }, "POST /groups/join": { status, body: { detail: "x" } } });
  await render(<GroupsScreen />);
  await screen.findByText("Você ainda não está em nenhum grupo.");

  await fireEvent.press(button("Entrar com código"));
  await fireEvent.changeText(screen.getByLabelText("Código de convite"), "ABCD2345");
  await fireEvent.press(button("Entrar no grupo"));

  expect(await screen.findByText(message)).toBeOnTheScreen();
});

test("código com caractere que não existe no convite não é enviado", async () => {
  mockApi({ [LIST]: { body: [] } });
  await render(<GroupsScreen />);
  await screen.findByText("Você ainda não está em nenhum grupo.");
  await fireEvent.press(button("Entrar com código"));
  await fireEvent.changeText(screen.getByLabelText("Código de convite"), "ABCD0234");

  expect(screen.getByText("O código tem 8 letras e números, sem 0, O, 1, I nem L.")).toBeOnTheScreen();
  expect(button("Entrar no grupo")).toBeDisabled();
});
