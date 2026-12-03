/**
 * Cores do RepSquad, no conceito "Anilha": a base é neutra (giz e ferro) e a cor
 * só aparece com significado, como nas anilhas olímpicas da academia.
 * Detalhes e regras de uso: docs/design-system.md.
 */
export type ThemeColors = {
  background: string;
  surface: string;
  surfaceAlt: string;
  text: string;
  textMuted: string;
  border: string;
  /** Borda de campos editáveis: precisa de 3:1 contra o fundo para o campo vazio ser visto (WCAG 1.4.11). */
  controlBorder: string;
  /** Botão principal: ferro no tema claro, giz no escuro. */
  primary: string;
  primaryText: string;
  /** Azul de anilha: links, aba ativa, foco e progresso. */
  accent: string;
  accentText: string;
  /** Verde de anilha: série feita. `successSoft` é o fundo da linha marcada. */
  success: string;
  successSoft: string;
  /** Amarelo de anilha: recorde. `warning` é a versão legível como texto. */
  warning: string;
  record: string;
  recordText: string;
  danger: string;
};

/** As três anilhas do logo, uma por amigo do time. Iguais nos dois temas. */
export const plates = {
  red: "#E0313F",
  blue: "#2B54E0",
  yellow: "#F6C21C",
} as const;

export const lightColors: ThemeColors = {
  background: "#F2F3F5",
  surface: "#FFFFFF",
  surfaceAlt: "#E9EBEF",
  text: "#14161B",
  textMuted: "#5B616E",
  border: "#E0E3E8",
  controlBorder: "#7D8390",
  primary: "#14161B",
  primaryText: "#FFFFFF",
  accent: "#2747CC",
  accentText: "#FFFFFF",
  success: "#127A45",
  successSoft: "#E3F4EA",
  warning: "#855E00",
  record: plates.yellow,
  recordText: "#14161B",
  danger: "#C42638",
};

export const darkColors: ThemeColors = {
  background: "#0E0F12",
  surface: "#17191E",
  surfaceAlt: "#22252C",
  text: "#F2F3F5",
  textMuted: "#A0A5B1",
  border: "#2A2E36",
  controlBorder: "#6B7180",
  primary: "#F2F3F5",
  primaryText: "#0E0F12",
  accent: "#8AA2FF",
  accentText: "#0E0F12",
  success: "#45D48A",
  successSoft: "#15291F",
  warning: "#F6C21C",
  record: plates.yellow,
  recordText: "#14161B",
  danger: "#FF7D88",
};
