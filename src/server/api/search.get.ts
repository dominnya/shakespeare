import type { MediaKind } from "#shared/types/api";

const kinds: Record<MediaKind, true> = {
  image: true,
  video: true,
  audio: true,
  text: true,
  other: true,
};

function toInteger(value: unknown, fallback: number): number {
  const parsed = Number.parseInt(String(value), 10);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function toDate(value: unknown): Date | undefined {
  if (typeof value !== "string" || !value) return undefined;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? undefined : date;
}

/**
 * ## Search uploads
 *
 * Newest first. Regular users only ever see their own uploads,
 * administrators see everyone's. `from` (inclusive) and `to` (exclusive)
 * narrow it down to uploads made in between.
 */
export default defineEventHandler(async (event): Promise<UploadItem[]> => {
  const user = await requireUser(event);
  const query = getQuery(event);

  const quantity = Math.min(Math.max(toInteger(query.quantity, 30), 1), 50);
  const page = Math.max(toInteger(query.page, 1), 1);
  const filename =
    typeof query.filename === "string"
      ? query.filename.trim().slice(0, 100)
      : "";
  const username =
    typeof query.username === "string"
      ? query.username.toLowerCase()
      : undefined;
  const kind =
    typeof query.kind === "string" && query.kind in kinds
      ? (query.kind as MediaKind)
      : undefined;
  const from = toDate(query.from);
  const to = toDate(query.to);

  let search = selectUploads()
    .orderBy("upload.created_at", "desc")
    .orderBy("upload.id", "desc")
    .limit(quantity)
    .offset((page - 1) * quantity);

  if (!isAdmin(user)) search = search.where("upload.author_id", "=", user.id);
  if (username) search = search.where("user.username", "=", username);
  if (from) search = search.where("upload.created_at", ">=", from);
  if (to) search = search.where("upload.created_at", "<", to);

  if (filename) {
    const pattern = `%${escapeLike(filename)}%`;
    search = search.where(eb =>
      eb.or([
        eb("upload.filename", "ilike", pattern),
        eb("upload.original_name", "ilike", pattern),
      ]),
    );
  }

  if (kind === "image" || kind === "video" || kind === "audio")
    search = search.where("upload.mimetype", "like", `${kind}/%`);
  else if (kind === "text") search = search.where("upload.type", "=", "TEXT");
  else if (kind === "other")
    search = search.where(eb =>
      eb.and([
        eb("upload.type", "=", "FILE"),
        eb("upload.mimetype", "not like", "video/%"),
        eb("upload.mimetype", "not like", "audio/%"),
      ]),
    );

  const rows = await search.execute();
  return rows.map(row => toUploadItem(row, user));
});
