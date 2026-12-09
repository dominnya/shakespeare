import {
  describeFile,
  formatBytes,
  formatDuration,
  getMediaKind,
} from "../../shared/utils/media";
import { imageDimensions } from "../utils/dimensions";
import {
  coverArt,
  pngToJpeg,
  probe,
  scaledImage,
  videoFrame,
  waveform,
} from "./ffmpeg";
import { loadFontMetrics, rasterize, renderPdf, svgSize } from "./raster";
import {
  CARD_HEIGHT,
  CARD_WIDTH,
  fileCard,
  TEXT_CARD_LINES,
  textCard,
} from "./svg";
import { isZip, readZipEntries, readZipEntry } from "./zip";

import type { UploadDetails } from "../../shared/types/api";
import type { FileCategory } from "../../shared/utils/media";
import type { RangeReadable } from "../utils/dimensions";
import type { MediaTools } from "./ffmpeg";
import type { IconName } from "./icons";
import type { PreviewAssets } from "./raster";
import type { EmbeddedImage, FileCardOptions } from "./svg";
import type { ZipEntry } from "./zip";

export interface PreviewSource {
  mimetype: string;
  extension: string;
  size: number;
  /** Name the file is presented under, e.g. `bakuno.pdf` */
  name: string;
  /** Accent colour of the upload's link preview */
  accent: string;
  /** Site name of the upload's link preview, empty for none */
  site: string;
  /** The stored object, read in ranges */
  file: RangeReadable;
  /** URL ffmpeg can read the stored object from */
  url(): string;
  /** Dimensions read from the header, for images */
  width?: number | null;
  height?: number | null;
}

export interface Preview {
  data: Uint8Array;
  type: "image/png" | "image/jpeg";
  width: number;
  height: number;
  details: UploadDetails;
  /** Dimensions of the upload itself, when they came up along the way */
  dimensions?: { width: number; height: number };
}

const LIMITS = {
  svg: 2 * 1024 * 1024,
  pdf: 64 * 1024 * 1024,
  text: 16 * 1024,
  zipEntry: 8 * 1024 * 1024,
  /** Waveforms decode the whole file */
  waveform: 256 * 1024 * 1024,
  /** Decoding takes width × height × 4 bytes, whatever the file size */
  pixels: 100_000_000,
  /** Longest side of rasterized SVGs */
  svgSide: 2400,
};

/** Formats ffmpeg doesn't need to touch: platforms show the original. */
const WEB_IMAGES = new Set([
  "image/png",
  "image/jpeg",
  "image/gif",
  "image/webp",
]);

const ICONS: Record<FileCategory, IconName> = {
  image: "image",
  video: "video",
  audio: "audio",
  pdf: "pdf",
  archive: "archive",
  document: "document",
  spreadsheet: "spreadsheet",
  presentation: "presentation",
  code: "code",
  text: "text",
  file: "file",
};

/** Kind of image in bytes, by signature. */
function imageType(bytes: Uint8Array): EmbeddedImage["type"] | null {
  if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e)
    return "image/png";
  if (bytes[0] === 0xff && bytes[1] === 0xd8) return "image/jpeg";
  return null;
}

function embedded(bytes: Uint8Array | null): EmbeddedImage | null {
  if (!bytes) return null;
  const type = imageType(bytes);
  const dimensions = type ? imageDimensions(bytes) : null;
  return type && dimensions ? { data: bytes, type, ...dimensions } : null;
}

async function readStart(file: RangeReadable, bytes: number) {
  return new Uint8Array(
    await file.slice(0, Math.min(bytes, file.size)).arrayBuffer(),
  );
}

/**
 * Makes the preview image for an upload: a frame of videos, a scaled copy
 * of images, otherwise a card about the file with whatever can be shown
 * of it (a PDF's first page, cover art, a waveform, the start of a text,
 * the files in an archive, ...).
 *
 * Resolves to `null` for images platforms show as they are when there's
 * no ffmpeg to scale them.
 */
