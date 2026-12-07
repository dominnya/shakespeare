import { db } from "../../database";

import type { H3Event } from "h3";

/** Types browsers may render inline; everything else is downloaded. */
const INLINE_TYPES =
  /^(image\/(png|jpeg|gif|webp|avif|bmp|x-icon|vnd\.microsoft\.icon|svg\+xml)|video\/[\w.+-]+|audio\/[\w.+-]+|application\/pdf)$/;

/**
 * Uploads are user-controlled content served from the app's own origin.
 * Markup is never rendered as such and a sandboxing CSP blocks scripts
 * (e.g. inside SVGs) when a file is opened directly.
 */
function responseHeaders(mimetype: string, name: string, download: boolean) {
  const textual = getMediaKind(mimetype) === "text";
  const inline = !download && (textual || INLINE_TYPES.test(mimetype));

  return {
    "Content-Type": textual ? "text/plain; charset=utf-8" : mimetype,
    "Content-Disposition": `${inline ? "inline" : "attachment"}; filename*=UTF-8''${encodeURIComponent(name)}`,
    "Content-Security-Policy":
      "default-src 'none'; img-src 'self' data:; media-src 'self'; style-src 'unsafe-inline'; sandbox",
    "X-Content-Type-Options": "nosniff",
    "Cross-Origin-Resource-Policy": "same-origin",
    // Slugs are never reused, so the content behind a URL never changes
    "Cache-Control": "public, max-age=31536000, immutable",
    "Accept-Ranges": "bytes",
  };
}

function notFound(event: H3Event, message: string) {
  setResponseStatus(event, 404);
  setResponseHeader(event, "Content-Type", "text/plain; charset=utf-8");
  return message;
}

/**
 * ## Raw upload content
 *
 * Streams the stored object, supporting range requests so videos can seek.
 */
export default defineEventHandler(async event => {
  const media = getRouterParam(event, "media");

  const upload = media
    ? await db
        .selectFrom("upload")
        .select(["key", "mimetype", "size", "filename", "extension"])
        .where("filename", "=", media)
        .executeTakeFirst()
    : undefined;

  // Plain responses: thrown errors would render the HTML error page
  if (!upload) return notFound(event, "File not found.");

  const object = getStorage().file(upload.key);
  // Uploads made before sizes were recorded need a lookup
  const size =
    upload.size ??
    (await object.stat().then(
      stat => stat.size,
      () => undefined,
    ));
  if (size === undefined)
    return notFound(event, "File is missing from storage.");

  const download = getQuery(event).download !== undefined;
  setResponseHeaders(
    event,
    // Public links never reveal the original file name
    responseHeaders(
      upload.mimetype,
      publicFileName(upload.filename, upload.extension),
      download,
    ),
  );

  const rangeHeader = getRequestHeader(event, "range");

  if (rangeHeader) {
    const range = parseRange(rangeHeader, size);

    if (!range) {
      setResponseStatus(event, 416);
      setResponseHeader(event, "Content-Range", `bytes */${size}`);
      return null;
    }

    setResponseStatus(event, 206);
    setResponseHeaders(event, {
      "Content-Range": `bytes ${range.start}-${range.end}/${size}`,
      "Content-Length": String(range.end - range.start + 1),
    });

    if (event.method === "HEAD") return null;
    return sendStream(event, object.slice(range.start, range.end + 1).stream());
  }

  setResponseHeader(event, "Content-Length", size);
  if (event.method === "HEAD") return null;
  return sendStream(event, object.stream());
});
