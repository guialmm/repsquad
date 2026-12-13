import { act, fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import { router, useLocalSearchParams } from "expo-router";

import { API_URL } from "@/api/client";
import RoutinesScreen from "@/app/(tabs)/routines";
import { useAuth } from "@/auth/auth-context";

import { mockApi, mockApiHanging } from "./helpers/mock-api";

jest.mock("@/auth/auth-context", () => ({ useAuth: jest.fn() }));
jest.mock("expo-router", () => ({ router: { setParams: jest.fn() }, useLocalSearchParams: jest.fn() }));

const folder = { id: 3, name: "Força", position: 0 };
const routine = { id: 4, name: "Treino A", folder_id: 3, position: 0 };
const exercise = {
  id: 10, name: "Supino reto", equipment: "barbell", image_url: null, is_custom: false,
  primary_muscles: ["chest"], secondary_muscles: [],
};
const folders = "GET /routine-folders";
const unfiled = "GET /routines";
const filed = "GET /routines?folder_id=3";

beforeEach(() => {
  jest.mocked(useLocalSearchParams).mockReturnValue({});
  jest.mocked(useAuth).mockReturnValue({
    token: "token-da-conta", user: null, isLoading: false,
    signIn: jest.fn(), signUp: jest.fn(), signOut: jest.fn(),
  });
});

function button(name: string) {
  return screen.getByRole("button", { name });
}

function posted(fetch: ReturnType<typeof mockApi>, path: string, method: string) {
  const matching = fetch.mock.calls.find(([url, init]) => url === `${API_URL}${path}` && init?.method === method);
  return JSON.parse(String(matching?.[1]?.body));
}

test("abre a importação pelo atalho e limpa o parâmetro ao fechar", async () => {
  mockApiHanging();
  jest.mocked(useLocalSearchParams).mockReturnValue({ action: "import" });
  await render(<RoutinesScreen />);
  expect(await screen.findByRole("header", { name: "Importar ficha" })).toBeOnTheScreen();
  await fireEvent.press(screen.getByRole("button", { name: "Cancelar" }));
  expect(router.setParams).toHaveBeenCalledWith({ action: undefined });
});

test("mostra o carregamento antes de as fichas chegarem", async () => {
  mockApiHanging();
  const { unmount } = await render(<RoutinesScreen />);
  expect(screen.getByText("Carregando fichas…")).toBeOnTheScreen();
  await unmount();
});

test("mostra a lista vazia e deixa criar a primeira ficha", async () => {
  const fetch = mockApi({
    [folders]: { body: [] }, [unfiled]: { body: [] },
    "POST /routine-folders": { status: 201, body: folder },
  });
  await render(<RoutinesScreen />);
  await screen.findByText("Você ainda não tem fichas nem rotinas. Crie uma ficha ou importe a do seu professor.");
  await fireEvent.press(button("Nova ficha"));
  await fireEvent.changeText(screen.getByLabelText("Nome da ficha"), " Força ");
  await fireEvent.press(button("Salvar ficha"));
  await waitFor(() => expect(screen.queryByLabelText("Nome da ficha")).toBeNull());
  expect(posted(fetch, "/routine-folders", "POST")).toEqual({ name: "Força" });
});

test("lista rotinas por ficha e envia a nova ordem dentro da ficha", async () => {
  const other = { ...routine, id: 5, name: "Treino B", position: 1 };
  const fetch = mockApi({
    [folders]: { body: [folder] }, [unfiled]: { body: [] }, [filed]: { body: [routine, other] },
    "PUT /routines/order": { body: [other, routine] },
  });
  await render(<RoutinesScreen />);
  await screen.findByText(folder.name);
  expect(button("Editar rotina Treino A")).toBeOnTheScreen();
  await fireEvent.press(button("Subir rotina Treino B"));
  await waitFor(() => expect(posted(fetch, "/routines/order", "PUT")).toEqual({ folder_id: 3, ids: [5, 4] }));
  await screen.findByText(folder.name);
});

test("monta uma rotina pela tabela e envia séries, descanso, ordem e superset", async () => {
  const remada = { ...exercise, id: 11, name: "Remada baixa" };
  const agachamento = { ...exercise, id: 12, name: "Agachamento livre" };
  const fetch = mockApi({
    [folders]: { body: [folder] }, [unfiled]: { body: [] }, [filed]: { body: [] },
    "GET /exercises/filters": { body: { muscles: [], equipment: [] } },
    "GET /exercises?page=1&limit=20": { body: { items: [exercise, remada, agachamento], page: 1, limit: 20, total: 3 } },
    "POST /routines": { status: 201, body: { ...routine, exercises: [] } },
  });
  await render(<RoutinesScreen />);
  await screen.findByText(folder.name);
  await fireEvent.press(button("Nova rotina: Força"));
  await fireEvent.changeText(screen.getByLabelText("Nome da rotina"), "Treino A");
  await fireEvent.press(button("Adicionar exercício"));
  await fireEvent.press(await screen.findByRole("button", { name: exercise.name }));
  expect(screen.getByText("Série")).toBeOnTheScreen();
  expect(screen.getByText("kg")).toBeOnTheScreen();
  expect(screen.getByText("Reps")).toBeOnTheScreen();
  expect(screen.queryByText("Anterior")).toBeNull();
  expect(screen.queryByRole("button", { name: /Marcar série/ })).toBeNull();
  const reps = screen.getByLabelText("Repetições da série 1 de Supino reto");
  const weight = screen.getByLabelText("Carga (kg) da série 1 de Supino reto");
  await fireEvent.changeText(reps, "8,5");
  await fireEvent.press(button("Salvar rotina"));
  expect(await screen.findByText(/Repetições da série 1 inválido/)).toBeOnTheScreen();
  await fireEvent.changeText(reps, "8");
  await fireEvent.changeText(weight, "-10");
  await fireEvent.press(button("Salvar rotina"));
  expect(await screen.findByText(/Carga da série 1 inválido/)).toBeOnTheScreen();
  expect(fetch.mock.calls.some(([, init]) => init?.method === "POST")).toBe(false);
  await fireEvent.changeText(weight, "30,5");
  await fireEvent.press(button("Adicionar série a Supino reto"));
  await fireEvent.press(button("Opções da série 2 de Supino reto"));
  await fireEvent.press(button("Remover série 2 de Supino reto"));
  expect(screen.queryByLabelText("Repetições da série 2 de Supino reto")).toBeNull();
  await fireEvent.press(button("Opções da série 1 de Supino reto"));
  await fireEvent.press(button("Aquecimento, série 1 de Supino reto"));
  await fireEvent.changeText(screen.getByLabelText("RPE da série 1 de Supino reto"), "7,5");
  await fireEvent.press(button("Opções de Supino reto"));
  await fireEvent.changeText(screen.getByLabelText("Descanso de Supino reto"), "90");

  await fireEvent.press(button("Adicionar exercício"));
  await fireEvent.press(await screen.findByRole("button", { name: remada.name }));
  await fireEvent.press(button("Opções de Remada baixa"));
  await fireEvent.press(button("Mover Remada baixa para cima"));
  await fireEvent.press(button("Trocar Remada baixa"));
  await fireEvent.press(await screen.findByRole("button", { name: agachamento.name }));
  await fireEvent.press(button("Agrupar Agachamento livre com o próximo"));

  await fireEvent.press(button("Adicionar exercício"));
  await fireEvent.press(await screen.findByRole("button", { name: remada.name }));
  await fireEvent.press(button("Opções de Remada baixa"));
  await fireEvent.press(button("Remover Remada baixa"));
  await fireEvent.press(button("Salvar rotina"));
  await waitFor(() => expect(screen.queryByLabelText("Nome da rotina")).toBeNull());
  expect(posted(fetch, "/routines", "POST")).toEqual({
    name: "Treino A", folder_id: 3,
    exercises: [
      {
        exercise_id: 12, superset_id: 1, rest_seconds: null,
        sets: [{ set_type: "normal", reps: null, weight_kg: null, rpe: null }],
      },
      {
        exercise_id: 10, superset_id: 1, rest_seconds: 90,
        sets: [{ set_type: "warmup", reps: 8, weight_kg: 30.5, rpe: 7.5 }],
      },
    ],
  });
});

test("carrega uma rotina existente e mantém as alterações quando salvar falha", async () => {
  const fetch = mockApi({
    [folders]: { body: [folder] }, [unfiled]: { body: [] }, [filed]: { body: [routine] },
    "GET /routines/4": { body: { ...routine, exercises: [{
      exercise_id: 10, sets: [{ weight_kg: "50.000", reps: 8 }, { weight_kg: "25.125", reps: 6 }],
    }] } },
    "GET /exercises/10": { body: exercise },
    "PUT /routines/4": { status: 503 },
  });
  await render(<RoutinesScreen />);
  await fireEvent.press(await screen.findByRole("button", { name: "Editar rotina Treino A" }));
  await screen.findByText(exercise.name);
  expect(screen.getByLabelText("Carga (kg) da série 1 de Supino reto").props.value).toBe("50");
  expect(screen.getByLabelText("Carga (kg) da série 2 de Supino reto").props.value).toBe("25,125");
  const field = screen.getByLabelText("Nome da rotina");
  expect(field.props.value).toBe(routine.name);
  await fireEvent.changeText(field, "Treino A revisado");
  await fireEvent.press(button("Salvar rotina"));
  expect(await screen.findByText("Não foi possível salvar a rotina. Tente novamente.")).toBeOnTheScreen();
  expect(screen.getByLabelText("Nome da rotina").props.value).toBe("Treino A revisado");
  expect(posted(fetch, "/routines/4", "PUT").name).toBe("Treino A revisado");
});

test("permite tentar novamente se a lista falhar", async () => {
  mockApi({ [folders]: { status: 503 }, [unfiled]: { body: [] } });
  await render(<RoutinesScreen />);
  expect(await screen.findByText("Não foi possível carregar as fichas.")).toBeOnTheScreen();
  mockApi({ [folders]: { body: [] }, [unfiled]: { body: [] } });
  await fireEvent.press(button("Tentar novamente"));
  expect(await screen.findByText("Você ainda não tem fichas nem rotinas. Crie uma ficha ou importe a do seu professor.")).toBeOnTheScreen();
});

test.each([404, 422])("recarrega as fichas quando a ordem antiga é rejeitada (%i)", async (status) => {
  const other = { ...routine, id: 5, name: "Treino B", position: 1 };
  const added = { ...routine, id: 6, name: "Treino C", position: 2 };
  const refreshed = status === 404 ? [added, routine] : [routine, other, added];
  let orderRequests = 0;
  const fetch = mockApi({
    [folders]: { body: [folder] },
    [unfiled]: { body: [] },
    [filed]: async () => Response.json(orderRequests === 0 ? [routine, other] : refreshed),
    "PUT /routines/order": async () => (
      orderRequests++ === 0 ? Response.json({}, { status }) : Response.json(refreshed)
    ),
  });

  await render(<RoutinesScreen />);
  await fireEvent.press(await screen.findByRole("button", { name: "Subir rotina Treino B" }));
  expect(await screen.findByText("A lista de rotinas mudou. Confira a ordem atualizada.")).toBeOnTheScreen();
  await screen.findByRole("button", { name: "Editar rotina Treino C" });
  expect(orderRequests).toBe(1);

  const move = status === 404 ? "Subir rotina Treino A" : "Subir rotina Treino C";
  await fireEvent.press(button(move));
  await waitFor(() => expect(orderRequests).toBe(2));

  const orders = fetch.mock.calls
    .filter(([url, init]) => url === `${API_URL}/routines/order` && init?.method === "PUT")
    .map(([, init]) => JSON.parse(String(init?.body)));
  expect(orders).toEqual([
    { folder_id: 3, ids: [5, 4] },
    { folder_id: 3, ids: status === 404 ? [4, 6] : [4, 6, 5] },
  ]);
});

test("importa uma ficha pelo texto e recarrega a lista", async () => {
  const imported = {
    folder: folder,
    routines: [{
      id: 4, name: "Treino A",
      exercises: [{ exercise_id: 10, name: "Supino reto", text: "Supino reto 4x10", sets: [] }],
    }],
    unrecognized: [],
  };
  mockApi({
    [folders]: { body: [] }, [unfiled]: { body: [] },
    "POST /routines/import/preview": { body: { ...imported, folder: null } },
    "POST /routines/import": { status: 201, body: imported },
  });
  await render(<RoutinesScreen />);
  await screen.findByText("Você ainda não tem fichas nem rotinas. Crie uma ficha ou importe a do seu professor.");

  await fireEvent.press(button("Importar ficha"));
  await fireEvent.changeText(screen.getByLabelText("Texto da ficha"), "Treino A\nSupino reto 4x10");
  await fireEvent.press(button("Revisar ficha"));
  await fireEvent.press(await screen.findByRole("button", { name: "Salvar ficha" }));

  await waitFor(() => expect(screen.queryByText("Revisar ficha")).toBeNull());
  await screen.findByText("Você ainda não tem fichas nem rotinas. Crie uma ficha ou importe a do seu professor.");
});

test("o Voltar do Android não fecha a importação enquanto ela grava", async () => {
  let finishSave: (response: Response) => void = () => {};
  const imported = {
    folder, unrecognized: [],
    routines: [{ id: 4, name: "Treino A", exercises: [{ exercise_id: 10, name: "Supino reto", text: "Supino reto 4x10", sets: [] }] }],
  };
  mockApi({
    [folders]: { body: [] }, [unfiled]: { body: [] },
    "POST /routines/import/preview": { body: { ...imported, folder: null } },
    "POST /routines/import": () => new Promise<Response>((resolve) => { finishSave = resolve; }),
  });
  await render(<RoutinesScreen />);
  await screen.findByText("Você ainda não tem fichas nem rotinas. Crie uma ficha ou importe a do seu professor.");
  await fireEvent.press(button("Importar ficha"));
  await fireEvent.changeText(screen.getByLabelText("Texto da ficha"), "Treino A\nSupino reto 4x10");
  await fireEvent.press(button("Revisar ficha"));
  await fireEvent.press(await screen.findByRole("button", { name: "Salvar ficha" }));

  // Voltar do Android: o Modal chama onRequestClose.
  const [modal] = screen.container.queryAll((node) => typeof node.props.onRequestClose === "function");
  await act(() => modal.props.onRequestClose());
  expect(screen.getByRole("button", { name: "Salvar ficha" })).toBeOnTheScreen();

  await act(async () => finishSave(new Response(JSON.stringify(imported), { status: 201 })));
  await waitFor(() => expect(screen.queryByRole("button", { name: "Salvar ficha" })).toBeNull());
});

test("o Voltar do Android logo que o envio começa também não fecha a importação", async () => {
  let finishSave: (response: Response) => void = () => {};
  const imported = {
    folder, unrecognized: [],
    routines: [{ id: 4, name: "Treino A", exercises: [{ exercise_id: 10, name: "Supino reto", text: "Supino reto 4x10", sets: [] }] }],
  };
  const pressBack = () => {
    const [modal] = screen.container.queryAll((node) => typeof node.props.onRequestClose === "function");
    modal.props.onRequestClose();
  };
  mockApi({
    [folders]: { body: [] }, [unfiled]: { body: [] },
    "POST /routines/import/preview": { body: { ...imported, folder: null } },
    // O Voltar chega no mesmo instante do POST, antes de a tela atualizar.
    "POST /routines/import": () => {
      pressBack();
      return new Promise<Response>((resolve) => { finishSave = resolve; });
    },
  });
  await render(<RoutinesScreen />);
  await screen.findByText("Você ainda não tem fichas nem rotinas. Crie uma ficha ou importe a do seu professor.");
  await fireEvent.press(button("Importar ficha"));
  await fireEvent.changeText(screen.getByLabelText("Texto da ficha"), "Treino A\nSupino reto 4x10");
  await fireEvent.press(button("Revisar ficha"));
  await fireEvent.press(await screen.findByRole("button", { name: "Salvar ficha" }));

  expect(screen.getByRole("button", { name: "Salvar ficha" })).toBeOnTheScreen();
  await act(async () => finishSave(new Response(JSON.stringify(imported), { status: 201 })));
  await waitFor(() => expect(screen.queryByRole("button", { name: "Salvar ficha" })).toBeNull());
});
