import { createContext, useContext } from "react";
import { useColorScheme, type TextStyle } from "react-native";

import { darkColors, lightColors, type ThemeColors } from "./theme-colors";

export type { ThemeColors } from "./theme-colors";

export const headingFontFamily = "RepSquadHeading";
export const BrandFontContext = createContext(false);
const brandHeading: TextStyle = { fontFamily: headingFontFamily, fontWeight: "normal" };
const systemHeading: TextStyle = { fontWeight: "700" };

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
  lg: 20,
  xl: 24,
  title: 28,
} as const;

export const radius = {
  sm: 8,
  md: 12,
  lg: 16,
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
  const brandFontLoaded = useContext(BrandFontContext);
  return {
    isDark,
    colors: isDark ? darkColors : lightColors,
    headingStyle: brandFontLoaded ? brandHeading : systemHeading,
    spacing,
    fontSize,
    radius,
  };
}
