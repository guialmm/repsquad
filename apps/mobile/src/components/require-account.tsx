import { Redirect } from "expo-router";
import type { ReactNode } from "react";

import { useAuth } from "@/auth/auth-context";
import { LoadingText } from "@/components/loading-text";
import { RoutinePage } from "@/routines/ui";

/**
 * Mostra a tela só com a conta carregada: `children` recebe o token.
 *
 * Enquanto o login é lido, mostra `loading`. Sem login, vai para o login (`redirect`) ou
 * não mostra nada (para telas dentro das abas, que já cuidam disso).
 */
export function RequireAccount({ loading, redirect = true, children }: {
  loading: string;
  redirect?: boolean;
  children: (token: string) => ReactNode;
}) {
  const { token, isLoading } = useAuth();
  if (isLoading) return <RoutinePage><LoadingText>{loading}</LoadingText></RoutinePage>;
  // A rota fica fora das abas: sem login, vai para o login como as abas fazem.
  if (!token) return redirect ? <Redirect href="/login" /> : null;
  return children(token);
}
