import { act, fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import { Share } from "react-native";

import RoutinesScreen from "@/app/(tabs)/routines";
import { useAuth } from "@/auth/auth-context";

import { mockApi } from "./helpers/mock-api";

jest.mock("@/auth/auth-context", () => ({ useAuth: jest.fn() }));
jest.mock("expo-router", () => ({ router: { setParams: jest.fn() }, useLocalSearchParams: () => ({}) }));

const routine = { id: 4, name: "Treino A", folder_id: null, position: 0 };
const lists = { "GET /routine-folders": { body: [] }, "GET /routines": { body: [routine] } };

beforeEach(() => {
  jest.mocked(useAuth).mockReturnValue({
    token: "token-da-conta", user: null, isLoading: false,
    signIn: jest.fn(), signUp: jest.fn(), signOut: jest.fn(),
  });
});

const button = (name: string) => screen.getByRole("button", { name });

test("gera o código da rotina e o compartilha pela folha do sistema", async () => {
  const share = jest.spyOn(Share, "share").mockResolvedValue({ action: Share.dismissedAction, activityType: undefined });
  mockApi({ ...lists, "POST /routines/4/share": { status: 201, body: { code: "K7M2Q9XA" } } });
  await render(<RoutinesScreen />);
  await fireEvent.press(await screen.findByRole("button", { name: "Compartilhar rotina Treino A" }));

  expect(await screen.findByText("K7M2Q9XA")).toBeOnTheScreen();
  await fireEvent.press(button("Compartilhar código"));
  expect(share).toHaveBeenCalledWith({ message: expect.stringContaining("K7M2Q9XA") });
  expect(share.mock.calls[0][0].message).toContain("Treino A");
});

test("parar de compartilhar apaga o código e fecha", async () => {
  const fetch = mockApi({
    ...lists,
    "POST /routines/4/share": { status: 201, body: { code: "K7M2Q9XA" } },
    "DELETE /routines/4/share": { status: 204 },
  });
  await render(<RoutinesScreen />);
  await fireEvent.press(await screen.findByRole("button", { name: "Compartilhar rotina Treino A" }));
  await screen.findByText("K7M2Q9XA");
  await fireEvent.press(button("Parar de compartilhar"));
  await waitFor(() => expect(screen.queryByText("K7M2Q9XA")).toBeNull());
  expect(fetch.mock.calls.some(([, init]) => init?.method === "DELETE")).toBe(true);
});

test("mostra erro se não conseguir gerar o código", async () => {
  mockApi({ ...lists, "POST /routines/4/share": { status: 500, body: {} } });
  await render(<RoutinesScreen />);
  await fireEvent.press(await screen.findByRole("button", { name: "Compartilhar rotina Treino A" }));
  expect(await screen.findByText("Não foi possível gerar o código. Tente novamente.")).toBeOnTheScreen();
});

test("importa uma rotina por código: prévia, aviso de exercício indisponível e cópia", async () => {
  const fetch = mockApi({
    ...lists,
    "GET /routine-shares/K7M2Q9XA": {
      body: { name: "Peito", exercises: [
        { name: "Supino reto", sets: 3, available: true },
        { name: "Meu exercício", sets: 1, available: false },
      ] },
    },
    "POST /routine-shares/K7M2Q9XA/import": { status: 201, body: { ...routine, id: 9, name: "Peito", exercises: [] } },
  });
  await render(<RoutinesScreen />);
  await fireEvent.press(await screen.findByRole("button", { name: "Importar por código" }));
  await fireEvent.changeText(screen.getByLabelText("Código da rotina"), " k7m2q9xa ");
  await fireEvent.press(button("Ver rotina"));

  expect(await screen.findByText("Peito")).toBeOnTheScreen();
  expect(screen.getByText("Supino reto: 3 séries")).toBeOnTheScreen();
  expect(screen.getByText("Meu exercício: 1 série (não disponível para você, não será copiado)")).toBeOnTheScreen();
  await fireEvent.press(button("Copiar para minhas rotinas"));
  await waitFor(() => expect(screen.queryByText("Copiar para minhas rotinas")).toBeNull());
  expect(fetch.mock.calls.some(([url, init]) => init?.method === "POST" && String(url).endsWith("/routine-shares/K7M2Q9XA/import"))).toBe(true);
});

test("código que não existe mostra erro", async () => {
  mockApi({ ...lists, "GET /routine-shares/ZZZZZZZZ": { status: 404, body: { detail: "Código de rotina não encontrado." } } });
  await render(<RoutinesScreen />);
  await fireEvent.press(await screen.findByRole("button", { name: "Importar por código" }));
  await fireEvent.changeText(screen.getByLabelText("Código da rotina"), "ZZZZZZZZ");
  await fireEvent.press(button("Ver rotina"));
  expect(await screen.findByText("Código não encontrado. Confira com quem compartilhou.")).toBeOnTheScreen();
});

test("o Voltar do Android não fecha a cópia por código enquanto ela grava", async () => {
  let finishCopy: (response: Response) => void = () => {};
  mockApi({
    ...lists,
    "GET /routine-shares/K7M2Q9XA": { body: { name: "Peito", exercises: [{ name: "Supino reto", sets: 3, available: true }] } },
    "POST /routine-shares/K7M2Q9XA/import": () => new Promise<Response>((resolve) => { finishCopy = resolve; }),
  });
  await render(<RoutinesScreen />);
  await fireEvent.press(await screen.findByRole("button", { name: "Importar por código" }));
  await fireEvent.changeText(screen.getByLabelText("Código da rotina"), "K7M2Q9XA");
  await fireEvent.press(button("Ver rotina"));
  await fireEvent.press(await screen.findByRole("button", { name: "Copiar para minhas rotinas" }));

  const [modal] = screen.container.queryAll((node) => typeof node.props.onRequestClose === "function");
  await act(() => modal.props.onRequestClose());
  expect(screen.getByRole("button", { name: "Copiar para minhas rotinas" })).toBeOnTheScreen();

  await act(async () => finishCopy(new Response(JSON.stringify({ ...routine, id: 9, exercises: [] }), { status: 201 })));
  await waitFor(() => expect(screen.queryByRole("button", { name: "Copiar para minhas rotinas" })).toBeNull());
});
