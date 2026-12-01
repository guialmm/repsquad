import Ionicons from "@expo/vector-icons/Ionicons";
import { Link } from "expo-router";
import type { ComponentProps } from "react";
import { Pressable, ScrollView, StyleSheet, Text, View } from "react-native";

import { FlyerHeading } from "@/components/flyer-heading";
import { useTheme } from "@/theme";

type PlaceholderScreenProps = {
  title: string;
  description: string;
  icon: ComponentProps<typeof Ionicons>["name"];
};

export function PlaceholderScreen({ title, description, icon }: PlaceholderScreenProps) {
  const { colors, spacing, fontSize, radius, headingStyle } = useTheme();

  return (
    <ScrollView
      style={{ backgroundColor: colors.background }}
      contentContainerStyle={{ padding: spacing.md, gap: spacing.md }}
    >
      <FlyerHeading title={title} brand />
      <View
        style={[
          styles.sheet,
          {
            backgroundColor: colors.surface,
            borderColor: colors.border,
            borderLeftColor: colors.primary,
            padding: spacing.lg,
            gap: spacing.sm,
          },
        ]}
      >
        <Ionicons name={icon} size={40} color={colors.primary} />
        <Text style={[headingStyle, { color: colors.text, fontSize: fontSize.xl }]}>
          Registro de treino
        </Text>
        <Text style={{ color: colors.textMuted, fontSize: fontSize.md }}>{description}</Text>
      </View>
      <Link href="/exercises" asChild>
        <Pressable
          accessibilityRole="link"
          style={StyleSheet.flatten([
            styles.action,
            { backgroundColor: colors.accent, borderRadius: radius.sm },
          ])}
        >
          <Text style={[headingStyle, { color: colors.accentText, fontSize: fontSize.lg }]}>
            Explorar exercícios
          </Text>
          <Ionicons name="arrow-forward" size={18} color={colors.accentText} />
        </Pressable>
      </Link>
      <Link href="/history" asChild>
        <Pressable
          accessibilityRole="link"
          style={StyleSheet.flatten([
            styles.action,
            styles.secondary,
            { borderColor: colors.border, borderRadius: radius.sm },
          ])}
        >
          <Text style={[headingStyle, { color: colors.text, fontSize: fontSize.lg }]}>
            Ver histórico
          </Text>
          <Ionicons name="arrow-forward" size={18} color={colors.text} />
        </Pressable>
      </Link>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  sheet: { borderWidth: 1, borderLeftWidth: 3 },
  action: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 8,
    paddingHorizontal: 12,
    minHeight: 48,
  },
  secondary: { borderWidth: 1 },
});
