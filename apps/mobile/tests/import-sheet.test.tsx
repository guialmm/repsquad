import { fireEvent, render, screen, waitFor } from "@testing-library/react-native";

import { API_URL } from "@/api/client";
import { describeSets, ImportSheet } from "@/routines/import-sheet";

import { mockApi } from "./helpers/mock-api";

const SHEET = "Treino A - Peito\nSupino reto 4x8-10\nExercício inventado 3x10";
const sets = (count: number, reps: number | null, setType = "normal") =>
  Array.from({ length: count }, () => ({ set_type: setType, weight_kg: null, reps, rpe: null }));
const preview = {
  folder: null,
  routines: [{
    id: null,
    name: "Treino A - Peito",
    exercises: [{ exercise_id: 10, name: "Supino reto com barra", text: "Supino reto 4x8-10", sets: sets(4, 10) }],
  }],
  unrecognized: [{ text: "Exercício inventado 3x10", routine_index: 0 }],
};
const saved = { ...preview, folder: { id: 3, name: "Ficha do Gui", position: 0 } };

function button(name: string) {
  return screen.getByRole("button", { name });
}

function body(fetch: ReturnType<typeof mockApi>, path: string) {
  const call = fetch.mock.calls.find(([url]) => url === `${API_URL}${path}`);
  return JSON.parse(String(call?.[1]?.body));
}

async function typeSheet() {
  await fireEvent.changeText(screen.getByLabelText("Nome da ficha"), "Ficha do Gui");
  await fireEvent.changeText(screen.getByLabelText("Texto da ficha"), SHEET);
}

describe("describeSets", () => {
  test.each([
    [sets(4, 10), "4 séries de 10 reps"],
    [sets(1, 12), "1 série de 12 reps"],
    [sets(3, null, "failure"), "3 séries até a falha"],
    [sets(2, null), "2 séries"],
    [[...sets(1, 12), ...sets(1, 10)], "2 séries (12, 10 reps)"],
  ])("%#: %j", (input, expected) => {
    expect(describeSets(input as never)).toBe(expected);
  });
});

test("Revisar fica desativado sem texto", async () => {
  await render(<ImportSheet token="token" onSaved={jest.fn()} onCancel={jest.fn()} />);
  expect(button("Revisar ficha")).toBeDisabled();
});

test("revisa a ficha sem gravar e mostra reconhecidos e não reconhecidos", async () => {
  const fetch = mockApi({ "POST /routines/import/preview": { body: preview } });
  await render(<ImportSheet token="token" onSaved={jest.fn()} onCancel={jest.fn()} />);
  await typeSheet();
  await fireEvent.press(button("Revisar ficha"));

  expect(await screen.findByText("Treino A - Peito")).toBeOnTheScreen();
  expect(screen.getByText("Supino reto com barra: 4 séries de 10 reps")).toBeOnTheScreen();
  expect(screen.getByText("Não reconhecidos (não serão salvos)")).toBeOnTheScreen();
  expect(screen.getByText("Exercício inventado 3x10")).toBeOnTheScreen();
  expect(body(fetch, "/routines/import/preview")).toEqual({ text: SHEET, folder_name: "Ficha do Gui" });
});

test("corrigir volta ao texto sem perder o que foi colado", async () => {
  mockApi({ "POST /routines/import/preview": { body: preview } });
  await render(<ImportSheet token="token" onSaved={jest.fn()} onCancel={jest.fn()} />);
  await typeSheet();
  await fireEvent.press(button("Revisar ficha"));
  await screen.findByText("Treino A - Peito");

  await fireEvent.press(button("Corrigir o texto"));

  expect(screen.getByLabelText("Texto da ficha").props.value).toBe(SHEET);
});

test("salva a ficha revisada e avisa quem abriu a tela", async () => {
  const onSaved = jest.fn();
  const fetch = mockApi({
    "POST /routines/import/preview": { body: preview },
    "POST /routines/import": { status: 201, body: saved },
  });
  await render(<ImportSheet token="token" onSaved={onSaved} onCancel={jest.fn()} />);
  await typeSheet();
  await fireEvent.press(button("Revisar ficha"));
  await screen.findByText("Treino A - Peito");

  await fireEvent.press(button("Salvar ficha"));

  await waitFor(() => expect(onSaved).toHaveBeenCalled());
  expect(body(fetch, "/routines/import")).toEqual({ text: SHEET, folder_name: "Ficha do Gui" });
});

test("sem nenhum exercício reconhecido, não deixa salvar", async () => {
  mockApi({
    "POST /routines/import/preview": {
      body: { folder: null, routines: [{ id: null, name: "Treino", exercises: [] }], unrecognized: [{ text: "abc", routine_index: 0 }] },
    },
  });
  await render(<ImportSheet token="token" onSaved={jest.fn()} onCancel={jest.fn()} />);
  await typeSheet();
  await fireEvent.press(button("Revisar ficha"));

  expect(await screen.findByText("Nenhum exercício reconhecido. Corrija o texto e revise de novo.")).toBeOnTheScreen();
  expect(button("Salvar ficha")).toBeDisabled();
});

test("se a revisão falhar, avisa e continua no texto", async () => {
  mockApi({ "POST /routines/import/preview": { status: 500, body: {} } });
  await render(<ImportSheet token="token" onSaved={jest.fn()} onCancel={jest.fn()} />);
  await typeSheet();
  await fireEvent.press(button("Revisar ficha"));

  expect(await screen.findByText("Não foi possível ler a ficha. Tente novamente.")).toBeOnTheScreen();
  expect(screen.getByLabelText("Texto da ficha")).toBeOnTheScreen();
});

test("se salvar falhar, avisa e mantém a revisão", async () => {
  const onSaved = jest.fn();
  mockApi({
    "POST /routines/import/preview": { body: preview },
    "POST /routines/import": { status: 500, body: {} },
  });
  await render(<ImportSheet token="token" onSaved={onSaved} onCancel={jest.fn()} />);
  await typeSheet();
  await fireEvent.press(button("Revisar ficha"));
  await screen.findByText("Treino A - Peito");
  await fireEvent.press(button("Salvar ficha"));

  expect(await screen.findByText("Não foi possível salvar a ficha. Tente novamente.")).toBeOnTheScreen();
  expect(onSaved).not.toHaveBeenCalled();
});
