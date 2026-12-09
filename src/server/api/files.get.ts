import { db } from "../database";

/**
 * ## Get upload by slug
 *
 * Public, powers the shareable media page. Every request counts as a view.
 * The original file name is only revealed to the author & administrators.
 * Waits a little for a preview image still being made, which link
 * previews fetching the page right after the upload need.
 */
export default defineEventHandler(async (event): Promise<UploadItem> => {
  const { filename } = getQuery(event);

  if (typeof filename !== "string" || !filename)
    throw createError({
      statusCode: 400,
      statusMessage: "Bad Request",
      message: "Missing required parameter - filename.",
    });

  const select = () =>
    selectUploads().where("upload.filename", "=", filename).executeTakeFirst();
  let row = await select();

  if (row && !row.processed_at) {
    await ensureProcessed(row.id, null, 8_000);
    row = await select();
  }

  if (!row)
    throw createError({
      statusCode: 404,
      statusMessage: "Not Found",
      message: "File not found.",
    });

  // Awaited so the next request sees it; counting must never fail the request
  await db
    .insertInto("view")
    .values({ upload_id: row.id })
    .execute()
    .catch(error => console.error("Failed to record view", error));

  const session = await getAuthSession(event);
  const upload = toUploadItem(row, session?.user);
  return { ...upload, views: upload.views + 1 };
});
