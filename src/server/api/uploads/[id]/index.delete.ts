/**
 * ## Cancel a resumable upload
 *
 * Drops the parts stored so far. Uploads left unfinished are also dropped
 * automatically after a day.
 */
export default defineEventHandler(async event => {
  const authorId = await requireUploader(event);
  const session = await findSession(getRouterParam(event, "id"), authorId);
  await abortUpload(session);

  setResponseStatus(event, 204);
  return null;
});
