import { Redirect, router, useFocusEffect } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";

import { ApiRequestError } from "@/api/client";
import { useAuth } from "@/auth/auth-context";
import { AuthField } from "@/components/auth-field";
import { FlyerHeading } from "@/components/flyer-heading";
import { RoutineButton, RoutineCard, RoutinePage, RoutineText } from "@/routines/ui";

import { createGroup, joinGroup, listGroups, type Group, type GroupSummary } from "./api";
import {
  DEFAULT_WEEKLY_GOAL, GROUP_NAME_MAX_LENGTH, isValidInviteCode, normalizeInviteCode,
  parseWeeklyGoal,
} from "./form";

type Form = "create" | "join" | null;

export function GroupsHome() {
  const { token, isLoading } = useAuth();
  if (isLoading) return <RoutinePage><RoutineText>Carregando grupos…</RoutineText></RoutinePage>;
  // A rota fica fora das abas: sem login, vai para o login como as abas fazem.
  return token ? <AccountGroups key={token} token={token} /> : <Redirect href="/login" />;
}

function joinErrorMessage(error: unknown) {
  if (error instanceof ApiRequestError && error.status === 404) {
    return "Código não encontrado. Confira com quem te convidou.";
  }
  if (error instanceof ApiRequestError && error.status === 409) return "Esse grupo está cheio.";
  return "Não foi possível entrar no grupo. Tente novamente.";
}

function AccountGroups({ token }: { token: string }) {
  const [revision, setRevision] = useState(0);
  const [result, setResult] = useState<{ revision: number; groups: GroupSummary[] | null }>();
  const [form, setForm] = useState<Form>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const mutation = useRef<AbortController | null>(null);
  const groups = result?.revision === revision ? result.groups : undefined;

  useEffect(() => {
    const controller = new AbortController();
    listGroups(token, controller.signal).then(
      (data) => { if (!controller.signal.aborted) setResult({ revision, groups: data }); },
      () => { if (!controller.signal.aborted) setResult({ revision, groups: null }); },
    );
    return () => controller.abort();
  }, [token, revision]);

  useEffect(() => () => mutation.current?.abort(), []);

  // Ao voltar do detalhe (ex.: depois de sair do grupo), a lista pode ter mudado.
  const focusedOnce = useRef(false);
  useFocusEffect(useCallback(() => {
    if (focusedOnce.current) setRevision((value) => value + 1);
    focusedOnce.current = true;
  }, []));

  function open(next: Form) {
    if (mutation.current) return;
    setError(null);
    setForm(next);
  }

  async function submit(work: (signal: AbortSignal) => Promise<Group>, message: (e: unknown) => string) {
    if (mutation.current) return;
    const controller = new AbortController();
    mutation.current = controller;
    setError(null);
    setSaving(true);
    try {
      const group = await work(controller.signal);
      if (!controller.signal.aborted) {
        setForm(null);
        router.push(`/groups/${group.id}`);
      }
    } catch (failure) {
      if (!controller.signal.aborted) setError(message(failure));
    } finally {
      mutation.current = null;
      if (!controller.signal.aborted) setSaving(false);
    }
  }

  return (
    <RoutinePage>
      <FlyerHeading title="Modo turma" subtitle="Treine junto: meta da semana e ranking do grupo." />
      {groups === undefined ? <RoutineText>Carregando grupos…</RoutineText> : null}
      {groups === null ? (
        <>
          <RoutineText alert>Não foi possível carregar os grupos.</RoutineText>
          <RoutineButton label="Tentar novamente" onPress={() => setRevision((value) => value + 1)} />
        </>
      ) : null}
      {groups ? (
        <>
          {groups.length === 0 ? (
            <RoutineText>Você ainda não está em nenhum grupo.</RoutineText>
          ) : null}
          {groups.map((group) => (
            <RoutineCard key={group.id}>
              <RoutineText heading>{group.name}</RoutineText>
              <RoutineText>
                {`Meta: ${group.weekly_goal} treinos por semana · Convite: ${group.invite_code}`}
              </RoutineText>
              <RoutineButton label="Ver grupo" accessibilityLabel={`Abrir grupo ${group.name}`}
                onPress={() => router.push(`/groups/${group.id}`)} />
            </RoutineCard>
          ))}
          {form === "create" ? (
            <CreateForm saving={saving} error={error} onCancel={() => open(null)}
              onSave={(data) => void submit(
                (signal) => createGroup(data, token, signal),
                () => "Não foi possível criar o grupo. Tente novamente.",
              )} />
          ) : form === "join" ? (
            <JoinForm saving={saving} error={error} onCancel={() => open(null)}
              onJoin={(code) => void submit(
                (signal) => joinGroup(code, token, signal), joinErrorMessage,
              )} />
          ) : (
            <>
              <RoutineButton label="Criar grupo" primary onPress={() => open("create")} />
              <RoutineButton label="Entrar com código" onPress={() => open("join")} />
            </>
          )}
        </>
      ) : null}
    </RoutinePage>
  );
}

function CreateForm({ saving, error, onCancel, onSave }: {
  saving: boolean;
  error: string | null;
  onCancel: () => void;
  onSave: (data: { name: string; weekly_goal: number }) => void;
}) {
  const [name, setName] = useState("");
  const [goalText, setGoalText] = useState(String(DEFAULT_WEEKLY_GOAL));
  const goal = parseWeeklyGoal(goalText);
  return (
    <RoutineCard>
      <RoutineText heading>Novo grupo</RoutineText>
      <AuthField label="Nome do grupo" accessibilityLabel="Nome do grupo" value={name}
        maxLength={GROUP_NAME_MAX_LENGTH} editable={!saving} onChangeText={setName} />
      <AuthField label="Meta de treinos por semana" accessibilityLabel="Meta de treinos por semana"
        value={goalText} keyboardType="number-pad" maxLength={3} editable={!saving}
        onChangeText={setGoalText} />
      <RoutineText>Somando os treinos de todo mundo do grupo.</RoutineText>
      {goal === null ? <RoutineText alert>A meta vai de 1 a 100 treinos.</RoutineText> : null}
      {error ? <RoutineText alert>{error}</RoutineText> : null}
      <RoutineButton label="Salvar grupo" primary disabled={saving || !name.trim() || goal === null}
        onPress={() => goal !== null && onSave({ name: name.trim(), weekly_goal: goal })} />
      <RoutineButton label="Cancelar" disabled={saving} onPress={onCancel} />
    </RoutineCard>
  );
}

function JoinForm({ saving, error, onCancel, onJoin }: {
  saving: boolean;
  error: string | null;
  onCancel: () => void;
  onJoin: (code: string) => void;
}) {
  const [typed, setTyped] = useState("");
  const code = normalizeInviteCode(typed);
  const valid = isValidInviteCode(code);
  return (
    <RoutineCard>
      <RoutineText heading>Entrar num grupo</RoutineText>
      <AuthField label="Código de convite" accessibilityLabel="Código de convite" value={typed}
        autoCapitalize="characters" autoCorrect={false} maxLength={12} editable={!saving}
        onChangeText={setTyped} />
      {code && !valid ? (
        <RoutineText alert>O código tem 8 letras e números, sem 0, O, 1, I nem L.</RoutineText>
      ) : null}
      {error ? <RoutineText alert>{error}</RoutineText> : null}
      <RoutineButton label="Entrar no grupo" primary disabled={saving || !valid}
        onPress={() => onJoin(code)} />
      <RoutineButton label="Cancelar" disabled={saving} onPress={onCancel} />
    </RoutineCard>
  );
}
