/**
 * Preferências da conta (#66): unidade de carga e descanso padrão, lidas de /me/preferences.
 *
 * A última cópia fica no celular (por conta), para o treino abrir com a unidade certa
 * mesmo sem internet. A unidade escolhida no cadastro fica pendente para a conta criada
 * até a API aceitar, e é reenviada a cada abertura. Sem o provider (ex.: num teste),
 * valem os padrões e nada é buscado.
 */
import {
  createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode,
} from "react";

import { requestJson } from "@/api/client";
import type { components } from "@/api/schema";
import { useAuth } from "@/auth/auth-context";
import { getLocalStorage } from "@/workouts/storage";

import type { WeightUnit } from "./units";

export type Preferences = components["schemas"]["PreferencesOut"];
type PreferencesPatch = components["schemas"]["PreferencesUpdate"];

export const DEFAULT_PREFERENCES: Preferences = { weight_unit: "kg", default_rest_seconds: 90 };
const PATH = "/me/preferences";

type PreferencesValue = {
  preferences: Preferences;
  /** Grava na API e só então muda a tela. Se a API recusar, o erro segue para quem chamou. */
  save: (patch: PreferencesPatch) => Promise<void>;
  /** Unidade escolhida no cadastro, só para a conta criada: enviada (e reenviada) até a API aceitar. */
  rememberInitialUnit: (ownerId: number, unit: WeightUnit) => Promise<void>;
  saveOnboardingUnit: (unit: WeightUnit) => Promise<void>;
};

const PreferencesContext = createContext<PreferencesValue>({
  preferences: DEFAULT_PREFERENCES,
  save: async () => {
    throw new Error("Preferências indisponíveis.");
  },
  rememberInitialUnit: async () => {},
  saveOnboardingUnit: async () => { throw new Error("Preferências indisponíveis."); },
});

function cacheKey(ownerId: number) {
  return `preferences:${ownerId}`;
}

function pendingKey(ownerId: number) {
  return `preferences-pending:${ownerId}`;
}

async function readPending(ownerId: number): Promise<WeightUnit | null> {
  try {
    const raw = await getLocalStorage().getItemAsync(pendingKey(ownerId));
    return raw === "lb" || raw === "kg" ? raw : null;
  } catch {
    return null;
  }
}

async function writePending(ownerId: number, unit: WeightUnit | null) {
  try {
    const storage = getLocalStorage();
    if (unit) await storage.setItemAsync(pendingKey(ownerId), unit);
    else await storage.removeItemAsync(pendingKey(ownerId));
  } catch {
    // Fica a cópia em memória: ainda é reenviada enquanto o app estiver aberto.
  }
}

function isPreferences(value: unknown): value is Preferences {
  const data = value as Partial<Preferences> | null;
  return (
    (data?.weight_unit === "kg" || data?.weight_unit === "lb") &&
    typeof data.default_rest_seconds === "number"
  );
}

async function readCache(ownerId: number) {
  try {
    const raw = await getLocalStorage().getItemAsync(cacheKey(ownerId));
    const data: unknown = raw === null ? null : JSON.parse(raw);
    return isPreferences(data) ? data : null;
  } catch {
    return null;
  }
}

async function writeCache(ownerId: number, preferences: Preferences) {
  try {
    await getLocalStorage().setItemAsync(cacheKey(ownerId), JSON.stringify(preferences));
  } catch {
    // Sem cache, o próximo acesso sem internet só usa os padrões.
  }
}

function patchPreferences(token: string, patch: PreferencesPatch, signal: AbortSignal) {
  return requestJson<Preferences>(PATH, token, signal, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(patch),
  });
}

