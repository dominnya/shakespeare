import { PDFiumLibrary } from "@hyzyla/pdfium";
import { initWasm, Resvg } from "@resvg/resvg-wasm";

import { readFontMetrics } from "./metrics";
import { encodePng } from "./png";
import { setFontMetrics } from "./svg";

import type { FontMetrics } from "./metrics";

/**
 * WebAssembly binaries & fonts, loaded once: from Nitro's server assets in
 * the app, from disk in tests. WebAssembly keeps the server output plain
 * JavaScript, the same on every platform.
 */
export interface PreviewAssets {
  resvgWasm(): Promise<Uint8Array>;
  pdfiumWasm(): Promise<Uint8Array>;
  fonts(): Promise<Uint8Array[]>;
}

let fonts: Promise<Uint8Array[]> | undefined;

function setupResvg(assets: PreviewAssets): Promise<Uint8Array[]> {
  fonts ??= (async () => {
    await initWasm(await assets.resvgWasm());
    return assets.fonts();
  })().catch(error => {
    fonts = undefined;
    throw error;
  });
  return fonts;
}

let metrics: Promise<void> | undefined;

/** Lets cards measure text with the fonts they're drawn in. */
export function loadFontMetrics(assets: PreviewAssets): Promise<void> {
  metrics ??= setupResvg(assets).then(buffers =>
    setFontMetrics(
      buffers
        .map(readFontMetrics)
        .filter((font): font is FontMetrics => font !== null),
    ),
  );
  return metrics;
}

/** Renders SVG to PNG, optionally scaled to a width. */
export async function rasterize(
  svg: string | Uint8Array,
  assets: PreviewAssets,
  width?: number,
): Promise<{ data: Uint8Array; width: number; height: number }> {
  const fontBuffers = await setupResvg(assets);
  const resvg = new Resvg(svg, {
    fitTo: width ? { mode: "width", value: width } : { mode: "original" },
    font: {
      fontBuffers,
      defaultFontFamily: "Manrope",
      sansSerifFamily: "Manrope",
      monospaceFamily: "JetBrains Mono",
    },
  });
  try {
    const image = resvg.render();
    const result = {
      data: image.asPng(),
      width: image.width,
      height: image.height,
    };
    image.free();
    return result;
  } finally {
    resvg.free();
  }
}

/** Size of an SVG document as drawn, without rendering it. */
export async function svgSize(
  svg: string | Uint8Array,
  assets: PreviewAssets,
): Promise<{ width: number; height: number }> {
  const fontBuffers = await setupResvg(assets);
  const resvg = new Resvg(svg, { font: { fontBuffers } });
  try {
    return { width: resvg.width, height: resvg.height };
  } finally {
    resvg.free();
  }
}

let pdfium: Promise<PDFiumLibrary> | undefined;

function setupPdfium(assets: PreviewAssets): Promise<PDFiumLibrary> {
  pdfium ??= assets
    .pdfiumWasm()
    .then(wasmBinary => PDFiumLibrary.init({ wasmBinary }))
    .catch(error => {
      pdfium = undefined;
      throw error;
    });
  return pdfium;
}

/** Renders a PDF's first page to PNG at `width` pixels, with its page count. */
export async function renderPdf(
  data: Uint8Array,
  assets: PreviewAssets,
  width: number,
): Promise<{
  page: { data: Uint8Array; width: number; height: number };
  pages: number;
}> {
  const library = await setupPdfium(assets);
  const document = await library.loadDocument(data);
  try {
    const pages = document.getPageCount();
    const page = document.getPage(0);
    const { originalWidth, originalHeight } = page.getOriginalSize();
    // Long pages are capped so a receipt roll can't allocate gigabytes
    const scale = Math.min(
      width / originalWidth,
      (width * 3) / Math.max(originalHeight, 1),
    );
    const bitmap = await page.render({ scale, render: "bitmap" });
    page.close();
    return {
      page: {
        data: encodePng(bitmap.data, bitmap.width, bitmap.height),
        width: bitmap.width,
        height: bitmap.height,
      },
      pages,
    };
  } finally {
    document.destroy();
  }
}
