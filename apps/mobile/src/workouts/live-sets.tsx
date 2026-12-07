import Ionicons from "@expo/vector-icons/Ionicons";
import { useState } from "react";
import { Pressable, ScrollView, StyleSheet, TextInput, View } from "react-native";

import { Text } from "@/components/text";
import {
  canGroupWithNext, formatSetWeight, groupWithNext, moveExercise, setInput, ungroup, type DraftSet,
} from "@/routines/draft";
import { ExercisePicker } from "@/routines/exercise-picker";
import { usePreferences } from "@/preferences/preferences-context";
import { RoutineButton, RoutineCard, RoutineText, routineStyles } from "@/routines/ui";
import { fontFor, useFontsReady, useTheme } from "@/theme";

import { usePreviousSets, type PreviousSet } from "./use-previous-sets";
import { orderedExercises, pickWorkoutExercise, type WorkoutDraft } from "./workout-draft";

type LiveSet = WorkoutDraft["exercises"][number]["sets"][number];

const TYPES = [
  { value: "normal", label: "Normal", short: "" },
  { value: "warmup", label: "Aquecimento", short: "A" },
  { value: "failure", label: "Falha", short: "F" },
  { value: "drop", label: "Drop", short: "D" },
] as const;

export function LiveSets({ draft, ownerId, token, disabled, onChange }: {
  draft: WorkoutDraft;
  ownerId: number;
  token: string;
  disabled: boolean;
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
              previous={previous?.[position]?.[index]}
              onSave={(next) => changeSets(position, (sets) =>
                sets.map((item, i) => i === index ? next : item), next.completed && !set.completed)} />
          ))}
          <View style={styles.addSet}>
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

