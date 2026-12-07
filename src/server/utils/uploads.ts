import { db } from "../database";

import type { H3Event } from "h3";

export function maxUploadSize(): number {
  const configured = Number(process.env.MAX_UPLOAD_SIZE);
  return Number.isFinite(configured) && configured > 0
    ? configured
    : 100 * 1024 * 1024;
}

/** Public origin used in links handed out to clients (e.g. ShareX). */
export function publicOrigin(event: H3Event): string {
  if (process.env.BETTER_AUTH_URL)
    return new URL(process.env.BETTER_AUTH_URL).origin;

  return getRequestURL(event, {
    xForwardedHost: true,
    xForwardedProto: true,
  }).origin;
}

interface StoreUploadOptions {
  file: File;
  authorId: string;
  slugType: SlugType;
  slugLength: number;
  /** Link preview settings sent by the uploader */
  embed: EmbedSettings | null;
}

/**
 * Stores the file and records it. The object is written first and removed
 * again if the database insert fails, so neither side is left dangling.
 *
 * @returns The slug the upload is reachable at.
 */
export async function storeUpload({
  file,
  authorId,
  slugType,
  slugLength,
  embed,
}: StoreUploadOptions): Promise<string> {
  const originalName = file.name.slice(0, 255) || null;
  const extension = getExtension(file.name);
  const mimetype = sanitizeMimetype(file.type, file.name);
  const dimensions = await getDimensions(file, mimetype);

  for (let attempt = 0; attempt < 5; attempt++) {
    const slug = randomSlug(slugType, slugLength);

    const taken = await db
      .selectFrom("upload")
      .select("id")
      .where("filename", "=", slug)
      .executeTakeFirst();
    if (taken) continue;

    const key = extension ? `${slug}.${extension}` : slug;
    await putObject(key, file, mimetype);

    try {
      await db
        .insertInto("upload")
        .values({
          filename: slug,
          key,
          mimetype,
          extension,
          size: file.size,
          original_name: originalName,
          type: getUploadType(mimetype),
          author_id: authorId,
          width: dimensions?.width ?? null,
          height: dimensions?.height ?? null,
          embed: embed ? JSON.stringify(embed) : null,
        })
        .execute();
      return slug;
    } catch (error) {
      await deleteObjects([key]);
      // Lost a race for the slug, try another one
      if ((error as { code?: string }).code === "23505") continue;
      throw error;
    }
  }

  throw createError({
    statusCode: 409,
    statusMessage: "Conflict",
    message:
      "Couldn't find a free file name, try again or use a longer slug length.",
  });
}

/** Upload columns plus author & view count, shaped by {@link toUploadItem}. */
export function selectUploads() {
  return db
    .selectFrom("upload")
    .innerJoin("user", "user.id", "upload.author_id")
    .select(eb => [
      "upload.id",
      "upload.filename",
      "upload.original_name",
      "upload.mimetype",
      "upload.extension",
      "upload.size",
      "upload.type",
      "upload.created_at",
      "upload.width",
      "upload.height",
      "upload.embed",
      "user.id as author_id",
      "user.name as author_name",
      "user.username as author_username",
      "user.image as author_image",
      eb
        .selectFrom("view")
        .whereRef("view.upload_id", "=", "upload.id")
        .select(eb.fn.countAll<number>().as("count"))
        .as("views"),
    ]);
}

type UploadRow = Awaited<
  ReturnType<ReturnType<typeof selectUploads>["executeTakeFirstOrThrow"]>
>;

/**
 * Shapes a row for the API. The original file name is private: it's only
 * included for the author and administrators (`viewer`).
 */
export function toUploadItem(
  row: UploadRow,
  viewer?: Pick<AuthUser, "id" | "role"> | null,
): UploadItem {
  const owner = !!viewer && (viewer.id === row.author_id || isAdmin(viewer));

  return {
    id: row.id,
    filename: row.filename,
    originalName: owner ? row.original_name : null,
    mimetype: row.mimetype,
    extension: row.extension,
    size: row.size,
    width: row.width,
    height: row.height,
    type: row.type,
    createdAt: row.created_at.toISOString(),
    embed: sanitizeEmbed(row.embed),
    views: Number(row.views ?? 0),
    author: {
      id: row.author_id,
      name: row.author_name,
      username: row.author_username,
      image: row.author_image,
    },
  };
}
