import { StyleSheet, Text as NativeText, type TextProps, type TextStyle } from "react-native";

import { fonts } from "@/theme";

const BY_WEIGHT: Record<string, string> = {
  "100": fonts.regular,
  "200": fonts.regular,
  "300": fonts.regular,
  "400": fonts.regular,
  normal: fonts.regular,
  "500": fonts.medium,
  "600": fonts.semibold,
  "700": fonts.bold,
  bold: fonts.bold,
  "800": fonts.extrabold,
  "900": fonts.extrabold,
};

/**
 * O `Text` do app: igual ao do React Native, mas na fonte Inter com o peso pedido
 * em `fontWeight`. Quem já define `fontFamily` (como os títulos) fica como está.
 * Fonte própria precisa de um arquivo por peso, por isso trocamos o peso pela família.
 */
export function Text({ style, ...props }: TextProps) {
  const flat = (StyleSheet.flatten(style) ?? {}) as TextStyle;
  if (flat.fontFamily) return <NativeText {...props} style={style} />;
  const family = BY_WEIGHT[String(flat.fontWeight ?? "400")] ?? fonts.regular;
  return <NativeText {...props} style={[style, { fontFamily: family, fontWeight: undefined }]} />;
}
