import assert from "node:assert/strict";
import test from "node:test";

import { darkColors, lightColors } from "../src/theme-colors.ts";

function luminance(hex) {
  const rgb = hex.match(/[0-9a-f]{2}/gi).map((pair) => parseInt(pair, 16) / 255);
  const [red, green, blue] = rgb.map((channel) =>
    channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4,
  );
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
}

function assertContrast(colors, foreground, background) {
  const values = [luminance(colors[foreground]), luminance(colors[background])];
  const ratio = (Math.max(...values) + 0.05) / (Math.min(...values) + 0.05);
  assert.ok(ratio >= 4.5, foreground + " sobre " + background + ": " + ratio.toFixed(2) + ":1");
}

for (const [name, colors] of [["claro", lightColors], ["escuro", darkColors]]) {
  test("tema " + name + " atende WCAG AA nas combinações de texto", () => {
    for (const text of ["text", "textMuted", "primary", "success", "warning", "danger"]) {
      for (const background of ["background", "surface", "surfaceAlt"]) {
        assertContrast(colors, text, background);
      }
    }
    assertContrast(colors, "primaryText", "primary");
    assert.equal(colors.accent, "#FF682E");
    assertContrast(colors, "accentText", "accent");
  });
}
