import { Link, type Href } from "expo-router";
import { ActivityIndicator, Pressable, StyleSheet, View } from "react-native";

import { WAKING_MESSAGE, useSlowLoading } from "@/api/waking";
import { MIN_PASSWORD_LENGTH } from "@/auth/validation";
import { AuthField } from "@/components/auth-field";
import { Text } from "@/components/text";
import { useTheme } from "@/theme";

type FieldProps = {
  value: string;
  onChangeText: (value: string) => void;
  error: string | null;
};

export function EmailField(props: FieldProps) {
  return (
    <AuthField
      label="E-mail"
      placeholder="voce@exemplo.com"
      keyboardType="email-address"
      autoCapitalize="none"
      autoCorrect={false}
      {...props}
    />
  );
}

export function PasswordField(props: FieldProps) {
  return (
    <AuthField
      label="Senha"
      placeholder={"Mínimo " + MIN_PASSWORD_LENGTH + " caracteres"}
      secureTextEntry
      {...props}
    />
  );
}

/** Erro do envio (se houver) e o botão principal, que vira um indicador enquanto envia. */
export function AuthSubmit({ label, error, submitting, onPress }: {
  label: string;
  error: string | null;
  submitting: boolean;
  onPress: () => void;
}) {
  const { colors, spacing, fontSize, radius } = useTheme();
  // Login e cadastro esperam a API, que pode estar dormindo (#202).
  const slow = useSlowLoading(submitting);
  return (
    <>
      {error ? (
        <Text style={[styles.submitError, { color: colors.danger, fontSize: fontSize.sm }]}>
          {error}
        </Text>
      ) : null}

      <Pressable
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityState={{ busy: submitting }}
        onPress={onPress}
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
            {label}
          </Text>
        )}
      </Pressable>

      {slow ? (
        <Text style={[styles.submitError, { color: colors.textMuted, fontSize: fontSize.sm }]}>
          {WAKING_MESSAGE}
        </Text>
      ) : null}
    </>
  );
}

/** Rodapé que leva do login ao cadastro e vice-versa. */
export function AuthSwitch({ question, label, href }: { question: string; label: string; href: Href }) {
  const { colors, fontSize } = useTheme();
  return (
    <View style={styles.footer}>
      <Text style={{ color: colors.textMuted, fontSize: fontSize.sm }}>{question}</Text>
      <Link href={href} style={[styles.link, { color: colors.accent, fontSize: fontSize.sm }]}>
        {label}
      </Link>
    </View>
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
