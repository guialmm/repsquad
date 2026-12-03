import { createContext, useContext } from "react";
import { useColorScheme, type TextStyle } from "react-native";

import { darkColors, lightColors, type ThemeColors } from "./theme-colors";

export type { ThemeColors } from "./theme-colors";

/**
 * Fonte: Inter, a mesma família em todo o app (carregada no `app/_layout.tsx`).
 * O componente `Text` de `@/components/text` escolhe o arquivo pelo `fontWeight`.
 */
export const fonts = {
  regular: "Inter_400Regular",
  medium: "Inter_500Medium",
  semibold: "Inter_600SemiBold",
  bold: "Inter_700Bold",
  extrabold: "Inter_800ExtraBold",
} as const;

type FontWeight = NonNullable<TextStyle["fontWeight"]>;

const FAMILY_BY_WEIGHT: Record<string, string> = {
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
 * Diz se a Inter já carregou. O `app/_layout.tsx` liga quando o `useFonts` termina.
 * Desligado (carregando, falhou ou fora do app, como nos testes), tudo fica na fonte do sistema.
 */
export const FontsReadyContext = createContext(false);

export function useFontsReady(): boolean {
  return useContext(FontsReadyContext);
}

/**
 * Estilo de fonte para um peso: o arquivo da Inter daquele peso quando ela está pronta,
 * ou o próprio `fontWeight` na fonte do sistema enquanto ela não está.
 * Fonte própria precisa de um arquivo por peso, por isso o peso vira família.
 */
export function fontFor(weight: FontWeight | undefined, ready: boolean): TextStyle {
  if (!ready) return weight === undefined ? {} : { fontWeight: weight };
  return { fontFamily: FAMILY_BY_WEIGHT[String(weight ?? "400")] ?? fonts.regular, fontWeight: undefined };
}

/** Títulos: Inter forte e um pouco mais justa, como nos apps do sistema. */
const HEADING_SPACING = -0.6;

export const spacing = {
  xs: 4,
  sm: 8,
  md: 16,
  lg: 24,
  xl: 32,
} as const;

export const fontSize = {
  xs: 12,
  sm: 14,
  md: 16,
  lg: 18,
  xl: 22,
  title: 28,
} as const;

/** Raio por hierarquia: o bloco grande arredonda mais que o botão, que arredonda mais que o campo. */
export const radius = {
  sm: 10,
  md: 14,
  lg: 22,
  full: 9999,
} as const;

export type Theme = {
  isDark: boolean;
  colors: ThemeColors;
  headingStyle: TextStyle;
  spacing: typeof spacing;
  fontSize: typeof fontSize;
  radius: typeof radius;
};

export function useTheme(): Theme {
  const isDark = useColorScheme() === "dark";
  const fontsReady = useFontsReady();
  return {
    isDark,
    colors: isDark ? darkColors : lightColors,
    headingStyle: { ...fontFor("700", fontsReady), letterSpacing: HEADING_SPACING },
    spacing,
    fontSize,
    radius,
  };
}
