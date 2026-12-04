import { useState } from "react";
import { View } from "react-native";

import { useAuth } from "@/auth/auth-context";
import { translateAuthError, validateEmail, validatePassword } from "@/auth/validation";
import { AuthSubmit, AuthSwitch, EmailField, PasswordField } from "@/components/auth-form";
import { AuthPoster } from "@/components/auth-poster";
import { useTheme } from "@/theme";

export default function LoginScreen() {
  const { signIn } = useAuth();
  const { spacing } = useTheme();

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
        <EmailField value={email} onChangeText={setEmail} error={emailError} />
        <PasswordField value={password} onChangeText={setPassword} error={passwordError} />
      </View>

      <AuthSubmit label="Entrar" error={submitError} submitting={submitting} onPress={handleSubmit} />

      <AuthSwitch question="Ainda não tem conta?" label="Criar conta" href="/register" />
    </AuthPoster>
  );
}
