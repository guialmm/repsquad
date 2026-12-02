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

/** Confere, item por item, os campos que a fila usa (o `JSON.parse` aceita qualquer coisa). */
function isOutboxItem(value: unknown): boolean {
  if (typeof value !== "object" || value === null) return false;
  const item = value as Record<string, unknown>;
  const payload = item.payload as Record<string, unknown> | null | undefined;
  return (
    typeof item.clientId === "string" &&
    typeof item.ownerId === "number" &&
    typeof payload === "object" &&
    payload !== null &&
    payload.client_id === item.clientId &&
    typeof item.queuedAt === "string" &&
    typeof item.attempts === "number" &&
    (item.status === "pending" || item.status === "rejected") &&
    (item.lastError === null || typeof item.lastError === "string")
  );
}

/** A fila de envio gravada no celular. */
export function createOutboxStore<T extends OutboxPayload>(
  storage: KeyValueStorage = getLocalStorage(),
): OutboxStore<T> {
  return {
    async load() {
      const raw = await storage.getItemAsync(OUTBOX_KEY);
      if (raw === null) return [];
      let parsed: unknown;
      try {
        parsed = JSON.parse(raw);
      } catch {
        parsed = undefined;
      }
      // Devolver [] (ou um valor estranho) aqui faria o próximo save apagar os treinos.
      if (!Array.isArray(parsed) || !parsed.every(isOutboxItem)) {
        throw new Error("A fila de envio gravada no celular está estragada.");
      }
      return parsed as OutboxItem<T>[];
    },
    async save(items) {
      await storage.setItemAsync(OUTBOX_KEY, JSON.stringify(items));
    },
  };
}
