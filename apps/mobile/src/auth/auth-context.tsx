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

import { saveBiometricPreference } from "./biometrics";
import { clearSession, loadSession, saveSession, type AuthSession } from "./storage";
import { shouldRefreshToken } from "./token-refresh";

type AuthContextValue = {
  token: string | null;
  user: AuthUser | null;
  isLoading: boolean;
  freshAuthentication?: boolean;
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

type ActiveSession = AuthSession & { freshAuthentication?: boolean };

/**
 * Pede um token novo para a API (ADR 0024). Sem internet ou com erro do servidor, o
 * resultado é "keep": segue com o token atual e tenta de novo na próxima abertura. Só o
 * 401 (sessão encerrada no meio do caminho) é "ended", e desloga.
 */
async function requestRenewal(session: AuthSession): Promise<AuthSession | "keep" | "ended"> {
  try {
    const { access_token: token, user } = await refreshToken(session.token);
    return { token, user };
  } catch (error) {
    return error instanceof ApiRequestError && error.status === 401 ? "ended" : "keep";
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<ActiveSession | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const signingIn = useRef(false);

  // Token da sessão aberta agora: a renovação só vale se a pessoa ainda está nela.
  const currentToken = useRef<string | null>(null);

  const activate = useCallback((next: ActiveSession | null) => {
    currentToken.current = next?.token ?? null;
    setAuthToken(next?.token ?? null);
    setSession(next);
  }, []);

  useEffect(() => {
    let active = true;

    /**
     * Renova em segundo plano, depois de o app já ter aberto: uma API lenta (o Render
     * acordando) não segura a tela de carregamento. Se a pessoa saiu ou entrou em outra
     * conta enquanto esperava, a resposta é ignorada.
     */
    async function renew(opened: AuthSession) {
      const result = await requestRenewal(opened);
      const stillOpen = () => active && currentToken.current === opened.token;
      if (result === "keep" || !stillOpen()) return;
      if (result === "ended") {
        await clearSession();
        // Como no 401 ao abrir: a sessão acabou, e a biometria dela também.
        await saveBiometricPreference(opened.user.id, false).catch(() => {});
        if (stillOpen()) activate(null);
        return;
      }
      await saveSession(result);
      if (stillOpen()) activate(result);
    }

    async function restoreSession() {
      try {
        const saved = await loadSession();
        if (!active || !saved) return;

        try {
          const user = await getCurrentUser(saved.token);
          if (!active) return;
          const opened = { token: saved.token, user };
          activate(opened);
          if (shouldRefreshToken(opened.token)) {
            // Falha ao guardar o token novo: segue com o atual e tenta na próxima abertura.
            void renew(opened).catch(() => {});
          }
        } catch (error) {
          if (!active) return;
          if (error instanceof ApiRequestError && error.status === 401) {
            await clearSession();
            // A sessão inválida já foi apagada. A limpeza da preferência é independente.
            await saveBiometricPreference(saved.user.id, false).catch(() => {});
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
      activate({ ...next, freshAuthentication: true });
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
    if (session) await saveBiometricPreference(session.user.id, false).catch(() => {});
  }, [activate, session]);

  return (
    <AuthContext.Provider value={{
      token: session?.token ?? null, user: session?.user ?? null, isLoading, signIn, signUp, signOut,
      freshAuthentication: session?.freshAuthentication,
    }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
