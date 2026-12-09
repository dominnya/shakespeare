/**
 * ## File upload endpoint
 *
 * ShareX-compatible: authenticate with an API key in the `Authorization`
 * header (or the browser session), send the file as `multipart/form-data`.
 * The file streams into storage as it arrives, so its size is bounded by
 * MAX_UPLOAD_SIZE, not by memory. Browsers use the resumable
 * `/api/uploads` endpoints instead.
 *
 * Query parameters:
 * - `type` — slug style: `classic` (default), `numbers` or `pronounceable`
 * - `length` — slug length, 3–32 (default 4)
 * - `embed`, `embed_*` — link preview settings, see `shared/utils/embed.ts`
 * - `link` — what the returned link points at: `page` (default), `file`
 *   (the file itself) or `audio` (the file itself for audio only)
 *
 * @returns {string} Plain-text link to the upload, which is what ShareX reads.
 */
export default defineEventHandler(async event => {
  const authorId = await requireUploader(event);

  const contentType = getRequestHeader(event, "content-type") ?? "";
  if (!contentType.includes("multipart/form-data"))
    throw createError({
      statusCode: 400,
      statusMessage: "Bad Request",
      message: "Send the file as multipart/form-data.",
    });

  // Refuse what's declared too large before reading any of it
  const limit = maxUploadSize();
  const declared = Number(getRequestHeader(event, "content-length")) || 0;
  if (declared > limit + MULTIPART_OVERHEAD) throw tooLarge();

  const file = await firstFile(requestBody(event), contentType, limit);
  if (!file)
    throw createError({
      statusCode: 400,
      statusMessage: "Bad Request",
      message: "No file found in the form data.",
    });

  const session = await startUpload({
    ...uploadOptions(getQuery(event)),
    authorId,
    name: file.name,
    type: file.type,
    size: null,
    partSize: partSizeFor(declared || limit),
  });

  try {
    const size = await streamToParts(session, file.stream, limit);
    if (size === 0)
      throw createError({
        statusCode: 400,
        statusMessage: "Bad Request",
        message: "The file is empty.",
      });

    await finishUpload(session, size);
    setResponseStatus(event, 201);
    setResponseHeader(event, "content-type", "text/plain; charset=utf-8");
    return uploadLink(publicOrigin(event), session, linkMode(getQuery(event)));
  } catch (error) {
    file.discard();
    await abortUpload(session);
    throw error;
  }
});
