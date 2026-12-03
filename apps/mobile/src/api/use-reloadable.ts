import { useCallback, useEffect, useState } from "react";

/**
 * Carrega dados da API e permite carregar de novo (`reload`).
 *
 * `data` é `undefined` enquanto carrega, `null` se o pedido falhou, ou o resultado.
 * Um pedido antigo é cancelado quando `load` muda, ao recarregar e ao sair da tela.
 * Passe `load` com `useCallback`: cada `load` novo dispara um pedido novo.
 */
export function useReloadable<T>(load: (signal: AbortSignal) => Promise<T>) {
  const [revision, setRevision] = useState(0);
  const [result, setResult] = useState<{ revision: number; data: T | null }>();

  useEffect(() => {
    const controller = new AbortController();
    load(controller.signal).then(
      (data) => { if (!controller.signal.aborted) setResult({ revision, data }); },
      () => { if (!controller.signal.aborted) setResult({ revision, data: null }); },
    );
    return () => controller.abort();
  }, [load, revision]);

  const reload = useCallback(() => setRevision((value) => value + 1), []);
  const data = result?.revision === revision ? result.data : undefined;
  return { data, reload };
}
