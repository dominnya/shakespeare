/**
 * Glyph advances read from TrueType fonts (`cmap` + `hmtx`), so cards can
 * measure text the way it will be drawn: long labels shrink or get an
 * ellipsis instead of running off the card.
 */
export interface FontMetrics {
  bold: boolean;
  monospace: boolean;
  /** Advance of a character in ems, `null` when the font lacks it */
  advance(codePoint: number): number | null;
}

interface Table {
  offset: number;
  length: number;
}

function tables(view: DataView): Map<string, Table> {
  const map = new Map<string, Table>();
  const count = view.getUint16(4);
  for (let index = 0; index < count; index++) {
    const record = 12 + index * 16;
    const tag = String.fromCharCode(
      view.getUint8(record),
      view.getUint8(record + 1),
      view.getUint8(record + 2),
      view.getUint8(record + 3),
    );
    map.set(tag, {
      offset: view.getUint32(record + 8),
      length: view.getUint32(record + 12),
    });
  }
  return map;
}

/** Glyph lookup from a format 4 (BMP) or format 12 (full Unicode) subtable. */
function glyphLookup(
  view: DataView,
  cmap: Table,
): ((codePoint: number) => number) | null {
  const subtables = view.getUint16(cmap.offset + 2);
  let format4: number | null = null;
  let format12: number | null = null;

  for (let index = 0; index < subtables; index++) {
    const record = cmap.offset + 4 + index * 8;
    const platform = view.getUint16(record);
    const encoding = view.getUint16(record + 2);
    const offset = cmap.offset + view.getUint32(record + 4);
    const format = view.getUint16(offset);
    if (format === 12 && (platform === 3 || platform === 0)) format12 = offset;
    if (format === 4 && ((platform === 3 && encoding === 1) || platform === 0))
      format4 = offset;
  }

  if (format12 !== null) {
    const table = format12;
    const groups = view.getUint32(table + 12);
    return codePoint => {
      let low = 0;
      let high = groups - 1;
      while (low <= high) {
        const middle = (low + high) >> 1;
        const group = table + 16 + middle * 12;
        const start = view.getUint32(group);
        const end = view.getUint32(group + 4);
        if (codePoint < start) high = middle - 1;
        else if (codePoint > end) low = middle + 1;
        else return view.getUint32(group + 8) + codePoint - start;
      }
      return 0;
    };
  }

  if (format4 !== null) {
    const table = format4;
    const segments = view.getUint16(table + 6) / 2;
    const ends = table + 14;
    const starts = ends + segments * 2 + 2;
    const deltas = starts + segments * 2;
    const rangeOffsets = deltas + segments * 2;
    return codePoint => {
      if (codePoint > 0xffff) return 0;
      for (let segment = 0; segment < segments; segment++) {
        if (codePoint > view.getUint16(ends + segment * 2)) continue;
        const start = view.getUint16(starts + segment * 2);
        if (codePoint < start) return 0;
        const delta = view.getInt16(deltas + segment * 2);
        const rangeOffsetAt = rangeOffsets + segment * 2;
        const rangeOffset = view.getUint16(rangeOffsetAt);
        if (rangeOffset === 0) return (codePoint + delta) & 0xffff;
        const glyph = view.getUint16(
          rangeOffsetAt + rangeOffset + (codePoint - start) * 2,
        );
        return glyph === 0 ? 0 : (glyph + delta) & 0xffff;
      }
      return 0;
    };
  }

  return null;
}

/** Metrics of a TrueType font, or `null` if it can't be read. */
export function readFontMetrics(bytes: Uint8Array): FontMetrics | null {
  try {
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const map = tables(view);
    const head = map.get("head");
    const hhea = map.get("hhea");
    const hmtx = map.get("hmtx");
    const cmap = map.get("cmap");
    if (!head || !hhea || !hmtx || !cmap) return null;

    const unitsPerEm = view.getUint16(head.offset + 18);
    const metricsCount = view.getUint16(hhea.offset + 34);
    const glyph = glyphLookup(view, cmap);
    if (!glyph || !unitsPerEm || !metricsCount) return null;

    const os2 = map.get("OS/2");
    const post = map.get("post");
    const advances = new Map<number, number | null>();

    return {
      bold: os2 ? view.getUint16(os2.offset + 4) >= 600 : false,
      monospace: post ? view.getUint32(post.offset + 12) !== 0 : false,
      advance(codePoint) {
        let advance = advances.get(codePoint);
        if (advance === undefined) {
          const id = glyph(codePoint);
          // Glyphs past the metrics share the last advance
          const index = Math.min(id, metricsCount - 1);
          advance = id
            ? view.getUint16(hmtx.offset + index * 4) / unitsPerEm
            : null;
          advances.set(codePoint, advance);
        }
        return advance;
      },
    };
  } catch {
    return null;
  }
}
