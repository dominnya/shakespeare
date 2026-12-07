/**
 * ## Start a resumable upload
 *
 * Browsers upload files in parts: start here with the file's name, type and
 * size, `PUT` each part to `/api/uploads/:id/parts/:number` (in any order,
 * several at once, retrying failures), then `POST /api/uploads/:id/complete`.
 * Takes the same query parameters as `POST /api/files`.
 */
export default defineEventHandler(async event => {
  const authorId = await requireUploader(event);
  const body = await readBody<{
    name?: unknown;
    type?: unknown;
    size?: unknown;
  }>(event);

  const size = Number(body?.size);
  if (!Number.isSafeInteger(size) || size <= 0)
    throw createError({
      statusCode: 400,
      message: "Send the file's size in bytes.",
    });
  if (size > maxUploadSize()) throw tooLarge();

  const partSize = partSizeFor(size);
  const session = await startUpload({
    ...uploadOptions(getQuery(event)),
    authorId,
    name: typeof body?.name === "string" ? body.name : "",
    type: typeof body?.type === "string" ? body.type : "",
    size,
    partSize,
  });

  setResponseStatus(event, 201);
  return { id: session.id, partSize, parts: partCount(size, partSize) };
});
