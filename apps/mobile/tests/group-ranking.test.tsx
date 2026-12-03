import { fireEvent, render, screen } from "@testing-library/react-native";

import { formatOneRepMax, GroupRanking } from "@/groups/ranking";

import { mockApi } from "./helpers/mock-api";

const bench = {
  id: 10, name: "Supino reto", equipment: "barbell", image_url: null, is_custom: false,
  primary_muscles: ["chest"], secondary_muscles: [],
};
const library = {
  "GET /exercises/filters": { body: { muscles: [], equipment: [] } },
  "GET /exercises?page=1&limit=20": { body: { items: [bench], page: 1, limit: 20, total: 1 } },
};
const RANKING = "GET /groups/7/ranking?exercise_id=10";

function button(name: string) {
  return screen.getByRole("button", { name });
}

async function pickBench() {
  await fireEvent.press(button("Escolher exercício"));
  await fireEvent.press(await screen.findByRole("button", { name: "Supino reto" }));
}

describe("formatOneRepMax", () => {
  test.each([
    ["101.333", "101,3 kg"],
    ["100.000", "100 kg"],
    ["82.550", "82,6 kg"],
  ])("%j vira %j", (value, expected) => {
    expect(formatOneRepMax(value)).toBe(expected);
  });
});

test("antes de escolher, explica como o ranking funciona", async () => {
  await render(<GroupRanking groupId={7} token="token" />);
  expect(screen.getByText("Escolha um exercício para comparar o melhor 1RM estimado de cada um.")).toBeOnTheScreen();
});

test("mostra a posição, o nome e o 1RM de cada membro, com empate dividindo a posição", async () => {
  mockApi({
    ...library,
    [RANKING]: {
      body: {
        exercise_id: 10,
        entries: [
          { user_id: 1, name: "Gui", position: 1, estimated_1rm_kg: "110.000" },
          { user_id: 2, name: "Lucas", position: 1, estimated_1rm_kg: "110.000" },
          { user_id: 3, name: "Pedro", position: 3, estimated_1rm_kg: "101.333" },
        ],
      },
    },
  });
  await render(<GroupRanking groupId={7} token="token" />);
  await pickBench();

  expect(await screen.findByText("Ranking: Supino reto")).toBeOnTheScreen();
  expect(screen.getByText("1º Gui · 110 kg")).toBeOnTheScreen();
  expect(screen.getByText("1º Lucas · 110 kg")).toBeOnTheScreen();
  expect(screen.getByText("3º Pedro · 101,3 kg")).toBeOnTheScreen();
});

test("mostra o carregamento enquanto o ranking não chega", async () => {
  mockApi({ ...library, [RANKING]: () => new Promise<Response>(() => {}) });
  const { unmount } = await render(<GroupRanking groupId={7} token="token" />);
  await pickBench();

  expect(await screen.findByText("Carregando ranking…")).toBeOnTheScreen();
  await unmount();
});

test("ninguém fez o exercício ainda", async () => {
  mockApi({ ...library, [RANKING]: { body: { exercise_id: 10, entries: [] } } });
  await render(<GroupRanking groupId={7} token="token" />);
  await pickBench();

  expect(await screen.findByText("Ninguém do grupo fez Supino reto ainda.")).toBeOnTheScreen();
});

test("se o ranking não carregar, avisa e tenta de novo", async () => {
  mockApi({ ...library, [RANKING]: { status: 500, body: {} } });
  await render(<GroupRanking groupId={7} token="token" />);
  await pickBench();
  expect(await screen.findByText("Não foi possível carregar o ranking.")).toBeOnTheScreen();

  mockApi({ [RANKING]: { body: { exercise_id: 10, entries: [] } } });
  await fireEvent.press(button("Tentar o ranking de novo"));
  expect(await screen.findByText("Ninguém do grupo fez Supino reto ainda.")).toBeOnTheScreen();
});

test("dá para trocar o exercício", async () => {
  mockApi({ ...library, [RANKING]: { body: { exercise_id: 10, entries: [] } } });
  await render(<GroupRanking groupId={7} token="token" />);
  await pickBench();
  await screen.findByText("Ninguém do grupo fez Supino reto ainda.");

  await fireEvent.press(button("Trocar exercício"));
  expect(await screen.findByText("Biblioteca de exercícios")).toBeOnTheScreen();
});
