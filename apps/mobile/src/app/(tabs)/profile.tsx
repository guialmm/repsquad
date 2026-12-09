import Ionicons from "@expo/vector-icons/Ionicons";
import { router } from "expo-router";
import { useState } from "react";
import { ScrollView, Pressable, StyleSheet, View } from "react-native";

import { API_URL } from "@/api/client";
import { useApiHealth, type ApiStatus } from "@/api/health-context";
import { useAuth } from "@/auth/auth-context";
import { BiometricSetting } from "@/auth/biometric-gate";
import { ScreenHeader } from "@/components/screen-header";
import { PreferencesCard } from "@/preferences/preferences-card";
import { useTheme } from "@/theme";
import { Text } from "@/components/text";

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

  const initial = (user?.name ?? "?").trim().charAt(0).toUpperCase();
  const card = {
    backgroundColor: colors.surface,
    borderColor: colors.border,
    borderRadius: radius.lg,
  };

  return (
    <ScrollView
      style={{ backgroundColor: colors.background }}
      contentContainerStyle={[styles.container, { padding: spacing.md, gap: spacing.lg }]}
    >
      <View style={styles.identity}>
        <View style={[styles.avatar, { backgroundColor: colors.primary }]}>
          <Text style={[styles.avatarText, { color: colors.primaryText }]}>{initial}</Text>
        </View>
        <View style={{ flex: 1 }}>
          <ScreenHeader title={user?.name ?? "Perfil"} subtitle={user?.email} compact />
        </View>
      </View>

      <PreferencesCard />
      <BiometricSetting />

      <View style={[styles.card, card]}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Modo turma"
          onPress={() => router.push("/groups")}
          style={({ pressed }) => [styles.listRow, { padding: spacing.md, opacity: pressed ? 0.6 : 1 }]}
        >
          <View style={[styles.rowIcon, { backgroundColor: colors.surfaceAlt }]}>
            <Ionicons name="people" size={18} color={colors.text} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={[styles.rowTitle, { color: colors.text, fontSize: fontSize.md }]}>Modo turma</Text>
            <Text style={{ color: colors.textMuted, fontSize: fontSize.sm }}>Meta da semana e ranking do grupo</Text>
          </View>
          <Ionicons name="chevron-forward" size={18} color={colors.textMuted} />
        </Pressable>
        <View style={[styles.divider, { backgroundColor: colors.border, marginLeft: spacing.md + 44 }]} />
        <View style={[styles.listRow, { padding: spacing.md }]}>
          <View style={[styles.rowIcon, { backgroundColor: colors.surfaceAlt }]}>
            <View style={[styles.dot, { backgroundColor: dotColor }]} />
          </View>
          <View style={{ flex: 1, gap: 2 }}>
            <Text style={[styles.rowTitle, { color: colors.text, fontSize: fontSize.md }]}>API: {status}</Text>
            <Text style={{ color: colors.textMuted, fontSize: fontSize.xs }} numberOfLines={1}>{API_URL}</Text>
          </View>
          {status !== "verificando" && (
            <Pressable accessibilityRole="button" accessibilityLabel="Verificar novamente" onPress={refresh} hitSlop={8}>
              <Text style={[styles.rowAction, { color: colors.accent, fontSize: fontSize.sm }]}>Verificar</Text>
            </Pressable>
          )}
        </View>
      </View>

      {signOutError ? (
        <Text accessibilityRole="alert" style={{ color: colors.danger, textAlign: "center" }}>
          Não foi possível sair da conta. Tente novamente.
        </Text>
      ) : null}
      <Pressable
        accessibilityRole="button"
        onPress={handleSignOut}
        disabled={signingOut}
        style={({ pressed }) => [styles.card, card, styles.logout, { opacity: pressed ? 0.6 : 1 }]}
      >
        <Text style={[styles.rowTitle, { color: colors.danger, fontSize: fontSize.md }]}>
          {signingOut ? "Saindo…" : "Sair da conta"}
        </Text>
      </Pressable>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { paddingBottom: 40 },
  identity: { flexDirection: "row", alignItems: "center", gap: 14, paddingTop: 16 },
  avatar: { width: 56, height: 56, borderRadius: 28, alignItems: "center", justifyContent: "center" },
  avatarText: { fontSize: 22, fontWeight: "700" },
  card: { borderWidth: StyleSheet.hairlineWidth, overflow: "hidden" },
  listRow: { flexDirection: "row", alignItems: "center", gap: 12 },
  rowIcon: { width: 32, height: 32, borderRadius: 9, alignItems: "center", justifyContent: "center" },
  rowTitle: { fontWeight: "600" },
  rowAction: { fontWeight: "600" },
  divider: { height: StyleSheet.hairlineWidth },
  dot: { width: 10, height: 10, borderRadius: 5 },
  logout: { alignItems: "center", paddingVertical: 15 },
});
