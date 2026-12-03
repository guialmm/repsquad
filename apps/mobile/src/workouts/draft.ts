/**
 * Rascunho do treino em andamento (issue #13). A tela do treino ao vivo (#12) chama
 * `save` a cada mudança, `load` ao abrir o app e `clear` ao finalizar ou descartar.
 * Assim o treino sobrevive ao app ser fechado ou à bateria acabar.
 *
 * Cada conta tem o seu rascunho: se outra pessoa entrar no mesmo celular, ela não vê
 * nem apaga o treino em andamento da primeira.
 */
import { getLocalStorage, type KeyValueStorage } from "./storage";

/** Suba este número se o formato do rascunho mudar de um jeito que o app antigo não lê. */
const DRAFT_VERSION = 1;

type SavedDraft<T> = { version: number; savedAt: string; draft: T };

export type DraftStore<T> = {
  save(draft: T): Promise<void>;
  /** O rascunho gravado, ou `null` se não houver treino em andamento. */
  load(): Promise<T | null>;
  clear(): Promise<void>;
};

/** Confere o envelope gravado: o `JSON.parse` aceita qualquer coisa, inclusive `{"version":1}`. */
function isSavedDraft(value: unknown): value is SavedDraft<unknown> {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return false;
  const saved = value as Record<string, unknown>;
  return (
    saved.version === DRAFT_VERSION &&
    typeof saved.savedAt === "string" &&
    saved.draft !== undefined &&
    saved.draft !== null
  );
}

function parse<T>(raw: string): T | null {
  try {
    const saved: unknown = JSON.parse(raw);
    return isSavedDraft(saved) ? (saved.draft as T) : null;
  } catch {
    return null;
  }
}

export function createDraftStore<T>(
  ownerId: number,
  storage: KeyValueStorage = getLocalStorage(),
  now: () => Date = () => new Date(),
): DraftStore<T> {
  const key = `workout-draft:${ownerId}`;
  const corruptedKey = `${key}:corrupted`;

  return {
    async save(draft) {
      const saved: SavedDraft<T> = { version: DRAFT_VERSION, savedAt: now().toISOString(), draft };
      await storage.setItemAsync(key, JSON.stringify(saved));
    },
    async load() {
      const raw = await storage.getItemAsync(key);
      if (raw === null) return null;
      const draft = parse<T>(raw);
      if (draft === null) {
        // Não dá para abrir, mas também não jogamos fora: fica uma cópia para investigar.
        // A chave do rascunho não é apagada aqui: um `save` feito no meio-tempo seria
        // apagado junto. O próximo `save` grava por cima do estragado.
        await storage.setItemAsync(corruptedKey, raw);
      }
      return draft;
    },
    async clear() {
      // A cópia de um rascunho estragado também tem dados do treino: sai junto.
      await storage.removeItemAsync(corruptedKey);
      await storage.removeItemAsync(key);
    },
  };
}