function ExerciseBlock({ name, superset, locked, moves, onSwap, onGroup, onUngroup, children }: {
  name: string;
  superset: number | null;
  locked: boolean;
  moves: { direction: -1 | 1; disabled: boolean; onPress: () => void }[];
  onSwap: () => void;
  onGroup?: () => void;
  onUngroup?: () => void;
  children: React.ReactNode;
}) {
  const { colors, fontSize } = useTheme();
  const [menu, setMenu] = useState(false);

  return (
    <RoutineCard flush>
      <View style={styles.exerciseHeader}>
        <View style={{ flex: 1, gap: 4 }}>
          <Text style={[styles.exerciseName, { color: colors.accent, fontSize: fontSize.md + 1 }]}>{name}</Text>
          {superset !== null && (
            <Text style={[styles.badge, { color: colors.text, backgroundColor: colors.surfaceAlt }]}>
              {`Superset ${superset}`}
            </Text>
          )}
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Opções de ${name}`}
          accessibilityState={{ expanded: menu }}
          hitSlop={8}
          onPress={() => setMenu((open) => !open)}
          style={({ pressed }) => [styles.iconButton, { backgroundColor: menu ? colors.surfaceAlt : "transparent", opacity: pressed ? 0.6 : 1 }]}
        >
          <Ionicons name="ellipsis-horizontal" size={20} color={colors.textMuted} />
        </Pressable>
      </View>
      {menu && (
        <View style={[routineStyles.row, styles.menu]}>
          {moves.map(({ direction, disabled, onPress }) => (
            <RoutineButton key={direction} compact label={direction === -1 ? "Subir" : "Descer"}
              accessibilityLabel={`Mover ${name} para ${direction === -1 ? "cima" : "baixo"}`}
              disabled={locked || disabled} onPress={onPress} />
          ))}
          <RoutineButton compact label="Trocar exercício" disabled={locked}
            accessibilityLabel={`Trocar ${name}`} onPress={onSwap} />
          {onGroup && (
            <RoutineButton compact label="Agrupar com o próximo" disabled={locked}
              accessibilityLabel={`Agrupar ${name} com o próximo`} onPress={onGroup} />
          )}
          {onUngroup && (
            <RoutineButton compact label="Desfazer superset" disabled={locked} onPress={onUngroup} />
          )}
        </View>
      )}
      <View style={styles.tableHead}>
        <Text style={[styles.colSet, styles.head, { color: colors.textMuted }]}>Série</Text>
        <Text style={[styles.colPrev, styles.head, { color: colors.textMuted }]}>Anterior</Text>
        <Text style={[styles.colInput, styles.head, { color: colors.textMuted }]}>kg</Text>
        <Text style={[styles.colInput, styles.head, { color: colors.textMuted }]}>Reps</Text>
        <View style={styles.colCheck}>
          <Ionicons name="checkmark" size={16} color={colors.textMuted} />
        </View>
      </View>
      {children}
    </RoutineCard>
  );
}

function LiveSetRow({ set, index, name, previous, disabled, onSave }: {
  set: LiveSet;
  previous?: PreviousSet;
  index: number;
  name: string;
  disabled: boolean;
  onSave: (set: LiveSet) => void;
}) {
  const { colors, radius } = useTheme();
  const [fields, setFields] = useState<DraftSet>(() => ({
    key: index, type: set.set_type, weight: formatSetWeight(set.weight_kg),
    reps: String(set.reps ?? ""), rpe: String(set.rpe ?? ""),
  }));
  const [error, setError] = useState<string | null>(null);
  const [options, setOptions] = useState(false);
  const reference = `série ${index + 1} de ${name}`;
  const type = TYPES.find(({ value }) => value === fields.type) ?? TYPES[0];
  const hasPrevious = previous && (previous.weight_kg !== null || previous.reps !== null);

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
    <View>
      <View style={[styles.row, { backgroundColor: set.completed ? colors.successSoft : "transparent" }]}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Opções da ${reference}`}
          accessibilityState={{ expanded: options }}
          disabled={disabled}
          onPress={() => setOptions((open) => !open)}
          style={[styles.colSet, styles.setBadge]}
        >
          <Text style={[styles.setNumber, { color: type.short ? colors.warning : colors.text }]}>
            {type.short || index + 1}
          </Text>
        </Pressable>
        {hasPrevious ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={formatPrevious(previous) + " · Usar valores da " + reference}
            disabled={disabled}
            onPress={() => setFields((current) => ({
              ...current,
              weight: formatSetWeight(previous.weight_kg),
              reps: String(previous.reps ?? ""),
            }))}
            style={styles.colPrev}
          >
            <Text style={[styles.previous, { color: colors.textMuted }]} numberOfLines={1}>
              {formatPreviousShort(previous)}
            </Text>
          </Pressable>
        ) : (
          <Text style={[styles.colPrev, styles.previous, { color: colors.textMuted }]}>—</Text>
        )}
        <SetValueInput label={`Carga (kg) da ${reference}`} keyboardType="decimal-pad" value={fields.weight}
          completed={set.completed} disabled={disabled}
          onChange={(weight) => setFields((current) => ({ ...current, weight }))} />
        <SetValueInput label={`Repetições da ${reference}`} keyboardType="number-pad" value={fields.reps}
          completed={set.completed} disabled={disabled}
          onChange={(reps) => setFields((current) => ({ ...current, reps }))} />
        <View style={styles.colCheck}>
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
            <Ionicons name="checkmark" size={20} color={set.completed ? colors.surface : colors.textMuted} />
          </Pressable>
        </View>
      </View>
      {error && <View style={styles.rowNote}><RoutineText alert>{error}</RoutineText></View>}
      {options && (
        <SetOptions fields={fields} reference={reference} disabled={disabled}
          onChange={(change) => setFields((current) => ({ ...current, ...change }))}
          onSave={() => save(set.completed)} />
      )}
    </View>
  );
}

/** Campo de carga ou de reps. Série aberta: borda visível (3:1), para o campo vazio ser visto. Série feita: só o número. */
function SetValueInput({ label, keyboardType, value, completed, disabled, onChange }: {
  label: string;
  keyboardType: "decimal-pad" | "number-pad";
  value: string;
  completed: boolean;
  disabled: boolean;
  onChange: (value: string) => void;
}) {
  const { colors, radius } = useTheme();
  const fontsReady = useFontsReady();
  return (
    <TextInput
      accessibilityLabel={label}
      keyboardType={keyboardType}
      value={value}
      editable={!disabled}
      placeholder="—"
      placeholderTextColor={colors.textMuted}
      selectTextOnFocus
      onChangeText={onChange}
      style={[styles.colInput, styles.input, fontFor("600", fontsReady), {
        color: colors.text,
        backgroundColor: completed ? "transparent" : colors.surface,
        borderColor: completed ? "transparent" : colors.controlBorder,
        borderRadius: radius.sm,
      }]}
    />
  );
}

