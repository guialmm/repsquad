import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { AppState, Modal, Pressable, Switch, View } from "react-native";

import { BrandLoading } from "@/components/brand-loading";
import { Text } from "@/components/text";
import { useTheme } from "@/theme";

import { useAuth } from "./auth-context";
import {
  confirmBiometrics,
  readBiometricPreference,
  saveBiometricPreference,
  supportsBiometrics,
} from "./biometrics";

const BACKGROUND_LIMIT_MS = 5 * 60_000;
const LABEL = "Pedir biometria ao abrir o app";

type Preference = {
  enabled: boolean;
  update: (enabled: boolean) => Promise<void>;
};

const BiometricPreference = createContext<Preference | null>(null);

export function BiometricGate({ children }: { children: ReactNode }) {
  const { user, isLoading, signOut, freshAuthentication = false } = useAuth();
  if (isLoading) return <BrandLoading />;
  if (!user) return children;
  return (
    <AccountGate key={user.id} userId={user.id} signOut={signOut} freshAuthentication={freshAuthentication}>
      {children}
    </AccountGate>
  );
}

function AccountGate({ userId, signOut, freshAuthentication, children }: {
  userId: number;
  freshAuthentication: boolean;
  signOut: () => Promise<void>;
  children: ReactNode;
}) {
  const [available, setAvailable] = useState(false);
  const [enabled, setEnabled] = useState<boolean | null>(null);
  const [locked, setLocked] = useState(false);
  const [entered, setEntered] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const authenticating = useRef(false);

  const unlock = useCallback(async () => {
    if (authenticating.current) return;
    authenticating.current = true;
    setBusy(true);
    setError("");
    try {
      if (!await confirmBiometrics()) throw new Error();
      setLocked(false);
      setEntered(true);
    } catch {
      setError("Não foi possível desbloquear. Tente novamente ou saia da conta.");
    } finally {
      authenticating.current = false;
      setBusy(false);
    }
  }, []);

  useEffect(() => {
    let active = true;
    void Promise.allSettled([supportsBiometrics(), readBiometricPreference(userId)]).then(
      ([support, saved]) => {
        if (!active) return;
        const canUse = support.status === "fulfilled" && support.value;
        // Falha no cofre não libera uma sessão cuja preferência não pôde ser lida.
        const biometricEnabled = saved.status === "rejected" || saved.value;
        const mustLock = biometricEnabled && !freshAuthentication;
        setAvailable(canUse);
        setEnabled(biometricEnabled);
        setLocked(mustLock);
        setEntered(!mustLock);
      },
    );
    return () => { active = false; };
  }, [freshAuthentication, userId]);

  useEffect(() => {
    if (!enabled) return;
    let backgroundAt: number | null = null;
    const listener = AppState.addEventListener("change", (state) => {
      if (state === "background" && !authenticating.current) backgroundAt = Date.now();
      if (state !== "active") return;
      if (backgroundAt !== null && Date.now() - backgroundAt >= BACKGROUND_LIMIT_MS) {
        setLocked(true);
      }
      backgroundAt = null;
    });
    return () => listener.remove();
  }, [enabled]);

  useEffect(() => {
    if (!locked || !available) return;
    const prompt = setTimeout(() => void unlock(), 0);
    return () => clearTimeout(prompt);
  }, [available, locked, unlock]);

  async function update(next: boolean) {
    if (next && (!await supportsBiometrics() || !await confirmBiometrics())) {
      throw new Error("Biometria não confirmada");
    }
    await saveBiometricPreference(userId, next);
    setEnabled(next);
  }

  async function leave() {
    setBusy(true);
    setError("");
    try {
      await signOut();
    } catch {
      setError("Não foi possível sair da conta. Tente novamente.");
    } finally {
      setBusy(false);
    }
  }

  if (enabled === null) return <BrandLoading />;

  const lockScreen = (
    <LockScreen busy={busy} error={error} unlock={() => void unlock()} leave={() => void leave()} />
  );
  if (!entered && locked) return lockScreen;

  return (
    <BiometricPreference.Provider value={available ? { enabled, update } : null}>
      {children}
      <Modal visible={locked} animationType="none" onRequestClose={() => {}}>
        {lockScreen}
      </Modal>
    </BiometricPreference.Provider>
  );
}

function LockScreen({ busy, error, unlock, leave }: {
  busy: boolean;
  error: string;
  unlock: () => void;
  leave: () => void;
}) {
  const { colors, spacing } = useTheme();
  return (
    <View style={{ flex: 1, justifyContent: "center", alignItems: "center", gap: spacing.lg, padding: spacing.lg, backgroundColor: colors.background }}>
      <Text accessibilityRole="header">RepSquad bloqueado</Text>
      {error ? <Text accessibilityRole="alert">{error}</Text> : null}
      <Pressable accessibilityRole="button" disabled={busy} onPress={unlock}>
        <Text style={{ color: colors.accent, padding: spacing.sm }}>Tentar novamente</Text>
      </Pressable>
      <Pressable accessibilityRole="button" disabled={busy} onPress={leave}>
        <Text style={{ color: colors.danger, padding: spacing.sm }}>Sair da conta</Text>
      </Pressable>
    </View>
  );
}

export function BiometricSetting() {
  const preference = useContext(BiometricPreference);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const { colors, spacing } = useTheme();
  if (!preference) return null;
  const { enabled, update } = preference;

  async function toggle(next: boolean) {
    setBusy(true);
    setError(false);
    try {
      await update(next);
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={{ gap: spacing.sm, padding: spacing.md, backgroundColor: colors.surface }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: spacing.sm }}>
        <Text style={{ flex: 1 }}>{LABEL}</Text>
        <Switch accessibilityLabel={LABEL} value={enabled} disabled={busy} onValueChange={toggle} />
      </View>
      {error && <Text accessibilityRole="alert">Não foi possível alterar a biometria.</Text>}
    </View>
  );
}
