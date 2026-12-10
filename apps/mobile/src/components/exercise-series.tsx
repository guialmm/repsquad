import Ionicons from "@expo/vector-icons/Ionicons";
import { useRef, useState, type ReactNode } from "react";
import { Pressable, ScrollView, StyleSheet, TextInput, View, type HostInstance } from "react-native";

import { Text } from "@/components/text";
import type { DraftSet } from "@/routines/draft";
import { useFocusRow } from "@/routines/focus-scroll";
import { RoutineButton, RoutineCard, routineStyles } from "@/routines/ui";
import { fontFor, useFontsReady, useTheme } from "@/theme";

const TYPES = [
  { value: "normal", label: "Normal", short: "" },
  { value: "warmup", label: "Aquecimento", short: "A" },
  { value: "failure", label: "Falha", short: "F" },
  { value: "drop", label: "Drop", short: "D" },
] as const;

export function ExerciseBlock({ name, superset, locked, moves, onSwap, onGroup, onUngroup, onRemove, menuExtra, live, children }: {
  name: string;
  superset: number | null;
  locked: boolean;
  moves: { direction: -1 | 1; disabled: boolean; onPress: () => void }[];
  onSwap: () => void;
  onGroup?: () => void;
  onUngroup?: () => void;
  onRemove?: () => void;
  menuExtra?: ReactNode;
  live?: boolean;
  children: ReactNode;
}) {
  const { colors, fontSize } = useTheme();
  const [menu, setMenu] = useState(false);

  return (
    <RoutineCard flush>
      <View style={seriesStyles.exerciseHeader}>
        <View style={{ flex: 1, gap: 4 }}>
          <Text style={[seriesStyles.exerciseName, { color: colors.accent, fontSize: fontSize.md + 1 }]}>{name}</Text>
          {superset !== null && (
            <Text style={[seriesStyles.badge, { color: colors.text, backgroundColor: colors.surfaceAlt }]}>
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
          style={({ pressed }) => [seriesStyles.iconButton, { backgroundColor: menu ? colors.surfaceAlt : "transparent", opacity: pressed ? 0.6 : 1 }]}
        >
          <Ionicons name="ellipsis-horizontal" size={20} color={colors.textMuted} />
        </Pressable>
      </View>
      {menu && (
        <View style={[routineStyles.row, seriesStyles.menu]}>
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
          {onRemove && (
            <RoutineButton compact danger label="Remover exercício" accessibilityLabel={`Remover ${name}`}
              disabled={locked} onPress={onRemove} />
          )}
          {onUngroup && (
            <RoutineButton compact label="Desfazer superset" disabled={locked} onPress={onUngroup} />
          )}
          {menuExtra}
        </View>
      )}
      <View style={seriesStyles.tableHead}>
        <Text style={[seriesStyles.colSet, seriesStyles.head, { color: colors.textMuted }]}>Série</Text>
        {live && <Text style={[seriesStyles.colPrev, seriesStyles.head, { color: colors.textMuted }]}>Anterior</Text>}
        <Text style={[seriesStyles.colInput, seriesStyles.head, { color: colors.textMuted }]}>kg</Text>
        <Text style={[seriesStyles.colInput, seriesStyles.head, { color: colors.textMuted }]}>Reps</Text>
        {live && <View style={seriesStyles.colCheck}>
          <Ionicons name="checkmark" size={16} color={colors.textMuted} />
        </View>}
      </View>
      {children}
    </RoutineCard>
  );
}

export function SeriesRow({ index, name, fields, disabled, completed = false, before, after, note, onChange, onSave, onRemove }: {
  index: number;
  name: string;
  fields: DraftSet;
  disabled: boolean;
  completed?: boolean;
  before?: ReactNode;
  after?: ReactNode;
  note?: ReactNode;
  onChange: (change: Partial<DraftSet>) => void;
  onSave?: () => void;
  onRemove?: () => void;
}) {
  const { colors } = useTheme();
  const [options, setOptions] = useState(false);
  const row = useRef<HostInstance>(null);
  const { onFocus: focusRow, onBlur: blurRow } = useFocusRow(row);
  const reference = `série ${index + 1} de ${name}`;
  const type = TYPES.find(({ value }) => value === fields.type) ?? TYPES[0];
  return (
    <View ref={row}>
      <View style={[seriesStyles.row, { backgroundColor: completed ? colors.successSoft : "transparent" }]}>
        <Pressable accessibilityRole="button" accessibilityLabel={`Opções da ${reference}`}
          accessibilityState={{ expanded: options }} disabled={disabled}
          onPress={() => setOptions((open) => !open)} style={[seriesStyles.colSet, seriesStyles.setBadge]}>
          <Text style={[seriesStyles.setNumber, { color: type.short ? colors.warning : colors.text }]}>
            {type.short || index + 1}
          </Text>
        </Pressable>
        {before}
        <SetValueInput label={`Carga (kg) da ${reference}`} keyboardType="decimal-pad" value={fields.weight}
          completed={completed} disabled={disabled} onFocus={focusRow} onBlur={blurRow} onChange={(weight) => onChange({ weight })} />
        <SetValueInput label={`Repetições da ${reference}`} keyboardType="number-pad" value={fields.reps}
          completed={completed} disabled={disabled} onFocus={focusRow} onBlur={blurRow} onChange={(reps) => onChange({ reps })} />
        {after}
      </View>
      {note}
      {options && <SetOptions fields={fields} reference={reference} disabled={disabled} onFocus={focusRow} onBlur={blurRow}
        onChange={onChange} onSave={onSave} onRemove={onRemove} />}
    </View>
  );
}

/** Campo de carga ou de reps. Série aberta: borda visível (3:1), para o campo vazio ser visto. Série feita: só o número. */
function SetValueInput({ label, keyboardType, value, completed, disabled, onFocus, onBlur, onChange }: {
  label: string;
  keyboardType: "decimal-pad" | "number-pad";
  value: string;
  completed: boolean;
  disabled: boolean;
  onFocus: () => void;
  onBlur: () => void;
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
      onFocus={onFocus}
      onBlur={onBlur}
      onChangeText={onChange}
      style={[seriesStyles.colInput, seriesStyles.input, fontFor("600", fontsReady), {
        color: colors.text,
        backgroundColor: completed ? "transparent" : colors.surface,
        borderColor: completed ? "transparent" : colors.controlBorder,
        borderRadius: radius.sm,
      }]}
    />
  );
}

/** Painel aberto pelo número da série: tipo da série, RPE e salvar. */
function SetOptions({ fields, reference, disabled, onFocus, onBlur, onChange, onSave, onRemove }: {
  fields: DraftSet;
  reference: string;
  disabled: boolean;
  onFocus: () => void;
  onBlur: () => void;
  onChange: (change: Partial<DraftSet>) => void;
  onSave?: () => void;
  onRemove?: () => void;
}) {
  const { colors, radius } = useTheme();
  const fontsReady = useFontsReady();
  return (
    <View style={[seriesStyles.options, { backgroundColor: colors.background, borderRadius: radius.md }]}>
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
          onFocus={onFocus}
          onBlur={onBlur}
          onChangeText={(rpe) => onChange({ rpe })}
          style={[seriesStyles.rpe, fontFor("600", fontsReady), {
            color: colors.text, backgroundColor: colors.surface,
            borderColor: colors.controlBorder, borderRadius: radius.sm,
          }]}
        />
        <View style={{ flex: 1 }} />
        {onSave && <RoutineButton compact primary label="Salvar série" accessibilityLabel={`Salvar ${reference}`}
          disabled={disabled} onPress={onSave} />}
        {onRemove && <RoutineButton compact danger label="Remover série" accessibilityLabel={`Remover ${reference}`}
          disabled={disabled} onPress={onRemove} />}
      </View>
    </View>
  );
}

// Campo de altura fixa (36): o Android soma espaço interno em cima e embaixo do texto e
// cortava a parte de cima do número (#198). Sem esse espaço, o número cabe e fica centralizado.
const fitsNumber = { paddingVertical: 0, includeFontPadding: false, textAlignVertical: "center" } as const;

export const seriesStyles = StyleSheet.create({
  exerciseHeader: { flexDirection: "row", alignItems: "flex-start", gap: 8, paddingHorizontal: 16, paddingTop: 16 },
  exerciseName: { fontWeight: "600" },
  badge: { alignSelf: "flex-start", fontSize: 12, fontWeight: "600", paddingHorizontal: 8, paddingVertical: 2, borderRadius: 6, overflow: "hidden" },
  iconButton: { width: 36, height: 36, borderRadius: 10, alignItems: "center", justifyContent: "center", marginTop: -6 },
  menu: { paddingHorizontal: 16 },
  tableHead: { flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 12, paddingTop: 4 },
  head: { fontSize: 12, fontWeight: "500" },
  row: { flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 12, paddingVertical: 6 },
  colSet: { width: 36, textAlign: "center" },
  colPrev: { flexGrow: 1.4, flexShrink: 1, flexBasis: 0, minWidth: 0 },
  colInput: { flexGrow: 1, flexShrink: 1, flexBasis: 0, minWidth: 0, width: 0, textAlign: "center" },
  colCheck: { width: 40, alignItems: "center" },
  setBadge: { height: 36, alignItems: "center", justifyContent: "center" },
  setNumber: { fontSize: 15, fontWeight: "700" },
  input: { height: 36, fontSize: 16, borderWidth: 1, paddingHorizontal: 4, ...fitsNumber, fontVariant: ["tabular-nums"] },
  options: { gap: 10, padding: 12, marginHorizontal: 12, marginVertical: 4 },
  rpe: { width: 64, height: 36, textAlign: "center", fontSize: 15, borderWidth: 1, ...fitsNumber },
  addSet: { paddingHorizontal: 12, paddingBottom: 12, paddingTop: 4 },
});