/** Painel aberto pelo número da série: tipo da série, RPE e salvar. */
function SetOptions({ fields, reference, disabled, onChange, onSave }: {
  fields: DraftSet;
  reference: string;
  disabled: boolean;
  onChange: (change: Partial<DraftSet>) => void;
  onSave: () => void;
}) {
  const { colors, radius } = useTheme();
  const fontsReady = useFontsReady();
  return (
    <View style={[styles.options, { backgroundColor: colors.background, borderRadius: radius.md }]}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
        {TYPES.map(({ value, label }) => (
          <RoutineButton key={value} compact label={label} selected={fields.type === value}
            accessibilityLabel={`${label}, ${reference}`}
            disabled={disabled} onPress={() => onChange({ type: value })} />
        ))}
      </ScrollView>
      <View style={[routineStyles.row, { flexWrap: "nowrap" }]}>
        <Text style={{ color: colors.textMuted, fontSize: 14 }}>RPE</Text>
        <TextInput
          accessibilityLabel={`RPE da ${reference}`}
          keyboardType="decimal-pad"
          value={fields.rpe}
          editable={!disabled}
          placeholder="—"
          placeholderTextColor={colors.textMuted}
          onChangeText={(rpe) => onChange({ rpe })}
          style={[styles.rpe, fontFor("600", fontsReady), {
            color: colors.text, backgroundColor: colors.surface,
            borderColor: colors.controlBorder, borderRadius: radius.sm,
          }]}
        />
        <View style={{ flex: 1 }} />
        <RoutineButton compact primary label="Salvar série" accessibilityLabel={`Salvar ${reference}`}
          disabled={disabled} onPress={onSave} />
      </View>
    </View>
  );
}

function formatPreviousShort({ weight_kg, reps }: PreviousSet) {
  return (formatSetWeight(weight_kg) || "—") + " kg × " + (reps ?? "—");
}

function formatPrevious(previous: PreviousSet) {
  return "Anterior: " + formatPreviousShort(previous);
}

// Campo de altura fixa (36): o Android soma espaço interno em cima e embaixo do texto e
// cortava a parte de cima do número (#198). Sem esse espaço, o número cabe e fica centralizado.
const fitsNumber = { paddingVertical: 0, includeFontPadding: false, textAlignVertical: "center" } as const;

const styles = StyleSheet.create({
  exerciseHeader: { flexDirection: "row", alignItems: "flex-start", gap: 8, paddingHorizontal: 16, paddingTop: 16 },
  exerciseName: { fontWeight: "600" },
  badge: { alignSelf: "flex-start", fontSize: 12, fontWeight: "600", paddingHorizontal: 8, paddingVertical: 2, borderRadius: 6, overflow: "hidden" },
  iconButton: { width: 36, height: 36, borderRadius: 10, alignItems: "center", justifyContent: "center", marginTop: -6 },
  menu: { paddingHorizontal: 16 },
  tableHead: { flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 12, paddingTop: 4 },
  head: { fontSize: 12, fontWeight: "500" },
  row: { flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 12, paddingVertical: 6 },
  rowNote: { paddingHorizontal: 16, paddingBottom: 6 },
  colSet: { width: 36, textAlign: "center" },
  colPrev: { flexGrow: 1.4, flexShrink: 1, flexBasis: 0, minWidth: 0 },
  colInput: { flexGrow: 1, flexShrink: 1, flexBasis: 0, minWidth: 0, width: 0, textAlign: "center" },
  colCheck: { width: 40, alignItems: "center" },
  setBadge: { height: 36, alignItems: "center", justifyContent: "center" },
  setNumber: { fontSize: 15, fontWeight: "700" },
  previous: { fontSize: 14, fontVariant: ["tabular-nums"] },
  input: { height: 36, fontSize: 16, borderWidth: 1, paddingHorizontal: 4, ...fitsNumber, fontVariant: ["tabular-nums"] },
  check: { width: 36, height: 36, alignItems: "center", justifyContent: "center" },
  options: { gap: 10, padding: 12, marginHorizontal: 12, marginVertical: 4 },
  rpe: { width: 64, height: 36, textAlign: "center", fontSize: 15, borderWidth: 1, ...fitsNumber },
  addSet: { paddingHorizontal: 12, paddingBottom: 12, paddingTop: 4 },
});
