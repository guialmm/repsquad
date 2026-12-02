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
const GUI = 1;
const LUIZ = 2;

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
    await createDraftStore<Draft>(GUI, storage, () => NOW).save(draft);

    // O app fechou e abriu de novo: nada em memória, só o que ficou gravado.
    const restored = await createDraftStore<Draft>(GUI, storage).load();

    expect(restored).toEqual(draft);
  });

  test("cada salvamento troca o anterior", async () => {
    const drafts = createDraftStore<Draft>(GUI, fakeStorage());
    await drafts.save(draft);
    await drafts.save({ ...draft, sets: [...draft.sets, { weight_kg: 85, reps: 6 }] });

    expect((await drafts.load())?.sets).toHaveLength(2);
  });

  test("sem treino em andamento, não há rascunho", async () => {
    await expect(createDraftStore<Draft>(GUI, fakeStorage()).load()).resolves.toBeNull();
  });

  test("apagar o rascunho ao finalizar ou descartar o treino", async () => {
    const drafts = createDraftStore<Draft>(GUI, fakeStorage());
    await drafts.save(draft);

    await drafts.clear();

    await expect(drafts.load()).resolves.toBeNull();
  });

  test("apagar o rascunho apaga também a cópia de um rascunho estragado", async () => {
    const storage = fakeStorage();
    storage.data.set("workout-draft:1", "{isso não é json");
    const drafts = createDraftStore<Draft>(GUI, storage);
    await drafts.load();
    expect(storage.data.has("workout-draft:1:corrupted")).toBe(true);

    await drafts.clear();

    expect(storage.data.has("workout-draft:1")).toBe(false);
    expect(storage.data.has("workout-draft:1:corrupted")).toBe(false);
  });

  test("rascunho estragado não trava o app e fica guardado à parte", async () => {
    const storage = fakeStorage();
    storage.data.set("workout-draft:1", "{isso não é json");

    await expect(createDraftStore<Draft>(GUI, storage).load()).resolves.toBeNull();
    expect(storage.data.get("workout-draft:1:corrupted")).toBe("{isso não é json");
  });

  test("um rascunho novo salvo durante a recuperação não é apagado", async () => {
    const storage = fakeStorage();
    storage.data.set("workout-draft:1", "{isso não é json");
    const drafts = createDraftStore<Draft>(GUI, storage);
    // A cópia do rascunho estragado demora; nesse meio-tempo a tela salva um novo.
    let finishBackup: () => void = () => {};
    const write = storage.setItemAsync;
    storage.setItemAsync = (key, value) =>
      key.endsWith(":corrupted")
        ? new Promise<void>((resolve) => {
            finishBackup = () => {
              void write(key, value).then(resolve);
            };
          })
        : write(key, value);

    const loading = drafts.load();
    await Promise.resolve();
    await drafts.save(draft);
    finishBackup();
    await loading;

    await expect(drafts.load()).resolves.toEqual(draft);
  });

  test("cada conta tem o seu rascunho: quem entra depois não vê nem apaga o do outro", async () => {
    const storage = fakeStorage();
    await createDraftStore<Draft>(GUI, storage).save(draft);
    const luiz = createDraftStore<Draft>(LUIZ, storage);

    await expect(luiz.load()).resolves.toBeNull();
    await luiz.clear();

    await expect(createDraftStore<Draft>(GUI, storage).load()).resolves.toEqual(draft);
  });

  test("rascunho de outra versão do formato também fica guardado à parte", async () => {
    const storage = fakeStorage();
    const old = JSON.stringify({ version: 0, draft });
    storage.data.set("workout-draft:1", old);

    await expect(createDraftStore<Draft>(GUI, storage).load()).resolves.toBeNull();
    expect(storage.data.get("workout-draft:1:corrupted")).toBe(old);
  });

  test.each([
    ["sem o campo draft", JSON.stringify({ version: 1, savedAt: NOW.toISOString() })],
    ["com draft null", JSON.stringify({ version: 1, savedAt: NOW.toISOString(), draft: null })],
    ["sem a data", JSON.stringify({ version: 1, draft })],
    ["que não é um objeto", JSON.stringify([1, 2, 3])],
    ["null", "null"],
  ])("rascunho na versão atual mas incompleto (%s) também fica guardado à parte", async (_caso, raw) => {
    const storage = fakeStorage();
    storage.data.set("workout-draft:1", raw);

    await expect(createDraftStore<Draft>(GUI, storage).load()).resolves.toBeNull();
    expect(storage.data.get("workout-draft:1:corrupted")).toBe(raw);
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

  test.each([
    ["null", "null"],
    ["um objeto", "{}"],
    ["item sem conta dona", JSON.stringify([{ clientId: "a", payload: { client_id: "a" } }])],
    [
      "item com status desconhecido",
      JSON.stringify([
        { ...enqueue([], { client_id: "a" }, GUI, NOW)[0], status: "enviado" },
      ]),
    ],
  ])("JSON válido mas com formato errado (%s) também é fila estragada", async (_caso, raw) => {
    const storage = fakeStorage();
    storage.data.set("workout-outbox", raw);

    await expect(createOutboxStore(storage).load()).rejects.toThrow(
      "A fila de envio gravada no celular está estragada.",
    );
    expect(storage.data.get("workout-outbox")).toBe(raw);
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
