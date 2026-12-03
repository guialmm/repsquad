import { StyleSheet, View } from "react-native";

import { plates } from "@/theme-colors";
import { useTheme } from "@/theme";

import { Text } from "./text";

/**
 * Título da tela: grande nas abas e menor (`compact`) nas telas internas e nos diálogos.
 * `brand` mostra a marca do app acima do título, como na tela de login.
 */
export function ScreenHeader({
  title,
  subtitle,
  brand,
  compact,
}: {
  title: string;
  subtitle?: string;
  brand?: boolean;
  compact?: boolean;
}) {
  const { colors, fontSize, headingStyle, spacing } = useTheme();

  return (
    <View style={{ paddingTop: compact ? 0 : spacing.md, paddingBottom: spacing.xs, gap: spacing.sm }}>
      {brand ? <BrandMark /> : null}
      <Text
        accessibilityRole="header"
        style={[
          headingStyle,
          { color: colors.text, fontSize: compact ? fontSize.xl : fontSize.title, lineHeight: compact ? 28 : 36 },
        ]}
      >
        {title}
      </Text>
      {subtitle ? (
        <Text style={{ color: colors.textMuted, fontSize: fontSize.md, lineHeight: 22 }}>{subtitle}</Text>
      ) : null}
    </View>
  );
}

/**
 * O símbolo do RepSquad: a ponta de uma barra com três anilhas vistas de lado,
 * uma por amigo do time (vermelha, azul e amarela).
 */
export function PlateMark({ size = 40 }: { size?: number }) {
  const { colors } = useTheme();
  const unit = size / 40;
  // Igual ao ícone do app: fundo ferro e barra giz nos dois temas.
  const tile = "#14161B";
  const bar = "#F2F3F5";
  const plate = (height: number, color: string) => (
    <View style={{ width: 6 * unit, height: height * unit, borderRadius: 2.5 * unit, backgroundColor: color }} />
  );

  return (
    <View
      accessible={false}
      style={[styles.tile, {
        width: size, height: size, borderRadius: size * 0.3, backgroundColor: tile,
        borderWidth: StyleSheet.hairlineWidth, borderColor: colors.border,
      }]}
    >
      <View style={[styles.bar, { height: 3 * unit, borderRadius: unit, backgroundColor: bar, left: 6 * unit, right: 6 * unit }]} />
      <View style={[styles.plates, { gap: 2 * unit }]}>
        {plate(26, plates.red)}
        {plate(21, plates.blue)}
        {plate(15, plates.yellow)}
        <View style={{ width: 2.4 * unit, height: 9 * unit, borderRadius: unit, backgroundColor: bar }} />
      </View>
    </View>
  );
}

export function BrandMark({ size = 40 }: { size?: number }) {
  const { colors, headingStyle } = useTheme();

  return (
    <View style={styles.brandRow} accessible accessibilityLabel="RepSquad">
      <PlateMark size={size} />
      <Text style={[headingStyle, { color: colors.text, fontSize: size * 0.5 }]}>RepSquad</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  brandRow: { flexDirection: "row", alignItems: "center", gap: 12, marginBottom: 28 },
  tile: { alignItems: "center", justifyContent: "center", overflow: "hidden" },
  bar: { position: "absolute", top: "50%", marginTop: -1.5 },
  plates: { flexDirection: "row", alignItems: "center" },
});
