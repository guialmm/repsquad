import { useState } from "react";
import { View } from "react-native";

import { useAuth } from "@/auth/auth-context";
import {
  translateAuthError,
  validateEmail,
  validateName,
  validatePassword,
} from "@/auth/validation";
import { AuthField } from "@/components/auth-field";
import { AuthSubmit, AuthSwitch, EmailField, PasswordField } from "@/components/auth-form";
import { AuthPoster } from "@/components/auth-poster";
import { usePreferences } from "@/preferences/preferences-context";
import type { WeightUnit } from "@/preferences/units";
import { RoutineButton, routineStyles } from "@/routines/ui";
import { useTheme } from "@/theme";
import { Text } from "@/components/text";

export default function RegisterScreen() {
  const { signUp } = useAuth();
  const { rememberInitialUnit } = usePreferences();
  const { colors, spacing, fontSize } = useTheme();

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
        <EmailField value={email} onChangeText={setEmail} error={emailError} />
        <PasswordField value={password} onChangeText={setPassword} error={passwordError} />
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

      <AuthSubmit label="Criar conta" error={submitError} submitting={submitting} onPress={handleSubmit} />

      <AuthSwitch question="Já tem uma conta?" label="Entrar" href="/login" />
    </AuthPoster>
  );
}
