/**
 * Exemplo de teste de componente (modelo para copiar nas telas).
 *
 * Receita:
 * 1. combine as respostas da API com o mockApi;
 * 2. renderize a tela com o renderScreen (já com login e status da API);
 * 3. procure o que a pessoa vê: botões com getByRole("button", { name }), textos com
 *    getByText, e findBy* para o que aparece depois (resposta da API);
 * 4. toque com o userEvent (sempre com await) e confira o que mudou.
 */
import { act, fireEvent, screen, userEvent } from "@testing-library/react-native";
import { router } from "expo-router";
import * as SecureStore from "expo-secure-store";

import { API_URL } from "@/api/client";
import { HEALTH_RETRIES, HEALTH_RETRY_DELAY_MS } from "@/api/health-context";

import ProfileScreen from "@/app/(tabs)/profile";
import { loadSession } from "@/auth/storage";

import { mockApi, mockApiHanging, mockApiOffline } from "./helpers/mock-api";
import { renderScreen } from "./helpers/render-screen";

jest.mock("expo-router", () => ({ router: { push: jest.fn() } }));

const GUI = { id: 1, name: "Gui", email: "gui@exemplo.com" };

test("o botão Modo turma abre a tela dos grupos", async () => {
  mockApi({ "GET /health": { body: { status: "ok" } }, "GET /me": { body: GUI } });
  await renderScreen(<ProfileScreen />, { user: GUI });
  await screen.findByText("API: conectada");

  await userEvent.press(screen.getByRole("button", { name: "Modo turma" }));

  expect(router.push).toHaveBeenCalledWith("/groups");
});

test("mostra quem está logado e a API conectada", async () => {
  mockApi({ "GET /health": { body: { status: "ok" } }, "GET /me": { body: GUI } });

  await renderScreen(<ProfileScreen />, { user: GUI });

  expect(screen.getByText("gui@exemplo.com")).toBeOnTheScreen();
  expect(await screen.findByText("API: conectada")).toBeOnTheScreen();
  expect(screen.getByRole("button", { name: "Verificar novamente" })).toBeOnTheScreen();
});

/** Passa pelas novas tentativas automáticas do /health (#202), com timers falsos. */
async function runHealthRetries() {
  for (let attempt = 0; attempt < HEALTH_RETRIES; attempt += 1) {
    await act(async () => { jest.advanceTimersByTime(HEALTH_RETRY_DELAY_MS); });
  }
}

function healthCalls(api: jest.SpyInstance) {
  return api.mock.calls.filter(([url]) => url === `${API_URL}/health`).length;
}

describe("com timers falsos", () => {
  beforeEach(() => jest.useFakeTimers());
  afterEach(() => jest.useRealTimers());

  test("mostra 'sem conexão' só depois de tentar de novo sozinho", async () => {
    const api = mockApiOffline();

    await renderScreen(<ProfileScreen />, { user: GUI });

    // A primeira falha não vira "sem conexão": a API pode estar acordando.
    await act(async () => {});
    expect(screen.getByText("API: verificando")).toBeOnTheScreen();
    await runHealthRetries();
    expect(await screen.findByText("API: sem conexão")).toBeOnTheScreen();
    expect(healthCalls(api)).toBe(1 + HEALTH_RETRIES);
  });

  test("a API que acorda durante as tentativas aparece como conectada", async () => {
    let failures = 1;
    const api = mockApi({
      "GET /me": { body: GUI },
      "GET /health": async () => {
        if (failures-- > 0) throw new TypeError("Network request failed");
        return Response.json({ status: "ok" });
      },
    });

    await renderScreen(<ProfileScreen />, { user: GUI });
    await act(async () => {});
    expect(screen.getByText("API: verificando")).toBeOnTheScreen();

    await act(async () => { jest.advanceTimersByTime(HEALTH_RETRY_DELAY_MS); });
    expect(await screen.findByText("API: conectada")).toBeOnTheScreen();
    expect(screen.queryByText("API: sem conexão")).toBeNull();
    expect(healthCalls(api)).toBe(2);
  });

  test("'Verificar novamente' chama a API de novo e atualiza o status", async () => {
    const api = mockApiOffline();
    await renderScreen(<ProfileScreen />, { user: GUI });
    await runHealthRetries();
    await screen.findByText("API: sem conexão");

    mockApi({ "GET /health": { body: { status: "ok" } }, "GET /me": { body: GUI } });
    await fireEvent.press(screen.getByRole("button", { name: "Verificar novamente" }));

    expect(await screen.findByText("API: conectada")).toBeOnTheScreen();
    expect(healthCalls(api)).toBe(2 + HEALTH_RETRIES);
  });
});

test("enquanto verifica, não mostra o botão de verificar de novo", async () => {
  mockApiHanging();

  await renderScreen(<ProfileScreen />);

  expect(screen.getByText("API: verificando")).toBeOnTheScreen();
  expect(screen.queryByRole("button", { name: "Verificar novamente" })).not.toBeOnTheScreen();
});

test("'Sair da conta' apaga a sessão salva no celular", async () => {
  const user = userEvent.setup();
  mockApi({ "GET /health": { body: { status: "ok" } }, "GET /me": { body: GUI } });
  await renderScreen(<ProfileScreen />, { user: GUI });
  await screen.findByText("API: conectada");

  await user.press(screen.getByRole("button", { name: "Sair da conta" }));

  expect(await screen.findByText("Perfil")).toBeOnTheScreen(); // sem usuário, volta ao título padrão
  expect(await loadSession()).toBeNull();
});

test("mostra um aviso e mantém a sessão se não puder apagar do cofre", async () => {
  mockApi({ "GET /health": { body: { status: "ok" } }, "GET /me": { body: GUI } });
  await renderScreen(<ProfileScreen />, { user: GUI });
  jest.spyOn(SecureStore, "deleteItemAsync").mockRejectedValueOnce(new Error("Cofre indisponível"));

  await userEvent.setup().press(screen.getByRole("button", { name: "Sair da conta" }));

  expect(await screen.findByText("Não foi possível sair da conta. Tente novamente.")).toBeOnTheScreen();
  expect(await loadSession()).toEqual({ token: "token-de-teste", user: GUI });
});
