import { Pressable, ScrollView, StyleSheet } from "react-native";

import { useTheme } from "@/theme";
import { Text } from "@/components/text";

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
              backgroundColor: selected === null ? colors.text : colors.surface,
              borderColor: selected === null ? colors.text : colors.border,
              borderRadius: radius.full,
              paddingHorizontal: spacing.md,
              paddingVertical: spacing.sm,
            },
          ]}
        >
          <Text
            style={{
              color: selected === null ? colors.background : colors.text,
              fontSize: fontSize.sm,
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
                backgroundColor: active ? colors.text : colors.surface,
                borderColor: active ? colors.text : colors.border,
                borderRadius: radius.full,
                paddingHorizontal: spacing.md,
                paddingVertical: spacing.sm,
              },
            ]}
          >
            <Text
              style={{
                color: active ? colors.background : colors.text,
                fontSize: fontSize.sm,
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
