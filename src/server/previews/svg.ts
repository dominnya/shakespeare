import { ICONS } from "./icons";

import type { IconName } from "./icons";
import type { FontMetrics } from "./metrics";

/*
 * Preview cards: SVG drawn here and rasterized, in the 1.91:1 shape link
 * previews crop to (X, Facebook, LinkedIn, Bluesky, ...). Colours follow
 * the app's default theme, with the upload's accent colour.
 */

export const CARD_WIDTH = 1200;
export const CARD_HEIGHT = 630;

const COLORS = {
  background: "#2A2A2A",
  tile: "#222222",
  outline: "#383838",
  primary: "#FFFFFF",
  secondary: "#C9C9C9",
  dimmed: "#9E9E9E",
  faint: "#6E6E6E",
};

/** Families of the bundled fonts (see `server/assets/fonts`). */
const SANS = "Manrope";
const MONO = "JetBrains Mono";

export interface EmbeddedImage {
  data: Uint8Array;
  type: "image/png" | "image/jpeg";
  width: number;
  height: number;
}

/** Text for SVG content & attributes, without characters XML forbids. */
export function escapeXml(text: string): string {
  return (
    text
      // eslint-disable-next-line no-control-regex -- stripping them is the point
      .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F￾￿]/g, "")
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;")
      .replaceAll("'", "&apos;")
  );
}

function color(value: string): string {
  return /^#[0-9a-f]{6}$/i.test(value) ? value : COLORS.secondary;
}

let sans: { regular?: FontMetrics; bold?: FontMetrics } = {};

/** Measures text with the bundled fonts' real glyph advances. */
export function setFontMetrics(fonts: FontMetrics[]) {
  const proportional = fonts.filter(font => !font.monospace);
  sans = {
    regular: proportional.find(font => !font.bold),
    bold: proportional.find(font => font.bold),
  };
}

/** Approximate advance of a character in Manrope, in ems. */
function estimate(char: string): number {
  if (char === " ") return 0.26;
  if ("iljI.,:;!|'`".includes(char)) return 0.28;
  if ('frt()[]{}-/\\"'.includes(char)) return 0.38;
  if ("mwMW@%".includes(char)) return 0.9;
  if (/[A-Z]/.test(char)) return 0.7;
  if (/[a-z0-9]/.test(char)) return 0.58;
  // Wide scripts the bundled fonts may lack (CJK, emoji) fall back wider
  return (char.codePointAt(0) ?? 0) > 0x2e80 ? 1 : 0.64;
}

/** Width of `text` set in Manrope at `size` pixels. */
export function textWidth(text: string, size: number, bold = false): number {
  const font = bold ? sans.bold : sans.regular;
  let ems = 0;
  for (const char of text)
    ems +=
      font?.advance(char.codePointAt(0) ?? 0) ??
      estimate(char) * (bold ? 1.05 : 1);
  return ems * size;
}

/** Cuts `text` with an ellipsis so it fits `maxWidth`. */
export function fitText(
  text: string,
  maxWidth: number,
  size: number,
  bold = false,
): string {
  if (textWidth(text, size, bold) <= maxWidth) return text;
  const chars = [...text];
  while (chars.length && textWidth(`${chars.join("")}…`, size, bold) > maxWidth)
    chars.pop();
  return `${chars.join("").trimEnd()}…`;
}

/** The largest size from `max` down to `min` at which `text` fits. */
function fitSize(
  text: string,
  maxWidth: number,
  max: number,
  min: number,
  bold = false,
): number {
  for (let size = max; size > min; size -= 2)
    if (textWidth(text, size, bold) <= maxWidth) return size;
  return min;
}

/** Splits text into lines of at most `maxWidth`, breaking at spaces. */
export function wrapText(
  text: string,
  maxWidth: number,
  size: number,
): string[] {
  const lines: string[] = [];
  for (const paragraph of text.split("\n")) {
    let line = "";
    for (const word of paragraph.split(/\s+/).filter(Boolean)) {
      const next = line ? `${line} ${word}` : word;
      if (textWidth(next, size) <= maxWidth || !line) line = next;
      else {
        lines.push(line);
        line = word;
      }
    }
    lines.push(line);
  }
  return lines.map(line => fitText(line, maxWidth, size));
}

function dataUri(image: EmbeddedImage): string {
  return `data:${image.type};base64,${Buffer.from(image.data).toString("base64")}`;
}

function text(
  x: number,
  y: number,
  content: string,
  attributes: Record<string, string | number>,
): string {
  const attrs = Object.entries(attributes)
    .map(([name, value]) => `${name}="${escapeXml(String(value))}"`)
    .join(" ");
  return `<text x="${x}" y="${y}" ${attrs} xml:space="preserve">${escapeXml(content)}</text>`;
}

function icon(
  name: IconName,
  x: number,
  y: number,
  size: number,
  fill: string,
) {
  const { faint, solid } = ICONS[name];
  return `<g transform="translate(${x} ${y}) scale(${size / 256})" fill="${fill}"><path d="${faint}" opacity="0.25"/><path d="${solid}"/></g>`;
}

