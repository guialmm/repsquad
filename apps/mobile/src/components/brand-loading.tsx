import { ActivityIndicator, StyleSheet, View } from "react-native";

import { useTheme } from "@/theme";

import { BrandMark } from "./screen-header";

export function BrandLoading() {
  const { colors, spacing } = useTheme();

  return (
    <View style={[styles.container, { backgroundColor: colors.background, gap: spacing.lg }]}>
      <BrandMark size={44} />
      <ActivityIndicator
        accessibilityLabel="Carregando o RepSquad"
        accessibilityRole="progressbar"
        color={colors.primary}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, alignItems: "center", justifyContent: "center" },
});
