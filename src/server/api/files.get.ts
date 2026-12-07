import { db } from "../database";

/**
 * ## Get upload by slug
 *
 * Public, powers the shareable media page. Every request counts as a view.
 * The original file name is only revealed to the author & administrators.
 */
export default defineEventHandler(async (event): Promise<UploadItem> => {
  const { filename } = getQuery(event);

  if (typeof filename !== "string" || !filename)
    throw createError({
      statusCode: 400,
      statusMessage: "Bad Request",
      message: "Missing required parameter - filename.",
    });

  const row = await selectUploads()
    .where("upload.filename", "=", filename)
    .executeTakeFirst();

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
