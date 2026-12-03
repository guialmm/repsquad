import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import { Redirect, router } from "expo-router";
import { Share } from "react-native";

import { useAuth } from "@/auth/auth-context";
import { GroupDetail } from "@/groups/detail";

import { mockApi, mockApiHanging, mockApiOffline } from "./helpers/mock-api";

jest.mock("@/auth/auth-context", () => ({ useAuth: jest.fn() }));
jest.mock("expo-router", () => ({
  router: { back: jest.fn() },
  Redirect: jest.fn(() => null),
  Stack: { Screen: () => null },
}));

const group = {
  id: 7, name: "Os três", invite_code: "ABCD2345", weekly_goal: 6,
  members: [{ user_id: 1, name: "Gui" }, { user_id: 2, name: "Lucas" }],
};
const week = {
  week_start: "2026-11-30", week_end: "2026-12-06", weekly_goal: 6, workouts: 4,
  goal_reached: false, streak_weeks: 3,
  members: [{ user_id: 1, name: "Gui", workouts: 3 }, { user_id: 2, name: "Lucas", workouts: 1 }],
};
const routes = { "GET /groups/7": { body: group }, "GET /groups/7/week": { body: week } };

beforeEach(() => {
  jest.mocked(router.back).mockClear();
  jest.mocked(useAuth).mockReturnValue({
    token: "token-da-conta", user: null, isLoading: false,
    signIn: jest.fn(), signUp: jest.fn(), signOut: jest.fn(),
  });
});

function button(name: string) {
  return screen.getByRole("button", { name });
}

test("sem login, manda para a tela de login", async () => {
  jest.mocked(useAuth).mockReturnValue({
    token: null, user: null, isLoading: false,
    signIn: jest.fn(), signUp: jest.fn(), signOut: jest.fn(),
  });
  await render(<GroupDetail id={7} />);
  expect(jest.mocked(Redirect).mock.calls[0][0]).toEqual({ href: "/login" });
});

test("mostra o carregamento enquanto o grupo não chega", async () => {
  mockApiHanging();
  const { unmount } = await render(<GroupDetail id={7} />);
  expect(screen.getByText("Carregando grupo…")).toBeOnTheScreen();
  await unmount();
});

test("sem internet, mostra o erro e tenta de novo", async () => {
  mockApiOffline();
  await render(<GroupDetail id={7} />);
  expect(await screen.findByText("Não foi possível carregar o grupo.")).toBeOnTheScreen();

  mockApi(routes);
  await fireEvent.press(button("Tentar novamente"));
  expect(await screen.findByText("Os três")).toBeOnTheScreen();
});

test("grupo que não existe mais (404) não oferece tentar de novo", async () => {
  mockApi({ "GET /groups/7": { status: 404, body: {} }, "GET /groups/7/week": { status: 404, body: {} } });
  await render(<GroupDetail id={7} />);
  expect(await screen.findByText("Este grupo não existe mais ou você saiu dele.")).toBeOnTheScreen();
  expect(screen.queryByRole("button", { name: "Tentar novamente" })).toBeNull();
});

test("mostra a meta da semana, a sequência e os treinos de cada membro", async () => {
  mockApi(routes);
  await render(<GroupDetail id={7} />);

  expect(await screen.findByText("Os três")).toBeOnTheScreen();
  expect(screen.getByText("Semana de 30/11 a 06/12")).toBeOnTheScreen();
  expect(screen.getByText("4 de 6 treinos")).toBeOnTheScreen();
  expect(screen.getByLabelText("Meta da semana: 4 de 6 treinos")).toBeOnTheScreen();
  expect(screen.getByText("3 semanas seguidas batendo a meta.")).toBeOnTheScreen();
  expect(screen.getByText("Gui: 3 treinos")).toBeOnTheScreen();
  expect(screen.getByText("Lucas: 1 treino")).toBeOnTheScreen();
  expect(screen.queryByText("Meta batida!")).toBeNull();
  expect(button("Escolher exercício")).toBeOnTheScreen();
});

test("comemora quando a meta da semana foi batida", async () => {
  mockApi({ ...routes, "GET /groups/7/week": { body: { ...week, workouts: 6, goal_reached: true } } });
  await render(<GroupDetail id={7} />);
  expect(await screen.findByText("Meta batida!")).toBeOnTheScreen();
});

test("compartilha o código de convite", async () => {
  const share = jest.spyOn(Share, "share").mockResolvedValue({ action: "sharedAction", activityType: undefined });
  mockApi(routes);
  await render(<GroupDetail id={7} />);
  await screen.findByText("Os três");

  await fireEvent.press(button("Compartilhar convite"));

  expect(share).toHaveBeenCalledWith({
    message: "Entra no meu grupo \"Os três\" no RepSquad: Perfil → Modo turma → Entrar com código → ABCD2345",
  });
});

test("sai do grupo depois de confirmar e volta para a lista", async () => {
  const fetch = mockApi({ ...routes, "DELETE /groups/7/members/me": { status: 204 } });
  await render(<GroupDetail id={7} />);
  await screen.findByText("Os três");

  await fireEvent.press(button("Sair do grupo"));
  expect(screen.getByText("Sair de Os três?")).toBeOnTheScreen();
  expect(screen.getByText("Para voltar depois, é só entrar de novo com o código.")).toBeOnTheScreen();
  await fireEvent.press(button("Confirmar saída"));

  await waitFor(() => expect(router.back).toHaveBeenCalled());
  expect(fetch.mock.calls.some(([, init]) => init?.method === "DELETE")).toBe(true);
});

test("a última pessoa é avisada de que sair encerra o grupo", async () => {
  const alone = { ...group, members: [{ user_id: 1, name: "Gui" }] };
  mockApi({ ...routes, "GET /groups/7": { body: alone } });
  await render(<GroupDetail id={7} />);
  await screen.findByText("Os três");

  await fireEvent.press(button("Sair do grupo"));

  expect(screen.getByText(
    "Você é a última pessoa do grupo. Ao sair, o grupo é encerrado e o código de convite para de valer.",
  )).toBeOnTheScreen();
  expect(screen.queryByText("Para voltar depois, é só entrar de novo com o código.")).toBeNull();
});

test("se não conseguir sair, avisa e continua no grupo", async () => {
  mockApi({ ...routes, "DELETE /groups/7/members/me": { status: 500, body: {} } });
  await render(<GroupDetail id={7} />);
  await screen.findByText("Os três");

  await fireEvent.press(button("Sair do grupo"));
  await fireEvent.press(button("Confirmar saída"));

  expect(await screen.findByText("Não foi possível sair do grupo. Tente novamente.")).toBeOnTheScreen();
  expect(router.back).not.toHaveBeenCalled();
});
