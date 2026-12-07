import { sql } from "kysely";

import { db } from "../database";

const MAX_RANGE = 93 * 24 * 60 * 60 * 1000;

function isTimeZone(value: string): boolean {
  try {
    new Intl.DateTimeFormat("en", { timeZone: value });
    return true;
  } catch {
    return false;
  }
}

/**
 * ## Views per day
 *
 * Aggregates views on a user's uploads between `from` (inclusive) and `to`
 * (exclusive), grouped by calendar day in the `tz` time zone. Users can see
 * their own statistics, administrators everyone's.
 */
export default defineEventHandler(async (event): Promise<ViewsResponse> => {
  const user = await requireUser(event);
  const query = getQuery(event);

  const from = new Date(String(query.from));
  const to = new Date(String(query.to));
  const tz =
    typeof query.tz === "string" && isTimeZone(query.tz) ? query.tz : "UTC";

  if (
    Number.isNaN(from.getTime()) ||
    Number.isNaN(to.getTime()) ||
    to <= from ||
    to.getTime() - from.getTime() > MAX_RANGE
  )
    throw createError({
      statusCode: 400,
      statusMessage: "Bad Request",
      message: "Provide a valid `from`/`to` range of at most 93 days.",
    });

  let authorId = user.id;

  if (typeof query.username === "string" && query.username !== user.username) {
    if (!isAdmin(user))
      throw createError({
        statusCode: 403,
        statusMessage: "Forbidden",
        message: "You can only view your own statistics.",
      });

    const target = await db
      .selectFrom("user")
      .select("id")
      .where("username", "=", query.username.toLowerCase())
      .executeTakeFirst();

    if (!target)
      throw createError({
        statusCode: 404,
        statusMessage: "Not Found",
        message: "User not found.",
      });

    authorId = target.id;
  }

  const day = sql<string>`to_char(view.created_at at time zone ${tz}, 'YYYY-MM-DD')`;

  const days = await db
    .selectFrom("view")
    .innerJoin("upload", "upload.id", "view.upload_id")
    .select(eb => [day.as("date"), eb.fn.countAll<number>().as("views")])
    .where("upload.author_id", "=", authorId)
    .where("view.created_at", ">=", from)
    .where("view.created_at", "<", to)
    // By position: the time zone is bound as a parameter, so repeating the
    // expression would not be recognised as the same grouping key
    .groupBy(sql`1`)
    .orderBy(sql`1`)
    .execute();

  return {
    days,
    total: days.reduce((sum, { views }) => sum + views, 0),
  };
});
