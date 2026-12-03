import { Link } from "expo-router";
import { useState } from "react";
import { ActivityIndicator, Pressable, StyleSheet, View } from "react-native";

import { useAuth } from "@/auth/auth-context";
import { MIN_PASSWORD_LENGTH, translateAuthError, validateEmail, validatePassword } from "@/auth/validation";
import { AuthField } from "@/components/auth-field";
import { AuthPoster } from "@/components/auth-poster";
import { useTheme } from "@/theme";
import { Text } from "@/components/text";

export default function LoginScreen() {
  const { signIn } = useAuth();
  const { colors, spacing, fontSize, radius } = useTheme();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [emailError, setEmailError] = useState<string | null>(null);
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit() {
    const nextEmailError = validateEmail(email);
    const nextPasswordError = validatePassword(password);
    setEmailError(nextEmailError);
    setPasswordError(nextPasswordError);
    setSubmitError(null);

    if (nextEmailError || nextPasswordError) return;

    setSubmitting(true);
    try {
      await signIn(email, password);
    } catch (error) {
      setSubmitError(translateAuthError(error));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <AuthPoster title="Entrar na sua conta" subtitle="Registre seus treinos e acompanhe sua evolução.">
      <View style={{ gap: spacing.md }}>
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
      </View>

      {submitError ? (
        <Text style={[styles.submitError, { color: colors.danger, fontSize: fontSize.sm }]}>
          {submitError}
        </Text>
      ) : null}

      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Entrar"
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
            Entrar
          </Text>
        )}
      </Pressable>

      <View style={styles.footer}>
        <Text style={{ color: colors.textMuted, fontSize: fontSize.sm }}>Ainda não tem conta?</Text>
        <Link href="/register" style={[styles.link, { color: colors.accent, fontSize: fontSize.sm }]}>
          Criar conta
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
