import { router } from "expo-router";
import { useState } from "react";
import { ScrollView, Pressable, StyleSheet, Text, View } from "react-native";

import { API_URL } from "@/api/client";
import { useApiHealth, type ApiStatus } from "@/api/health-context";
import { useAuth } from "@/auth/auth-context";
import { ScreenHeader } from "@/components/screen-header";
import { PreferencesCard } from "@/preferences/preferences-card";
import { useTheme } from "@/theme";

function statusColor(status: ApiStatus, colors: ReturnType<typeof useTheme>["colors"]) {
  if (status === "conectada") return colors.success;
  if (status === "verificando") return colors.warning;
  return colors.danger;
}

export default function ProfileScreen() {
  const { user, signOut } = useAuth();
  const { status, refresh } = useApiHealth();
  const { colors, spacing, fontSize, radius } = useTheme();
  const dotColor = statusColor(status, colors);
  const [signingOut, setSigningOut] = useState(false);
  const [signOutError, setSignOutError] = useState(false);

  async function handleSignOut() {
    setSigningOut(true);
    setSignOutError(false);
    try {
      await signOut();
    } catch {
      setSignOutError(true);
    } finally {
      setSigningOut(false);
    }
  }

  return (
    <ScrollView
      style={{ backgroundColor: colors.background }}
      contentContainerStyle={[styles.container, { padding: spacing.md, gap: spacing.md }]}
    >
      <ScreenHeader title={user?.name ?? "Perfil"} subtitle={user?.email} />

      <PreferencesCard />

      <View
        style={[
          styles.card,
          {
            backgroundColor: colors.surface,
            borderColor: colors.border,
            borderRadius: radius.md,
            padding: spacing.md,
            gap: spacing.sm,
          },
        ]}
      >
        <View style={styles.statusRow}>
          <View style={[styles.dot, { backgroundColor: dotColor }]} />
          <Text style={[styles.statusText, { color: colors.text, fontSize: fontSize.md }]}>
            API: {status}
          </Text>
        </View>
        <Text style={[styles.urlText, { color: colors.textMuted, fontSize: fontSize.xs }]}>
          {API_URL}
        </Text>
        {status !== "verificando" && (
          <Pressable
            accessibilityRole="button"
            onPress={refresh}
            style={[
              styles.retryButton,
              {
                backgroundColor: colors.surfaceAlt,
                borderRadius: radius.sm,
                paddingVertical: spacing.xs,
                paddingHorizontal: spacing.sm,
              },
            ]}
          >
            <Text style={[styles.retryText, { color: colors.text, fontSize: fontSize.sm }]}>
              Verificar novamente
            </Text>
          </Pressable>
        )}
      </View>

      <Pressable
        accessibilityRole="button"
        onPress={() => router.push("/groups")}
        style={[
          styles.groupsButton,
          { backgroundColor: colors.accent, borderRadius: radius.md, paddingVertical: spacing.sm + 4 },
        ]}
      >
        <Text style={[styles.logoutText, { color: colors.accentText, fontSize: fontSize.md }]}>
          Modo turma
        </Text>
      </Pressable>

      {signOutError ? (
        <Text accessibilityRole="alert" style={{ color: colors.danger, textAlign: "center" }}>
          Não foi possível sair da conta. Tente novamente.
        </Text>
      ) : null}
      <Pressable
        accessibilityRole="button"
        onPress={handleSignOut}
        disabled={signingOut}
        style={[
          styles.logoutButton,
          {
            borderColor: colors.danger,
            borderRadius: radius.md,
            paddingVertical: spacing.sm + 4,
          },
        ]}
      >
        <Text style={[styles.logoutText, { color: colors.danger, fontSize: fontSize.md }]}>
          {signingOut ? "Saindo…" : "Sair da conta"}
        </Text>
      </Pressable>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { paddingBottom: 32 },
  card: {
    borderWidth: 1,
  },
  statusRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  dot: {
    width: 10,
    height: 10,
    borderRadius: 5,
  },
  statusText: {
    fontWeight: "600",
  },
  urlText: {
    fontFamily: "monospace",
  },
  retryButton: {
    alignSelf: "flex-start",
    marginTop: 4,
  },
  retryText: {
    fontWeight: "600",
  },
  groupsButton: {
    alignItems: "center",
  },
  logoutButton: {
    borderWidth: 1,
    alignItems: "center",
  },
  logoutText: {
    fontWeight: "700",
  },
});
