import * as SecureStore from "expo-secure-store";
import { Platform } from "react-native";

import type { AuthUser } from "@/api/client";

const SESSION_KEY = "repsquad_auth_session";
const LEGACY_TOKEN_KEY = "repsquad_auth_token";
const LEGACY_USER_KEY = "repsquad_auth_user";

export type AuthSession = { token: string; user: AuthUser };

let webSession: AuthSession | null = null;

export async function saveSession(session: AuthSession): Promise<void> {
  if (Platform.OS === "web") {
    webSession = session;
    return;
  }
  await SecureStore.setItemAsync(SESSION_KEY, JSON.stringify(session));
}

export async function loadSession(): Promise<AuthSession | null> {
  if (Platform.OS === "web") return webSession;
  const raw = await SecureStore.getItemAsync(SESSION_KEY);
  if (!raw) {
    // Versões anteriores guardavam a sessão de demonstração em chaves separadas.
    if (await SecureStore.getItemAsync(LEGACY_TOKEN_KEY)) {
      await SecureStore.deleteItemAsync(LEGACY_USER_KEY);
      await SecureStore.deleteItemAsync(LEGACY_TOKEN_KEY);
    }
    return null;
  }

  try {
    const session = JSON.parse(raw) as Partial<AuthSession> | null;
    if (
      typeof session?.token === "string" && session.token &&
      typeof session.user?.id === "number" &&
      typeof session.user.name === "string" &&
      typeof session.user.email === "string"
    ) {
      return { token: session.token, user: session.user };
    }
  } catch {
    // Uma sessão local inválida não pode ser restaurada.
  }
  return null;
}

export async function clearSession(): Promise<void> {
  if (Platform.OS === "web") {
    webSession = null;
    return;
  }
  await SecureStore.deleteItemAsync(SESSION_KEY);
}
