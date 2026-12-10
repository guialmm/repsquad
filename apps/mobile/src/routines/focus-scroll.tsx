import { createContext, useCallback, useContext, useEffect, useRef, useState, type ComponentRef, type RefObject } from "react";
import { Keyboard, type HostInstance, type ScrollView } from "react-native";

/** Quanto da rolagem sobra acima da linha em foco: dá para ver a série de cima. */
export const FOCUS_TOP_OFFSET = 64;

type Row = RefObject<HostInstance | null>;

const FocusRowContext = createContext<((row: Row) => void) | null>(null);
export const FocusRowProvider = FocusRowContext.Provider;

/**
 * Chame ao focar um campo: leva a linha `row` para o topo da área que o teclado deixa livre,
 * e sobra espaço para as séries e o exercício de baixo. Fora de uma `RoutinePage`, não faz nada.
 */
export function useFocusRow(row: Row) {
  const focusRow = useContext(FocusRowContext);
  return useCallback(() => focusRow?.(row), [focusRow, row]);
}

/**
 * Rolagem do teclado para uma página com campos. Espera o teclado abrir de vez (e o espaço
 * extra no fim ser aplicado) para só então rolar; com o teclado aberto, rola na hora.
 */
export function useFocusScroll() {
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);
  const [keyboardOpen, setKeyboardOpen] = useState(false);
  const [request, setRequest] = useState<{ row: Row } | null>(null);
  const handled = useRef<object | null>(null);

  useEffect(() => {
    const show = Keyboard.addListener("keyboardDidShow", () => setKeyboardOpen(true));
    const hide = Keyboard.addListener("keyboardDidHide", () => {
      setKeyboardOpen(false);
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
      scroll.current?.scrollTo({ y: Math.max(0, y - FOCUS_TOP_OFFSET), animated: true });
    });
  }, [request, keyboardOpen]);

  const focusRow = useCallback((row: Row) => setRequest({ row }), []);
  return { scroll, keyboardOpen, focusRow };
}
