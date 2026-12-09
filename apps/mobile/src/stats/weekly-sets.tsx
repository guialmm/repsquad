import { useCallback, useState } from "react";
import { View } from "react-native";

import { requestJson } from "@/api/client";
import { useReloadable } from "@/api/use-reloadable";
import { RequireAccount } from "@/components/require-account";
import { ScreenHeader } from "@/components/screen-header";
import { RoutineButton, RoutineCard, RoutinePage, RoutineText, routineStyles } from "@/routines/ui";
import { useTheme } from "@/theme";

import { barFraction, formatSets, sortWeeksNewestFirst, weekLabel, type WeekSets } from "./format";
import { Text } from "@/components/text";
import { LoadingText } from "@/components/loading-text";

export function WeeklySets() {
  return (
    <RequireAccount loading="Carregando estatísticas…">
      {(token) => <AccountStats key={token} token={token} />}
    </RequireAccount>
  );
}

function AccountStats({ token }: { token: string }) {
  const [index, setIndex] = useState(0);
  const { data: weeks, reload } = useReloadable(useCallback(
    async (signal: AbortSignal) =>
      sortWeeksNewestFirst(await requestJson<WeekSets[]>("/stats/weekly-sets", token, signal)),
    [token],
  ));

  function retry() {
    setIndex(0);
    reload();
  }

  const week = weeks?.[index];
  return (
    <RoutinePage>
      <ScreenHeader title="Séries por grupo" subtitle="Músculo principal vale 1 série; o secundário, meia." />
      {weeks === undefined ? <LoadingText>Carregando estatísticas…</LoadingText> : null}
      {weeks === null ? (
        <>
          <RoutineText alert>Não foi possível carregar as estatísticas.</RoutineText>
          <RoutineButton label="Tentar novamente" onPress={retry} />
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