function backdrop(accent: string): string {
  return `<defs><radialGradient id="glow" cx="0" cy="0" r="1" gradientUnits="userSpaceOnUse" gradientTransform="scale(980)"><stop offset="0" stop-color="${accent}" stop-opacity="0.16"/><stop offset="1" stop-color="${accent}" stop-opacity="0"/></radialGradient></defs><rect width="${CARD_WIDTH}" height="${CARD_HEIGHT}" fill="${COLORS.background}"/><rect width="${CARD_WIDTH}" height="${CARD_HEIGHT}" fill="url(#glow)"/><rect width="14" height="${CARD_HEIGHT}" fill="${accent}"/>`;
}

function svg(content: string): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${CARD_WIDTH}" height="${CARD_HEIGHT}" viewBox="0 0 ${CARD_WIDTH} ${CARD_HEIGHT}">${content}</svg>`;
}

/** Fits an image of `width` × `height` into a box, centred. */
function containRect(
  width: number,
  height: number,
  box: { x: number; y: number; size: number },
) {
  const scale = Math.min(box.size / width, box.size / height);
  const w = Math.round(width * scale);
  const h = Math.round(height * scale);
  return {
    x: box.x + Math.round((box.size - w) / 2),
    y: box.y + Math.round((box.size - h) / 2),
    w,
    h,
  };
}

export interface FileCardOptions {
  accent: string;
  /** Small line on top, e.g. the instance name */
  site: string;
  icon: IconName;
  /** Kind of file, e.g. "PDF document" */
  label: string;
  /** Facts below the label, e.g. ["12 pages", "2.4 MB"] */
  meta: string[];
  /** Public file name */
  name: string;
  /** Drawn in the tile instead of the icon */
  preview?: EmbeddedImage & {
    /** `cover` fills the tile (cover art), `contain` fits (pages) */
    fit: "contain" | "cover";
  };
  /** Text drawn on a sheet of paper in the tile, e.g. a document's start */
  page?: string;
  /** Lines below the facts, e.g. an archive's files */
  list?: { items: string[]; more: number };
  /** Audio waveform below the facts */
  waveform?: EmbeddedImage;
}

const TILE = { x: 80, y: 95, size: 440 };
const COLUMN = { x: 590, width: 540 };

function tileContent(options: FileCardOptions, accent: string): string {
  const { preview, page } = options;

  if (preview?.fit === "cover")
    return `<clipPath id="tile"><rect x="${TILE.x}" y="${TILE.y}" width="${TILE.size}" height="${TILE.size}" rx="36"/></clipPath><image x="${TILE.x}" y="${TILE.y}" width="${TILE.size}" height="${TILE.size}" preserveAspectRatio="xMidYMid slice" clip-path="url(#tile)" href="${dataUri(preview)}"/>`;

  if (preview) {
    const box = containRect(preview.width, preview.height, {
      x: TILE.x + 28,
      y: TILE.y + 28,
      size: TILE.size - 56,
    });
    return `<clipPath id="preview"><rect x="${box.x}" y="${box.y}" width="${box.w}" height="${box.h}" rx="10"/></clipPath><image x="${box.x}" y="${box.y}" width="${box.w}" height="${box.h}" preserveAspectRatio="none" clip-path="url(#preview)" href="${dataUri(preview)}"/><rect x="${box.x}" y="${box.y}" width="${box.w}" height="${box.h}" rx="10" fill="none" stroke="${COLORS.outline}" stroke-width="2"/>`;
  }

  if (page) {
    // A sheet in A4 proportions with the document's first lines
    const height = TILE.size - 56;
    const width = Math.round(height / 1.414);
    const x = TILE.x + (TILE.size - width) / 2;
    const y = TILE.y + 28;
    const lines = wrapText(page, width - 48, 15).slice(0, 18);
    return `<rect x="${x}" y="${y}" width="${width}" height="${height}" rx="10" fill="#FAFAFA"/>${lines
      .map((line, index) =>
        text(x + 24, y + 44 + index * 20, line, {
          "font-family": SANS,
          "font-size": 15,
          "font-weight": index === 0 ? 700 : 500,
          fill: index === 0 ? "#1F1F1F" : "#4A4A4A",
        }),
      )
      .join("")}`;
  }

  const size = 220;
  return icon(
    options.icon,
    TILE.x + (TILE.size - size) / 2,
    TILE.y + (TILE.size - size) / 2,
    size,
    accent,
  );
}