export async function createPreview(
  source: PreviewSource,
  assets: PreviewAssets,
  tools: MediaTools | null,
): Promise<Preview | null> {
  await loadFontMetrics(assets);
  const kind = getMediaKind(source.mimetype);
  const described = describeFile(source.mimetype, source.extension);

  const card = (options: Partial<FileCardOptions> = {}) =>
    fileCard({
      accent: source.accent,
      site: source.site,
      icon: ICONS[described.category],
      label: described.label,
      meta: [formatBytes(source.size)],
      name: source.name,
      ...options,
    });

  /** Rasterizes a card, as JPEG when photos make PNG large. */
  const finish = async (
    svg: string,
    details: UploadDetails = {},
    photographic = false,
  ): Promise<Preview> => {
    const png = await rasterize(svg, assets);
    const jpeg =
      photographic && tools
        ? await pngToJpeg(tools, png.data).catch(() => null)
        : null;
    return {
      data: jpeg ?? png.data,
      type: jpeg ? "image/jpeg" : "image/png",
      width: CARD_WIDTH,
      height: CARD_HEIGHT,
      details,
    };
  };

  /** A JPEG or PNG made by ffmpeg, measured from its header. */
  const image = (data: Uint8Array, details: UploadDetails = {}) => {
    const type = imageType(data);
    const dimensions = imageDimensions(data);
    if (!type || !dimensions) throw new Error("ffmpeg returned no image");
    return { data, type, ...dimensions, details };
  };

  if (source.mimetype === "image/svg+xml" && source.size <= LIMITS.svg) {
    const svg = await readStart(source.file, LIMITS.svg);
    const natural = await svgSize(svg, assets);
    // 600–1200 pixels wide, unless that makes extreme shapes huge
    const width = Math.floor(
      Math.min(
        Math.max(natural.width, 600),
        1200,
        (LIMITS.svgSide * natural.width) / Math.max(natural.height, 1),
      ),
    );
    if (width >= 16) {
      const png = await rasterize(svg, assets, width);
      return {
        ...png,
        type: "image/png",
        details: {},
        dimensions: natural,
      };
    }
  }

  if (kind === "image") {
    const huge =
      !!source.width &&
      !!source.height &&
      source.width * source.height > LIMITS.pixels;
    if (!tools || huge)
      return WEB_IMAGES.has(source.mimetype) ? null : finish(card());
    try {
      const preview = image(await scaledImage(tools, source.url()));
      // Formats the header reader doesn't know (AVIF, HEIC, TIFF, ...)
      if (!WEB_IMAGES.has(source.mimetype)) {
        const probed = await probe(tools, source.url()).catch(() => null);
        if (probed?.width && probed.height)
          return {
            ...preview,
            dimensions: { width: probed.width, height: probed.height },
          };
      }
      return preview;
    } catch (error) {
      if (WEB_IMAGES.has(source.mimetype)) return null;
      console.warn("[shakespeare] Couldn't scale image", error);
      return finish(card());
    }
  }

  if (kind === "video" || kind === "audio") {
    const probed = tools
      ? await probe(tools, source.url()).catch(error => {
          console.warn("[shakespeare] Couldn't probe media", error);
          return null;
        })
      : null;
    const details: UploadDetails = probed?.duration
      ? { duration: Math.round(probed.duration * 10) / 10 }
      : {};
    const duration = details.duration ? formatDuration(details.duration) : "";
    const dimensions =
      probed?.width && probed.height
        ? { width: probed.width, height: probed.height }
        : undefined;

    if (kind === "video") {
      if (tools && probed?.hasVideo) {
        try {
          return {
            ...image(
              await videoFrame(tools, source.url(), probed.duration),
              details,
            ),
            dimensions,
          };
        } catch (error) {
          console.warn("[shakespeare] Couldn't grab a video frame", error);
        }
      }
      return {
        ...(await finish(
          card({
            meta: [
              dimensions ? `${dimensions.width}×${dimensions.height}` : "",
              duration,
              formatBytes(source.size),
            ],
          }),
          details,
        )),
        dimensions,
      };
    }

    // Audio: cover art and the waveform, when ffmpeg can make them
    const cover =
      tools && probed?.hasCover
        ? embedded(await coverArt(tools, source.url()).catch(() => null))
        : null;
    const wave =
      tools && source.size <= LIMITS.waveform
        ? embedded(
            await waveform(tools, source.url(), source.accent).catch(
              () => null,
            ),
          )
        : null;

    return finish(
      card({
        icon: cover ? "audio" : "music",
        label: probed?.title || described.label,
        meta: [probed?.artist ?? "", duration, formatBytes(source.size)],
        preview: cover ? { ...cover, fit: "cover" } : undefined,
        waveform: wave ?? undefined,
      }),
      details,
      !!cover,
    );
  }

  if (described.category === "pdf" && source.size <= LIMITS.pdf) {
    try {
      const data = new Uint8Array(await source.file.slice().arrayBuffer());
      const { page, pages } = await renderPdf(data, assets, 800);
      return finish(
        card({
          meta: [
            `${pages} ${pages === 1 ? "page" : "pages"}`,
            formatBytes(source.size),
          ],
          preview: { ...page, type: "image/png", fit: "contain" },
        }),
        { pages },
        true,
      );
    } catch (error) {
      // Encrypted or damaged documents get the plain card
      console.warn("[shakespeare] Couldn't render PDF", error);
      return finish(card());
    }
  }

  const start = await readStart(source.file, LIMITS.text);

  if (kind === "text") {
    const decoded = decodeText(start);
    if (decoded !== null) {
      const lines = textLines(decoded);
      if (lines.some(line => line.trim()))
        return finish(
          textCard({
            accent: source.accent,
            icon: ICONS[described.category],
            name: source.name,
            meta: [described.label, formatBytes(source.size)],
            lines,
            truncated:
              lines.length > TEXT_CARD_LINES || source.size > start.length,
          }),
        );
    }
    return finish(card());
  }

  if (isZip(start)) {
    const entries = await readZipEntries(source.file).catch(() => null);
    if (entries) return finish(...(await zipCard(source, entries, card)));
  }

  return finish(card());
}

