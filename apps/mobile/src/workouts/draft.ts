/**
 * Rascunho do treino em andamento (issue #13). A tela do treino ao vivo (#12) chama
 * `save` a cada mudança, `load` ao abrir o app e `clear` ao finalizar ou descartar.
 * Assim o treino sobrevive ao app ser fechado ou à bateria acabar.
 */
import { getLocalStorage, type KeyValueStorage } from "./storage";

const DRAFT_KEY = "workout-draft";
const CORRUPTED_KEY = `${DRAFT_KEY}:corrupted`;
/** Suba este número se o formato do rascunho mudar de um jeito que o app antigo não lê. */
const DRAFT_VERSION = 1;

type SavedDraft<T> = { version: number; savedAt: string; draft: T };

export type DraftStore<T> = {
  save(draft: T): Promise<void>;
  /** O rascunho gravado, ou `null` se não houver treino em andamento. */
  load(): Promise<T | null>;
  clear(): Promise<void>;
};

function parse<T>(raw: string): T | null {
  try {
    const saved = JSON.parse(raw) as SavedDraft<T>;
    return saved?.version === DRAFT_VERSION ? saved.draft : null;
  } catch {
    return null;
  }
}

export function createDraftStore<T>(
  storage: KeyValueStorage = getLocalStorage(),
  now: () => Date = () => new Date(),
): DraftStore<T> {
  return {
    async save(draft) {
      const saved: SavedDraft<T> = { version: DRAFT_VERSION, savedAt: now().toISOString(), draft };
      await storage.setItemAsync(DRAFT_KEY, JSON.stringify(saved));
    },
    async load() {
      const raw = await storage.getItemAsync(DRAFT_KEY);
      if (raw === null) return null;
      const draft = parse<T>(raw);
      if (draft === null) {
        // Não dá para abrir, mas também não jogamos fora: fica guardado para investigar.
        await storage.setItemAsync(CORRUPTED_KEY, raw);
        await storage.removeItemAsync(DRAFT_KEY);
      }
      return draft;
    },
    async clear() {
      await storage.removeItemAsync(DRAFT_KEY);
    },
  };
}