/** Card for files: an icon or preview, what kind of file it is & facts. */
export function fileCard(options: FileCardOptions): string {
  const accent = color(options.accent);
  const parts = [backdrop(accent)];

  parts.push(
    `<rect x="${TILE.x}" y="${TILE.y}" width="${TILE.size}" height="${TILE.size}" rx="36" fill="${COLORS.tile}" stroke="${COLORS.outline}" stroke-width="2"/>`,
    tileContent(options, accent),
  );

  if (options.site)
    parts.push(
      text(
        COLUMN.x,
        172,
        fitText(options.site.toUpperCase(), COLUMN.width, 24, true),
        {
          "font-family": SANS,
          "font-size": 24,
          "font-weight": 700,
          "letter-spacing": 3,
          fill: COLORS.dimmed,
        },
      ),
    );

  const labelSize = fitSize(options.label, COLUMN.width, 64, 34, true);
  parts.push(
    text(COLUMN.x, 252, fitText(options.label, COLUMN.width, labelSize, true), {
      "font-family": SANS,
      "font-size": labelSize,
      "font-weight": 700,
      fill: COLORS.primary,
    }),
  );

  const meta = options.meta.filter(Boolean).join(" · ");
  if (meta)
    parts.push(
      text(COLUMN.x, 312, fitText(meta, COLUMN.width, 32), {
        "font-family": SANS,
        "font-size": 32,
        "font-weight": 500,
        fill: COLORS.secondary,
      }),
    );

  if (options.waveform)
    parts.push(
      `<image x="${COLUMN.x}" y="360" width="${COLUMN.width}" height="110" preserveAspectRatio="none" href="${dataUri(options.waveform)}"/>`,
    );
  else if (options.list) {
    const items = options.list.items.slice(0, 3);
    items.forEach((item, index) =>
      parts.push(
        text(COLUMN.x, 374 + index * 34, monoFit(item, COLUMN.width, 24), {
          "font-family": MONO,
          "font-size": 24,
          fill: COLORS.dimmed,
        }),
      ),
    );
    const more = options.list.more + options.list.items.length - items.length;
    if (more > 0)
      parts.push(
        text(COLUMN.x, 374 + items.length * 34, `+ ${more} more`, {
          "font-family": SANS,
          "font-size": 24,
          "font-weight": 500,
          fill: COLORS.faint,
        }),
      );
  }

  parts.push(
    text(COLUMN.x, 520, monoFit(options.name, COLUMN.width, 26), {
      "font-family": MONO,
      "font-size": 26,
      fill: COLORS.dimmed,
    }),
  );

  return svg(parts.join(""));
}

/** JetBrains Mono advances 0.6 em per character. */
function monoFit(value: string, maxWidth: number, size: number): string {
  const max = Math.floor(maxWidth / (size * 0.6));
  const chars = [...value];
  return chars.length <= max ? value : `${chars.slice(0, max - 1).join("")}…`;
}

export interface TextCardOptions {
  accent: string;
  icon: IconName;
  name: string;
  meta: string[];
  /** The file's first lines, tabs already expanded */
  lines: string[];
  /** More lines follow the ones shown */
  truncated: boolean;
}

export const TEXT_CARD_LINES = 10;

/** Card for text & code: the first lines in an editor-like window. */
export function textCard(options: TextCardOptions): string {
  const accent = color(options.accent);
  const window = { x: 70, y: 60, w: 1060, h: 510 };
  const parts = [
    backdrop(accent),
    `<rect x="${window.x}" y="${window.y}" width="${window.w}" height="${window.h}" rx="28" fill="${COLORS.tile}" stroke="${COLORS.outline}" stroke-width="2"/>`,
    icon(options.icon, window.x + 30, window.y + 22, 40, accent),
    text(window.x + 84, window.y + 52, monoFit(options.name, 480, 26), {
      "font-family": MONO,
      "font-size": 26,
      fill: COLORS.secondary,
    }),
    text(
      window.x + window.w - 32,
      window.y + 52,
      fitText(options.meta.filter(Boolean).join(" · "), 440, 24),
      {
        "font-family": SANS,
        "font-size": 24,
        "font-weight": 500,
        fill: COLORS.dimmed,
        "text-anchor": "end",
      },
    ),
    `<rect x="${window.x}" y="${window.y + 84}" width="${window.w}" height="2" fill="${COLORS.outline}"/>`,
  ];

  const lines = options.lines.slice(0, TEXT_CARD_LINES);
  const digits = String(lines.length).length;
  const numbers = window.x + 40 + digits * 16;
  const code = numbers + 28;
  const maxWidth = window.x + window.w - 40 - code;

  lines.forEach((line, index) => {
    const y = window.y + 140 + index * 38;
    parts.push(
      text(numbers, y, String(index + 1), {
        "font-family": MONO,
        "font-size": 26,
        fill: COLORS.faint,
        "text-anchor": "end",
      }),
      text(code, y, monoFit(line, maxWidth, 26), {
        "font-family": MONO,
        "font-size": 26,
        fill: COLORS.primary,
      }),
    );
  });

  if (options.truncated)
    parts.push(
      `<defs><linearGradient id="fade" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${COLORS.tile}" stop-opacity="0"/><stop offset="1" stop-color="${COLORS.tile}"/></linearGradient></defs><rect x="${window.x + 2}" y="${window.y + window.h - 130}" width="${window.w - 4}" height="128" rx="26" fill="url(#fade)"/>`,
    );

  return svg(parts.join(""));
}
