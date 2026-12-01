import { Pressable, ScrollView, StyleSheet, Text } from "react-native";

import { useTheme } from "@/theme";

type FilterChipsProps<T extends string> = {
  options: readonly T[];
  selected: T | null;
  onSelect: (value: T | null) => void;
  allLabel?: string;
};

export function FilterChips<T extends string>({
  options,
  selected,
  onSelect,
  allLabel,
}: FilterChipsProps<T>) {
  const { colors, spacing, fontSize, radius } = useTheme();

  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={[styles.row, { gap: spacing.xs }]}
    >
      {allLabel ? (
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ selected: selected === null }}
          onPress={() => onSelect(null)}
          style={[
            styles.chip,
            {
              backgroundColor: selected === null ? colors.accent : colors.surface,
              borderColor: selected === null ? colors.accentText : colors.border,
              borderRadius: radius.sm,
              paddingHorizontal: spacing.md,
              paddingVertical: spacing.xs + 2,
            },
          ]}
        >
          <Text
            style={{
              color: selected === null ? colors.accentText : colors.text,
              fontSize: fontSize.xs,
              fontWeight: "600",
            }}
          >
            {allLabel}
          </Text>
        </Pressable>
      ) : null}
      {options.map((option) => {
        const active = selected === option;
        return (
          <Pressable
            key={option}
            accessibilityRole="button"
            accessibilityState={{ selected: active }}
            onPress={() => onSelect(active && allLabel ? null : option)}
            style={[
              styles.chip,
              {
                backgroundColor: active ? colors.accent : colors.surface,
                borderColor: active ? colors.accentText : colors.border,
                borderRadius: radius.sm,
                paddingHorizontal: spacing.md,
                paddingVertical: spacing.xs + 2,
              },
            ]}
          >
            <Text
              style={{
                color: active ? colors.accentText : colors.text,
                fontSize: fontSize.xs,
                fontWeight: "600",
              }}
            >
              {option}
            </Text>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  row: {
    alignItems: "center",
  },
  chip: {
    borderWidth: 1,
  },
});
