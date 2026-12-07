/**
 * ## Finish a resumable upload
 *
 * Assembles the parts once all of them arrived.
 *
 * @returns {string} Plain-text link to the upload, like `POST /api/files`.
 */
export default defineEventHandler(async event => {
  const authorId = await requireUploader(event);
  const session = await findSession(getRouterParam(event, "id"), authorId);

  const missing = await missingParts(session);
  if (missing.length > 0)
    throw createError({
      statusCode: 400,
      message: `Parts ${missing.slice(0, 10).join(", ")}${missing.length > 10 ? "…" : ""} haven't arrived yet.`,
    });

  const slug = await finishUpload(session, session.size ?? 0);
  setResponseStatus(event, 201);
  setResponseHeader(event, "content-type", "text/plain; charset=utf-8");
  return `${publicOrigin(event)}/${slug}`;
});
