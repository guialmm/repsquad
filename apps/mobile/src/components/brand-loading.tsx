import { ActivityIndicator, Image, StyleSheet, View } from "react-native";

import { useTheme } from "@/theme";

const markSize = 144;
const lightMark = require("../../assets/images/splash-icon.png");
const darkMark = require("../../assets/images/splash-icon-dark.png");

export function BrandLoading() {
  const { colors, isDark, spacing } = useTheme();

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <Image
        accessible={false}
        source={isDark ? darkMark : lightMark}
        resizeMode="contain"
        style={styles.mark}
      />
      <View style={[styles.progress, { marginTop: spacing.lg }]}>
        <ActivityIndicator
          accessibilityLabel="Carregando o RepSquad"
          accessibilityRole="progressbar"
          color={colors.primary}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  mark: {
    width: markSize,
    height: markSize,
  },
  progress: {
    position: "absolute",
    top: "50%",
    transform: [{ translateY: markSize / 2 }],
  },
});
