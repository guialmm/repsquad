/**
 * As cores de texto do tema passam no contraste mínimo AA (4,5:1), e a borda dos campos
 * passa nos 3:1 de componentes de interface, no claro e no escuro.
 */
import { darkColors, lightColors, plates, type ThemeColors } from "@/theme-colors";

type ColorName = keyof ThemeColors;

function luminance(hex: string): number {
  const [red, green, blue] = (hex.match(/[0-9a-f]{2}/gi) ?? []).map((pair) => {
    const channel = parseInt(pair, 16) / 255;
    return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
}

function contrast(foreground: string, background: string): number {
  const [light, dark] = [luminance(foreground), luminance(background)].sort((a, b) => b - a);
  return (light + 0.05) / (dark + 0.05);
}

const TEXTS: ColorName[] = ["text", "textMuted", "primary", "accent", "success", "warning", "danger"];
const BACKGROUNDS: ColorName[] = ["background", "surface", "surfaceAlt"];
const PAIRS: [ColorName, ColorName][] = [
  ...TEXTS.flatMap((text) => BACKGROUNDS.map((bg): [ColorName, ColorName] => [text, bg])),
  ["primaryText", "primary"],
  ["accentText", "accent"],
  ["recordText", "record"],
  ["success", "successSoft"],
  ["text", "successSoft"],
];

describe.each([
  ["claro", lightColors],
  ["escuro", darkColors],
])("tema %s", (_name, colors) => {
  test.each(PAIRS)("%s sobre %s tem contraste AA", (foreground, background) => {
    expect(contrast(colors[foreground], colors[background])).toBeGreaterThanOrEqual(4.5);
  });

  test.each(BACKGROUNDS)("a borda dos campos tem contraste 3:1 sobre %s", (background) => {
    expect(contrast(colors.controlBorder, colors[background])).toBeGreaterThanOrEqual(3);
  });

  test("usa o amarelo das anilhas para recordes", () => {
    expect(colors.record).toBe(plates.yellow);
  });
});
