import { ActivityIndicator, Pressable, View } from "react-native";

import { useTheme } from "@/theme";
import { Text } from "@/components/text";

export function HistoryStatus({ message, retry }: { message?: string; retry?: () => void }) {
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
        <ActivityIndicator accessibilityLabel="Carregando histórico" color={colors.primary} />
      )}
      {retry && (
        <Pressable accessibilityRole="button" onPress={retry} style={{ padding: spacing.sm }}>
          <Text style={{ color: colors.primary }}>Tentar novamente</Text>
        </Pressable>
      )}
    </View>
  );
}
