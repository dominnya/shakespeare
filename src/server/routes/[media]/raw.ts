/**
 * ## Raw upload content
 *
 * Streams the stored object, supporting range requests so videos can seek.
 * Also reachable as `/<slug>.<extension>`, see `middleware/direct-link.ts`.
 */
export default defineEventHandler(async event => {
  const media = getRouterParam(event, "media");
  const upload = media ? await findStoredUpload(media) : undefined;

  // Plain responses: thrown errors would render the HTML error page
  if (!upload) return notFound(event, "File not found.");
  return sendUpload(event, upload);
});
