import { Redirect } from "expo-router";
import { useEffect, useState } from "react";
import { View } from "react-native";

import { requestJson } from "@/api/client";
import { useAuth } from "@/auth/auth-context";
import { ScreenHeader } from "@/components/screen-header";
import { RoutineButton, RoutineCard, RoutinePage, RoutineText, routineStyles } from "@/routines/ui";
import { useTheme } from "@/theme";

import { barFraction, formatSets, sortWeeksNewestFirst, weekLabel, type WeekSets } from "./format";
import { Text } from "@/components/text";

export function WeeklySets() {
  const { token, isLoading } = useAuth();
  if (isLoading) {
    return <RoutinePage><RoutineText>Carregando estatísticas…</RoutineText></RoutinePage>;
  }
  // A rota fica fora das abas: sem login, vai para o login como as abas fazem.
  if (!token) return <Redirect href="/login" />;
  return <AccountStats key={token} token={token} />;
}

function AccountStats({ token }: { token: string }) {
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<{ attempt: number; weeks: WeekSets[] | null }>();
  const [index, setIndex] = useState(0);
  const weeks = result?.attempt === attempt ? result.weeks : undefined;

  useEffect(() => {
    const controller = new AbortController();
    requestJson<WeekSets[]>("/stats/weekly-sets", token, controller.signal).then(
      (data) => {
        if (controller.signal.aborted) return;
        setIndex(0);
        setResult({ attempt, weeks: sortWeeksNewestFirst(data) });
      },
      () => { if (!controller.signal.aborted) setResult({ attempt, weeks: null }); },
    );
    return () => controller.abort();
  }, [token, attempt]);

  const week = weeks?.[index];
  return (
    <RoutinePage>
      <ScreenHeader title="Séries por grupo" subtitle="Músculo principal vale 1 série; o secundário, meia." />
      {weeks === undefined ? <RoutineText>Carregando estatísticas…</RoutineText> : null}
      {weeks === null ? (
        <>
          <RoutineText alert>Não foi possível carregar as estatísticas.</RoutineText>
          <RoutineButton label="Tentar novamente" onPress={() => setAttempt((value) => value + 1)} />
        </>
      ) : null}
      {weeks?.length === 0 ? (
        <RoutineText>Finalize um treino para ver as séries por grupo muscular.</RoutineText>
      ) : null}
      {weeks && week ? (
        <RoutineCard>
          <View style={routineStyles.row}>
            <RoutineButton label="‹" accessibilityLabel="Semana anterior"
              disabled={index === weeks.length - 1} onPress={() => setIndex((value) => value + 1)} />
            <RoutineText heading>{weekLabel(week.week_start)}</RoutineText>
            <RoutineButton label="›" accessibilityLabel="Semana seguinte"
              disabled={index === 0} onPress={() => setIndex((value) => value - 1)} />
          </View>
          <SetsChart groups={week.groups} />
        </RoutineCard>
      ) : null}
    </RoutinePage>
  );
}

function SetsChart({ groups }: { groups: WeekSets["groups"] }) {
  const { colors, radius, fontSize } = useTheme();
  const max = Math.max(0, ...groups.map((item) => item.sets));
  return (
    <View style={{ gap: 10 }}>
      {groups.map((item) => (
        <View key={item.group} accessible accessibilityLabel={`${item.group}: ${formatSets(item.sets)}`}
          style={{ gap: 4 }}>
          <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
            <Text style={{ color: colors.text, fontSize: fontSize.sm, fontWeight: "600" }}>{item.group}</Text>
            <Text style={{ color: colors.textMuted, fontSize: fontSize.sm }}>{formatSets(item.sets)}</Text>
          </View>
          <View style={{ height: 12, borderRadius: radius.sm, backgroundColor: colors.surfaceAlt, overflow: "hidden" }}>
            <View style={{
              width: `${barFraction(item.sets, max) * 100}%`, height: "100%", backgroundColor: colors.accent,
            }} />
          </View>
        </View>
      ))}
    </View>
  );
}
