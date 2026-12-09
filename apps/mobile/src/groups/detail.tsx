import { router } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";
import { Share, View } from "react-native";

import { ApiRequestError } from "@/api/client";
import { useReloadable } from "@/api/use-reloadable";
import { RequireAccount } from "@/components/require-account";
import { ScreenHeader } from "@/components/screen-header";
import { RoutineButton, RoutineCard, RoutinePage, RoutineText } from "@/routines/ui";
import { useTheme } from "@/theme";

import { getGroup, getGroupWeek, leaveGroup, type Group, type GroupWeek } from "./api";
import { GroupRanking } from "./ranking";
import { goalProgress, streakText, weekRange, workoutsText } from "./week";
import { Text } from "@/components/text";
import { LoadingText } from "@/components/loading-text";

type Loaded = { group: Group; week: GroupWeek };

export function GroupDetail({ id }: { id: number }) {
  return (
    <RequireAccount loading="Carregando grupo…">
      {(token) => <AccountGroup key={`${token}-${id}`} id={id} token={token} />}
    </RequireAccount>
  );
}

/** O grupo e a semana dele; "missing" se o grupo não existe ou a pessoa saiu (404). */
async function loadGroup(id: number, token: string, signal: AbortSignal): Promise<Loaded | "missing"> {
  try {
    const [group, week] = await Promise.all([getGroup(id, token, signal), getGroupWeek(id, token, signal)]);
    return { group, week };
  } catch (error) {
    if (error instanceof ApiRequestError && error.status === 404) return "missing";
    throw error;
  }
}

function AccountGroup({ id, token }: { id: number; token: string }) {
  const [confirmLeave, setConfirmLeave] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [leaveError, setLeaveError] = useState<string | null>(null);
  const leaveRequest = useRef<AbortController | null>(null);
  const { data: loaded, reload } = useReloadable(
    useCallback((signal: AbortSignal) => loadGroup(id, token, signal), [id, token]),
  );
  const data = loaded === null ? "failed" : loaded;

  useEffect(() => () => leaveRequest.current?.abort(), []);

  async function leave() {
    if (leaveRequest.current) return;
    const controller = new AbortController();
    leaveRequest.current = controller;
    setLeaving(true);
    setLeaveError(null);
    try {
      await leaveGroup(id, token, controller.signal);
      if (!controller.signal.aborted) router.back();
    } catch {
      if (!controller.signal.aborted) {
        setLeaveError("Não foi possível sair do grupo. Tente novamente.");
        setLeaving(false);
      }
    } finally {
      leaveRequest.current = null;
    }
  }

  if (data === undefined) return <RoutinePage><LoadingText>Carregando grupo…</LoadingText></RoutinePage>;
  if (data === "missing") {
    return (
      <RoutinePage>
        <RoutineText alert>Este grupo não existe mais ou você saiu dele.</RoutineText>
      </RoutinePage>
    );
  }
  if (data === "failed") {
    return (
      <RoutinePage>
        <RoutineText alert>Não foi possível carregar o grupo.</RoutineText>
        <RoutineButton label="Tentar novamente" onPress={reload} />
      </RoutinePage>
    );
  }

  const { group, week } = data;
  return (
    <RoutinePage>
      <ScreenHeader title={group.name} subtitle={`Semana de ${weekRange(week.week_start, week.week_end)}`} />
      <WeekCard week={week} />
      <GroupRanking groupId={group.id} token={token} />
      <RoutineCard>
        <RoutineText heading>Convite</RoutineText>
        <RoutineText>{`Código: ${group.invite_code}`}</RoutineText>
        <RoutineButton label="Compartilhar convite" primary onPress={() => void Share.share({
          message: `Entra no meu grupo "${group.name}" no RepSquad: Perfil → Modo turma → Entrar com código → ${group.invite_code}`,
        })} />
      </RoutineCard>
      <RoutineCard>
        <RoutineText heading>{`Membros (${group.members.length})`}</RoutineText>
        {group.members.map((member) => (
          <RoutineText key={member.user_id}>{member.name}</RoutineText>
        ))}
      </RoutineCard>
      {confirmLeave ? (
        <RoutineCard>
          <RoutineText heading>{`Sair de ${group.name}?`}</RoutineText>
          <RoutineText>
            {group.members.length <= 1
              ? "Você é a última pessoa do grupo. Ao sair, o grupo é encerrado e o código de convite para de valer."
              : "Para voltar depois, é só entrar de novo com o código."}
          </RoutineText>
          {leaveError ? <RoutineText alert>{leaveError}</RoutineText> : null}
          <RoutineButton label="Confirmar saída" primary disabled={leaving} onPress={() => void leave()} />
          <RoutineButton label="Cancelar" disabled={leaving} onPress={() => setConfirmLeave(false)} />
        </RoutineCard>
      ) : (
        <RoutineButton label="Sair do grupo" onPress={() => setConfirmLeave(true)} />
      )}
    </RoutinePage>
  );
}

function WeekCard({ week }: { week: GroupWeek }) {
  const { colors, radius } = useTheme();
  const progress = goalProgress(week.workouts, week.weekly_goal);
  return (
    <RoutineCard>
      <RoutineText heading>Meta da semana</RoutineText>
      <Text style={{ color: colors.text, fontSize: 28, fontWeight: "700" }}>
        {`${week.workouts} de ${workoutsText(week.weekly_goal)}`}
      </Text>
      <View
        accessible
        accessibilityRole="progressbar"
        accessibilityLabel={`Meta da semana: ${week.workouts} de ${workoutsText(week.weekly_goal)}`}
        accessibilityValue={{ min: 0, max: week.weekly_goal, now: Math.min(week.workouts, week.weekly_goal) }}
        style={{ height: 10, borderRadius: radius.sm, backgroundColor: colors.surfaceAlt, overflow: "hidden" }}
      >
        <View style={{ width: `${progress * 100}%`, height: "100%", backgroundColor: colors.accent }} />
      </View>
      {week.goal_reached ? <Text style={{ color: colors.success, fontWeight: "700" }}>Meta batida!</Text> : null}
      <RoutineText>{streakText(week.streak_weeks)}</RoutineText>
      {week.members.map((member) => (
        <RoutineText key={member.user_id}>{`${member.name}: ${workoutsText(member.workouts)}`}</RoutineText>
      ))}
    </RoutineCard>
  );
}
