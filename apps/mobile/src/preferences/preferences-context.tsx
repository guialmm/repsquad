/**
 * Preferências da conta (#66): unidade de carga e descanso padrão, lidas de /me/preferences.
 *
 * A última cópia fica no celular (por conta), para o treino abrir com a unidade certa
 * mesmo sem internet. Sem o provider (ex.: num teste), valem os padrões e nada é buscado.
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
  /** Unidade escolhida no cadastro: é enviada à API assim que a conta nova entrar. */
  chooseInitialUnit: (unit: WeightUnit) => void;
};

const PreferencesContext = createContext<PreferencesValue>({
  preferences: DEFAULT_PREFERENCES,
  save: async () => {
    throw new Error("Preferências indisponíveis.");
  },
  chooseInitialUnit: () => {},
});

function cacheKey(ownerId: number) {
  return `preferences:${ownerId}`;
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
  const initialUnit = useRef<WeightUnit | null>(null);

  const apply = useCallback((owner: number, preferences: Preferences) => {
    setLoaded({ ownerId: owner, preferences });
    void writeCache(owner, preferences);
  }, []);

  useEffect(() => {
    if (!token || ownerId === null) return;
    const controller = new AbortController();
    const { signal } = controller;

    async function load(owner: number, authToken: string) {
      const cached = await readCache(owner);
      if (cached && !signal.aborted) setLoaded({ ownerId: owner, preferences: cached });
      const unit = initialUnit.current;
      try {
        const preferences = unit
          ? await patchPreferences(authToken, { weight_unit: unit }, signal)
          : await requestJson<Preferences>(PATH, authToken, signal);
        if (unit) initialUnit.current = null;
        if (!signal.aborted) apply(owner, preferences);
      } catch {
        // Sem internet: fica a cópia do celular (ou os padrões) até a próxima abertura.
      }
    }

    void load(ownerId, token);
    return () => controller.abort();
  }, [token, ownerId, apply]);

  const save = useCallback(async (patch: PreferencesPatch) => {
    if (!token || ownerId === null) throw new Error("Faça login para continuar.");
    apply(ownerId, await patchPreferences(token, patch, new AbortController().signal));
  }, [token, ownerId, apply]);

  const chooseInitialUnit = useCallback((unit: WeightUnit) => {
    // kg já é o padrão da conta nova: só lb precisa ser enviado.
    initialUnit.current = unit === "kg" ? null : unit;
  }, []);

  const preferences =
    loaded && loaded.ownerId === ownerId ? loaded.preferences : DEFAULT_PREFERENCES;
  return (
    <PreferencesContext.Provider value={{ preferences, save, chooseInitialUnit }}>
      {children}
    </PreferencesContext.Provider>
  );
}

export function usePreferences() {
  return useContext(PreferencesContext);
}
