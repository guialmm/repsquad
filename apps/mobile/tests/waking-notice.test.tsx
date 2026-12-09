/**
 * Aviso de "servidor acordando" (#202): a API grátis do Render dorme e leva cerca de
 * 1 minuto para acordar. Depois de WAKING_DELAY_MS carregando, o app avisa em vez de
 * mostrar só "Carregando…".
 */
import { act, render, screen } from "@testing-library/react-native";
import { Text } from "react-native";

import { WAKING_DELAY_MS, WAKING_MESSAGE, useSlowLoading } from "@/api/waking";
import { AuthSubmit } from "@/components/auth-form";
import { LoadingText } from "@/components/loading-text";
import { ScreenStatus } from "@/components/screen-status";

beforeEach(() => jest.useFakeTimers());
afterEach(() => jest.useRealTimers());

async function wait(ms: number) {
  await act(async () => { jest.advanceTimersByTime(ms); });
}

function Probe({ loading }: { loading: boolean }) {
  return <Text>{useSlowLoading(loading) ? "devagar" : "normal"}</Text>;
}

test("o hook só liga depois do prazo e desliga quando o carregamento termina", async () => {
  const view = await render(<Probe loading />);
  await wait(WAKING_DELAY_MS - 1);
  expect(screen.getByText("normal")).toBeOnTheScreen();

  await wait(1);
  expect(screen.getByText("devagar")).toBeOnTheScreen();

  await view.rerender(<Probe loading={false} />);
  expect(screen.getByText("normal")).toBeOnTheScreen();

  // Um carregamento novo começa a contar do zero.
  await view.rerender(<Probe loading />);
  expect(screen.getByText("normal")).toBeOnTheScreen();
  await wait(WAKING_DELAY_MS);
  expect(screen.getByText("devagar")).toBeOnTheScreen();
});

test("a tela de carregamento avisa que o servidor está acordando e some com os dados", async () => {
  const view = await render(<ScreenStatus loadingLabel="Carregando histórico" />);
  expect(screen.queryByText(WAKING_MESSAGE)).toBeNull();

  await wait(WAKING_DELAY_MS);
  expect(screen.getByText(WAKING_MESSAGE)).toBeOnTheScreen();
  expect(screen.getByLabelText("Carregando histórico")).toBeOnTheScreen();

  await view.rerender(<Text>Treinos</Text>);
  expect(screen.queryByText(WAKING_MESSAGE)).toBeNull();
});

test("o texto de carregamento vira o aviso depois do prazo", async () => {
  await render(<LoadingText>Carregando rotinas…</LoadingText>);
  expect(screen.getByText("Carregando rotinas…")).toBeOnTheScreen();

  await wait(WAKING_DELAY_MS);
  expect(screen.getByText(WAKING_MESSAGE)).toBeOnTheScreen();
  expect(screen.queryByText("Carregando rotinas…")).toBeNull();
});

test("o botão de entrar avisa quando o login demora", async () => {
  const props = { label: "Entrar", error: null, onPress: () => {} };
  const view = await render(<AuthSubmit {...props} submitting />);
  await wait(WAKING_DELAY_MS);
  expect(screen.getByText(WAKING_MESSAGE)).toBeOnTheScreen();

  await view.rerender(<AuthSubmit {...props} submitting={false} />);
  expect(screen.queryByText(WAKING_MESSAGE)).toBeNull();
});
