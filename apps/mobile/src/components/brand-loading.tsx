import { ActivityIndicator, Image, StyleSheet, View } from "react-native";

import { useTheme } from "@/theme";

const launchArt = require("../../assets/images/brand-launch.png");

export function BrandLoading() {
  const { colors, spacing } = useTheme();

  return (
    <View style={styles.container}>
      <Image
        accessible={false}
        source={launchArt}
        resizeMode="cover"
        style={styles.art}
      />
      <ActivityIndicator
        accessibilityLabel="Carregando o RepSquad"
        accessibilityRole="progressbar"
        color={colors.accent}
        style={{ marginBottom: spacing.xl }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  art: {
    position: "absolute",
    width: "100%",
    height: "100%",
  },
  container: {
    flex: 1,
    alignItems: "center",
    justifyContent: "flex-end",
    backgroundColor: "#171717",
  },
});