/** UTF-8 text, or Windows-1252 for older files; `null` for binary data. */
export function decodeText(bytes: Uint8Array): string | null {
  if (bytes.includes(0)) return null;
  const utf8 = new TextDecoder("utf-8").decode(bytes).replace(/^\uFEFF/, "");
  const replaced = utf8.match(/�/g)?.length ?? 0;
  // A cut-off character at the end is expected, more means another encoding
  if (replaced <= 1) return utf8.replace(/�$/, "");
  return new TextDecoder("windows-1252").decode(bytes);
}

/** The first lines of a text as they're drawn: tabs expanded. */
export function textLines(text: string): string[] {
  const lines = text
    .split(/\r\n|\r|\n/)
    .slice(0, TEXT_CARD_LINES + 1)
    .map(line => line.replaceAll("\t", "    ").trimEnd());
  while (lines.length && !lines.at(-1)) lines.pop();
  return lines;
}

/** Previews documents keep inside (Office, OpenDocument, iWork, 3MF, ...). */
const EMBEDDED_PREVIEWS = [
  /^Thumbnails\/thumbnail\.png$/,
  /^docProps\/thumbnail\.(jpe?g|png)$/i,
  /^QuickLook\/Thumbnail\.(jpe?g|png)$/i,
  /^preview(-web)?\.(jpe?g|png)$/i,
  /^Metadata\/thumbnail\.png$/,
  /^previews\/preview\.png$/,
];

