/**
 * ## File upload endpoint
 *
 * ShareX-compatible: authenticate with an API key in the `Authorization`
 * header (or the browser session), send the file as `multipart/form-data`.
 *
 * Query parameters:
 * - `type` — slug style: `classic` (default), `numbers` or `pronounceable`
 * - `length` — slug length, 3–32 (default 4)
 * - `embed`, `embed_*` — link preview settings, see `shared/utils/embed.ts`
 *
 * @returns {string} Plain-text link to the upload, which is what ShareX reads.
 */
export default defineEventHandler(async event => {
  const authorId = await requireUploader(event);
  const query = getQuery(event);

  const slugType: SlugType =
    query.type === "numbers" || query.type === "pronounceable"
      ? query.type
      : "classic";
  const slugLength = Math.min(
    Math.max(
      Number.parseInt(String(query.length ?? 4), 10) || 4,
      SLUG_MIN_LENGTH,
    ),
    SLUG_MAX_LENGTH,
  );

  if (!getRequestHeader(event, "content-type")?.includes("multipart/form-data"))
    throw createError({
      statusCode: 400,
      statusMessage: "Bad Request",
      message: "Send the file as multipart/form-data.",
    });

  const limit = maxUploadSize();
  const tooLarge = createError({
    statusCode: 413,
    statusMessage: "Payload Too Large",
    message: `Files can be at most ${formatBytes(limit)}.`,
  });

  // Reject early instead of buffering an oversized body. The allowance
  // covers multipart boundaries & headers.
  const contentLength = Number(getRequestHeader(event, "content-length"));
  if (contentLength > limit + 64 * 1024) throw tooLarge;

  const form = await readFormData(event).catch(() => {
    throw createError({
      statusCode: 400,
      statusMessage: "Bad Request",
      message: "Malformed form data.",
    });
  });

  // ShareX lets users pick the field name, so take the first file
  // (h3 types form values as strings, Bun yields File instances)
  const file = ([...form.values()] as unknown[]).find(
    (value): value is File => value instanceof File,
  );

  if (!file || file.size === 0)
    throw createError({
      statusCode: 400,
      statusMessage: "Bad Request",
      message: "No file found in the form data.",
    });

  if (file.size > limit) throw tooLarge;

  const slug = await storeUpload({
    file,
    authorId,
    slugType,
    slugLength,
    embed: embedFromParams(query),
  });

  setResponseStatus(event, 201);
  setResponseHeader(event, "content-type", "text/plain; charset=utf-8");
  return `${publicOrigin(event)}/${slug}`;
});
