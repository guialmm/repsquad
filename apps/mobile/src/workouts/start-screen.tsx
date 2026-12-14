import { randomUUID } from "expo-crypto";
import { router, useIsFocused } from "expo-router";
import Ionicons from "@expo/vector-icons/Ionicons";
import { useEffect, useRef, useState } from "react";
import { AccessibilityInfo, StyleSheet, View } from "react-native";
import Animated, { FadeIn, FadeInDown, useReducedMotion } from "react-native-reanimated";

import { useAuth } from "@/auth/auth-context";
import { ScreenHeader } from "@/components/screen-header";
import type { Exercise } from "@/exercises/types";
import { Text } from "@/components/text";
import { formatElapsed } from "@/format";
import { formatVolumeKg } from "@/history/formatters";
import { formatSetWeight } from "@/routines/draft";
import { RoutineButton, RoutineCard, RoutinePage, RoutineText } from "@/routines/ui";
import { useTheme } from "@/theme";

import { createDraftStore } from "./draft";
import { playWorkoutHaptic } from "./haptics";
import { hideLiveRest, onRestAction, showLiveRest } from "./live-rest";
import { LiveSets } from "./live-sets";
import { withRoutineNames, type Routine } from "./offline-cache";
import { canRetryWithoutRoutine, type OutboxItem, type OutboxPayload, type WorkoutRecords } from "./outbox";
import { useOutbox } from "./outbox-context";
import { syncRestNotification } from "./rest-notification";
import { adjustRestEnd, RestTimer, type ActiveRest } from "./rest-timer";
import { routineSummary } from "./routine-summary";
import { RoutineUpdatePrompt } from "./routine-update-prompt";
import { useWorkoutStartData } from "./use-workout-start-data";
import { buildWorkoutDraft, routineExercisesFromDraft, summarizeWorkout, workoutToSend, type WorkoutDraft } from "./workout-draft";
import { LoadingText } from "@/components/loading-text";

const summaryEntrance = FadeIn.duration(160);
const recordEntrance = FadeInDown.duration(220);

export function WorkoutStartScreen() {
  const { user, token, isLoading } = useAuth();
  if (user && token) return <WorkoutStart key={user.id} ownerId={user.id} token={token} />;
  return (
    <RoutinePage>
      <ScreenHeader title="Treino" />
      {isLoading ? <LoadingText>Carregando…</LoadingText> : <RoutineText>Entre na sua conta para começar.</RoutineText>}
    </RoutinePage>
  );
}

