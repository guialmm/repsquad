/**
 * Renderiza uma tela com os mesmos providers do app (login e status da API).
 *
 *   await renderScreen(<ProfileScreen />, { user: { id: 1, name: "Gui", email: "gui@exemplo.com" } });
 *   expect(await screen.findByText("API: conectada")).toBeOnTheScreen();
 *
 * Com `user`, a tela abre com essa pessoa já logada; sem `user`, ninguém está logado.
 * As chamadas à API vêm do mockApi (tests/helpers/mock-api.ts): combine antes de renderizar.
 */
import { render, screen } from "@testing-library/react-native";
import type { ReactElement, ReactNode } from "react";

import type { AuthUser } from "@/api/client";
import { ApiHealthProvider } from "@/api/health-context";
import { AuthProvider } from "@/auth/auth-context";
import { saveSession } from "@/auth/storage";

function AppProviders({ children }: { children: ReactNode }) {
  return (
    <AuthProvider>
      <ApiHealthProvider>{children}</ApiHealthProvider>
    </AuthProvider>
  );
}

export async function renderScreen(ui: ReactElement, { user }: { user?: AuthUser } = {}) {
  if (user) {
    await saveSession({ token: "token-de-teste", user });
  }
  const result = await render(ui, { wrapper: AppProviders });
  if (user) {
    // Espera o AuthProvider terminar de ler a sessão salva.
    await screen.findByText(user.name);
  }
  return result;
}
