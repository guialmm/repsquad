import Ionicons from "@expo/vector-icons/Ionicons";
import { useEffect, useRef, useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import Animated, { useAnimatedStyle, useSharedValue, withSequence, withTiming } from "react-native-reanimated";

import { ExerciseBlock, SeriesRow, seriesStyles } from "@/components/exercise-series";
import { Text } from "@/components/text";
import {
  canGroupWithNext, formatSetWeight, groupWithNext, moveExercise, setInput, ungroup, type DraftSet,
} from "@/routines/draft";
import { ExercisePicker } from "@/routines/exercise-picker";
import { usePreferences } from "@/preferences/preferences-context";
import { RoutineButton, RoutineText } from "@/routines/ui";
import { useTheme } from "@/theme";

import { usePreviousSets, type PreviousSet } from "./use-previous-sets";
import { orderedExercises, pickWorkoutExercise, type WorkoutDraft } from "./workout-draft";

type LiveSet = WorkoutDraft["exercises"][number]["sets"][number];

export function LiveSets({ draft, ownerId, token, disabled, reduceMotion, onChange }: {
  draft: WorkoutDraft;
  ownerId: number;
  token: string;
  disabled: boolean;
  reduceMotion: boolean;
  onChange: (draft: WorkoutDraft, rest?: { exercise: string; seconds: number }) => void;
}) {
  const [picking, setPicking] = useState<"add" | number | null>(null);
  const { preferences } = usePreferences();
  const entries = orderedExercises(draft);
  const previous = usePreviousSets(draft, ownerId, token);
  const locked = disabled || picking !== null;

  function saveOrder(order: typeof entries) {
    onChange({
      ...draft,
      exercises: order.map(({ exercise, superset }) => ({ ...exercise, superset_id: superset })),
    });
  }

  function changeSets(position: number, change: (sets: LiveSet[]) => LiveSet[], startRest = false) {
    const exercise = draft.exercises[position];
    onChange({
      ...draft,
      exercises: draft.exercises.map((entry, index) =>
        index === position ? { ...entry, sets: change(entry.sets) } : entry,
      ),
    }, startRest ? { exercise: exercise.name, seconds: exercise.rest_seconds ?? preferences.default_rest_seconds } : undefined);
  }

  return (
    <>
      {draft.exercises.length === 0 && (
        <RoutineText>Nenhum exercício no treino. Adicione o primeiro para começar.</RoutineText>
      )}
      {entries.map(({ exercise, superset }, position) => (
        <ExerciseBlock
          key={exercise.local_key}
          name={exercise.name}
          superset={superset}
          locked={locked}
          live
          moves={([-1, 1] as const).map((direction) => {
            const moved = moveExercise(entries, position, direction);
            return { direction, disabled: moved === entries, onPress: () => saveOrder(moved) };
          })}
          onSwap={() => setPicking(position)}
          onGroup={canGroupWithNext(entries, position) ? () => saveOrder(groupWithNext(entries, position)) : undefined}
          onUngroup={superset !== null && entries[position - 1]?.superset !== superset
            ? () => saveOrder(ungroup(entries, superset)) : undefined}
        >
          {exercise.sets.map((set, index) => (
            <LiveSetRow key={index} set={set} index={index} name={exercise.name} disabled={locked}
              reduceMotion={reduceMotion} previous={previous?.[position]?.[index]}
              onSave={(next) => changeSets(position, (sets) =>
                sets.map((item, i) => i === index ? next : item), next.completed && !set.completed)} />
          ))}
          <View style={seriesStyles.addSet}>
            <RoutineButton label="Adicionar série" accessibilityLabel={`Adicionar série a ${exercise.name}`}
              icon={<AddIcon />} disabled={locked} onPress={() => changeSets(position, (sets) =>
                [...sets, { set_type: "normal", completed: false }])} />
          </View>
        </ExerciseBlock>
      ))}
      {picking !== null ? (
        <ExercisePicker onClose={() => setPicking(null)} onPick={(exercise) => {
          if (disabled) return;
          const next = pickWorkoutExercise(draft, exercise, picking);
          if (next !== draft) onChange(next);
          setPicking(null);
        }} />
      ) : <RoutineButton label="Adicionar exercício" disabled={disabled} onPress={() => setPicking("add")} />}
    </>
  );
}

function AddIcon() {
  const { colors } = useTheme();
  return <Ionicons name="add" size={18} color={colors.text} />;
}

function LiveSetRow({ set, index, name, previous, disabled, reduceMotion, onSave }: {
  set: LiveSet;
  previous?: PreviousSet;
  index: number;
  name: string;
  disabled: boolean;
  reduceMotion: boolean;
  onSave: (set: LiveSet) => void;
}) {
  const { colors, radius } = useTheme();
  const [fields, setFields] = useState<DraftSet>(() => ({
    key: index, type: set.set_type, weight: formatSetWeight(set.weight_kg),
    reps: String(set.reps ?? ""), rpe: String(set.rpe ?? ""),
  }));
  const [error, setError] = useState<string | null>(null);
  const reference = `série ${index + 1} de ${name}`;
  const hasPrevious = previous && (previous.weight_kg !== null || previous.reps !== null);
  const completedBefore = useRef(set.completed);
  const checkScale = useSharedValue(1);
  const checkMotion = useAnimatedStyle(() => ({ transform: [{ scale: checkScale.get() }] }));

  useEffect(() => {
    const justCompleted = set.completed && !completedBefore.current;
    completedBefore.current = set.completed;
    if (justCompleted && !reduceMotion) {
      checkScale.set(withSequence(withTiming(1.18, { duration: 80 }), withTiming(1, { duration: 120 })));
    } else {
      checkScale.set(1);
    }
  }, [checkScale, reduceMotion, set.completed]);

  function save(completed: boolean) {
    try {
      const data = setInput(fields, index);
      // A sugestão do treino anterior fica na coluna "Anterior"; marcar exige um valor digitado.
      if (completed && data.weight_kg == null && data.reps == null) {
        setError("Preencha a carga ou as repetições antes de marcar a série.");
        return;
      }
      setError(null);
      onSave({ ...data, completed });
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Confira os dados da série.");
    }
  }

  return (
    <SeriesRow index={index} name={name} fields={fields} disabled={disabled} completed={set.completed}
      onChange={(change) => setFields((current) => ({ ...current, ...change }))}
      onSave={() => save(set.completed)}
      before={hasPrevious ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={formatPrevious(previous) + " · Usar valores da " + reference}
            disabled={disabled}
            onPress={() => setFields((current) => ({
              ...current,
              weight: formatSetWeight(previous.weight_kg),
              reps: String(previous.reps ?? ""),
            }))}
            style={seriesStyles.colPrev}
          >
            <Text style={[styles.previous, { color: colors.textMuted }]} numberOfLines={1}>
              {formatPreviousShort(previous)}
            </Text>
          </Pressable>
        ) : (
          <Text style={[seriesStyles.colPrev, styles.previous, { color: colors.textMuted }]}>—</Text>
        )}
      after={
        <View style={seriesStyles.colCheck}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`${set.completed ? "Desmarcar" : "Marcar"} ${reference}`}
            accessibilityState={{ checked: set.completed, disabled }}
            disabled={disabled}
            hitSlop={6}
            onPress={() => save(!set.completed)}
            style={({ pressed }) => [
              styles.check,
              {
                borderRadius: radius.sm,
                backgroundColor: set.completed ? colors.success : colors.surfaceAlt,
                opacity: pressed ? 0.7 : 1,
              },
            ]}
          >
            <Animated.View style={checkMotion}>
              <Ionicons name="checkmark" size={20} color={set.completed ? colors.surface : colors.textMuted} />
            </Animated.View>
          </Pressable>
        </View>
      }
      note={error && <View style={styles.rowNote}><RoutineText alert>{error}</RoutineText></View>}
    />
  );
}

function formatPreviousShort({ weight_kg, reps }: PreviousSet) {
  return (formatSetWeight(weight_kg) || "—") + " kg × " + (reps ?? "—");
}

function formatPrevious(previous: PreviousSet) {
  return "Anterior: " + formatPreviousShort(previous);
}

const styles = StyleSheet.create({
  rowNote: { paddingHorizontal: 16, paddingBottom: 6 },
  previous: { fontSize: 14, fontVariant: ["tabular-nums"] },
  check: { width: 36, height: 36, alignItems: "center", justifyContent: "center" },
});
