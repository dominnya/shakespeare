import { db } from "../database";

/**
 * ## Delete an upload
 *
 * Authors can delete their own uploads, administrators any upload.
 * Removes the stored objects first, then the record (views cascade).
 */
export default defineEventHandler(async event => {
  const user = await requireUser(event);
  const body = await readBody<{ filename?: unknown }>(event);
  const filename = body?.filename;

  if (typeof filename !== "string" || !filename)
    throw createError({
      statusCode: 400,
      statusMessage: "Bad Request",
      message: "Missing required key - filename.",
    });

  const upload = await db
    .selectFrom("upload")
    .select(["id", "key", "author_id", "thumbnail_key"])
    .where("filename", "=", filename)
    .executeTakeFirst();

  if (!upload)
    throw createError({
      statusCode: 404,
      statusMessage: "Not Found",
      message: "File not found.",
    });

  if (upload.author_id !== user.id && !isAdmin(user))
    throw createError({
      statusCode: 403,
      statusMessage: "Forbidden",
      message: "You can only delete your own uploads.",
    });

  await getStorage().delete(upload.key);
  if (upload.thumbnail_key) await deleteObjects([upload.thumbnail_key]);
  await db.deleteFrom("upload").where("id", "=", upload.id).execute();

  return { deleted: filename };
});