function WorkoutStart({ ownerId, token }: { ownerId: number; token: string }) {
  const focused = useIsFocused();
  const initialReducedMotion = useReducedMotion();
  const [reduceMotion, setReduceMotion] = useState(initialReducedMotion);
  const { add, pending, revision, retryWithoutRoutine, receipt } = useOutbox();
  const [store] = useState(() => createDraftStore<WorkoutDraft>(ownerId));
  const [draft, setDraft] = useState<WorkoutDraft | null>();
  const [attempt, setAttempt] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const [finished, setFinished] = useState<WorkoutDraft & { finalized_at: string }>();
  const [rejected, setRejected] = useState<OutboxItem<OutboxPayload>[]>([]);
  const [recoveryError, setRecoveryError] = useState<string>();
  const [recovering, setRecovering] = useState(false);
  const writing = useRef(false);
  const [rest, setRest] = useState<ActiveRest | null>(null);

  useEffect(() => {
    const subscription = AccessibilityInfo.addEventListener("reduceMotionChanged", setReduceMotion);
    return () => subscription.remove();
  }, []);

  const deadline = rest?.endsAt ?? null;
  useEffect(() => {
    void syncRestNotification(deadline);
    return () => { void syncRestNotification(null); };
  }, [deadline]);

  // Notificação com a contagem ao vivo (só no APK do Android); os botões dela mexem neste mesmo descanso.
  const restExercise = rest?.exercise;
  useEffect(() => {
    if (deadline === null) void hideLiveRest();
    else void showLiveRest(restExercise ?? "", deadline);
  }, [deadline, restExercise]);
  useEffect(() => () => { void hideLiveRest(); }, []);
  useEffect(() => onRestAction((action) => setRest((current) => {
    if (!current || action === "skip") return null;
    return { ...current, endsAt: adjustRestEnd(current.endsAt, action === "less" ? -1 : 1, Date.now()) };
  })), []);

  useEffect(() => {
    let active = true;
    store.load().then(
      (saved) => { if (active) setDraft(saved); },
      () => { if (active) setError("Não foi possível ler o treino salvo."); },
    );
    return () => { active = false; };
  }, [attempt, store]);

  useEffect(() => {
    if (!focused) return;
    let active = true;
    void pending().then(
      (items) => { if (active) setRejected(items.filter((item) => item.status === "rejected")); },
      () => { if (active) setRecoveryError("Não foi possível ler a fila de treinos."); },
    );
    return () => { active = false; };
  }, [focused, pending, revision]);

  async function recover(clientId: string) {
    setRecovering(true);
    setRecoveryError(undefined);
    try {
      await retryWithoutRoutine(clientId, ownerId);
    } catch {
      setRecoveryError("Não foi possível colocar o treino na fila novamente.");
    } finally {
      setRecovering(false);
    }
  }

  async function write(
    makeDraft: () => WorkoutDraft | null | Promise<WorkoutDraft | null>,
    failure: string,
    nextRest?: { exercise: string; seconds: number },
  ) {
    if (writing.current) return;
    writing.current = true;
    setBusy(true);
    setError(null);
    try {
      const next = await makeDraft();
      if (next) await store.save(next);
      else await store.clear();
      if (!next) setRest(null);
      if (nextRest) {
        const startedAt = Date.now();
        setRest(nextRest.seconds > 0
          ? { exercise: nextRest.exercise, endsAt: startedAt + nextRest.seconds * 1000, startedAt }
          : null);
        playWorkoutHaptic();
      }
      setDraft(next);
      setConfirmDiscard(false);
      return true;
    } catch {
      setError(failure);
    } finally {
      writing.current = false;
      setBusy(false);
    }
  }

  function finish(current: WorkoutDraft) {
    const endTime = current.finalized_at
      ?? new Date(Math.max(Date.now(), Date.parse(current.start_time))).toISOString();
    const finalized = { ...current, finalized_at: endTime };
    void write(async () => {
      if (!current.finalized_at) {
        await store.save(finalized);
        setDraft(finalized);
        setRest(null);
      }
      await add(workoutToSend(current, endTime), ownerId);
      return null;
    }, "Não foi possível finalizar o treino. Tente novamente.").then((saved) => {
      if (saved) setFinished(finalized);
    });
  }

  const active = draft && !draft.finalized_at ? draft : null;
  const confirmed = receipt && receipt.clientId === finished?.client_id ? receipt : undefined;

  return (
    <View style={styles.screen}>
      <RoutinePage>
        <ScreenHeader
          title={active ? active.name : "Treino"}
          subtitle={active ? "Treino em andamento" : undefined}
        />
        {error && <RoutineText alert>{error}</RoutineText>}
        {draft === undefined && (error ? (
          <RoutineButton label="Tentar novamente" onPress={() => {
            setError(null);
            setAttempt((value) => value + 1);
          }} />
        ) : <RoutineText>Verificando treino salvo…</RoutineText>)}
        {recoveryError && <RoutineText alert>{recoveryError}</RoutineText>}
        <RejectedWorkouts items={rejected} recovering={recovering} onRecover={(clientId) => void recover(clientId)} />
        {finished && draft === null && (
          <>
            <RoutineText heading>Resumo do treino</RoutineText>
            <SummaryStats draft={finished} endTime={Date.parse(finished.finalized_at)} reduceMotion={reduceMotion} />
            {confirmed ? <ConfirmedRecords draft={finished} records={confirmed.records} reduceMotion={reduceMotion} />
              : !rejected.some((item) => item.clientId === finished.client_id) &&
                <RoutineText>Treino salvo na fila de envio.</RoutineText>}
            {finished.routine_id !== null && finished.exercises.some(({ sets }) => sets.some(({ completed }) => completed)) && (
              <RoutineUpdatePrompt key={token} id={finished.routine_id} token={token} original={finished.routine_signature}
                exercises={routineExercisesFromDraft(finished)} />
            )}
            <RoutineButton label="Voltar para treinos" onPress={() => setFinished(undefined)} />
          </>
        )}
        {draft === null && focused && !finished && (
          <StartChoices
            busy={busy}
            onStart={(routine, library) => void write(
              async () => buildWorkoutDraft(
                routine,
                routine ? await withRoutineNames(routine, library, token) : library,
                randomUUID(),
                new Date(),
              ),
              "Não foi possível salvar o treino. Tente novamente.",
            )}
          />
        )}
        {draft?.finalized_at && (
          <RoutineCard>
            <RoutineText heading>{draft.name}</RoutineText>
            <RoutineText>O treino está pronto para ser enviado.</RoutineText>
            <RoutineButton label="Tentar finalizar novamente" primary disabled={busy} onPress={() => finish(draft)} />
          </RoutineCard>
        )}
        {active && (
          <>
            <WorkoutSummary draft={active} reduceMotion={reduceMotion} />
            <LiveSets draft={active} ownerId={ownerId} token={token} disabled={busy} reduceMotion={reduceMotion} onChange={(next, nextRest) => void write(
              () => next, "Não foi possível salvar as alterações. Tente novamente.", nextRest,
            )} />
            <View style={styles.footer}>
              <RoutineButton label="Finalizar treino" primary disabled={busy || confirmDiscard} onPress={() => finish(active)} />
              {confirmDiscard ? (
                <RoutineCard>
                  <RoutineText heading>Descartar este treino?</RoutineText>
                  <RoutineText>As séries registradas serão apagadas deste aparelho.</RoutineText>
                  <RoutineButton
                    label="Confirmar descarte"
                    danger
                    onPress={() => void write(() => null, "Não foi possível descartar o treino. Tente novamente.")}
                    disabled={busy}
                  />
                  <RoutineButton label="Manter treino" quiet onPress={() => setConfirmDiscard(false)} disabled={busy} />
                </RoutineCard>
              ) : <RoutineButton label="Descartar treino" quiet danger onPress={() => setConfirmDiscard(true)} />}
            </View>
          </>
        )}
        {/* Espaço para a barra de descanso não cobrir o fim da lista. */}
        {active && rest && <View style={{ height: 96 }} />}
      </RoutinePage>
      {active && rest && (
        <RestTimer rest={rest} onSkip={() => setRest(null)}
          onAdjust={(direction) => setRest({
            ...rest, endsAt: adjustRestEnd(rest.endsAt, direction, Date.now()),
          })} />
      )}
    </View>
  );
}

