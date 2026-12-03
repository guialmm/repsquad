import { StyleSheet, Text as NativeText, type TextProps, type TextStyle } from "react-native";

import { fontFor, useFontsReady } from "@/theme";

/**
 * O `Text` do app: igual ao do React Native, mas na fonte Inter com o peso pedido
 * em `fontWeight`, assim que ela carrega. Antes disso (ou se ela falhar), fica a fonte
 * do sistema com o mesmo peso. Quem já define `fontFamily` (como os títulos) fica como está.
 */
export function Text({ style, ...props }: TextProps) {
  const ready = useFontsReady();
  const flat = (StyleSheet.flatten(style) ?? {}) as TextStyle;
  if (flat.fontFamily || !ready) return <NativeText {...props} style={style} />;
  return <NativeText {...props} style={[style, fontFor(flat.fontWeight, true)]} />;
}
