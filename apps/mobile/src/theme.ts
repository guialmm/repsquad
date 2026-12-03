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

/** Títulos: Inter forte e um pouco mais justa, como nos apps do sistema. */
const heading: TextStyle = { fontFamily: fonts.bold, letterSpacing: -0.6 };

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
  return {
    isDark,
    colors: isDark ? darkColors : lightColors,
    headingStyle: heading,
    spacing,
    fontSize,
    radius,
  };
}
