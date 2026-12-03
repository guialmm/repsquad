import { ActivityIndicator, Pressable, View } from "react-native";

import { useTheme } from "@/theme";
import { Text } from "@/components/text";

/**
 * Tela inteira de "carregando" ou de aviso, com "Tentar novamente" opcional.
 *
 * Sem `message`, mostra o indicador de carregamento (`loadingLabel` é o que o leitor de tela fala).
 */
export function ScreenStatus({ message, retry, loadingLabel }: {
  message?: string;
  retry?: () => void;
  loadingLabel: string;
}) {
  const { colors, spacing, fontSize } = useTheme();
  return (
    <View style={{
      flex: 1, alignItems: "center", justifyContent: "center", padding: spacing.lg,
      gap: spacing.sm, backgroundColor: colors.background,
    }}>
      {message ? (
        <Text style={{ color: colors.textMuted, fontSize: fontSize.md, textAlign: "center" }}>
          {message}
        </Text>
      ) : (
        <ActivityIndicator accessibilityLabel={loadingLabel} color={colors.primary} />
      )}
      {retry && (
        <Pressable accessibilityRole="button" onPress={retry} style={{ padding: spacing.sm }}>
          <Text style={{ color: colors.primary }}>Tentar novamente</Text>
        </Pressable>
      )}
    </View>
  );
}
