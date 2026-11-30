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
  register,
  setAuthToken,
  type AuthUser,
} from "@/api/client";

import { clearSession, loadSession, saveSession, type AuthSession } from "./storage";

type AuthContextValue = {
  token: string | null;
  user: AuthUser | null;
  isLoading: boolean;
  signIn: (email: string, password: string) => Promise<void>;
  signUp: (name: string, email: string, password: string) => Promise<void>;
  signOut: () => Promise<void>;
};

const AuthContext = createContext<AuthContextValue>({
  token: null,
  user: null,
  isLoading: true,
  signIn: async () => {},
  signUp: async () => {},
  signOut: async () => {},
});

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
          if (active) activate({ token: saved.token, user });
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
    } finally {
      signingIn.current = false;
    }
  }, [activate]);

  const signIn = useCallback(
    (email: string, password: string) => authenticate(() => login({ email: email.trim(), password })),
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
