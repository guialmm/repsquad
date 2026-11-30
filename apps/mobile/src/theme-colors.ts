export type ThemeColors = {
  background: string;
  surface: string;
  surfaceAlt: string;
  text: string;
  textMuted: string;
  border: string;
  primary: string;
  accent: string;
  accentText: string;
  primaryText: string;
  success: string;
  warning: string;
  danger: string;
};

const brandAccent = { accent: "#FF682E", accentText: "#171717" } as const;

export const lightColors: ThemeColors = {
  ...brandAccent,
  background: "#F3F1EB",
  surface: "#FFFCF7",
  surfaceAlt: "#E8E5DD",
  text: "#171717",
  textMuted: "#595956",
  border: "#D6D0C5",
  primary: "#A63412",
  primaryText: "#FFFFFF",
  success: "#17643D",
  warning: "#865000",
  danger: "#A32C39",
};

export const darkColors: ThemeColors = {
  ...brandAccent,
  background: "#171717",
  surface: "#202020",
  surfaceAlt: "#2B2B2B",
  text: "#FBF8F1",
  textMuted: "#B9B2A8",
  border: "#49474C",
  primary: "#FF682E",
  primaryText: "#171717",
  success: "#79D7A1",
  warning: "#FFC36F",
  danger: "#FFA6AE",
};
