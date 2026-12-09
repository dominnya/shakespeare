import { randomUUID } from "node:crypto";

import { db } from "../database";

import type { UploadSession } from "../database/schema";
import type { H3Event } from "h3";
import type { Selectable } from "kysely";

/** Public origin used in links handed out to clients (e.g. ShareX). */
export function publicOrigin(event: H3Event): string {
  if (process.env.BETTER_AUTH_URL)
    return new URL(process.env.BETTER_AUTH_URL).origin;

  return getRequestURL(event, {
    xForwardedHost: true,
    xForwardedProto: true,
  }).origin;
}

/** Link style & preview settings, from an upload request's query. */
export interface UploadOptions {
  slugType: SlugType;
  slugLength: number;
  embed: EmbedSettings | null;
}

export function uploadOptions(query: Record<string, unknown>): UploadOptions {
  const slugType: SlugType =
    query.type === "numbers" || query.type === "pronounceable"
      ? query.type
      : "classic";
  const length = Number.parseInt(String(query.length ?? 4), 10) || 4;
  return {
    slugType,
    slugLength: Math.min(Math.max(length, SLUG_MIN_LENGTH), SLUG_MAX_LENGTH),
    embed: embedFromParams(query),
  };
}

/**
 * What upload responses link to (`link` query parameter): the upload's
 * page (default), the file itself (`file`), or the file for audio only
 * (`audio`), as Discord only plays audio from direct links.
 */
export type LinkMode = "page" | "file" | "audio";

export function linkMode(query: Record<string, unknown>): LinkMode {
  return query.link === "file" || query.link === "audio" ? query.link : "page";
}

/** The link handed out for a finished upload. */
export function uploadLink(
  origin: string,
  upload: { filename: string; extension: string; mimetype: string },
  mode: LinkMode,
): string {
  const direct =
    mode === "file" ||
    (mode === "audio" && getMediaKind(upload.mimetype) === "audio");
  return direct && upload.extension
    ? `${origin}/${upload.filename}.${upload.extension}`
    : `${origin}/${upload.filename}`;
}

export function tooLarge() {
  return createError({
    statusCode: 413,
    statusMessage: "Payload Too Large",
    message: `Files can be at most ${formatBytes(maxUploadSize())}.`,
  });
}

/*
 * Every upload is stored as an S3 multipart upload: a session reserves the
 * link and collects parts, and finishing it assembles them and records the
 * upload. Browsers send parts as separate requests; ShareX sends one
 * request that's cut into parts as it streams in.
 */

export type Session = Selectable<UploadSession>;

interface StartOptions extends UploadOptions {
  authorId: string;
  name: string;
  type: string;
  /** Known up front for browser uploads; ShareX streams have no size yet */
  size: number | null;
  partSize: number;
}

