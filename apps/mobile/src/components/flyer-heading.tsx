import { Image, StyleSheet, Text, View } from "react-native";

import { useTheme } from "@/theme";
import { darkColors, lightColors } from "@/theme-colors";

const collage = require("../../assets/images/workout-collage.png");

export function FlyerHeading({
  title,
  subtitle,
  brand,
  compact,
}: {
  title: string;
  subtitle?: string;
  brand?: boolean;
  compact?: boolean;
}) {
  const { colors, fontSize, headingStyle, spacing } = useTheme();

  return (
    <View
      style={[
        styles.panel,
        {
          padding: compact ? spacing.sm + 4 : spacing.md,
          paddingTop: compact ? spacing.sm + 6 : spacing.lg,
          borderBottomColor: colors.accent,
        },
      ]}
    >
      <Image accessible={false} source={collage} resizeMode="cover" style={styles.art} />
      <View pointerEvents="none" style={styles.shade} />
      {brand ? (
        <Text
          style={[
            styles.brand,
            headingStyle,
            { backgroundColor: colors.accent, color: colors.accentText },
          ]}
        >
          RepSquad
        </Text>
      ) : null}
      <Text
        accessibilityRole="header"
        style={[styles.title, headingStyle, { fontSize: compact ? fontSize.title : 40 }]}
      >
        {title}
      </Text>
      {subtitle ? <Text style={[styles.subtitle, { fontSize: fontSize.sm }]}>{subtitle}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  panel: {
    overflow: "hidden",
    backgroundColor: darkColors.background,
    borderBottomWidth: 3,
    gap: 8,
  },
  art: {
    position: "absolute",
    right: 0,
    top: 0,
    width: "100%",
    height: "100%",
  },
  shade: {
    ...StyleSheet.absoluteFill,
    backgroundColor: "rgba(23, 23, 23, 0.72)",
  },
  brand: {
    alignSelf: "flex-start",
    paddingHorizontal: 7,
    paddingVertical: 2,
    fontSize: 14,
    letterSpacing: 1,
    textTransform: "uppercase",
    transform: [{ rotate: "2deg" }],
  },
  title: {
    alignSelf: "flex-start",
    maxWidth: "100%",
    paddingHorizontal: 7,
    paddingVertical: 1,
    color: lightColors.text,
    backgroundColor: lightColors.background,
    textTransform: "uppercase",
    transform: [{ rotate: "-1.5deg" }],
  },
  subtitle: {
    color: darkColors.text,
    backgroundColor: darkColors.background,
    alignSelf: "flex-start",
    paddingHorizontal: 5,
    paddingVertical: 2,
  },
});
