/**
 * Every colour of the interface. Each token is a `--cs-*` custom property
 * on `<html>`, read by the matching Stylus variable (`cs-background`, …).
 */
export const PALETTE_TOKENS = [
  "overlay",
  "active-background",
  "hover-background",
  "background",
  "disabled-input",
  "outline",
  "dimmed",
  "secondary",
  "primary",
  "danger",
  "success",
] as const;

export type PaletteToken = (typeof PALETTE_TOKENS)[number];
export type Palette = Record<PaletteToken, string>;

/** Tokens as the custom palette editor groups & names them. */
export const PALETTE_GROUPS: {
  label: string;
  tokens: { token: PaletteToken; label: string }[];
}[] = [
  {
    label: "Surfaces",
    tokens: [
      { token: "background", label: "Background" },
      { token: "hover-background", label: "Hover" },
      { token: "active-background", label: "Pressed" },
      { token: "overlay", label: "Tooltips & toasts" },
      { token: "outline", label: "Outlines" },
      { token: "disabled-input", label: "Disabled fields" },
    ],
  },
  {
    label: "Text",
    tokens: [
      { token: "primary", label: "Primary" },
      { token: "secondary", label: "Secondary" },
      { token: "dimmed", label: "Dimmed" },
    ],
  },
  {
    label: "Status",
    tokens: [
      { token: "danger", label: "Danger" },
      { token: "success", label: "Success" },
    ],
  },
];

const status = { danger: "#E5484D", success: "#46A758" };

// All dark and barely tinted, so content stays the focus. The tinted ones
// share graphite's lightness steps (worked out in OKLCH) for equal contrast.
export const THEME_PRESETS = [
  {
    id: "graphite",
    label: "Graphite",
    palette: {
      overlay: "#151515",
      "active-background": "#222222",
      "hover-background": "#272727",
      background: "#2A2A2A",
      "disabled-input": "#343434",
      outline: "#383838",
      dimmed: "#9E9E9E",
      secondary: "#C9C9C9",
      primary: "#FFFFFF",
      ...status,
    },
  },
  {
    id: "onyx",
    label: "Onyx",
    palette: {
      overlay: "#070707",
      "active-background": "#121212",
      "hover-background": "#171717",
      background: "#191919",
      "disabled-input": "#232323",
      outline: "#272727",
      dimmed: "#9E9E9E",
      secondary: "#C9C9C9",
      primary: "#FFFFFF",
      ...status,
    },
  },
  {
    id: "slate",
    label: "Slate",
    palette: {
      overlay: "#11151B",
      "active-background": "#1E2329",
      "hover-background": "#23282E",
      background: "#262B31",
      "disabled-input": "#2F353B",
      outline: "#33393F",
      dimmed: "#9A9FA4",
      secondary: "#C5CAD0",
      primary: "#F1F4F7",
      ...status,
    },
  },
  {
    id: "ink",
    label: "Ink",
    palette: {
      overlay: "#070B15",
      "active-background": "#121822",
      "hover-background": "#171C27",
      background: "#1A1F2A",
      "disabled-input": "#232934",
      outline: "#272D38",
      dimmed: "#9A9EA6",
      secondary: "#C5C9D1",
      primary: "#F1F4F8",
      ...status,
    },
  },
  {
    id: "moss",
    label: "Moss",
    palette: {
      overlay: "#121712",
      "active-background": "#1F241F",
      "hover-background": "#242924",
      background: "#272C26",
      "disabled-input": "#303630",
      outline: "#343A34",
      dimmed: "#9B9F9B",
      secondary: "#C6CBC6",
      primary: "#F1F4F1",
      ...status,
    },
  },
  {
    id: "clay",
    label: "Clay",
    palette: {
      overlay: "#191410",
      "active-background": "#27211D",
      "hover-background": "#2C2622",
      background: "#2F2925",
      "disabled-input": "#39332E",
      outline: "#3D3732",
      dimmed: "#A29D9A",
      secondary: "#CDC8C4",
      primary: "#F6F3F0",
      ...status,
    },
  },
  {
    id: "dusk",
    label: "Dusk",
    palette: {
      overlay: "#17131A",
      "active-background": "#242027",
      "hover-background": "#29252C",
      background: "#2C282F",
      "disabled-input": "#36323A",
      outline: "#3A363E",
      dimmed: "#A09CA3",
      secondary: "#CBC7CE",
      primary: "#F5F2F6",
      ...status,
    },
  },
] as const satisfies { id: string; label: string; palette: Palette }[];

export type ThemePresetId = (typeof THEME_PRESETS)[number]["id"];
export type ThemeName = ThemePresetId | "custom";

export interface ThemeState {
  name: ThemeName;
  /** Kept while a preset is picked, so switching back restores it */
  custom: Palette | null;
}

export const DEFAULT_THEME: ThemePresetId = "graphite";

export function presetPalette(id: ThemePresetId): Palette {
  return (THEME_PRESETS.find(preset => preset.id === id) ?? THEME_PRESETS[0])
    .palette;
}

export function parseThemeName(value: unknown): ThemeName {
  return value === "custom" || THEME_PRESETS.some(preset => preset.id === value)
    ? (value as ThemeName)
    : DEFAULT_THEME;
}

export function themePalette({ name, custom }: ThemeState): Palette {
  if (name === "custom") return custom ?? presetPalette(DEFAULT_THEME);
  return presetPalette(name);
}

/** Compact cookie form: `rrggbb` per token, in token order. */
export function encodePalette(palette: Palette): string {
  return PALETTE_TOKENS.map(token => palette[token].slice(1)).join("-");
}

/** Cookies are user input: anything but a complete palette is dropped. */
export function decodePalette(value: unknown): Palette | null {
  if (typeof value !== "string") return null;
  const colors = value.toLowerCase().split("-");
  if (
    colors.length !== PALETTE_TOKENS.length ||
    !colors.every(color => /^[0-9a-f]{6}$/.test(color))
  )
    return null;
  return Object.fromEntries(
    PALETTE_TOKENS.map((token, index) => [token, `#${colors[index]}`]),
  ) as Palette;
}

/** Inline style declaring the palette's custom properties. */
export function paletteStyle(palette: Palette): string {
  return PALETTE_TOKENS.map(token => `--cs-${token}:${palette[token]}`).join(
    ";",
  );
}
