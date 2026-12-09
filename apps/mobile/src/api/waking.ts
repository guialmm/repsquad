import { useEffect, useState } from "react";

/**
 * A API grátis do Render dorme sem uso e leva cerca de 1 minuto para acordar (ADR 0008).
 * Carregamento que passa deste prazo troca o "Carregando…" pelo aviso abaixo (#202).
 */
export const WAKING_DELAY_MS = 5_000;
export const WAKING_MESSAGE = "O servidor está acordando. Pode levar até 1 minuto.";

/** `true` quando `loading` está ligado há pelo menos `delayMs`; volta a `false` ao terminar. */
export function useSlowLoading(loading: boolean, delayMs = WAKING_DELAY_MS): boolean {
  const [slow, setSlow] = useState(false);

  useEffect(() => {
    if (!loading) return;
    const timer = setTimeout(() => setSlow(true), delayMs);
    return () => {
      clearTimeout(timer);
      setSlow(false);
    };
  }, [loading, delayMs]);

  return loading && slow;
}
