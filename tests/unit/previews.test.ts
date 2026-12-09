import { describe, expect, test } from "bun:test";
import { readFile } from "node:fs/promises";
import { join } from "node:path";

import {
  createPreview,
  decodeText,
  textLines,
} from "../../src/server/previews/generate";
import { readFontMetrics } from "../../src/server/previews/metrics";
import { encodePng } from "../../src/server/previews/png";
import { escapeXml, fitText } from "../../src/server/previews/svg";
import { readZipEntries, readZipEntry } from "../../src/server/previews/zip";
import { imageDimensions } from "../../src/server/utils/dimensions";
import { testAssets } from "./helpers/preview-assets";

import type { PreviewSource } from "../../src/server/previews/generate";

const fixtures = join(import.meta.dir, "../e2e/fixtures");

/** Bytes read in ranges, like stored objects. */
function readable(bytes: Uint8Array) {
  const blob = new Blob([bytes as Uint8Array<ArrayBuffer>]);
  return { size: bytes.length, slice: blob.slice.bind(blob) };
}

function source(
  bytes: Uint8Array,
  mimetype: string,
  extension: string,
): PreviewSource {
  return {
    mimetype,
    extension,
    size: bytes.length,
    name: `Ab12.${extension}`,
    accent: "#5865F2",
    site: "Shakespeare",
    file: readable(bytes),
    url: () => {
      throw new Error("No ffmpeg in these tests");
    },
  };
}

/** Previews without ffmpeg, so results don't depend on the machine. */
const preview = (bytes: Uint8Array, mimetype: string, extension: string) =>
  createPreview(source(bytes, mimetype, extension), testAssets, null);

const fixture = async (name: string) =>
  new Uint8Array(await readFile(join(fixtures, name)));

const text = (value: string) => new TextEncoder().encode(value);

describe("preview cards", () => {
  test("text shows its first lines", async () => {
    const card = await preview(
      text("const answer = 42;\n\tconsole.log(answer);\n"),
      "text/plain",
      "ts",
    );
    expect(card?.type).toBe("image/png");
    expect(imageDimensions(card!.data)).toEqual({ width: 1200, height: 630 });
  });

  test("PDFs show their first page and page count", async () => {
    const pdf = text(
      "%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[3 0 R 4 0 R]/Count 2>>endobj\n3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 595 842]>>endobj\n4 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 595 842]>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF",
    );
    const card = await preview(pdf, "application/pdf", "pdf");
    expect(card?.details).toEqual({ pages: 2 });
    expect(imageDimensions(card!.data)).toEqual({ width: 1200, height: 630 });

    // Damaged documents still get a card
    const broken = await preview(
      text("%PDF-1.4 nope"),
      "application/pdf",
      "pdf",
    );
    expect(broken?.details).toEqual({});
  });

  test("archives list their files, documents show their text", async () => {
    const zip = await preview(
      await fixture("bundle.zip"),
      "application/zip",
      "zip",
    );
    expect(zip?.details).toEqual({ files: 5 });

    const docx = await preview(
      await fixture("notes.docx"),
      "application/octet-stream",
      "docx",
    );
    expect(docx?.type).toBe("image/png");
  });

  test("SVGs are rasterized at a sensible size", async () => {
    const card = await preview(
      text(
        '<svg xmlns="http://www.w3.org/2000/svg" width="40" height="20"><rect width="40" height="20" fill="red"/></svg>',
      ),
      "image/svg+xml",
      "svg",
    );
    expect(card?.dimensions).toEqual({ width: 40, height: 20 });
    expect(imageDimensions(card!.data)).toEqual({ width: 600, height: 300 });

    // Extreme shapes would make enormous bitmaps: a card instead
    const needle = await preview(
      text(
        '<svg xmlns="http://www.w3.org/2000/svg" width="1" height="100000"/>',
      ),
      "image/svg+xml",
      "svg",
    );
    expect(imageDimensions(needle!.data)).toEqual({ width: 1200, height: 630 });
  });

  test("without ffmpeg, images stay as they are and videos get a card", async () => {
    const png = encodePng(new Uint8Array(4 * 4 * 4), 4, 4);
    expect(await preview(png, "image/png", "png")).toBeNull();

    const video = await preview(await fixture("clip.mp4"), "video/mp4", "mp4");
    expect(imageDimensions(video!.data)).toEqual({ width: 1200, height: 630 });
  });

  test("anything else gets a file card", async () => {
    const card = await preview(
      new Uint8Array(256).map((_, index) => index),
      "application/octet-stream",
      "bin",
    );
    expect(imageDimensions(card!.data)).toEqual({ width: 1200, height: 630 });
  });
});

describe("preview helpers", () => {
  test("text decoding", () => {
    expect(decodeText(text("﻿hello"))).toBe("hello");
    // A character cut off at the end is fine
    expect(decodeText(text("zażółć").subarray(0, 9))).toBe("zażół");
    expect(
      decodeText(new Uint8Array([0x63, 0x61, 0x66, 0xe9, 0x20, 0xe9])),
    ).toBe("café é");
    expect(decodeText(new Uint8Array([1, 0, 2]))).toBeNull();
  });

  test("text lines", () => {
    expect(textLines("a\r\n\tb  \n\n\n")).toEqual(["a", "    b"]);
    expect(textLines("x\n".repeat(40)).length).toBe(11);
  });

  test("ZIP archives are read in ranges", async () => {
    const zip = readable(await fixture("bundle.zip"));
    const entries = await readZipEntries(zip);
    expect(entries?.map(entry => entry.name)).toEqual([
      "src/index.ts",
      "src/app.vue",
      "README.md",
      "package.json",
      "LICENSE",
    ]);
    const readme = await readZipEntry(zip, entries![2]!, 1024);
    expect(new TextDecoder().decode(readme!)).toBe("content of README.md");
    expect(await readZipEntries(readable(text("not a zip")))).toBeNull();
  });

  test("font metrics", async () => {
    const fonts = await testAssets.fonts();
    const [medium, bold, mono] = fonts.map(readFontMetrics);
    expect(bold?.bold).toBe(true);
    expect(medium?.bold).toBe(false);
    expect(mono?.monospace).toBe(true);
    expect(medium!.advance(77)!).toBeGreaterThan(medium!.advance(105)!);
    expect(mono!.advance(77)).toBe(mono!.advance(105));
    // Polish & Cyrillic are covered, CJK isn't
    expect(medium!.advance("ż".codePointAt(0)!)).toBeGreaterThan(0);
    expect(medium!.advance("Ж".codePointAt(0)!)).toBeGreaterThan(0);
    expect(medium!.advance("漢".codePointAt(0)!)).toBeNull();
  });

  test("SVG text", () => {
    expect(escapeXml('<a b="c">&\u0001')).toBe(
      "&lt;a b=&quot;c&quot;&gt;&amp;",
    );
    expect(fitText("PowerPoint presentation", 200, 32)).toEndWith("…");
    expect(fitText("PDF", 200, 32)).toBe("PDF");
  });
});
