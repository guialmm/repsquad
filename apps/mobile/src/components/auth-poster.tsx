import type { ReactNode } from "react";
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

import { useTheme } from "@/theme";

import { FlyerHeading } from "./flyer-heading";

export function AuthPoster({
  title,
  subtitle,
  children,
}: {
  title: string;
  subtitle: string;
  children: ReactNode;
}) {
  const { colors, spacing } = useTheme();

  return (
    <SafeAreaView style={styles.safeArea}>
      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={styles.flex}>
        <ScrollView
          style={{ backgroundColor: colors.background }}
          contentContainerStyle={[styles.content, { padding: spacing.md }]}
          keyboardShouldPersistTaps="handled"
        >
          <View style={styles.sheet}>
            <FlyerHeading title={title} subtitle={subtitle} brand />
            <View
              style={[
                styles.form,
                {
                  padding: spacing.md,
                  gap: spacing.lg,
                  backgroundColor: colors.surface,
                  borderColor: colors.border,
                },
              ]}
            >
              {children}
            </View>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  safeArea: { flex: 1, backgroundColor: "#171717" },
  content: { flexGrow: 1, justifyContent: "center" },
  sheet: { width: "100%", maxWidth: 460, alignSelf: "center" },
  form: { borderWidth: 1, borderTopWidth: 0 },
});
