import { WAKING_MESSAGE, useSlowLoading } from "@/api/waking";
import { RoutineText } from "@/routines/ui";

/** Texto de "Carregando…" que vira o aviso de servidor acordando quando demora (#202). */
export function LoadingText({ children }: { children: string }) {
  const slow = useSlowLoading(true);
  return <RoutineText>{slow ? WAKING_MESSAGE : children}</RoutineText>;
}
