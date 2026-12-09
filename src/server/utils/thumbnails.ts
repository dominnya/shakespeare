import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";

import { db } from "../database";
import { findMediaTools } from "../previews/ffmpeg";
import { createPreview } from "../previews/generate";

import type { PreviewAssets } from "../previews/raster";

/*
 * Preview images ("thumbnails") for link previews, made once per upload
 * right after it finishes and kept in storage next to it. Media pages and
 * the thumbnail route wait for one that's still being made, so a link
 * pasted into a chat straight away still gets its image.
 */

const FONTS = [
  "Manrope-Medium.ttf",
  "Manrope-Bold.ttf",
  "JetBrainsMono-Regular.ttf",
];

async function serverAsset(base: string, key: string): Promise<Uint8Array> {
  const value = await useStorage(`assets:${base}`).getItemRaw(key);
  if (!value) throw new Error(`Missing server asset ${base}:${key}`);
  return value instanceof Uint8Array ? value : new Uint8Array(value);
}

const require = createRequire(import.meta.url);

/** A file of an installed package, see `traceInclude` in nuxt.config.ts. */
async function packageFile(specifier: string): Promise<Uint8Array> {
  return new Uint8Array(await readFile(require.resolve(specifier)));
}

const assets: PreviewAssets = {
  resvgWasm: () => packageFile("@resvg/resvg-wasm/index_bg.wasm"),
  pdfiumWasm: () => packageFile("@hyzyla/pdfium/pdfium.wasm"),
  fonts: () =>
    Promise.all(FONTS.map(name => serverAsset("server", `fonts:${name}`))),
};

/** ffmpeg & PDF rendering are heavy, a couple at a time is plenty. */
const slots = new MemoryBudget(2);
const running = new Map<number, Promise<void>>();

export function thumbnailType(key: string): "image/png" | "image/jpeg" {
  return key.endsWith(".png") ? "image/png" : "image/jpeg";
}

/**
 * Makes the preview image of upload `id`, once: calls while it's being
 * made share the same work. Never rejects, failures are logged.
 */
export function processUpload(id: number): Promise<void> {
  let task = running.get(id);
  if (!task) {
    task = (async () => {
      const release = await slots.reserve(1);
      try {
        await makeThumbnail(id);
      } finally {
        release();
      }
    })()
      .catch(error =>
        console.error(`[shakespeare] Preview of upload ${id} failed`, error),
      )
      .finally(() => running.delete(id));
    running.set(id, task);
  }
  return task;
}

/**
 * Makes sure upload `id` has been processed, waiting at most `ms` for it.
 * Resolves to whether it's done.
 */
export async function ensureProcessed(
  id: number,
  processedAt: Date | null,
  ms: number,
): Promise<boolean> {
  if (processedAt) return true;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const done = await Promise.race([
    processUpload(id).then(() => true),
    new Promise<false>(resolve => {
      timer = setTimeout(() => resolve(false), ms);
    }),
  ]);
  clearTimeout(timer);
  return done;
}

async function makeThumbnail(id: number): Promise<void> {
  const row = await selectUploads()
    .select("upload.key")
    .where("upload.id", "=", id)
    .executeTakeFirst();
  if (!row) return;

  const upload = toUploadItem(row);
  const embed = resolveEmbed(upload);
  const storage = getStorage();
  const object = storage.file(row.key);

  let update: {
    thumbnail_key: string | null;
    thumbnail_width: number | null;
    thumbnail_height: number | null;
    details: string | null;
    width?: number;
    height?: number;
    size?: number;
  } = {
    thumbnail_key: null,
    thumbnail_width: null,
    thumbnail_height: null,
    details: null,
  };

  try {
    const size = row.size ?? (await object.stat()).size;
    const preview = await createPreview(
      {
        mimetype: row.mimetype,
        extension: row.extension,
        size,
        name: publicFileName(row.filename, row.extension),
        accent: embed.color,
        site: embed.enabled ? embed.siteName : "",
        file: { size, slice: (start, end) => object.slice(start, end) },
        url: () => storage.presign(row.key, { expiresIn: 60 * 60 }),
        width: row.width,
        height: row.height,
      },
      assets,
      findMediaTools(),
    );

    if (preview) {
      const key = `thumbnails/${row.filename}.${preview.type === "image/png" ? "png" : "jpg"}`;
      await storage.write(key, preview.data, { type: preview.type });
      update = {
        thumbnail_key: key,
        thumbnail_width: preview.width,
        thumbnail_height: preview.height,
        details: Object.keys(preview.details).length
          ? JSON.stringify(preview.details)
          : null,
        // Formats the upload's header reader didn't know
        ...(!row.width && preview.dimensions),
        ...(row.size === null && { size }),
      };
    }
  } catch (error) {
    // Recorded as processed anyway, so a broken file isn't retried forever
    console.error(
      `[shakespeare] Couldn't make a preview of "${row.key}"`,
      error,
    );
  }

  const result = await db
    .updateTable("upload")
    .set({ ...update, processed_at: new Date() })
    .where("id", "=", id)
    .executeTakeFirst();

  // Deleted meanwhile: the image would be left behind
  if (!Number(result.numUpdatedRows) && update.thumbnail_key)
    await deleteObjects([update.thumbnail_key]);
}

/** Makes previews of uploads from before they existed, newest first. */
export async function backfillThumbnails(): Promise<number> {
  const attempted = new Set<number>();
  for (;;) {
    const batch = await db
      .selectFrom("upload")
      .select("id")
      .where("processed_at", "is", null)
      .orderBy("id", "desc")
      .limit(20)
      .execute();
    const fresh = batch.filter(({ id }) => !attempted.has(id));
    if (!fresh.length) return attempted.size;

    for (const { id } of fresh) {
      attempted.add(id);
      await processUpload(id);
    }
  }
}
