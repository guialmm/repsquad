import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";

import {
  ApiRequestError,
  getCurrentUser,
  login,
  refreshToken,
  register,
  setAuthToken,
  type AuthUser,
} from "@/api/client";

import { clearSession, loadSession, saveSession, type AuthSession } from "./storage";
import { shouldRefreshToken } from "./token-refresh";

type AuthContextValue = {
  token: string | null;
  user: AuthUser | null;
  isLoading: boolean;
  signIn: (email: string, password: string) => Promise<void>;
  /** Devolve a conta criada, para o que depende dela (ex.: unidade escolhida no cadastro). */
  signUp: (name: string, email: string, password: string) => Promise<AuthUser>;
  signOut: () => Promise<void>;
};

const AuthContext = createContext<AuthContextValue>({
  token: null,
  user: null,
  isLoading: true,
  signIn: async () => {},
  signUp: async () => {
    throw new Error("Cadastro indisponível.");
  },
  signOut: async () => {},
});

/**
 * Troca o token por um novo quando falta pouco para vencer (ADR 0025) e guarda o novo.
 * Sem internet ou com erro do servidor, segue com o token atual e tenta de novo na
 * próxima abertura. Só o 401 (sessão encerrada no meio do caminho) desloga: devolve null.
 */
async function renewIfExpiring(session: AuthSession): Promise<AuthSession | null> {
  if (!shouldRefreshToken(session.token)) return session;
  try {
    const { access_token: token, user } = await refreshToken(session.token);
    const renewed = { token, user };
    await saveSession(renewed);
    return renewed;
  } catch (error) {
    if (error instanceof ApiRequestError && error.status === 401) {
      await clearSession();
      return null;
    }
    return session;
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<AuthSession | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const signingIn = useRef(false);

  const activate = useCallback((next: AuthSession | null) => {
    setAuthToken(next?.token ?? null);
    setSession(next);
  }, []);

  useEffect(() => {
    let active = true;

    async function restoreSession() {
      try {
        const saved = await loadSession();
        if (!active || !saved) return;

        try {
          const user = await getCurrentUser(saved.token);
          const current = await renewIfExpiring({ token: saved.token, user });
          if (active && current) activate(current);
        } catch (error) {
          if (!active) return;
          if (error instanceof ApiRequestError && error.status === 401) {
            await clearSession();
          } else if (
            error instanceof TypeError ||
            (error instanceof Error && error.name === "AbortError") ||
            (error instanceof ApiRequestError && error.status >= 500)
          ) {
            // Mantém a última sessão verificada durante uma indisponibilidade temporária.
            activate(saved);
          }
        }
      } catch {
        // Se o cofre estiver indisponível, segue para a tela de login.
      } finally {
        if (active) setIsLoading(false);
      }
    }

    void restoreSession();
    return () => {
      active = false;
    };
  }, [activate]);

  const authenticate = useCallback(async (request: () => ReturnType<typeof login>) => {
    if (signingIn.current) throw new Error("Autenticação em andamento.");
    signingIn.current = true;
    try {
      const { access_token: token, user } = await request();
      const next = { token, user };
      await saveSession(next);
      activate(next);
      return user;
    } finally {
      signingIn.current = false;
    }
  }, [activate]);

  const signIn = useCallback(
    async (email: string, password: string) => {
      await authenticate(() => login({ email: email.trim(), password }));
    },
    [authenticate],
  );

  const signUp = useCallback(
    (name: string, email: string, password: string) =>
      authenticate(() => register({ name: name.trim(), email: email.trim(), password })),
    [authenticate],
  );

  const signOut = useCallback(async () => {
    await clearSession();
    activate(null);
  }, [activate]);

  return (
    <AuthContext.Provider value={{
      token: session?.token ?? null, user: session?.user ?? null, isLoading, signIn, signUp, signOut,
    }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