/** Treinos que a API recusou: as séries continuam no aparelho e alguns podem ir sem a rotina. */
function RejectedWorkouts({ items, recovering, onRecover }: {
  items: OutboxItem<OutboxPayload>[];
  recovering: boolean;
  onRecover: (clientId: string) => void;
}) {
  return items.map((item) => (
    <RoutineCard key={item.clientId}>
      <RoutineText heading>{item.payload.name || "Treino finalizado"}</RoutineText>
      <RoutineText alert>Treino recusado pela API. As séries estão guardadas neste aparelho.</RoutineText>
      {item.lastError && <RoutineText>{item.lastError}</RoutineText>}
      {canRetryWithoutRoutine(item) && (
        <RoutineButton label="Reenviar sem rotina" disabled={recovering}
          onPress={() => onRecover(item.clientId)} />
      )}
    </RoutineCard>
  ));
}

/** Resumo ao vivo do treino: duração, volume e séries feitas. */
function WorkoutSummary({ draft, reduceMotion }: { draft: WorkoutDraft; reduceMotion: boolean }) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const interval = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(interval);
  }, []);

  return <SummaryStats draft={draft} endTime={now} reduceMotion={reduceMotion} />;
}

function SummaryStats({ draft, endTime, reduceMotion }: {
  draft: WorkoutDraft; endTime: number; reduceMotion: boolean;
}) {
  const { colors, radius, spacing } = useTheme();
  const { elapsed, volume, sets } = summarizeWorkout(draft, endTime);
  return (
    <Animated.View
      entering={reduceMotion ? undefined : summaryEntrance}
      style={[styles.summary, { backgroundColor: colors.surface, borderColor: colors.border, borderRadius: radius.lg, padding: spacing.md }]}
    >
      <Stat label="Duração" value={formatElapsed(elapsed)} accent />
      <Stat label="Volume" value={formatVolumeKg(volume)} />
      <Stat label="Séries" value={String(sets)} />
    </Animated.View>
  );
}

