import { act, fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import { randomUUID } from "expo-crypto";
import { impactAsync, ImpactFeedbackStyle } from "expo-haptics";
import { StyleSheet } from "react-native";
import { useReducedMotion, withSequence } from "react-native-reanimated";

import WorkoutScreen from "@/app/(tabs)";
import { useAuth } from "@/auth/auth-context";
import { PreferencesProvider } from "@/preferences/preferences-context";
import { FontsReadyContext } from "@/theme";
import { WAKING_MESSAGE } from "@/api/waking";
import { ROUTINE_NAMES_TIMEOUT_MS } from "@/workouts/offline-cache";
import { useOutbox } from "@/workouts/outbox-context";
import { hideLiveRest, onRestAction, showLiveRest, type RestAction } from "@/workouts/live-rest";
import { syncRestNotification } from "@/workouts/rest-notification";
import { routineSignature } from "@/workouts/routine-signature";
import { buildWorkoutDraft, summarizeWorkout } from "@/workouts/workout-draft";

import { hangingRoute, mockApi, mockApiHanging, mockApiOffline } from "./helpers/mock-api";

const mockAdd = jest.fn(async () => {});
jest.mock("@/workouts/outbox-context", () => ({
  ...jest.requireActual("@/workouts/outbox-context"),
  useOutbox: jest.fn(),
}));
jest.mock("@/workouts/live-rest", () => ({
  showLiveRest: jest.fn(async () => {}), hideLiveRest: jest.fn(async () => {}), onRestAction: jest.fn(() => () => {}),
}));
jest.mock("@/workouts/rest-notification", () => ({ syncRestNotification: jest.fn() }));
jest.mock("expo-router", () => ({ useIsFocused: () => true }));
jest.mock("expo-crypto", () => ({ randomUUID: jest.fn() }));
jest.mock("expo-haptics", () => ({ impactAsync: jest.fn(async () => {}), ImpactFeedbackStyle: { Light: "light" } }));
jest.mock("@/auth/auth-context", () => ({ useAuth: jest.fn() }));
jest.mock("expo-sqlite/kv-store", () => ({
  SQLiteStorage: class {
    getItemAsync = mockRead;
    setItemAsync = mockWrite;
    removeItemAsync = async (key: string) => mockStorage.delete(key);
  },
}));

const clientId = "07795e86-f3f0-4006-82ce-deb5204d3e0c";
const draftKey = "workout-draft:4";
const mockStorage = new Map<string, string>();
const mockRead = jest.fn(async (key: string) => mockStorage.get(key) ?? null);
const mockWrite = jest.fn(async (key: string, value: string) => { mockStorage.set(key, value); });

const folder = { id: 3, name: "Força", position: 0 };
const routine = { id: 7, name: "Treino A", folder_id: 3, position: 0 };
const target = { set_type: "normal", weight_kg: "27.50", reps: 8, rpe: "7.5" };

function mockRoutineApi(
  restSeconds: number | null = 90,
  supersetId: number | null = 1,
  { previous = [], send, secondExercise = 12, preferences, update, plannedExercises, muscle }: {
    previous?: unknown[];
    send?: () => Promise<Response>;
    secondExercise?: number | null;
    preferences?: unknown;
    update?: () => Promise<Response>;
    plannedExercises?: unknown[];
    muscle?: { code: string; label: string };
  } = {},
) {
  return mockApi({
    ...(preferences ? { "GET /me/preferences": { body: preferences } } : {}),
    ...(send ? { "POST /workouts": send } : {}),
    ...(update ? { "PUT /routines/7": update } : {}),
    "GET /exercises/filters": {
      body: { muscles: muscle ? [{ ...muscle, group: "Peito" }] : [], equipment: [] },
    },
    "GET /exercises?page=1&limit=100": {
      body: {
        items: [{
          id: 10, name: "Supino reto", equipment: "barbell", is_custom: false,
          primary_muscles: muscle ? [muscle.code] : [], secondary_muscles: [],
        }],
        page: 1, limit: 100, total: 1,
      },
    },
    "GET /routine-folders": { body: [folder] },
    "GET /routines": { body: [] },
    "GET /routines?folder_id=3": { body: [routine] },
    "GET /workouts/previous-sets/10?load_mode=total": { body: previous },
    "GET /workouts/previous-sets/12?load_mode=total": { body: [] },
    // O exercício 12 não está na biblioteca e a API também não o encontra.
    "GET /exercises/12": { status: 404, body: { detail: "Exercício não encontrado." } },
    "GET /routines/7": {
      body: {
        ...routine,
        exercises: plannedExercises ?? [
          { exercise_id: 10, superset_id: supersetId, rest_seconds: restSeconds, sets: [target] },
          ...(secondExercise === null ? [] : [{ exercise_id: secondExercise, superset_id: supersetId, rest_seconds: null, sets: secondExercise === 10 ? [target] : [] }]),
        ],
      },
    },
  });
}

beforeEach(() => {
  mockAdd.mockClear();
  jest.mocked(impactAsync).mockClear();
  jest.mocked(withSequence).mockClear();
  jest.mocked(useReducedMotion).mockReturnValue(false);
  jest.mocked(useOutbox).mockReturnValue({
    add: mockAdd, pending: async () => [], flush: async () => [],
    revision: 0, retryWithoutRoutine: jest.fn(),
  });
  mockStorage.clear();
  mockRead.mockClear();
  mockWrite.mockClear();
  jest.mocked(randomUUID).mockClear().mockReturnValue(clientId);
  jest.mocked(useAuth).mockReturnValue({
    token: "token-da-conta",
    user: { id: 4, name: "Luiz", email: "luiz@example.com" },
    isLoading: false,
    signIn: jest.fn(),
    signUp: jest.fn(),
    signOut: jest.fn(),
  });
});

test("começa um treino vazio sem rede e recupera o mesmo rascunho ao reabrir", async () => {
  const fetch = mockApiOffline();
  const { unmount } = await render(<WorkoutScreen />);
  const start = await screen.findByRole("button", { name: "Começar treino vazio" });
  await fireEvent.press(start);
  expect(await screen.findByText("Treino em andamento")).toBeOnTheScreen();
  expect(JSON.parse(mockStorage.get(draftKey)!).draft).toEqual({
    client_id: clientId,
    name: "Treino livre",
    routine_id: null,
    start_time: expect.stringMatching(/^\d{4}-\d{2}-\d{2}T.*Z$/),
    exercises: [],
  });

  await unmount();
  fetch.mockClear();
  await render(<WorkoutScreen />);
  expect(await screen.findByText("Treino livre")).toBeOnTheScreen();
  expect(screen.queryByRole("button", { name: "Começar treino vazio" })).toBeNull();
  expect(randomUUID).toHaveBeenCalledTimes(1);
  expect(fetch).not.toHaveBeenCalled();
});

test("o cartão da rotina mostra o resumo e não a lista de exercícios", async () => {
  mockRoutineApi(90, 1, { muscle: { code: "chest", label: "Peitoral" } });
  await render(<WorkoutScreen />);
  expect(await screen.findByText("2 exercícios · Peitoral")).toBeOnTheScreen();
  expect(screen.queryByText("Supino reto")).toBeNull();
});

test("começa de uma rotina em cache e mantém as séries como metas na ordem original", async () => {
  mockRoutineApi();
  const { unmount } = await render(<WorkoutScreen />);
  await screen.findByRole("button", { name: "Começar Treino A" });
  await unmount();

  mockApiOffline();
  await render(<WorkoutScreen />);
  const start = await screen.findByRole("button", { name: "Começar Treino A" });
  expect(screen.getByText("Mostrando as rotinas salvas no celular.")).toBeOnTheScreen();
  await fireEvent.press(start);
  expect(await screen.findByText("Supino reto")).toBeOnTheScreen();
  expect(screen.getByText("Exercício #12")).toBeOnTheScreen();
  expect(JSON.parse(mockStorage.get(draftKey)!).draft).toMatchObject({
    client_id: clientId,
    routine_id: 7,
    name: "Treino A",
    exercises: [
      { exercise_id: 10, load_mode: "total", rest_seconds: 90, superset_id: 1, sets: [{ ...target, completed: false }] },
      { exercise_id: 12, load_mode: "total", rest_seconds: null, superset_id: 1, sets: [] },
    ],
  });

  await fireEvent.press(screen.getByRole("button", { name: "Descartar treino" }));
  await fireEvent.press(screen.getByRole("button", { name: "Manter treino" }));
  expect(mockStorage.has(draftKey)).toBe(true);
  await fireEvent.press(screen.getByRole("button", { name: "Descartar treino" }));
  await fireEvent.press(screen.getByRole("button", { name: "Confirmar descarte" }));
  expect(await screen.findByRole("button", { name: "Começar treino vazio" })).toBeOnTheScreen();
  expect(mockStorage.has(draftKey)).toBe(false);
});

test("recupera após reabrir um treino rejeitado por rotina excluída", async () => {
  const actual = jest.requireActual<typeof import("@/workouts/outbox-context")>(
    "@/workouts/outbox-context",
  );
  jest.mocked(useOutbox).mockImplementation(actual.useOutbox);
  const send = jest.fn()
    .mockResolvedValueOnce(new Response(JSON.stringify({ detail: "Rotina não encontrada." }), { status: 404 }))
    .mockResolvedValueOnce(new Response("{}", { status: 201 }));
  const fetch = mockRoutineApi(90, null, { send });
  const triggers = { onForeground: () => () => {}, onReconnect: () => () => {} };
  const app = <actual.OutboxProvider triggers={triggers}><WorkoutScreen /></actual.OutboxProvider>;
  const { unmount } = await render(app);
  await fireEvent.press(await screen.findByRole("button", { name: "Começar Treino A" }));
  await fireEvent.press(await screen.findByRole("button", { name: "Marcar série 1 de Supino reto" }));
  await fireEvent.press(screen.getByRole("button", { name: "Finalizar treino" }));

  await screen.findByRole("button", { name: "Reenviar sem rotina" });
  expect(screen.getByText("Rotina não encontrada.")).toBeOnTheScreen();
  expect(screen.queryByText("Treino salvo na fila de envio.")).toBeNull();
  expect(mockStorage.has(draftKey)).toBe(false);
  await unmount();

  await render(app);
  expect(send).toHaveBeenCalledTimes(1);
  await fireEvent.press(await screen.findByRole("button", { name: "Reenviar sem rotina" }));
  await waitFor(() => expect(JSON.parse(mockStorage.get("workout-outbox")!)).toEqual([]));
  const [original, recovered] = fetch.mock.calls.flatMap(([, init]) =>
    init?.method === "POST" ? [JSON.parse(String(init.body))] : [],
  );
  expect(original).toMatchObject({
    client_id: clientId, routine_id: 7,
    exercises: [{ exercise_id: 10, sets: [{ weight_kg: 27.5, reps: 8 }] }],
  });
  expect(recovered).toEqual({ ...original, routine_id: null });
});

test("resume as séries feitas e mostra os recordes só após a API confirmar", async () => {
  const actual = jest.requireActual<typeof import("@/workouts/outbox-context")>("@/workouts/outbox-context");
  jest.mocked(useOutbox).mockImplementation(actual.useOutbox);
  let confirm!: (response: Response) => void;
  mockRoutineApi(90, null, { send: () => new Promise((resolve) => { confirm = resolve; }) });
  const triggers = { onForeground: () => () => {}, onReconnect: () => () => {} };
  await render(<actual.OutboxProvider triggers={triggers}><WorkoutScreen /></actual.OutboxProvider>);
  await fireEvent.press(await screen.findByRole("button", { name: "Começar Treino A" }));
  await fireEvent.press(await screen.findByRole("button", { name: "Marcar série 1 de Supino reto" }));
  await fireEvent.press(screen.getByRole("button", { name: "Finalizar treino" }));
  expect(await screen.findByText("Resumo do treino")).toBeOnTheScreen();
  expect(screen.getByText("220 kg")).toBeOnTheScreen();
  expect(screen.getByText("Treino salvo na fila de envio.")).toBeOnTheScreen();
  expect(screen.queryByText("Recordes batidos")).toBeNull();

  await act(async () => confirm(new Response(JSON.stringify({
    records: [{ exercise_id: 10, kind: "max_weight", reps: null, value_kg: "27.500" }],
  }), { status: 201 })));
  expect(await screen.findByText("Supino reto · Maior carga · 27,5 kg")).toBeOnTheScreen();
  expect(screen.getByText("Recordes batidos")).toBeOnTheScreen();
  expect(screen.queryByText("Treino salvo na fila de envio.")).toBeNull();
});

test.each([false, true])("confirma a série salva com Reduzir Movimento = %s", async (reduced) => {
  jest.mocked(useReducedMotion).mockReturnValue(reduced);
  mockRoutineApi(0, null, { secondExercise: null });
  await render(<WorkoutScreen />);
  await fireEvent.press(await screen.findByRole("button", { name: "Começar Treino A" }));
  await fireEvent.press(await screen.findByRole("button", { name: "Marcar série 1 de Supino reto" }));

  const unmark = await screen.findByRole("button", { name: "Desmarcar série 1 de Supino reto" });
  expect(impactAsync).toHaveBeenCalledTimes(1);
  expect(impactAsync).toHaveBeenCalledWith(ImpactFeedbackStyle.Light);
  expect(withSequence).toHaveBeenCalledTimes(reduced ? 0 : 1);
  expect(screen.queryByText("Descanso")).toBeNull();

  await fireEvent.press(unmark);
  await screen.findByRole("button", { name: "Marcar série 1 de Supino reto" });
  expect(impactAsync).toHaveBeenCalledTimes(1);
  expect(withSequence).toHaveBeenCalledTimes(reduced ? 0 : 1);
});

test("calcula duração, séries feitas e volume com carga por lado", () => {
  const start = new Date("2026-12-03T12:00:00Z");
  const draft = buildWorkoutDraft(null, [], clientId, start);
  draft.exercises = [{
    exercise_id: 10, name: "Supino reto", load_mode: "per_side",
    sets: [
      { set_type: "normal", completed: true, weight_kg: "25.500", reps: 10 },
      { set_type: "normal", completed: false, weight_kg: "80", reps: 20 },
      { set_type: "normal", completed: true, reps: 8 },
    ],
  }];
  expect(summarizeWorkout(draft, start.getTime() + 95_000)).toEqual({ sets: 2, volume: 510, elapsed: 95 });
});

test("compara grupos, ordem e metas da rotina sem depender da formatação de números", () => {
  const planned = [
    { exercise_id: 10, superset_id: 4, rest_seconds: 60, sets: [{ ...target, set_type: "normal" as const }] },
    { exercise_id: 12, superset_id: 4, sets: [] },
  ];
  const same = planned.map((exercise) => ({
    ...exercise, superset_id: 9, sets: exercise.sets.map((set) => ({ ...set, weight_kg: "27.500" })),
  }));
  expect(routineSignature(same)).toBe(routineSignature(planned));
  expect(routineSignature([...same].reverse())).not.toBe(routineSignature(planned));
  expect(routineSignature([{ ...same[0], rest_seconds: 30 }, same[1]])).not.toBe(routineSignature(planned));
});

test.each([false, true])("só oferece atualizar a rotina se as séries mudaram (%s)", async (changed) => {
  const update = jest.fn(async () => new Response(JSON.stringify(routine)));
  const fetch = mockRoutineApi(90, null, { secondExercise: null, update });
  await render(<WorkoutScreen />);
  await fireEvent.press(await screen.findByRole("button", { name: "Começar Treino A" }));
  if (changed) await fireEvent.changeText(screen.getByLabelText("Carga (kg) da série 1 de Supino reto"), "30");
  await fireEvent.press(screen.getByRole("button", { name: "Marcar série 1 de Supino reto" }));
  await fireEvent.press(screen.getByRole("button", { name: "Finalizar treino" }));
  await screen.findByText("Resumo do treino");
  const question = "Atualizar a rotina com o que você fez hoje?";
  if (!changed) {
    expect(screen.queryByText(question)).toBeNull();
    expect(update).not.toHaveBeenCalled();
    return;
  }
  expect(screen.getByText(question)).toBeOnTheScreen();
  expect(update).not.toHaveBeenCalled();
  await fireEvent.press(screen.getByRole("button", { name: "Atualizar rotina" }));
  expect(await screen.findByText("Rotina atualizada.")).toBeOnTheScreen();
  const [, init] = fetch.mock.calls.find(([, request]) => request?.method === "PUT")!;
  expect(JSON.parse(String(init?.body))).toEqual({
    name: routine.name, folder_id: routine.folder_id, exercises: [{
      exercise_id: 10, rest_seconds: 90, superset_id: null,
      sets: [{ set_type: "normal", weight_kg: 30, reps: 8, rpe: 7.5 }],
    }],
  });
});

test("mantém séries e exercícios pulados na ficha, mas não os envia ao histórico", async () => {
  const exercises = [
    { exercise_id: 10, sets: [target, { ...target, reps: 6 }] },
    { exercise_id: 12, sets: [{ ...target, reps: 12 }] },
  ];
  const fetch = mockRoutineApi(90, null, {
    plannedExercises: exercises,
    update: async () => new Response(JSON.stringify(routine)),
  });
  await render(<WorkoutScreen />);
  await fireEvent.press(await screen.findByRole("button", { name: "Começar Treino A" }));
  await fireEvent.press(screen.getByRole("button", { name: "Marcar série 1 de Supino reto" }));
  await fireEvent.press(screen.getByRole("button", { name: "Finalizar treino" }));
  await screen.findByText("Resumo do treino");
  expect(screen.queryByText("Atualizar a rotina com o que você fez hoje?")).toBeNull();
  expect(mockAdd).toHaveBeenCalledWith(expect.objectContaining({
    exercises: [expect.objectContaining({ exercise_id: 10, sets: [expect.objectContaining({ reps: 8 })] })],
  }), 4);

  await fireEvent.press(screen.getByRole("button", { name: "Voltar para treinos" }));
  await fireEvent.press(await screen.findByRole("button", { name: "Começar Treino A" }));
  await fireEvent.changeText(screen.getByLabelText("Carga (kg) da série 1 de Supino reto"), "35");
  await fireEvent.press(screen.getByRole("button", { name: "Marcar série 1 de Supino reto" }));
  await fireEvent.press(screen.getByRole("button", { name: "Finalizar treino" }));
  await fireEvent.press(await screen.findByRole("button", { name: "Atualizar rotina" }));
  expect(await screen.findByText("Rotina atualizada.")).toBeOnTheScreen();
  const [, init] = fetch.mock.calls.find(([, request]) => request?.method === "PUT")!;
  expect(JSON.parse(String(init?.body)).exercises).toEqual([
    { ...exercises[0], sets: [{ set_type: "normal", weight_kg: 35, reps: 8, rpe: 7.5 }, exercises[0].sets[1]] },
    exercises[1],
  ]);
});

test("preserva uma rotina que foi editada em outro lugar durante o treino", async () => {
  mockRoutineApi(90, null, { secondExercise: null });
  await render(<WorkoutScreen />);
  await fireEvent.press(await screen.findByRole("button", { name: "Começar Treino A" }));
  await fireEvent.changeText(screen.getByLabelText("Carga (kg) da série 1 de Supino reto"), "30");
  await fireEvent.press(screen.getByRole("button", { name: "Marcar série 1 de Supino reto" }));
  await fireEvent.press(screen.getByRole("button", { name: "Finalizar treino" }));
  await screen.findByText("Resumo do treino");

  const fetch = mockApi({
    "GET /routines/7": { body: {
      ...routine, exercises: [{ exercise_id: 10, rest_seconds: 90, sets: [{ ...target, reps: 12 }] }],
    } },
  });
  await fireEvent.press(screen.getByRole("button", { name: "Atualizar rotina" }));
  expect(await screen.findByText(/A rotina foi alterada desde o início/)).toBeOnTheScreen();
  expect(fetch.mock.calls.some(([, init]) => init?.method === "PUT")).toBe(false);

  await fireEvent.press(screen.getByRole("button", { name: "Manter rotina" }));
  expect(screen.queryByText("Atualizar a rotina com o que você fez hoje?")).toBeNull();
});

test("permite tentar de novo se o SQLite falhar ao ler ou salvar o rascunho", async () => {
  mockApiOffline();
  mockRead.mockRejectedValueOnce(new Error("falha de leitura"));
  await render(<WorkoutScreen />);
  expect(await screen.findByText("Não foi possível ler o treino salvo.")).toBeOnTheScreen();
  await fireEvent.press(screen.getByRole("button", { name: "Tentar novamente" }));

  mockWrite.mockRejectedValueOnce(new Error("falha de escrita"));
  const start = await screen.findByRole("button", { name: "Começar treino vazio" });
  await fireEvent.press(start);
  expect(await screen.findByText("Não foi possível salvar o treino. Tente novamente.")).toBeOnTheScreen();
  expect(mockStorage.has(draftKey)).toBe(false);
  await fireEvent.press(start);
  expect(await screen.findByText("Treino em andamento")).toBeOnTheScreen();
  expect(mockStorage.has(draftKey)).toBe(true);
});


test("conserva o instante do início quando o horário vem com um fuso", () => {
  const input = new Date("2026-12-03T07:00:00-03:00");
  expect(buildWorkoutDraft(null, [], clientId, input).start_time).toBe("2026-12-03T10:00:00.000Z");
});

test("edita e marca uma série da rotina e recupera os dados ao reabrir", async () => {
  mockRoutineApi();
  const { unmount } = await render(<WorkoutScreen />);
  await fireEvent.press(await screen.findByRole("button", { name: "Começar Treino A" }));
  const mark = await screen.findByRole("button", { name: "Marcar série 1 de Supino reto" });
  const weight = screen.getByLabelText("Carga (kg) da série 1 de Supino reto");
  expect(weight.props.value).toBe("27,5");

  await fireEvent.changeText(weight, "32,5");
  await fireEvent.changeText(screen.getByLabelText("Repetições da série 1 de Supino reto"), "10");
  await fireEvent.press(screen.getByRole("button", { name: "Opções da série 1 de Supino reto" }));
  const rpe = screen.getByLabelText("RPE da série 1 de Supino reto");
  await fireEvent.changeText(rpe, "11");
  await fireEvent.press(mark);
  expect(screen.getByText("RPE da série 1 inválido. Informe um valor entre 1 e 10.")).toBeOnTheScreen();

  await fireEvent.changeText(rpe, "8,5");
  await fireEvent.press(screen.getByRole("button", { name: "Drop, série 1 de Supino reto" }));
  await fireEvent.press(screen.getByRole("button", { name: "Salvar série 1 de Supino reto" }));
  expect(JSON.parse(mockStorage.get(draftKey)!).draft.exercises[0].sets[0]).toEqual({
    set_type: "drop", weight_kg: 32.5, reps: 10, rpe: 8.5, completed: false,
  });
  await fireEvent.press(mark);
  await screen.findByRole("button", { name: "Desmarcar série 1 de Supino reto" });
  await fireEvent.press(screen.getByRole("button", { name: "Adicionar série a Supino reto" }));
  expect(JSON.parse(mockStorage.get(draftKey)!).draft.exercises[0].sets).toMatchObject([
    { set_type: "drop", completed: true }, { set_type: "normal", completed: false },
  ]);

  await unmount();
  await render(<WorkoutScreen />);
  const unmark = await screen.findByRole("button", { name: "Desmarcar série 1 de Supino reto" });
  expect(screen.getByLabelText("Carga (kg) da série 1 de Supino reto").props.value).toBe("32,5");
  await fireEvent.press(unmark);
  expect(JSON.parse(mockStorage.get(draftKey)!).draft.exercises[0].sets[0].completed).toBe(false);
});

test.each([
  ["fonte do sistema", false],
  ["Inter", true],
])("carga, reps e RPE não cortam o número no Android (%s)", async (_font, fontsReady) => {
  // Altura fixa de 36: o Android somava espaço interno em cima e embaixo e cortava o "10" (#198).
  mockRoutineApi();
  await render(
    <FontsReadyContext.Provider value={fontsReady}>
      <WorkoutScreen />
    </FontsReadyContext.Provider>,
  );
  await fireEvent.press(await screen.findByRole("button", { name: "Começar Treino A" }));
  await screen.findByRole("button", { name: "Marcar série 1 de Supino reto" });
  await fireEvent.press(screen.getByRole("button", { name: "Opções da série 1 de Supino reto" }));

  for (const label of ["Carga (kg)", "Repetições", "RPE"]) {
    const style = StyleSheet.flatten(screen.getByLabelText(`${label} da série 1 de Supino reto`).props.style);
    expect(style).toMatchObject({ paddingVertical: 0, includeFontPadding: false, textAlignVertical: "center" });
  }
});

test("adiciona o primeiro exercício e uma série a um treino livre", async () => {
  mockApiOffline();
  await render(<WorkoutScreen />);
  await fireEvent.press(await screen.findByRole("button", { name: "Começar treino vazio" }));
  const exercise = {
    id: 10, name: "Supino reto", equipment: "barbell",
    is_custom: false, primary_muscles: [], secondary_muscles: [],
  };
  mockApi({
    "GET /exercises/filters": { body: { muscles: [], equipment: [] } },
    "GET /exercises?page=1&limit=20": { body: { items: [exercise], page: 1, limit: 20, total: 1 } },
    "GET /workouts/previous-sets/10?load_mode=total": { body: [] },
    "GET /workouts/previous-sets/12?load_mode=total": { body: [] },
    // O exercício 12 não está na biblioteca e a API também não o encontra.
    "GET /exercises/12": { status: 404, body: { detail: "Exercício não encontrado." } },
    "GET /workouts/previous-sets/14?load_mode=total": { body: [] },
  });
  await fireEvent.press(await screen.findByRole("button", { name: "Adicionar exercício" }));
  await fireEvent.press(await screen.findByRole("button", { name: "Supino reto" }));
  expect(await screen.findByRole("button", { name: "Marcar série 1 de Supino reto" })).toBeOnTheScreen();
  expect(JSON.parse(mockStorage.get(draftKey)!).draft.exercises).toEqual([
    { local_key: 0, exercise_id: 10, name: "Supino reto", load_mode: "total", sets: [{ set_type: "normal", completed: false }] },
  ]);
});

test("inicia o descanso da série salva, ajusta o prazo e cancela ao pular", async () => {
  const now = Date.parse("2026-12-03T12:00:00Z");
  jest.spyOn(Date, "now").mockReturnValue(now);
  mockRoutineApi(60);
  await render(<WorkoutScreen />);
  await fireEvent.press(await screen.findByRole("button", { name: "Começar Treino A" }));
  await fireEvent.press(await screen.findByRole("button", { name: "Opções da série 1 de Supino reto" }));
  await fireEvent.press(screen.getByRole("button", { name: "Salvar série 1 de Supino reto" }));
  expect(screen.queryByText("Descanso")).toBeNull();

  await fireEvent.press(screen.getByRole("button", { name: "Marcar série 1 de Supino reto" }));
  expect(await screen.findByText("1:00")).toBeOnTheScreen();
  expect(syncRestNotification).toHaveBeenLastCalledWith(now + 60_000);
  await fireEvent.press(screen.getByRole("button", { name: "Aumentar descanso em 15 segundos" }));
  expect(screen.getByText("1:15")).toBeOnTheScreen();
  expect(syncRestNotification).toHaveBeenLastCalledWith(now + 75_000);
  await fireEvent.press(screen.getByRole("button", { name: "Diminuir descanso em 15 segundos" }));
  expect(screen.getByText("1:00")).toBeOnTheScreen();

  await fireEvent.press(screen.getByRole("button", { name: "Pular descanso" }));
  expect(screen.queryByText("Descanso")).toBeNull();
  expect(syncRestNotification).toHaveBeenLastCalledWith(null);
  expect(screen.getByRole("button", { name: "Desmarcar série 1 de Supino reto" })).toBeOnTheScreen();
});

test("agrupa, reordena e desfaz o superset sem trocar as séries de exercício", async () => {
  mockRoutineApi(undefined, null);
  await render(<WorkoutScreen />);
  await fireEvent.press(await screen.findByRole("button", { name: "Começar Treino A" }));
  const name = "Carga (kg) da série 1 de Supino reto";
  await fireEvent.changeText(await screen.findByLabelText(name), "33");
  await fireEvent.press(screen.getByRole("button", { name: "Opções de Supino reto" }));
  await fireEvent.press(screen.getByRole("button", { name: "Agrupar Supino reto com o próximo" }));
  expect(screen.getAllByText("Superset 1")).toHaveLength(2);

  await fireEvent.press(screen.getByRole("button", { name: "Mover Supino reto para baixo" }));
  expect(screen.getByLabelText(name).props.value).toBe("33");
  const reordered = JSON.parse(mockStorage.get(draftKey)!).draft;
  expect(reordered.exercises.map((entry: { exercise_id: number }) => entry.exercise_id)).toEqual([12, 10]);
  expect(reordered.exercises[1].sets[0]).toMatchObject(target);

  await fireEvent.press(screen.getByRole("button", { name: "Opções de Exercício #12" }));
  await fireEvent.press(screen.getByRole("button", { name: "Desfazer superset" }));
  expect(screen.queryByText("Superset 1")).toBeNull();
  expect(JSON.parse(mockStorage.get(draftKey)!).draft.exercises).toMatchObject([
    { exercise_id: 12, superset_id: null }, { exercise_id: 10, superset_id: null },
  ]);
});

test("troca o exercício e mantém as séries concluídas no original", async () => {
  mockRoutineApi(undefined, null);
  await render(<WorkoutScreen />);
  await fireEvent.press(await screen.findByRole("button", { name: "Começar Treino A" }));
  await fireEvent.press(await screen.findByRole("button", { name: "Marcar série 1 de Supino reto" }));
  await fireEvent.press(screen.getByRole("button", { name: "Adicionar série a Supino reto" }));
  const exercise = {
    id: 14, name: "Crucifixo", equipment: "dumbbell",
    is_custom: false, primary_muscles: [], secondary_muscles: [],
  };
  mockApi({
    "GET /exercises/filters": { body: { muscles: [], equipment: [] } },
    "GET /exercises?page=1&limit=20": { body: { items: [exercise], page: 1, limit: 20, total: 1 } },
    "GET /workouts/previous-sets/10?load_mode=total": { body: [] },
    "GET /workouts/previous-sets/12?load_mode=total": { body: [] },
    // O exercício 12 não está na biblioteca e a API também não o encontra.
    "GET /exercises/12": { status: 404, body: { detail: "Exercício não encontrado." } },
    "GET /workouts/previous-sets/14?load_mode=total": { body: [] },
  });
  await fireEvent.press(screen.getByRole("button", { name: "Opções de Supino reto" }));
  await fireEvent.press(screen.getByRole("button", { name: "Trocar Supino reto" }));
  await fireEvent.press(await screen.findByRole("button", { name: "Crucifixo" }));
  expect(await screen.findByRole("button", { name: "Marcar série 1 de Crucifixo" })).toBeOnTheScreen();
  expect(screen.getByRole("button", { name: "Desmarcar série 1 de Supino reto" })).toBeOnTheScreen();
  const saved = JSON.parse(mockStorage.get(draftKey)!).draft;
  expect(saved.exercises).toMatchObject([
    { exercise_id: 10, sets: [{ completed: true, reps: 8 }] },
    { exercise_id: 14, sets: [{ completed: false, weight_kg: null, rpe: null }] },
    { exercise_id: 12, sets: [] },
  ]);
});

test("finaliza apenas as séries feitas e reaproveita o mesmo envio ao tentar novamente", async () => {
  mockRoutineApi();
  const { unmount } = await render(<WorkoutScreen />);
  await fireEvent.press(await screen.findByRole("button", { name: "Começar Treino A" }));
  await fireEvent.press(await screen.findByRole("button", { name: "Marcar série 1 de Supino reto" }));
  await fireEvent.press(screen.getByRole("button", { name: "Adicionar série a Supino reto" }));

  const add = mockAdd;
  add.mockRejectedValueOnce(new Error("fila indisponível"));
  await fireEvent.press(screen.getByRole("button", { name: "Finalizar treino" }));

  expect(await screen.findByText("Não foi possível finalizar o treino. Tente novamente.")).toBeOnTheScreen();
  expect(screen.queryByRole("button", { name: "Adicionar exercício" })).toBeNull();
  const saved = JSON.parse(mockStorage.get(draftKey)!).draft;
  const payload = {
    client_id: clientId, routine_id: 7, name: "Treino A",
    start_time: saved.start_time, end_time: saved.finalized_at,
    exercises: [{
      exercise_id: 10, load_mode: "total", rest_seconds: 90, superset_id: null,
      sets: [{ set_type: "normal", weight_kg: 27.5, reps: 8, rpe: 7.5 }],
    }],
  };
  expect(add).toHaveBeenLastCalledWith(payload, 4);

  await unmount();
  await render(<WorkoutScreen />);
  const retry = await screen.findByRole("button", { name: "Tentar finalizar novamente" });
  await fireEvent.press(retry);
  expect(await screen.findByText("Treino salvo na fila de envio.")).toBeOnTheScreen();
  expect(add).toHaveBeenCalledTimes(2);
  expect(add).toHaveBeenLastCalledWith(payload, 4);
  expect(mockStorage.has(draftKey)).toBe(false);
});

test("preenche carga e repetições com o anterior em um toque e recupera os dados offline", async () => {
  mockRoutineApi(undefined, null, { previous: [{ sets: [{ weight_kg: "42.500", reps: 9 }] }] });
  const { unmount } = await render(<WorkoutScreen />);
  await fireEvent.press(await screen.findByRole("button", { name: "Começar Treino A" }));
  const name = /Anterior: 42,5 kg × 9 · Usar valores da série 1 de Supino reto/;
  await fireEvent.press(await screen.findByRole("button", { name }));
  expect(screen.getByLabelText("Carga (kg) da série 1 de Supino reto").props.value).toBe("42,5");
  expect(screen.getByLabelText("Repetições da série 1 de Supino reto").props.value).toBe("9");
  expect(screen.getByRole("button", { name: "Marcar série 1 de Supino reto" })).toBeOnTheScreen();

  await unmount();
  mockApiOffline();
  await render(<WorkoutScreen />);
  expect(await screen.findByRole("button", { name })).toBeOnTheScreen();
});

test("série nova não mostra o anterior como preenchido nem marca vazia", async () => {
  mockRoutineApi(undefined, null, { previous: [{ sets: [{ weight_kg: "45.000", reps: 12 }] }] });
  await render(<WorkoutScreen />);
  await fireEvent.press(await screen.findByRole("button", { name: "Começar Treino A" }));
  await fireEvent.press(await screen.findByRole("button", { name: "Adicionar série a Supino reto" }));

  const weight = screen.getByLabelText("Carga (kg) da série 2 de Supino reto");
  const reps = screen.getByLabelText("Repetições da série 2 de Supino reto");
  expect([weight.props.value, weight.props.placeholder]).toEqual(["", "—"]);
  expect([reps.props.value, reps.props.placeholder]).toEqual(["", "—"]);

  await fireEvent.press(screen.getByRole("button", { name: "Marcar série 2 de Supino reto" }));
  expect(screen.getByText("Preencha a carga ou as repetições antes de marcar a série.")).toBeOnTheScreen();
  expect(impactAsync).not.toHaveBeenCalled();
  expect(screen.getByRole("button", { name: "Marcar série 2 de Supino reto" })).toBeOnTheScreen();
  expect(JSON.parse(mockStorage.get(draftKey)!).draft.exercises[0].sets[1]).toMatchObject({ completed: false });

  await fireEvent.changeText(reps, "10");
  await fireEvent.press(screen.getByRole("button", { name: "Marcar série 2 de Supino reto" }));
  expect(await screen.findByRole("button", { name: "Desmarcar série 2 de Supino reto" })).toBeOnTheScreen();
});

test("atualiza o anterior quando o treino da fila termina de sincronizar", async () => {
  const firstFetch = mockRoutineApi(undefined, null);
  const { rerender } = await render(<WorkoutScreen />);
  await fireEvent.press(await screen.findByRole("button", { name: "Começar Treino A" }));
  await waitFor(() => expect(firstFetch).toHaveBeenCalledWith(
    expect.stringContaining("/workouts/previous-sets/10?load_mode=total"), expect.anything(),
  ));
  expect(screen.queryByRole("button", { name: /Anterior:/ })).toBeNull();

  mockRoutineApi(undefined, null, { previous: [{ sets: [{ weight_kg: "42.500", reps: 9 }] }] });
  const outbox = jest.mocked(useOutbox).mock.results[0].value;
  jest.mocked(useOutbox).mockReturnValue({ ...outbox, revision: 1 });
  await rerender(<WorkoutScreen />);

  await fireEvent.press(await screen.findByRole("button", { name: /Anterior: 42,5 kg × 9/ }));
  expect(screen.getByLabelText("Carga (kg) da série 1 de Supino reto").props.value).toBe("42,5");
  expect(screen.getByLabelText("Repetições da série 1 de Supino reto").props.value).toBe("9");
});

test("cada ocorrência do exercício copia as próprias séries anteriores", async () => {
  mockRoutineApi(90, null, { secondExercise: 10, previous: [
    { sets: [{ weight_kg: "40.000", reps: 8 }] },
    { sets: [{ weight_kg: "50.000", reps: 6 }] },
  ] });
  await render(<WorkoutScreen />);
  await fireEvent.press(await screen.findByRole("button", { name: "Começar Treino A" }));
  await fireEvent.press(await screen.findByRole("button", { name: /Anterior: 50 kg × 6/ }));
  expect(screen.getAllByLabelText("Carga (kg) da série 1 de Supino reto").map((input) => input.props.value))
    .toEqual(["27,5", "50"]);
});

test("os botões da notificação ao vivo ajustam e pulam o descanso", async () => {
  const now = Date.parse("2026-12-03T12:00:00Z");
  jest.spyOn(Date, "now").mockReturnValue(now);
  mockRoutineApi(60);
  await render(<WorkoutScreen />);
  const press = (action: RestAction) => act(() =>
    jest.mocked(onRestAction).mock.calls.at(-1)![0](action));
  await fireEvent.press(await screen.findByRole("button", { name: "Começar Treino A" }));
  await fireEvent.press(await screen.findByRole("button", { name: "Opções da série 1 de Supino reto" }));
  await fireEvent.press(screen.getByRole("button", { name: "Salvar série 1 de Supino reto" }));
  await fireEvent.press(screen.getByRole("button", { name: "Marcar série 1 de Supino reto" }));

  expect(await screen.findByText("1:00")).toBeOnTheScreen();
  expect(showLiveRest).toHaveBeenLastCalledWith("Supino reto", now + 60_000);
  await press("more");
  expect(screen.getByText("1:15")).toBeOnTheScreen();
  expect(showLiveRest).toHaveBeenLastCalledWith("Supino reto", now + 75_000);
  await press("less");
  expect(screen.getByText("1:00")).toBeOnTheScreen();
  await press("skip");
  expect(screen.queryByText("1:00")).toBeNull();
  expect(hideLiveRest).toHaveBeenCalled();
});

test("usa o descanso padrão das preferências quando a rotina não define um", async () => {
  const now = Date.parse("2026-12-03T12:00:00Z");
  jest.spyOn(Date, "now").mockReturnValue(now);
  const preferences = { weight_unit: "kg", default_rest_seconds: 120 };
  mockRoutineApi(null, null, { preferences });
  await render(<PreferencesProvider><WorkoutScreen /></PreferencesProvider>);
  await waitFor(() => expect(mockStorage.get("preferences:4")).toBe(JSON.stringify(preferences)));
  await fireEvent.press(await screen.findByRole("button", { name: "Começar Treino A" }));
  await fireEvent.press(await screen.findByRole("button", { name: "Opções da série 1 de Supino reto" }));
  await fireEvent.press(screen.getByRole("button", { name: "Salvar série 1 de Supino reto" }));
  await fireEvent.press(screen.getByRole("button", { name: "Marcar série 1 de Supino reto" }));
  expect(await screen.findByText("2:00")).toBeOnTheScreen();
  expect(syncRestNotification).toHaveBeenLastCalledWith(now + 120_000);
});

describe("API acordando (#201)", () => {
  /** A biblioteca não responde: como o Render acordando, com 9 páginas para baixar. */
  function mockSlowLibraryApi() {
    return mockApi({
      "GET /exercises/filters": hangingRoute,
      "GET /routine-folders": { body: [folder] },
      "GET /routines": { body: [] },
      "GET /routines?folder_id=3": { body: [routine] },
      "GET /routines/7": {
        body: { ...routine, exercises: [{ exercise_id: 10, superset_id: null, rest_seconds: 90, sets: [target] }] },
      },
      "GET /exercises/10": { body: { id: 10, name: "Supino reto" } },
      "GET /workouts/previous-sets/10?load_mode=total": { body: [] },
    });
  }

  test("as rotinas aparecem enquanto a biblioteca ainda carrega", async () => {
    mockSlowLibraryApi();
    await render(<WorkoutScreen />);

    const start = await screen.findByRole("button", { name: "Começar Treino A" });
    expect(screen.queryByText("Carregando rotinas…")).toBeNull();

    // Começar antes de a biblioteca chegar busca só o nome que falta.
    await fireEvent.press(start);
    expect(await screen.findByText("Supino reto")).toBeOnTheScreen();
    expect(screen.queryByText("Exercício #10")).toBeNull();
  });

  test("não espera mais que o prazo pelo nome que falta para começar a rotina", async () => {
    mockApi({
      "GET /exercises/filters": hangingRoute,
      "GET /routine-folders": { body: [folder] },
      "GET /routines": { body: [] },
      "GET /routines?folder_id=3": { body: [routine] },
      "GET /routines/7": {
        body: { ...routine, exercises: [{ exercise_id: 10, superset_id: null, rest_seconds: 90, sets: [target] }] },
      },
      // O detalhe do exercício também não responde: o treino não pode ficar preso nele.
      "GET /exercises/10": hangingRoute,
      "GET /workouts/previous-sets/10?load_mode=total": { body: [] },
    });
    await render(<WorkoutScreen />);
    const start = await screen.findByRole("button", { name: "Começar Treino A" });

    jest.useFakeTimers();
    try {
      await fireEvent.press(start);
      await act(async () => { jest.advanceTimersByTime(ROUTINE_NAMES_TIMEOUT_MS); });
      expect(await screen.findByText("Exercício #10")).toBeOnTheScreen();
    } finally {
      jest.useRealTimers();
    }
  });

  test("sem cópia no celular, espera a API acordar em vez de mostrar erro", async () => {
    jest.useFakeTimers();
    try {
      // O servidor acorda aos 25 s; depois disso responde na hora.
      const wakeAt = Date.now() + 25_000;
      const late = (body: unknown) => (init?: RequestInit) => new Promise<Response>((resolve, reject) => {
        const timer = setTimeout(() => resolve(Response.json(body)), Math.max(0, wakeAt - Date.now()));
        init?.signal?.addEventListener("abort", () => {
          clearTimeout(timer);
          reject(new DOMException("A requisição foi cancelada.", "AbortError"));
        });
      });
      mockApi({
        "GET /exercises/filters": hangingRoute,
        "GET /routine-folders": late([folder]),
        "GET /routines": late([]),
        "GET /routines?folder_id=3": late([routine]),
        "GET /routines/7": late({ ...routine, exercises: [] }),
      });
      await render(<WorkoutScreen />);

      // Passa do prazo antigo de 15 s: a tela continua esperando, com o aviso.
      await act(async () => { await jest.advanceTimersByTimeAsync(16_000); });
      expect(screen.getByText(WAKING_MESSAGE)).toBeOnTheScreen();
      expect(screen.queryByText("Não foi possível carregar as rotinas.")).toBeNull();

      await act(async () => { await jest.advanceTimersByTimeAsync(10_000); });
      expect(screen.getByRole("button", { name: "Começar Treino A" })).toBeOnTheScreen();
      expect(screen.queryByText("Não foi possível carregar as rotinas.")).toBeNull();
    } finally {
      jest.useRealTimers();
    }
  });

  test("com rotinas no celular, mostra a cópia sem esperar a API", async () => {
    mockStorage.set("offline-cache:4:routines", JSON.stringify({
      version: 1,
      savedAt: "2026-12-04T10:00:00.000Z",
      data: { folders: [folder], routines: [{ ...routine, exercises: [] }] },
    }));
    mockApiHanging();
    await render(<WorkoutScreen />);

    expect(await screen.findByRole("button", { name: "Começar Treino A" })).toBeOnTheScreen();
    // Ainda esperando a API: não diz que está sem conexão.
    expect(screen.queryByText("Mostrando as rotinas salvas no celular.")).toBeNull();
  });

  test("'Começar treino vazio' funciona enquanto as rotinas carregam", async () => {
    mockApiHanging();
    await render(<WorkoutScreen />);
    const start = await screen.findByRole("button", { name: "Começar treino vazio" });
    expect(screen.getByText("Carregando rotinas…")).toBeOnTheScreen();

    await fireEvent.press(start);

    expect(await screen.findByText("Treino em andamento")).toBeOnTheScreen();
  });
});
