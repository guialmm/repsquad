import { act, renderHook, waitFor } from "@testing-library/react-native";

import { useReloadable } from "@/api/use-reloadable";

test("começa carregando e depois mostra os dados", async () => {
  const load = jest.fn(async () => "ok");
  const { result } = await renderHook(() => useReloadable(load));
  await waitFor(() => expect(result.current.data).toBe("ok"));
  expect(load).toHaveBeenCalledTimes(1);
});

test("devolve null quando falha e carrega de novo com reload", async () => {
  const load = jest.fn().mockRejectedValueOnce(new Error("falhou")).mockResolvedValueOnce("ok");
  const { result } = await renderHook(() => useReloadable(load));
  await waitFor(() => expect(result.current.data).toBeNull());

  await act(async () => result.current.reload());
  await waitFor(() => expect(result.current.data).toBe("ok"));
  expect(load).toHaveBeenCalledTimes(2);
});

test("cancela o pedido ao sair da tela", async () => {
  let signal: AbortSignal | undefined;
  const load = jest.fn((received: AbortSignal) => {
    signal = received;
    return new Promise<string>(() => {});
  });
  const { unmount } = await renderHook(() => useReloadable(load));
  expect(signal?.aborted).toBe(false);
  await act(async () => unmount());
  expect(signal?.aborted).toBe(true);
});
