import { describe, expect, test } from "bun:test";

import {
  decodePalette,
  DEFAULT_THEME,
  encodePalette,
  PALETTE_GROUPS,
  PALETTE_TOKENS,
  paletteStyle,
  parseThemeName,
  presetPalette,
  THEME_PRESETS,
  themePalette,
} from "../../src/utils/theme";

const colors = await Bun.file(
  new URL("../../src/assets/styles/theme/colors.styl", import.meta.url),
).text();

describe("theme", () => {
  test("presets define every token", () => {
    for (const { palette } of THEME_PRESETS)
      expect(Object.keys(palette).sort()).toEqual([...PALETTE_TOKENS].sort());
    for (const { palette } of THEME_PRESETS)
      for (const color of Object.values(palette))
        expect(color).toMatch(/^#[0-9A-F]{6}$/);
  });

  test("stylus reads every token, the editor lists every token", () => {
    for (const token of PALETTE_TOKENS)
      expect(colors).toContain(`cs-${token} = unquote("var(--cs-${token})")`);
    expect(
      PALETTE_GROUPS.flatMap(group =>
        group.tokens.map(({ token }) => token),
      ).sort(),
    ).toEqual([...PALETTE_TOKENS].sort());
  });

  test("custom palettes round-trip through the cookie", () => {
    const palette = presetPalette("moss");
    const encoded = encodePalette(palette);
    expect(encoded).toMatch(/^[0-9A-F]{6}(-[0-9A-F]{6}){10}$/);
    expect(decodePalette(encoded)).toEqual(
      Object.fromEntries(
        Object.entries(palette).map(([token, color]) => [
          token,
          color.toLowerCase(),
        ]),
      ) as typeof palette,
    );
  });

  test("tampered cookies are dropped", () => {
    const valid = encodePalette(presetPalette("graphite"));
    expect(decodePalette(undefined)).toBeNull();
    expect(decodePalette(123)).toBeNull();
    expect(decodePalette("")).toBeNull();
    expect(decodePalette(valid.split("-").slice(1).join("-"))).toBeNull();
    expect(decodePalette(`${valid}-ffffff`)).toBeNull();
    expect(decodePalette(valid.replace(/^....../, "00000g"))).toBeNull();
    expect(decodePalette(valid.replace(/^....../, "000;color:red"))).toBeNull();
  });

  test("unknown theme names fall back to the default", () => {
    expect(parseThemeName("slate")).toBe("slate");
    expect(parseThemeName("custom")).toBe("custom");
    expect(parseThemeName("neon")).toBe(DEFAULT_THEME);
    expect(parseThemeName(null)).toBe(DEFAULT_THEME);
  });

  test("custom without a palette shows the default", () => {
    expect(themePalette({ name: "custom", custom: null })).toEqual(
      presetPalette(DEFAULT_THEME),
    );
    const custom = { ...presetPalette("clay"), background: "#123456" };
    expect(themePalette({ name: "custom", custom })).toEqual(custom);
    expect(themePalette({ name: "ink", custom })).toEqual(presetPalette("ink"));
  });

  test("palettes become custom properties", () => {
    const style = paletteStyle(presetPalette("graphite"));
    expect(style.split(";")).toHaveLength(PALETTE_TOKENS.length);
    expect(style).toContain("--cs-background:#2A2A2A");
    expect(style).toContain("--cs-hover-background:#272727");
  });
});
