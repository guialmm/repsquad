import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ComponentRef, type RefObject } from "react";
import { Keyboard, type HostInstance, type ScrollView } from "react-native";

/** Quanto da rolagem sobra acima da linha em foco: dá para ver a série de cima. */
export const FOCUS_TOP_OFFSET = 64;

type Row = RefObject<HostInstance | null>;

type FocusRowApi = { focus: (row: Row) => void; blur: (row: Row) => void; reveal: (row: Row) => void };

const FocusRowContext = createContext<FocusRowApi | null>(null);
export const FocusRowProvider = FocusRowContext.Provider;

/**
 * Ligue `onFocus` e `onBlur` ao campo: ao focar, leva a linha `row` para o topo da área que o
 * teclado deixa livre (sobra espaço para as séries e o exercício de baixo); ao perder o foco,
 * cancela o pedido. Fora de uma `RoutinePage`, não faz nada.
 */
export function useFocusRow(row: Row) {
  const api = useContext(FocusRowContext);
  const onFocus = useCallback(() => api?.focus(row), [api, row]);
  const onBlur = useCallback(() => api?.blur(row), [api, row]);
  return { onFocus, onBlur };
}

/**
 * Para um painel que aparece no fim da página (a biblioteca de exercícios): ao montar, rola até
 * ele, sem esperar o teclado. Fora de uma `RoutinePage`, não faz nada.
 */
export function useRevealOnMount(row: Row) {
  const api = useContext(FocusRowContext);
  useEffect(() => api?.reveal(row), [api, row]);
}

/**
 * Rolagem do teclado para uma página com campos. Espera o teclado abrir de vez (e o espaço
 * extra no fim ser aplicado) para só então rolar; com o teclado aberto, rola na hora.
 */
export function useFocusScroll() {
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const [keyboardOpen, setKeyboardOpen] = useState(false);
  const [request, setRequest] = useState<{ row: Row } | null>(null);
  const handled = useRef<{ row: Row } | null>(null);
  // O pedido que vale agora: respostas atrasadas de pedidos antigos não rolam a tela.
  const latest = useRef<{ row: Row } | null>(null);

  useEffect(() => {
    const show = Keyboard.addListener("keyboardDidShow", () => setKeyboardOpen(true));
    const hide = Keyboard.addListener("keyboardDidHide", () => {
      setKeyboardOpen(false);
      latest.current = null;
      setRequest(null);
    });
    return () => { show.remove(); hide.remove(); };
  }, []);

  useEffect(() => {
    if (!request || !keyboardOpen || handled.current === request) return;
    handled.current = request;
    const inner = scroll.current?.getInnerViewRef();
    if (!inner) return;
    request.row.current?.measureLayout(inner, (_x, y) => {
      if (latest.current !== request) return;
      scroll.current?.scrollTo({ y: Math.max(0, y - FOCUS_TOP_OFFSET), animated: true });
    });
  }, [request, keyboardOpen]);

  const focus = useCallback((row: Row) => {
    const next = { row };
    latest.current = next;
    setRequest(next);
  }, []);
  const blur = useCallback((row: Row) => {
    if (latest.current?.row !== row) return;
    latest.current = null;
    setRequest(null);
  }, []);
  const reveal = useCallback((row: Row) => {
    const inner = scroll.current?.getInnerViewRef();
    if (!inner) return;
    row.current?.measureLayout(inner, (_x, y) => {
      scroll.current?.scrollTo({ y: Math.max(0, y - FOCUS_TOP_OFFSET), animated: true });
    });
  }, []);
  const focusApi = useMemo(() => ({ focus, blur, reveal }), [focus, blur, reveal]);
  return { scroll, keyboardOpen, focusApi };
}
