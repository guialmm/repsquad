import { act, fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import { router, useLocalSearchParams } from "expo-router";

import { API_URL } from "@/api/client";
import { useAuth } from "@/auth/auth-context";
import ExerciseLibraryScreen from "@/app/(tabs)/exercises";
import ExerciseDetailScreen from "@/app/exercises/[id]";
import NewExerciseScreen from "@/app/exercises/new";
import { ExercisesProvider } from "@/exercises/exercises-context";

import { mockApi } from "./helpers/mock-api";

jest.mock("expo-router", () => ({
  router: { push: jest.fn(), back: jest.fn(), replace: jest.fn() },
  Stack: { Screen: () => null },
  useLocalSearchParams: jest.fn(),
}));

jest.mock("@/auth/auth-context", () => ({ useAuth: jest.fn() }));

const catalog = {
  muscles: [{ code: "chest", label: "Peitoral", group: "Peito" }],
  equipment: [{ code: "barbell", label: "Barra reta", group: "Barra" }],
};
const exercise = {
  id: 1, name: "Supino da biblioteca", equipment: "barbell",
  primary_muscles: ["chest"], secondary_muscles: [], image_url: null, is_custom: false,
};
const filters = "GET /exercises/filters";
const firstPage = "GET /exercises?page=1&limit=20";

function exercisePage(items: (typeof exercise)[], { page = 1, total = items.length } = {}) {
  return { body: { items, page, total, limit: 20 } };
}

beforeEach(() => {
  jest.clearAllMocks();
  jest.mocked(useLocalSearchParams).mockReturnValue({ id: "1" });
  jest.mocked(useAuth).mockReturnValue({
    token: null,
    user: null,
    isLoading: false,
    signIn: jest.fn(),
    signUp: jest.fn(),
    signOut: jest.fn(),
  });
});

test("lista exercícios públicos sem enviar autorização para a consulta pública e abre o detalhe", async () => {
  const fetch = mockApi({ [filters]: { body: catalog }, [firstPage]: exercisePage([exercise]) });
  await render(<ExerciseLibraryScreen />);

  await fireEvent.press(await screen.findByText(exercise.name));

  expect(fetch).toHaveBeenCalledWith(`${API_URL}/exercises?page=1&limit=20`, expect.objectContaining({
    headers: new Headers(),
  }));
  expect(router.push).toHaveBeenCalledWith({ pathname: "/exercises/[id]", params: { id: "1" } });
});

test("carrega a próxima página e mantém os exercícios da primeira", async () => {
  mockApi({
    [filters]: { body: catalog },
    [firstPage]: exercisePage([exercise], { total: 21 }),
    "GET /exercises?page=2&limit=20": exercisePage([{ ...exercise, id: 2, name: "Outro supino" }], {
      page: 2, total: 21,
    }),
  });
  await render(<ExerciseLibraryScreen />);
  await fireEvent.press(await screen.findByText("Carregar mais"));
  expect(await screen.findByText("Outro supino")).toBeOnTheScreen();
  expect(screen.getByText(exercise.name)).toBeOnTheScreen();
  expect(screen.queryByText("Carregar mais")).toBeNull();
});

test("agrupa a busca digitada e envia o código do filtro escolhido", async () => {
  const fetch = mockApi({
    [filters]: { body: catalog },
    [firstPage]: exercisePage([exercise]),
    "GET /exercises?page=1&limit=20&q=sup": exercisePage([exercise]),
    "GET /exercises?page=1&limit=20&q=sup&muscle=chest": exercisePage([]),
  });
  await render(<ExerciseLibraryScreen />);
  await screen.findByText(exercise.name);
  jest.useFakeTimers();
  try {
    const input = screen.getByLabelText("Buscar exercício");
    await fireEvent.changeText(input, "s");
    await fireEvent.changeText(input, "su");
    await fireEvent.changeText(input, "sup");
    expect(fetch).toHaveBeenCalledTimes(2);
    await act(async () => { jest.advanceTimersByTime(300); });
    await fireEvent.press(screen.getByText("Peito"));
    expect(await screen.findByText("Nenhum exercício encontrado.")).toBeOnTheScreen();
    expect(fetch).toHaveBeenCalledTimes(4);
  } finally {
    jest.useRealTimers();
  }
});

test("informa a falha de rede e mostra exemplos", async () => {
  mockApi({ [filters]: { status: 503 } });
  await render(<ExerciseLibraryScreen />);
  expect(await screen.findByText("Biblioteca indisponível. Exibindo exercícios de exemplo.")).toBeOnTheScreen();
  expect(screen.getByText("Supino reto com barra")).toBeOnTheScreen();
});

test("carrega o detalhe direto da API e traduz os músculos", async () => {
  mockApi({ [filters]: { body: catalog }, "GET /exercises/1": { body: exercise } });
  await render(<ExerciseDetailScreen />);
  expect(await screen.findByText("Peitoral")).toBeOnTheScreen();
  expect(screen.getByText("Barra reta")).toBeOnTheScreen();
  expect(screen.getByText("Imagem indisponível")).toBeOnTheScreen();
});

test("mostra quando a API não encontra o exercício", async () => {
  mockApi({ [filters]: { body: catalog }, "GET /exercises/1": { status: 404 } });
  await render(<ExerciseDetailScreen />);
  expect(await screen.findByText("Exercício não encontrado.")).toBeOnTheScreen();
});

async function editForm() {
  await render(<NewExerciseScreen />, { wrapper: ExercisesProvider });
  await fillForm();
}

async function fillForm() {
  await fireEvent.changeText(screen.getByPlaceholderText("Ex.: Supino inclinado no Smith"), "  Meu supino  ");
  await fireEvent.press(await screen.findByText("Peitoral"));
  await fireEvent.press(screen.getByText("Barra reta"));
}

test("salva um exercício com a sessão real e os códigos do catálogo", async () => {
  jest.mocked(useAuth).mockReturnValue({ ...useAuth(), token: "token-real" });
  const saved = { ...exercise, id: 2, name: "Meu supino", is_custom: true };
  let items = [exercise];
  const fetch = mockApi({
    [filters]: { body: catalog },
    [firstPage]: async () => Response.json(exercisePage(items).body),
    "POST /exercises": async () => {
      items = [exercise, saved];
      return Response.json(saved, { status: 201 });
    },
  });
  await render(
    <>
      <ExerciseLibraryScreen />
      <NewExerciseScreen />
    </>,
    { wrapper: ExercisesProvider },
  );
  await fillForm();
  await fireEvent.press(screen.getByRole("button", { name: "Salvar exercício" }));

  await waitFor(() => expect(router.back).toHaveBeenCalledTimes(1));
  expect(await screen.findByText("Meu supino")).toBeOnTheScreen();
  const post = fetch.mock.calls.find(([, options]) => options?.method === "POST");
  expect(post?.[0]).toBe(`${API_URL}/exercises`);
  expect(new Headers(post?.[1]?.headers).get("Authorization")).toBe("Bearer token-real");
  expect(JSON.parse(String(post?.[1]?.body))).toEqual({
    name: "Meu supino", equipment: "barbell", primary_muscles: ["chest"],
  });
});

test("preserva o formulário e deixa entrar novamente quando a API recusa a sessão", async () => {
  const signOut = jest.fn<Promise<void>, []>().mockResolvedValue(undefined);
  jest.mocked(useAuth).mockReturnValue({ ...useAuth(), token: "token-expirado", signOut });
  mockApi({ [filters]: { body: catalog }, "POST /exercises": { status: 401 } });
  await editForm();
  await fireEvent.press(screen.getByRole("button", { name: "Salvar exercício" }));
  expect(await screen.findByText("Sua sessão expirou. Entre novamente para salvar o exercício.")).toBeOnTheScreen();
  expect(screen.getByDisplayValue("  Meu supino  ")).toBeOnTheScreen();
  expect(router.back).not.toHaveBeenCalled();
  expect(screen.getByRole("button", { name: "Salvar exercício" })).toBeDisabled();
  expect(signOut).not.toHaveBeenCalled();

  await fireEvent.press(screen.getByRole("button", { name: "Entrar novamente" }));

  await waitFor(() => expect(signOut).toHaveBeenCalledTimes(1));
  expect(router.replace).toHaveBeenCalledWith("/login");
});

test("pede uma conta conectada ao tentar salvar sem sessão", async () => {
  const fetch = mockApi({ [filters]: { body: catalog } });
  await editForm();
  await fireEvent.press(screen.getByRole("button", { name: "Salvar exercício" }));
  expect(await screen.findByText("Entre com uma conta conectada à API para salvar o exercício.")).toBeOnTheScreen();
  expect(fetch).toHaveBeenCalledTimes(1);
});
