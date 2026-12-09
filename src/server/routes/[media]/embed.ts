import { db } from "../../database";

function escapeHtml(text: string): string {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

/**
 * ## Embeddable player
 *
 * A bare player for videos & audio, meant for iframes on other sites:
 * Mastodon shows it in link previews (it's the oEmbed `html`). Unlike the
 * rest of the app, any site may frame it.
 */
export default defineEventHandler(async event => {
  const media = getRouterParam(event, "media") ?? "";
  const upload = await db
    .selectFrom("upload")
    .select(["filename", "mimetype", "thumbnail_key"])
    .where("filename", "=", media)
    .executeTakeFirst();

  const kind = upload ? getMediaKind(upload.mimetype) : null;
  if (!upload || (kind !== "video" && kind !== "audio"))
    return notFound(event, "Nothing to play.");

  const raw = `/${encodeURIComponent(upload.filename)}/raw`;
  const poster = upload.thumbnail_key
    ? `/${encodeURIComponent(upload.filename)}/thumbnail`
    : "";
  const player =
    kind === "video"
      ? `<video src="${raw}" ${poster ? `poster="${poster}"` : ""} controls playsinline preload="metadata"></video>`
      : `${poster ? `<img src="${poster}" alt="">` : ""}<audio src="${raw}" controls preload="metadata"></audio>`;

  // Replaces the security headers set for every response
  removeResponseHeader(event, "x-frame-options");
  setResponseHeaders(event, {
    "Content-Type": "text/html; charset=utf-8",
    "Content-Security-Policy":
      "default-src 'none'; media-src 'self'; img-src 'self'; style-src 'unsafe-inline'; frame-ancestors *",
    "Cache-Control": "public, max-age=3600",
  });
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex"><title>${escapeHtml(publicFileName(upload.filename, ""))}</title><style>html,body{margin:0;height:100%;background:#000}body{display:flex;flex-direction:column;justify-content:center}video,img{display:block;width:100%;height:100%;object-fit:contain;min-height:0;flex:1}audio{display:block;width:100%}</style></head><body>${player}</body></html>`;
});