/** Reserves a free slug and starts storing a file under it. */
export async function startUpload(options: StartOptions): Promise<Session> {
  const extension = getExtension(options.name);
  const mimetype = sanitizeMimetype(options.type, options.name);

  for (let attempt = 0; attempt < 5; attempt++) {
    const slug = randomSlug(options.slugType, options.slugLength);
    const taken = await db
      .selectFrom("upload")
      .select("id")
      .where("filename", "=", slug)
      .executeTakeFirst();
    if (taken) continue;

    const key = extension ? `${slug}.${extension}` : slug;
    const uploadId = await createMultipartUpload(key, mimetype);
    try {
      return await db
        .insertInto("upload_session")
        .values({
          id: randomUUID(),
          author_id: options.authorId,
          filename: slug,
          key,
          upload_id: uploadId,
          original_name: options.name.slice(0, 255) || null,
          mimetype,
          extension,
          size: options.size,
          part_size: options.partSize,
          embed: options.embed ? JSON.stringify(options.embed) : null,
        })
        .returningAll()
        .executeTakeFirstOrThrow();
    } catch (error) {
      await abortMultipartUpload(key, uploadId).catch(() => {});
      // Another upload reserved the slug meanwhile, try another one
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

/** An unfinished upload of `authorId`, or a 404. */
export async function findSession(
  id: string | undefined,
  authorId: string,
): Promise<Session> {
  const session = id
    ? await db
        .selectFrom("upload_session")
        .selectAll()
        .where("id", "=", id)
        .where("author_id", "=", authorId)
        .executeTakeFirst()
    : undefined;
  if (!session)
    throw createError({
      statusCode: 404,
      message: "Upload not found, it may have expired.",
    });
  return session;
}

/** Stores part `number`; sending a part again replaces it. */
export async function storePart(
  session: Session,
  number: number,
  data: Uint8Array<ArrayBuffer>,
): Promise<void> {
  const etag = await uploadPart(session.key, session.upload_id, number, data);
  await db
    .insertInto("upload_session_part")
    .values({ session_id: session.id, number, etag })
    .onConflict(oc =>
      oc.columns(["session_id", "number"]).doUpdateSet({ etag }),
    )
    .execute();
}

/** Part numbers of a session that haven't arrived yet. */
export async function missingParts(session: Session): Promise<number[]> {
  const size = session.size ?? 0;
  const stored = new Set(
    (
      await db
        .selectFrom("upload_session_part")
        .select("number")
        .where("session_id", "=", session.id)
        .execute()
    ).map(part => part.number),
  );
  return Array.from(
    { length: partCount(size, session.part_size) },
    (_, index) => index + 1,
  ).filter(number => !stored.has(number));
}

/** How long finishing waits for the preview image before responding. */
const PREVIEW_WAIT = 10_000;

/**
 * Assembles the parts and records the upload, which ends the session.
 * Dimensions are read from the stored object's headers, not from memory.
 * Then the preview image is made: waited for a while, so the link works
 * in chats right away, and finished in the background when it takes long.
 *
 * @returns The slug the upload is reachable at.
 */
export async function finishUpload(
  session: Session,
  size: number,
): Promise<string> {
  const parts = await db
    .selectFrom("upload_session_part")
    .select(["number", "etag"])
    .where("session_id", "=", session.id)
    .orderBy("number")
    .execute();
  await completeMultipartUpload(session.key, session.upload_id, parts);

  const object = getStorage().file(session.key);
  const dimensions = await getDimensions(
    { size, slice: (start, end) => object.slice(start, end) },
    session.mimetype,
  );

  let id: number;
  try {
    id = await db.transaction().execute(async trx => {
      const { id } = await trx
        .insertInto("upload")
        .values({
          filename: session.filename,
          key: session.key,
          mimetype: session.mimetype,
          extension: session.extension,
          size,
          original_name: session.original_name,
          type: getUploadType(session.mimetype),
          author_id: session.author_id,
          width: dimensions?.width ?? null,
          height: dimensions?.height ?? null,
          embed: session.embed ? JSON.stringify(session.embed) : null,
        })
        .returning("id")
        .executeTakeFirstOrThrow();
      await trx
        .deleteFrom("upload_session")
        .where("id", "=", session.id)
        .execute();
      return id;
    });
  } catch (error) {
    await deleteObjects([session.key]);
    throw error;
  }

  await ensureProcessed(id, null, PREVIEW_WAIT);
  return session.filename;
}

/** Drops an unfinished upload and whatever parts it stored. */
export async function abortUpload(session: Session): Promise<void> {
  await abortMultipartUpload(session.key, session.upload_id).catch(error =>
    console.error(`Failed to abort upload "${session.key}"`, error),
  );
  await db.deleteFrom("upload_session").where("id", "=", session.id).execute();
}

/** Drops uploads nobody finished within a day, so their parts free space. */
export async function abortStaleUploads(): Promise<number> {
  const stale = await db
    .selectFrom("upload_session")
    .selectAll()
    .where("created_at", "<", new Date(Date.now() - 24 * 60 * 60 * 1000))
    .execute();
  for (const session of stale) await abortUpload(session);
  return stale.length;
}

/**
 * Cuts a stream into parts as it arrives. Only the part being filled is in
 * memory, reserved from the upload memory budget, so waiting for room slows
 * the sender down instead of piling data up.
 *
 * @returns The number of bytes stored.
 */
export async function streamToParts(
  session: Session,
  stream: AsyncIterable<Uint8Array>,
  limit: number,
): Promise<number> {
  const partSize = session.part_size;
  let part: {
    data: Uint8Array<ArrayBuffer>;
    filled: number;
    release: () => void;
  } | null = null;
  let number = 0;
  let total = 0;

  const flush = async () => {
    if (!part) return;
    const { data, filled, release } = part;
    part = null;
    try {
      await storePart(session, ++number, data.subarray(0, filled));
    } finally {
      release();
    }
  };

  try {
    for await (const chunk of fromClient(stream)) {
      total += chunk.length;
      if (total > limit) throw tooLarge();

      for (let offset = 0; offset < chunk.length;) {
        part ??= {
          data: new Uint8Array(partSize),
          filled: 0,
          release: await uploadMemory.reserve(partSize),
        };
        const take = Math.min(partSize - part.filled, chunk.length - offset);
        part.data.set(chunk.subarray(offset, offset + take), part.filled);
        part.filled += take;
        offset += take;
        if (part.filled === partSize) await flush();
      }
    }
    await flush();
  } finally {
    part?.release();
  }
  return total;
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
      "upload.thumbnail_key",
      "upload.thumbnail_width",
      "upload.thumbnail_height",
      "upload.details",
      "upload.processed_at",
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
    thumbnail:
      row.thumbnail_key && row.thumbnail_width && row.thumbnail_height
        ? {
            width: row.thumbnail_width,
            height: row.thumbnail_height,
            type: thumbnailType(row.thumbnail_key),
          }
        : null,
    details: sanitizeDetails(row.details),
    views: Number(row.views ?? 0),
    author: {
      id: row.author_id,
      name: row.author_name,
      username: row.author_username,
      image: row.author_image,
    },
  };
}

/** Validates stored details, keeping known positive numbers only. */
export function sanitizeDetails(value: unknown): UploadDetails | null {
  if (!value || typeof value !== "object") return null;
  const input = value as Record<string, unknown>;
  const details: UploadDetails = {};
  for (const key of ["duration", "pages", "files"] as const) {
    const number = input[key];
    if (typeof number === "number" && Number.isFinite(number) && number > 0)
      details[key] = number;
  }
  return Object.keys(details).length ? details : null;
}
