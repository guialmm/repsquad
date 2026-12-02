/**
 * Onde o treino fica gravado no celular: um banco SQLite local (expo-sqlite, ADR 0008),
 * usado como "chave → texto". O rascunho e a fila de envio são gravados como JSON.
 */
import { SQLiteStorage } from "expo-sqlite/kv-store";

import type { OutboxItem, OutboxPayload, OutboxStore } from "./outbox";

/** O pedaço do SQLiteStorage que usamos. Nos testes, um mapa em memória faz o papel. */
export type KeyValueStorage = {
  getItemAsync(key: string): Promise<string | null>;
  setItemAsync(key: string, value: string): Promise<void>;
  removeItemAsync(key: string): Promise<boolean>;
};

const DATABASE_NAME = "repsquad-local.db";
const OUTBOX_KEY = "workout-outbox";

let localStorage: KeyValueStorage | null = null;

/** O banco do celular, aberto só na primeira vez que alguém precisa dele. */
export function getLocalStorage(): KeyValueStorage {
  localStorage ??= new SQLiteStorage(DATABASE_NAME);
  return localStorage;
}

/** A fila de envio gravada no celular. */
export function createOutboxStore<T extends OutboxPayload>(
  storage: KeyValueStorage = getLocalStorage(),
): OutboxStore<T> {
  return {
    async load() {
      const raw = await storage.getItemAsync(OUTBOX_KEY);
      if (raw === null) return [];
      try {
        return JSON.parse(raw) as OutboxItem<T>[];
      } catch {
        // Devolver [] aqui faria o próximo save apagar os treinos guardados.
        throw new Error("A fila de envio gravada no celular está estragada.");
      }
    },
    async save(items) {
      await storage.setItemAsync(OUTBOX_KEY, JSON.stringify(items));
    },
  };
}
