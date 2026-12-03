import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";
import type { ReactNode } from "react";

import { useTheme } from "@/theme";

export function RoutinePage({ children }: { children: ReactNode }) {
  const { colors, spacing } = useTheme();
  return (
    <ScrollView
      style={{ backgroundColor: colors.background }}
      contentContainerStyle={{ padding: spacing.md, gap: spacing.md }}
      automaticallyAdjustKeyboardInsets
      keyboardShouldPersistTaps="handled"
    >
      {children}
    </ScrollView>
  );
}

export function RoutineCard({ children }: { children: ReactNode }) {
  const { colors, spacing, radius } = useTheme();
  return (
    <View style={{
      backgroundColor: colors.surface, borderColor: colors.border, borderWidth: 1,
      borderLeftWidth: 3, borderLeftColor: colors.accent, borderRadius: radius.md,
      padding: spacing.md, gap: spacing.sm,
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
        { color: alert ? colors.danger : heading ? colors.text : colors.textMuted },
        heading && [headingStyle, { fontSize: fontSize.xl }],
      ]}
    >
      {children}
    </Text>
  );
}

export function RoutineButton({
  label, onPress, disabled, primary, accessibilityLabel = label, selected,
}: {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  primary?: boolean;
  accessibilityLabel?: string;
  selected?: boolean;
}) {
  const { colors, headingStyle, radius } = useTheme();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ disabled, selected }}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        styles.button,
        {
          borderRadius: radius.md,
          borderColor: primary || selected ? colors.accent : colors.border,
          backgroundColor: primary || selected ? colors.accent : colors.surfaceAlt,
          opacity: disabled ? 0.45 : pressed ? 0.75 : 1,
        },
      ]}
    >
      <Text style={[headingStyle, { color: primary || selected ? colors.accentText : colors.text }]}>
        {label}
      </Text>
    </Pressable>
  );
}

export const routineStyles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", flexWrap: "wrap", gap: 8 },
  section: { gap: 8 },
});

const styles = StyleSheet.create({
  button: { minHeight: 44, paddingHorizontal: 10, paddingVertical: 6, justifyContent: "center", borderWidth: 1 },
});
