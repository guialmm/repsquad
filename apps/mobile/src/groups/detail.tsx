import { Redirect, router } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { Share, View } from "react-native";

import { ApiRequestError } from "@/api/client";
import { useAuth } from "@/auth/auth-context";
import { ScreenHeader } from "@/components/screen-header";
import { RoutineButton, RoutineCard, RoutinePage, RoutineText } from "@/routines/ui";
import { useTheme } from "@/theme";

import { getGroup, getGroupWeek, leaveGroup, type Group, type GroupWeek } from "./api";
import { GroupRanking } from "./ranking";
import { goalProgress, streakText, weekRange, workoutsText } from "./week";
import { Text } from "@/components/text";

type Loaded = { group: Group; week: GroupWeek };
type Result = { revision: number; data: Loaded | "missing" | "failed" };

export function GroupDetail({ id }: { id: number }) {
  const { token, isLoading } = useAuth();
  if (isLoading) return <RoutinePage><RoutineText>Carregando grupo…</RoutineText></RoutinePage>;
  // A rota fica fora das abas: sem login, vai para o login como as abas fazem.
  if (!token) return <Redirect href="/login" />;
  return <AccountGroup key={`${token}-${id}`} id={id} token={token} />;
}

function AccountGroup({ id, token }: { id: number; token: string }) {
  const [revision, setRevision] = useState(0);
  const [result, setResult] = useState<Result>();
  const [confirmLeave, setConfirmLeave] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [leaveError, setLeaveError] = useState<string | null>(null);
  const leaveRequest = useRef<AbortController | null>(null);
  const data = result?.revision === revision ? result.data : undefined;

  useEffect(() => {
    const controller = new AbortController();
    Promise.all([getGroup(id, token, controller.signal), getGroupWeek(id, token, controller.signal)]).then(
      ([group, week]) => { if (!controller.signal.aborted) setResult({ revision, data: { group, week } }); },
      (error) => {
        if (controller.signal.aborted) return;
        const missing = error instanceof ApiRequestError && error.status === 404;
        setResult({ revision, data: missing ? "missing" : "failed" });
      },
    );
    return () => controller.abort();
  }, [id, token, revision]);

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

  if (data === undefined) return <RoutinePage><RoutineText>Carregando grupo…</RoutineText></RoutinePage>;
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
        <RoutineButton label="Tentar novamente" onPress={() => setRevision((value) => value + 1)} />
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