export function PreferencesProvider({ children }: { children: ReactNode }) {
  const { token, user } = useAuth();
  const ownerId = user?.id ?? null;
  const [loaded, setLoaded] = useState<{ ownerId: number; preferences: Preferences }>();
  // Cópia em memória da unidade pendente, caso o celular não consiga guardá-la.
  const pending = useRef(new Map<number, WeightUnit>());
  // Conta as gravações: uma leitura iniciada antes de uma gravação é descartada.
  const writes = useRef(0);
  // Escolhas de unidade feitas no Perfil: valem mais que a unidade pendente do cadastro.
  const unitChoices = useRef(0);
  // Reenvio da unidade pendente em andamento: uma escolha no Perfil espera ele terminar.
  const resending = useRef<Promise<unknown> | null>(null);
  const [retry, setRetry] = useState(0);

  const apply = useCallback((owner: number, preferences: Preferences) => {
    setLoaded({ ownerId: owner, preferences });
    void writeCache(owner, preferences);
  }, []);

  useEffect(() => {
    if (!token || ownerId === null) return;
    const controller = new AbortController();
    const { signal } = controller;

    async function load(owner: number, authToken: string) {
      const version = writes.current;
      const choices = unitChoices.current;
      const cached = await readCache(owner);
      if (cached && !signal.aborted && writes.current === version) {
        setLoaded({ ownerId: owner, preferences: cached });
      }
      const unit = pending.current.get(owner) ?? (await readPending(owner));
      try {
        if (unit && unitChoices.current === choices) {
          const mine = ++writes.current;
          const request = patchPreferences(authToken, { weight_unit: unit }, signal).then(async (saved) => {
            pending.current.delete(owner);
            await writePending(owner, null);
            return saved;
          });
          resending.current = request;
          const saved = await request.finally(() => {
            if (resending.current === request) resending.current = null;
          });
          if (!signal.aborted && writes.current === mine) apply(owner, saved);
          return;
        }
        const preferences = await requestJson<Preferences>(PATH, authToken, signal);
        if (!signal.aborted && writes.current === version) apply(owner, preferences);
      } catch {
        // Sem internet: fica a cópia do celular (ou os padrões); a unidade pendente
        // continua guardada e é reenviada na próxima abertura.
      }
    }

    void load(ownerId, token);
    return () => controller.abort();
  }, [token, ownerId, apply, retry]);

  const save = useCallback(async (patch: PreferencesPatch) => {
    if (!token || ownerId === null) throw new Error("Faça login para continuar.");
    writes.current += 1;
    const choosingUnit = patch.weight_unit !== undefined;
    if (choosingUnit) {
      unitChoices.current += 1;
      // Garante que um reenvio antigo não chegue à API depois desta escolha.
      await resending.current?.catch(() => {});
    }
    const saved = await patchPreferences(token, patch, new AbortController().signal);
    if (choosingUnit) {
      pending.current.delete(ownerId);
      await writePending(ownerId, null);
    }
    apply(ownerId, saved);
  }, [token, ownerId, apply]);

  const queueUnit = useCallback(async (owner: number, unit: WeightUnit) => {
    pending.current.set(owner, unit);
    await writePending(owner, unit);
    setRetry((count) => count + 1);
  }, []);

  const rememberInitialUnit = useCallback(async (owner: number, unit: WeightUnit) => {
    // kg já é o padrão da conta nova: só lb precisa ser enviado.
    if (unit === "lb") await queueUnit(owner, unit);
  }, [queueUnit]);

  const saveOnboardingUnit = useCallback(async (unit: WeightUnit) => {
    if (ownerId === null) throw new Error("Faça login para continuar.");
    writes.current += 1;
    await resending.current?.catch(() => {});
    const current = loaded?.ownerId === ownerId ? loaded.preferences : await readCache(ownerId);
    const preferences = { ...(current ?? DEFAULT_PREFERENCES), weight_unit: unit };
    await writeCache(ownerId, preferences);
    setLoaded({ ownerId, preferences });
    await queueUnit(ownerId, unit);
  }, [loaded, ownerId, queueUnit]);

  const preferences =
    loaded && loaded.ownerId === ownerId ? loaded.preferences : DEFAULT_PREFERENCES;
  return (
    <PreferencesContext.Provider value={{ preferences, save, rememberInitialUnit, saveOnboardingUnit }}>
      {children}
    </PreferencesContext.Provider>
  );
}

export function usePreferences() {
  return useContext(PreferencesContext);
}
