import { readFile } from "node:fs/promises";
import { join } from "node:path";

import type { PreviewAssets } from "../../../src/server/previews/raster";

const root = join(import.meta.dir, "../../..");

/** Preview assets read from disk, as the server bundles them. */
export const testAssets: PreviewAssets = {
  resvgWasm: () =>
    readFile(join(root, "node_modules/@resvg/resvg-wasm/index_bg.wasm")),
  pdfiumWasm: () =>
    readFile(join(root, "node_modules/@hyzyla/pdfium/dist/pdfium.wasm")),
  fonts: () =>
    Promise.all(
      [
        "Manrope-Medium.ttf",
        "Manrope-Bold.ttf",
        "JetBrainsMono-Regular.ttf",
      ].map(name => readFile(join(root, "src/server/assets/fonts", name))),
    ),
};
