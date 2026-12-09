import { ActivityIndicator, View } from "react-native";

import { WAKING_MESSAGE, useSlowLoading } from "@/api/waking";
import { Text } from "@/components/text";
import { useTheme } from "@/theme";

/** Indicador de carregamento que mostra o aviso de servidor acordando quando demora (#202). */
export function WakingIndicator({ label }: { label: string }) {
  const { colors, spacing, fontSize } = useTheme();
  const slow = useSlowLoading(true);
  return (
    <View style={{ alignItems: "center", gap: spacing.sm }}>
      <ActivityIndicator accessibilityLabel={label} color={colors.primary} />
      {slow && (
        <Text style={{ color: colors.textMuted, fontSize: fontSize.sm, textAlign: "center" }}>
          {WAKING_MESSAGE}
        </Text>
      )}
    </View>
  );
}
