import { act, fireEvent, render, screen } from "@testing-library/react-native";
import { useRef } from "react";
import { Keyboard, ScrollView, TextInput, View, type HostInstance } from "react-native";

import { SeriesRow } from "@/components/exercise-series";
import { emptySet } from "@/routines/draft";
import { FOCUS_TOP_OFFSET, useFocusRow } from "@/routines/focus-scroll";
import { RoutinePage } from "@/routines/ui";

const scrollTo = jest.mocked(ScrollView.prototype.scrollTo);
let rowY = 300;
const keyboardListeners = new Map<string, () => void>();

beforeEach(() => {
  keyboardListeners.clear();
  jest.spyOn(Keyboard, "addListener").mockImplementation(((event: string, listener: () => void) => {
    keyboardListeners.set(event, listener);
    return { remove: () => keyboardListeners.delete(event) };
  }) as never);
  scrollTo.mockClear();
  rowY = 300;
  jest.mocked(ScrollView.prototype.getInnerViewRef).mockReturnValue({} as never);
  (View.prototype as unknown as { measureLayout: jest.Mock }).measureLayout = jest.fn(
    (_node: unknown, done: (x: number, y: number) => void) => done(0, rowY),
  );
});

function Field() {
  const row = useRef<HostInstance>(null);
  const focusRow = useFocusRow(row);
  return (
    <View ref={row}>
      <TextInput accessibilityLabel="carga" onFocus={focusRow} />
    </View>
  );
}

async function showKeyboard() {
  await act(async () => { keyboardListeners.get("keyboardDidShow")?.(); });
}

async function hideKeyboard() {
  await act(async () => { keyboardListeners.get("keyboardDidHide")?.(); });
}

test("com o teclado fechado, espera o teclado abrir e então leva a linha em foco para o topo", async () => {
  await render(<RoutinePage><Field /></RoutinePage>);
  await fireEvent(screen.getByLabelText("carga"), "focus");
  expect(scrollTo).not.toHaveBeenCalled();

  await showKeyboard();
  expect(scrollTo).toHaveBeenCalledWith({ y: 300 - FOCUS_TOP_OFFSET, animated: true });
});

test("com o teclado já aberto, rola na hora ao trocar de campo", async () => {
  await render(<RoutinePage><Field /></RoutinePage>);
  await showKeyboard();
  scrollTo.mockClear();

  rowY = 500;
  await fireEvent(screen.getByLabelText("carga"), "focus");
  expect(scrollTo).toHaveBeenCalledWith({ y: 500 - FOCUS_TOP_OFFSET, animated: true });
});

test("linha perto do topo não rola para posição negativa", async () => {
  rowY = 20;
  await render(<RoutinePage><Field /></RoutinePage>);
  await fireEvent(screen.getByLabelText("carga"), "focus");
  await showKeyboard();
  expect(scrollTo).toHaveBeenCalledWith({ y: 0, animated: true });
});

test("se o teclado fecha antes de abrir de vez, o pedido de rolagem é descartado", async () => {
  await render(<RoutinePage><Field /></RoutinePage>);
  await fireEvent(screen.getByLabelText("carga"), "focus");
  await hideKeyboard();
  await showKeyboard();
  expect(scrollTo).not.toHaveBeenCalled();
});

test("com o teclado aberto, ganha espaço no fim para as últimas linhas chegarem ao topo", async () => {
  await render(<RoutinePage><Field /></RoutinePage>);
  const padding = () => (screen.root!.props.contentContainerStyle as { paddingBottom: number }).paddingBottom;
  const closed = padding();
  await showKeyboard();
  expect(padding()).toBeGreaterThan(closed);
  await hideKeyboard();
  expect(padding()).toBe(closed);
});

test.each([
  ["a carga", "Carga (kg) da série 1 de Supino"],
  ["as repetições", "Repetições da série 1 de Supino"],
])("ao digitar %s de uma série, a linha dela vai para o topo", async (_, label) => {
  await render(
    <RoutinePage>
      <SeriesRow index={0} name="Supino" fields={emptySet(1)} disabled={false} onChange={() => {}} />
    </RoutinePage>,
  );
  await fireEvent(screen.getByLabelText(label), "focus");
  await showKeyboard();
  expect(scrollTo).toHaveBeenCalledWith({ y: 300 - FOCUS_TOP_OFFSET, animated: true });
});

test("ao digitar o RPE no painel da série, a linha dela vai para o topo", async () => {
  await render(
    <RoutinePage>
      <SeriesRow index={0} name="Supino" fields={emptySet(1)} disabled={false} onChange={() => {}} />
    </RoutinePage>,
  );
  await fireEvent.press(screen.getByRole("button", { name: "Opções da série 1 de Supino" }));
  await fireEvent(screen.getByLabelText("RPE da série 1 de Supino"), "focus");
  await showKeyboard();
  expect(scrollTo).toHaveBeenCalledWith({ y: 300 - FOCUS_TOP_OFFSET, animated: true });
});
