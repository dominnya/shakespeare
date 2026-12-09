import { db } from "../../database";

/**
 * ## Preview image
 *
 * What link previews show for an upload (`og:image`): a frame of videos, a
 * scaled copy of images, a card for everything else. One still being made
 * is waited for; 404 when there's none.
 */
export default defineEventHandler(async event => {
  const media = getRouterParam(event, "media");
  const select = () =>
    db
      .selectFrom("upload")
      .select(["id", "thumbnail_key", "processed_at"])
      .where("filename", "=", media ?? "")
      .executeTakeFirst();

  let upload = media ? await select() : undefined;
  if (upload && !upload.processed_at) {
    await ensureProcessed(upload.id, null, 15_000);
    upload = await select();
  }

  if (!upload) return notFound(event, "File not found.");
  if (!upload.thumbnail_key) return notFound(event, "No preview image.");

  const object = getStorage().file(upload.thumbnail_key);
  const size = await object.stat().then(
    stat => stat.size,
    () => undefined,
  );
  if (size === undefined) return notFound(event, "No preview image.");

  setResponseHeaders(event, {
    "Content-Type": thumbnailType(upload.thumbnail_key),
    "Content-Length": String(size),
    "X-Content-Type-Options": "nosniff",
    // Previews are shown wherever links are shared
    "Cross-Origin-Resource-Policy": "cross-origin",
    // Made once per upload, never changed
    "Cache-Control": "public, max-age=31536000, immutable",
  });
  if (event.method === "HEAD") return null;
  return sendStream(event, object.stream());
});