/** Where documents keep their text, and how paragraphs end in it. */
const DOCUMENT_TEXT: Record<string, { entry: string; paragraph: RegExp }> = {
  docx: { entry: "word/document.xml", paragraph: /<\/w:p>/g },
  odt: { entry: "content.xml", paragraph: /<\/text:(p|h)>/g },
  pptx: { entry: "ppt/slides/slide1.xml", paragraph: /<\/a:p>/g },
};

const ARCHIVES = new Set([
  "zip",
  "jar",
  "apk",
  "xpi",
  "vsix",
  "ipa",
  "nupkg",
  "whl",
  "cbz",
]);

function xmlText(xml: string, paragraph: RegExp): string {
  return xml
    .replace(paragraph, "\n")
    .replace(/<w:tab\/>|<text:tab\/>/g, " ")
    .replace(/<[^>]+>/g, "")
    .replace(
      /&(amp|lt|gt|quot|apos|#\d+|#x[0-9a-f]+);/gi,
      (_, entity: string) => {
        const named: Record<string, string> = {
          amp: "&",
          lt: "<",
          gt: ">",
          quot: '"',
          apos: "'",
        };
        if (entity in named) return named[entity] as string;
        const code = entity.startsWith("#x")
          ? Number.parseInt(entity.slice(2), 16)
          : Number(entity.slice(1));
        return Number.isFinite(code) ? String.fromCodePoint(code) : "";
      },
    )
    .split("\n")
    .map(line => line.trim())
    .filter(Boolean)
    .join("\n");
}

async function zipCard(
  source: PreviewSource,
  entries: ZipEntry[],
  card: (options?: Partial<FileCardOptions>) => string,
): Promise<[string, UploadDetails, boolean]> {
  const files = entries.filter(entry => !entry.directory);
  const details: UploadDetails = { files: files.length };
  const extension = source.extension.toLowerCase();
  const read = (entry: ZipEntry | undefined) =>
    entry
      ? readZipEntry(source.file, entry, LIMITS.zipEntry).catch(() => null)
      : Promise.resolve(null);

  // Comic book archives open on their first page
  const images = files
    .filter(entry => /\.(jpe?g|png)$/i.test(entry.name))
    .sort((a, b) => a.name.localeCompare(b.name, "en", { numeric: true }));
  const candidates = [
    ...EMBEDDED_PREVIEWS.map(pattern =>
      files.find(entry => pattern.test(entry.name)),
    ),
    // EPUB covers are usually called so
    extension === "epub"
      ? files.find(entry => /(^|\/)cover[^/]*\.(jpe?g|png)$/i.test(entry.name))
      : undefined,
    extension === "cbz" ? images[0] : undefined,
  ].filter(entry => entry !== undefined);

  for (const candidate of candidates) {
    const preview = embedded(await read(candidate));
    if (preview)
      return [
        card({
          preview: {
            ...preview,
            fit:
              extension === "cbz" || extension === "epub" ? "cover" : "contain",
          },
        }),
        details,
        true,
      ];
  }

  const document = DOCUMENT_TEXT[extension];
  if (document) {
    const xml = await read(files.find(entry => entry.name === document.entry));
    const text = xml
      ? xmlText(new TextDecoder().decode(xml), document.paragraph)
      : "";
    if (text) return [card({ page: text.slice(0, 2000) }), {}, false];
  }

  if (ARCHIVES.has(extension) || described(source) === "archive")
    return [
      card({
        meta: [
          `${files.length} ${files.length === 1 ? "file" : "files"}`,
          formatBytes(source.size),
        ],
        list: {
          items: files.slice(0, 4).map(entry => entry.name),
          more: Math.max(files.length - 4, 0),
        },
      }),
      details,
      false,
    ];

  return [card(), {}, false];
}

function described(source: PreviewSource): FileCategory {
  return describeFile(source.mimetype, source.extension).category;
}
