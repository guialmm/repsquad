import type { ReactNode } from "react";
import { Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from "react-native";

import { Text } from "@/components/text";
import { useTheme } from "@/theme";

import { FocusRowProvider, useFocusScroll } from "./focus-scroll";

export function RoutinePage({ children }: { children: ReactNode }) {
  const { colors, spacing } = useTheme();
  const { height } = useWindowDimensions();
  const { scroll, keyboardOpen, focusRow } = useFocusScroll();
  // Com o teclado aberto, sobra meia tela no fim: assim até a última linha chega ao topo.
  const bottom = spacing.xl * 2 + (keyboardOpen ? height / 2 : 0);
  return (
    <ScrollView
      ref={scroll}
      style={{ backgroundColor: colors.background }}
      contentContainerStyle={{ padding: spacing.md, paddingBottom: bottom, gap: spacing.md }}
      automaticallyAdjustKeyboardInsets
      keyboardShouldPersistTaps="handled"
    >
      <FocusRowProvider value={focusRow}>{children}</FocusRowProvider>
    </ScrollView>
  );
}

/** Bloco branco sobre o fundo cinza: agrupa o que pertence junto (um exercício, uma ficha). */
export function RoutineCard({ children, flush }: { children: ReactNode; flush?: boolean }) {
  const { colors, spacing, radius } = useTheme();
  return (
    <View style={{
      backgroundColor: colors.surface, borderRadius: radius.lg, overflow: "hidden",
      borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border,
      padding: flush ? 0 : spacing.md, gap: spacing.sm + 4,
    }}>
      {children}
    </View>
  );
}

export function RoutineText({
  children, heading, alert,
}: { children: ReactNode; heading?: boolean; alert?: boolean }) {
  const { colors, headingStyle, fontSize } = useTheme();
  return (
    <Text
      accessibilityRole={heading ? "header" : alert ? "alert" : undefined}
      accessibilityLiveRegion={alert ? "polite" : undefined}
      style={[
        { color: alert ? colors.danger : heading ? colors.text : colors.textMuted, fontSize: fontSize.sm + 1, lineHeight: 21 },
        heading && [headingStyle, { fontSize: fontSize.lg, lineHeight: 24, letterSpacing: -0.3 }],
      ]}
    >
      {children}
    </Text>
  );
}

/**
 * Botão do app.
 * - `primary`: a ação principal da tela (ferro no claro, giz no escuro). Uma por tela, de preferência.
 * - `selected`: opção escolhida num grupo (ex.: kg ou lb, tipo da série).
 * - `quiet`: só texto, para ações secundárias dentro de um bloco.
 * - padrão: cinza suave.
 */
export function RoutineButton({
  label, onPress, disabled, primary, accessibilityLabel = label, selected, quiet, danger, icon, compact,
}: {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  primary?: boolean;
  accessibilityLabel?: string;
  selected?: boolean;
  quiet?: boolean;
  danger?: boolean;
  icon?: ReactNode;
  compact?: boolean;
}) {
  const { colors, radius } = useTheme();
  const background = selected || primary ? colors.primary
    : quiet ? "transparent"
    : colors.surfaceAlt;
  const foreground = selected || primary ? colors.primaryText
    : danger ? colors.danger
    : quiet ? colors.accent
    : colors.text;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ disabled, selected }}
      disabled={disabled}
      onPress={onPress}
      hitSlop={compact ? 6 : undefined}
      style={({ pressed }) => [
        styles.button,
        {
          minHeight: compact ? 36 : primary ? 52 : 44,
          paddingHorizontal: compact ? 12 : 16,
          borderRadius: compact ? radius.sm : radius.md,
          backgroundColor: background,
          opacity: disabled ? 0.4 : pressed ? 0.7 : 1,
        },
      ]}
    >
      {icon}
      <Text style={[styles.label, { color: foreground, fontSize: compact ? 14 : 15 }]}>{label}</Text>
    </Pressable>
  );
}

export const routineStyles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: 8 },
  section: { gap: 8 },
});

const styles = StyleSheet.create({
  button: { flexDirection: "row", gap: 8, justifyContent: "center", alignItems: "center" },
  label: { fontWeight: "600", textAlign: "center" },
});
