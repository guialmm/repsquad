import { router, type Href } from "expo-router";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { SafeAreaView } from "react-native-safe-area-context";

import { requestEmpty } from "@/api/client";
import { BrandLoading } from "@/components/brand-loading";
import { ScreenHeader } from "@/components/screen-header";
import { usePreferences } from "@/preferences/preferences-context";
import type { WeightUnit } from "@/preferences/units";
import { RoutineButton, RoutineCard, RoutinePage, RoutineText } from "@/routines/ui";
import { useTheme } from "@/theme";
import { requestRestNotificationPermission } from "@/workouts/rest-notification";
import { getLocalStorage } from "@/workouts/storage";

const IMPORT: Href = { pathname: "/routines", params: { action: "import" } };

export function FirstRun({ ownerId, token, children }: {
  ownerId: number; token: string; children: ReactNode;
}) {
  const key = `onboarding:${ownerId}`;
  const { preferences, saveOnboardingUnit } = usePreferences();
  const { colors } = useTheme();
  const [status, setStatus] = useState<"loading" | "show" | "done">("loading");
  const [destination, setDestination] = useState<Href>();
  const [step, setStep] = useState(0);
  const [unit, setUnit] = useState<WeightUnit>();
  const [busy, setBusy] = useState(false);
  const working = useRef(false);
  const [error, setError] = useState<string>();

  useEffect(() => {
    let active = true;
    async function load() {
      try {
        const completed = await getLocalStorage().getItemAsync(key);
        if (active) setStatus(completed === "done" ? "done" : "show");
      } catch {
        // A configuração inicial não impede o uso do app se o armazenamento falhar.
        if (active) setStatus("done");
      }
    }
    void load();
    return () => { active = false; };
  }, [key]);

  useEffect(() => {
    if (status === "done" && destination) router.navigate(destination);
  }, [destination, status]);

  async function run(work: () => Promise<void>, failure: string) {
    if (working.current) return;
    working.current = true;
    setBusy(true);
    setError(undefined);
    try {
      await work();
    } catch {
      setError(failure);
    } finally {
      working.current = false;
      setBusy(false);
    }
  }

  async function finish(next?: Href) {
    try {
      await getLocalStorage().setItemAsync(key, "done");
    } catch {
      // A conclusão pode voltar a aparecer na próxima abertura se o celular não gravar.
    }
    setDestination(next);
    setStatus("done");
  }

  function next() {
    setError(undefined);
    setStep((value) => value + 1);
  }

  if (status === "loading") return <BrandLoading />;
  if (status === "done") return children;

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: colors.background }}>
      <RoutinePage>
        {step === 0 ? (
          <>
            <ScreenHeader brand title="Boas-vindas ao RepSquad"
              subtitle="Registre suas séries, acompanhe o descanso e veja seu progresso." />
            <RoutineCard>
              <RoutineText heading>Unidade de carga</RoutineText>
              <RoutineButton label="Quilos (kg)" selected={(unit ?? preferences.weight_unit) === "kg"}
                disabled={busy} onPress={() => setUnit("kg")} />
              <RoutineButton label="Libras (lb)" selected={(unit ?? preferences.weight_unit) === "lb"}
                disabled={busy} onPress={() => setUnit("lb")} />
            </RoutineCard>
            <RoutineButton primary label="Continuar" disabled={busy} onPress={() => void run(async () => {
              if (unit !== undefined) await saveOnboardingUnit(unit);
              next();
            }, "Não foi possível salvar a unidade. Tente novamente ou pule a configuração.")} />
          </>
        ) : step === 1 ? (
          <>
            <ScreenHeader title="Aviso de descanso"
              subtitle="Permita notificações para receber um aviso quando o descanso acabar, mesmo com o app em segundo plano." />
            <RoutineButton primary label="Permitir avisos" disabled={busy} onPress={() => void run(async () => {
              await requestRestNotificationPermission();
              next();
            }, "Não foi possível pedir a permissão. Tente novamente ou continue sem avisos.")} />
            <RoutineButton label="Agora não" quiet disabled={busy} onPress={next} />
          </>
        ) : (
          <>
            <ScreenHeader title="Seu primeiro treino" />
            <RoutineButton primary label="Importar ficha por texto" disabled={busy}
              onPress={() => void run(() => finish(IMPORT), "")} />
            <RoutineCard>
              <RoutineText heading>ABC iniciante</RoutineText>
              <RoutineText>Três rotinas prontas para começar na academia.</RoutineText>
              <RoutineButton label="Usar ficha ABC iniciante" disabled={busy} onPress={() => void run(async () => {
                await requestEmpty("/routine-templates/abc-iniciante/use", token, new AbortController().signal, {
                  method: "POST",
                });
                await finish("/routines");
              }, "Não foi possível copiar a ficha. Confira suas fichas antes de tentar novamente.")} />
            </RoutineCard>
          </>
        )}
        {error ? <RoutineText alert>{error}</RoutineText> : null}
        <RoutineButton label="Pular configuração" quiet disabled={busy}
          onPress={() => void run(() => finish(), "")} />
      </RoutinePage>
    </SafeAreaView>
  );
}