function ConfirmedRecords({ draft, records, reduceMotion }: {
  draft: WorkoutDraft; records?: WorkoutRecords; reduceMotion: boolean;
}) {
  const { colors, spacing } = useTheme();
  const names = new Map(draft.exercises.map((entry) => [entry.exercise_id, entry.name]));
  return (
    <RoutineCard>
      {records?.length ? (
        <Animated.View entering={reduceMotion ? undefined : recordEntrance} accessibilityLiveRegion="polite"
          style={{ flexDirection: "row", alignItems: "center", gap: spacing.sm }}>
          <Ionicons name="trophy" size={24} color={colors.record} />
          <RoutineText heading>Recordes batidos</RoutineText>
        </Animated.View>
      ) : null}
      {records?.length ? records.map(({ exercise_id, kind, reps, value_kg }) => {
        const label = kind === "estimated_1rm" ? "1RM estimado" : kind === "max_weight" ? "Maior carga" : `Carga em ${reps} reps`;
        return <RoutineText key={`${exercise_id}/${kind}/${reps}`}>
          {`${names.get(exercise_id) ?? `Exercício #${exercise_id}`} · ${label} · ${formatSetWeight(value_kg)} kg`}
        </RoutineText>;
      }) : <RoutineText>{records ? "Nenhum recorde neste treino." : "Treino sincronizado. Consulte os recordes no Histórico."}</RoutineText>}
    </RoutineCard>
  );
}

function Stat({ label, value, accent }: { label: string; value: string; accent?: boolean }) {
  const { colors } = useTheme();
  return (
    <View style={styles.stat}>
      <Text style={{ color: colors.textMuted, fontSize: 13 }}>{label}</Text>
      <Text style={[styles.statValue, { color: accent ? colors.accent : colors.text }]}>{value}</Text>
    </View>
  );
}

function StartChoices({ busy, onStart }: {
  busy: boolean;
  onStart: (routine: Routine | null, library: readonly Exercise[]) => void;
}) {
  const data = useWorkoutStartData();
  if (data.status === "unauthorized" || data.status === "signed-out") {
    return <RoutineText alert>Entre novamente na sua conta para começar.</RoutineText>;
  }
  const ready = data.status === "ready" ? data : null;
  const routines = ready?.routines ?? null;
  const library = ready?.exercises?.data ?? [];
  // Sem nada para mostrar e a API ainda vai responder: continua "carregando".
  const loading = !ready || (ready.refreshing && !routines);

  return (
    <>
      <RoutineButton label="Começar treino vazio" primary onPress={() => onStart(null, [])} disabled={busy}
        icon={<Plus />} />
      <View style={styles.sectionHeader}>
        <RoutineText heading>Rotinas</RoutineText>
        {ready && !ready.refreshing && routines?.data.routines.length !== 0 && (
          <RoutineButton label="Atualizar rotinas" quiet compact onPress={data.retry} disabled={busy} />
        )}
      </View>
      {loading ? <LoadingText>Carregando rotinas…</LoadingText> : (
        <>
          {!routines && <RoutineText alert>Não foi possível carregar as rotinas.</RoutineText>}
          {routines?.fromCache && !ready?.refreshing && (
            <RoutineText>Mostrando as rotinas salvas no celular.</RoutineText>
          )}
          {routines?.data.routines.length === 0 && <EmptyRoutines />}
          {routines?.data.routines.map((routine) => (
            <RoutineCard key={routine.id}>
              <View style={{ gap: 4 }}>
                <RoutineText heading>{routine.name}</RoutineText>
                <RoutineText>{routineSummary(routine, library)}</RoutineText>
              </View>
              <RoutineButton
                label="Começar rotina"
                accessibilityLabel={`Começar ${routine.name}`}
                onPress={() => onStart(routine, library)}
                disabled={busy}
              />
            </RoutineCard>
          ))}
        </>
      )}
    </>
  );
}

/** Sem rotinas: explica o ganho e leva direto para criar a primeira. */
function EmptyRoutines() {
  const { colors } = useTheme();
  return (
    <RoutineCard>
      <View style={[styles.emptyIcon, { backgroundColor: colors.surfaceAlt }]}>
        <Ionicons name="list" size={22} color={colors.text} />
      </View>
      <View style={{ gap: 4 }}>
        <RoutineText heading>Nenhuma rotina ainda</RoutineText>
        <RoutineText>
          Monte sua rotina uma vez e comece cada treino com os exercícios e as séries já prontos.
        </RoutineText>
      </View>
      <RoutineButton label="Criar rotina" onPress={() => router.push("/routines")} />
    </RoutineCard>
  );
}

function Plus() {
  const { colors } = useTheme();
  return <Ionicons name="add" size={20} color={colors.primaryText} />;
}

const styles = StyleSheet.create({
  screen: { flex: 1 },
  summary: { flexDirection: "row", borderWidth: StyleSheet.hairlineWidth },
  stat: { flex: 1, gap: 2 },
  statValue: { fontSize: 20, fontWeight: "700", letterSpacing: -0.4, fontVariant: ["tabular-nums"] },
  sectionHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: 8 },
  footer: { gap: 4, marginTop: 8 },
  emptyIcon: { width: 44, height: 44, borderRadius: 12, alignItems: "center", justifyContent: "center" },
});
