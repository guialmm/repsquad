import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";

import { getHealth } from "./client";

export type ApiStatus = "verificando" | "conectada" | "sem conexão";

/**
 * Ao abrir o app, a API pode estar dormindo (#202): antes de mostrar "sem conexão", a
 * checagem tenta de novo sozinha HEALTH_RETRIES vezes, com HEALTH_RETRY_DELAY_MS entre
 * elas. Com o tempo limite de cada pedido, isso cobre cerca de 1 minuto.
 */
export const HEALTH_RETRIES = 3;
export const HEALTH_RETRY_DELAY_MS = 5_000;

type ApiHealthContextValue = {
  status: ApiStatus;
  refresh: () => void;
};

const ApiHealthContext = createContext<ApiHealthContextValue>({
  status: "verificando",
  refresh: () => {},
});

/** Pergunta o /health e, se falhar com tentativas sobrando, tenta de novo depois do prazo. */
function checkHealth(
  setStatus: (status: ApiStatus) => void,
  isMounted: () => boolean,
  retriesLeft: number,
) {
  // Também "acorda" a API quando ela está dormindo no plano grátis do Render.
  getHealth()
    .then((health) => {
      if (isMounted()) setStatus(health.status === "ok" ? "conectada" : "sem conexão");
    })
    .catch(() => {
      if (!isMounted()) return;
      if (retriesLeft === 0) {
        setStatus("sem conexão");
        return;
      }
      setTimeout(() => {
        if (isMounted()) checkHealth(setStatus, isMounted, retriesLeft - 1);
      }, HEALTH_RETRY_DELAY_MS);
    });
}

export function ApiHealthProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<ApiStatus>("verificando");

  const runCheck = useCallback(
    (isMounted: () => boolean, retriesLeft = 0) => checkHealth(setStatus, isMounted, retriesLeft),
    [],
  );

  const refresh = useCallback(() => {
    setStatus("verificando");
    runCheck(() => true);
  }, [runCheck]);

  useEffect(() => {
    let active = true;
    runCheck(() => active, HEALTH_RETRIES);
    return () => {
      active = false;
    };
  }, [runCheck]);

  return (
    <ApiHealthContext.Provider value={{ status, refresh }}>
      {children}
    </ApiHealthContext.Provider>
  );
}

export function useApiHealth() {
  return useContext(ApiHealthContext);
}
