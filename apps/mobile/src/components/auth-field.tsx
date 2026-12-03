import { StyleSheet, TextInput, View, type TextInputProps } from "react-native";

import { fontFor, useFontsReady, useTheme } from "@/theme";
import { Text } from "@/components/text";

type AuthFieldProps = TextInputProps & {
  label: string;
  error?: string | null;
};

export function AuthField({ label, error, ...inputProps }: AuthFieldProps) {
  const { colors, spacing, fontSize, radius } = useTheme();
  const fontsReady = useFontsReady();

  return (
    <View style={styles.wrapper}>
      <Text style={[styles.label, { color: colors.text, fontSize: fontSize.sm }]}>{label}</Text>
      <TextInput
        placeholderTextColor={colors.textMuted}
        {...inputProps}
        style={[
          styles.input,
          {
            backgroundColor: colors.surface,
            borderColor: error ? colors.danger : colors.controlBorder,
            minHeight: 50,
            ...fontFor("500", fontsReady),
            borderRadius: radius.sm + 2,
            color: colors.text,
            fontSize: fontSize.md,
            paddingHorizontal: spacing.md,
            paddingVertical: spacing.sm + 4,
          },
          inputProps.style,
        ]}
      />
      {error ? (
        <Text style={[styles.error, { color: colors.danger, fontSize: fontSize.xs }]}>{error}</Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    gap: 6,
  },
  label: {
    fontWeight: "500",
  },
  input: {
    borderWidth: 1,
  },
  error: {
    fontWeight: "500",
  },
});
