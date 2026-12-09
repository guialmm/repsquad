import { ActivityIndicator, StyleSheet, View } from "react-native";

import { WAKING_MESSAGE, useSlowLoading } from "@/api/waking";
import { Text } from "@/components/text";
import { useTheme } from "@/theme";

import { BrandMark } from "./screen-header";

export function BrandLoading() {
  const { colors, spacing, fontSize } = useTheme();
  // Ao abrir, o login salvo é conferido na API, que pode estar dormindo (#202).
  const slow = useSlowLoading(true);

  return (
    <View style={[styles.container, { backgroundColor: colors.background, gap: spacing.lg }]}>
      <BrandMark size={44} />
      <ActivityIndicator
        accessibilityLabel="Carregando o RepSquad"
        accessibilityRole="progressbar"
        color={colors.primary}
      />
      {slow && (
        <Text style={{ color: colors.textMuted, fontSize: fontSize.sm, textAlign: "center", paddingHorizontal: spacing.lg }}>
          {WAKING_MESSAGE}
        </Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, alignItems: "center", justifyContent: "center" },
});
