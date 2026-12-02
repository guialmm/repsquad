/**
 * Rascunho do treino e fila de envio gravados no celular (expo-sqlite): issue #13.
 *
 * O SQLite de verdade não existe no Jest. Aqui ele vira um mapa em memória com os mesmos
 * métodos do SQLiteStorage. "Fechar o app" é criar tudo de novo a partir do mesmo mapa.
 */
import { createDraftStore } from "@/workouts/draft";
import { enqueue } from "@/workouts/outbox";
import { createOutboxStore, getLocalStorage, type KeyValueStorage } from "@/workouts/storage";

const mockStorageInstances: string[] = [];

jest.mock("expo-sqlite/kv-store", () => ({
  SQLiteStorage: class {
    constructor(databaseName: string) {
      mockStorageInstances.push(databaseName);
    }
  },
}));

type Draft = { client_id: string; name: string; sets: { weight_kg: number; reps: number }[] };

const NOW = new Date("2026-12-01T10:00:00-03:00");

function fakeStorage(): KeyValueStorage & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return {
    data,
    getItemAsync: async (key) => data.get(key) ?? null,
    setItemAsync: async (key, value) => void data.set(key, value),
    removeItemAsync: async (key) => data.delete(key),
  };
}

const draft: Draft = {
  client_id: "4f1c0b8e-2d7a-4f3e-9b1a-6c5d4e3f2a10",
  name: "Treino A",
  sets: [{ weight_kg: 80, reps: 8 }],
};

describe("rascunho do treino", () => {
  test("sobrevive ao app ser fechado: salvar e restaurar", async () => {
    const storage = fakeStorage();
    await createDraftStore<Draft>(storage, () => NOW).save(draft);

    // O app fechou e abriu de novo: nada em memória, só o que ficou gravado.
    const restored = await createDraftStore<Draft>(storage).load();

    expect(restored).toEqual(draft);
  });

  test("cada salvamento troca o anterior", async () => {
    const drafts = createDraftStore<Draft>(fakeStorage());
    await drafts.save(draft);
    await drafts.save({ ...draft, sets: [...draft.sets, { weight_kg: 85, reps: 6 }] });

    expect((await drafts.load())?.sets).toHaveLength(2);
  });

  test("sem treino em andamento, não há rascunho", async () => {
    await expect(createDraftStore<Draft>(fakeStorage()).load()).resolves.toBeNull();
  });

  test("apagar o rascunho ao finalizar ou descartar o treino", async () => {
    const drafts = createDraftStore<Draft>(fakeStorage());
    await drafts.save(draft);

    await drafts.clear();

    await expect(drafts.load()).resolves.toBeNull();
  });

  test("rascunho estragado não trava o app e fica guardado à parte", async () => {
    const storage = fakeStorage();
    storage.data.set("workout-draft", "{isso não é json");

    await expect(createDraftStore<Draft>(storage).load()).resolves.toBeNull();
    expect(storage.data.get("workout-draft:corrupted")).toBe("{isso não é json");
    expect(storage.data.has("workout-draft")).toBe(false);
  });

  test("rascunho de outra versão do formato também fica guardado à parte", async () => {
    const storage = fakeStorage();
    const old = JSON.stringify({ version: 0, draft });
    storage.data.set("workout-draft", old);

    await expect(createDraftStore<Draft>(storage).load()).resolves.toBeNull();
    expect(storage.data.get("workout-draft:corrupted")).toBe(old);
  });
});

describe("fila de envio no celular", () => {
  test("começa vazia", async () => {
    await expect(createOutboxStore(fakeStorage()).load()).resolves.toEqual([]);
  });

  test("sobrevive ao app ser fechado, na mesma ordem", async () => {
    const storage = fakeStorage();
    const items = enqueue(enqueue([], { client_id: "a" }, 1, NOW), { client_id: "b" }, 2, NOW);
    await createOutboxStore(storage).save(items);

    const restored = await createOutboxStore(storage).load();

    expect(restored).toEqual(items);
  });

  test("fila estragada dá erro em vez de virar vazia (senão o próximo save apagaria os treinos)", async () => {
    const storage = fakeStorage();
    storage.data.set("workout-outbox", "{quebrado");

    await expect(createOutboxStore(storage).load()).rejects.toThrow(
      "A fila de envio gravada no celular está estragada.",
    );
    expect(storage.data.get("workout-outbox")).toBe("{quebrado");
  });
});

describe("getLocalStorage", () => {
  test("abre um banco SQLite só, na primeira vez que alguém precisa", () => {
    expect(mockStorageInstances).toEqual([]);

    const first = getLocalStorage();
    const second = getLocalStorage();

    expect(second).toBe(first);
    expect(mockStorageInstances).toEqual(["repsquad-local.db"]);
  });
});
