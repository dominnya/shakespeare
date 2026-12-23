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

/** Values of a parameter given once or repeated (`kind=image&kind=text`). */
function toList(value: unknown): string[] {
  return (Array.isArray(value) ? value : [value])
    .filter((item): item is string => typeof item === "string" && !!item)
    .slice(0, 20);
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
 * narrow it down to uploads made in between; repeated `username` & `kind`
 * match any of their values.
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
  const usernames = toList(query.username).map(name => name.toLowerCase());
  const kindList = toList(query.kind).filter((kind): kind is MediaKind =>
    Object.hasOwn(kinds, kind),
  );
  const from = toDate(query.from);
  const to = toDate(query.to);

  let search = selectUploads()
    .orderBy("upload.created_at", "desc")
    .orderBy("upload.id", "desc")
    .limit(quantity)
    .offset((page - 1) * quantity);

  if (!isAdmin(user)) search = search.where("upload.author_id", "=", user.id);
  if (usernames.length) search = search.where("user.username", "in", usernames);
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

  if (kindList.length)
    search = search.where(eb =>
      eb.or(
        kindList.map(kind =>
          kind === "text"
            ? eb("upload.type", "=", "TEXT")
            : kind === "other"
              ? eb.and([
                  eb("upload.type", "=", "FILE"),
                  eb("upload.mimetype", "not like", "video/%"),
                  eb("upload.mimetype", "not like", "audio/%"),
                ])
              : eb("upload.mimetype", "like", `${kind}/%`),
        ),
      ),
    );

  const rows = await search.execute();
  return rows.map(row => toUploadItem(row, user));
});
