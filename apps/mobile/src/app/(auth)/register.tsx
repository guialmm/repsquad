import { Link } from "expo-router";
import { useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, View } from "react-native";

import { useAuth } from "@/auth/auth-context";
import {
  MIN_PASSWORD_LENGTH,
  translateAuthError,
  validateEmail,
  validateName,
  validatePassword,
} from "@/auth/validation";
import { AuthField } from "@/components/auth-field";
import { AuthPoster } from "@/components/auth-poster";
import { usePreferences } from "@/preferences/preferences-context";
import type { WeightUnit } from "@/preferences/units";
import { RoutineButton, routineStyles } from "@/routines/ui";
import { useTheme } from "@/theme";
import { Text } from "@/components/text";

export default function RegisterScreen() {
  const { signUp } = useAuth();
  const { rememberInitialUnit } = usePreferences();
  const { colors, spacing, fontSize, radius } = useTheme();

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [nameError, setNameError] = useState<string | null>(null);
  const [emailError, setEmailError] = useState<string | null>(null);
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [unit, setUnit] = useState<WeightUnit>("kg");

  async function handleSubmit() {
    const nextNameError = validateName(name);
    const nextEmailError = validateEmail(email);
    const nextPasswordError = validatePassword(password);
    setNameError(nextNameError);
    setEmailError(nextEmailError);
    setPasswordError(nextPasswordError);
    setSubmitError(null);

    if (nextNameError || nextEmailError || nextPasswordError) return;

    setSubmitting(true);
    try {
      const created = await signUp(name, email, password);
      // Fica pendente só para a conta criada até a API aceitar (PreferencesProvider).
      await rememberInitialUnit(created.id, unit);
    } catch (error) {
      setSubmitError(translateAuthError(error));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <AuthPoster title="Criar conta" subtitle="Comece a registrar seus treinos hoje.">
      <View style={{ gap: spacing.md }}>
        <AuthField
          label="Nome"
          value={name}
          onChangeText={setName}
          error={nameError}
          placeholder="Como quer ser chamado"
          autoCapitalize="words"
        />
        <AuthField
          label="E-mail"
          value={email}
          onChangeText={setEmail}
          error={emailError}
          placeholder="voce@exemplo.com"
          keyboardType="email-address"
          autoCapitalize="none"
          autoCorrect={false}
        />
        <AuthField
          label="Senha"
          value={password}
          onChangeText={setPassword}
          error={passwordError}
          placeholder={"Mínimo " + MIN_PASSWORD_LENGTH + " caracteres"}
          secureTextEntry
        />
        <View style={{ gap: spacing.xs }}>
          <Text style={{ color: colors.text, fontSize: fontSize.sm, fontWeight: "600" }}>
            Unidade de carga
          </Text>
          <View style={routineStyles.row}>
            {(["kg", "lb"] as const).map((value) => (
              <RoutineButton key={value} label={value} selected={unit === value}
                accessibilityLabel={`Carga em ${value === "kg" ? "quilos" : "libras"}`}
                onPress={() => setUnit(value)} />
            ))}
          </View>
        </View>
      </View>

      {submitError ? (
        <Text style={[styles.submitError, { color: colors.danger, fontSize: fontSize.sm }]}>
          {submitError}
        </Text>
      ) : null}

      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Criar conta"
        accessibilityState={{ busy: submitting }}
        onPress={handleSubmit}
        disabled={submitting}
        style={[
          styles.button,
          {
            backgroundColor: colors.primary,
            borderRadius: radius.md,
            paddingVertical: spacing.md,
            minHeight: 54,
            opacity: submitting ? 0.7 : 1,
          },
        ]}
      >
        {submitting ? (
          <ActivityIndicator color={colors.primaryText} />
        ) : (
          <Text style={[styles.buttonText, { color: colors.primaryText, fontSize: fontSize.md }]}>
            Criar conta
          </Text>
        )}
      </Pressable>

      <View style={styles.footer}>
        <Text style={{ color: colors.textMuted, fontSize: fontSize.sm }}>Já tem uma conta?</Text>
        <Link href="/login" style={[styles.link, { color: colors.accent, fontSize: fontSize.sm }]}>
          Entrar
        </Link>
      </View>
    </AuthPoster>
  );
}

const styles = StyleSheet.create({
  submitError: {
    fontWeight: "500",
    textAlign: "center",
  },
  button: {
    alignItems: "center",
    justifyContent: "center",
  },
  buttonText: {
    fontWeight: "700",
  },
  footer: {
    flexDirection: "row",
    justifyContent: "center",
    gap: 6,
  },
  link: {
    fontWeight: "700",
  },
});
