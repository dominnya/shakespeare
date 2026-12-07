import { db } from "../database";

/**
 * ## Instance statistics
 *
 * Totals for the admin dashboard plus upload counts & storage per user.
 */
export default defineEventHandler(async (event): Promise<InstanceStats> => {
  const user = await requireUser(event);

  if (!isAdmin(user))
    throw createError({
      statusCode: 403,
      statusMessage: "Forbidden",
      message: "Only administrators can see instance statistics.",
    });

  const weekAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);

  const [users, uploads, views, perUser] = await Promise.all([
    db
      .selectFrom("user")
      .select(eb => eb.fn.countAll<number>().as("count"))
      .executeTakeFirstOrThrow(),
    db
      .selectFrom("upload")
      .select(eb => [
        eb.fn.countAll<number>().as("count"),
        eb.fn.coalesce(eb.fn.sum<number>("size"), eb.lit(0)).as("size"),
      ])
      .executeTakeFirstOrThrow(),
    db
      .selectFrom("view")
      .select(eb => [
        eb.fn.countAll<number>().as("total"),
        eb.fn
          .countAll<number>()
          .filterWhere("created_at", ">=", weekAgo)
          .as("week"),
      ])
      .executeTakeFirstOrThrow(),
    db
      .selectFrom("upload")
      .select(eb => [
        "author_id",
        eb.fn.countAll<number>().as("uploads"),
        eb.fn.coalesce(eb.fn.sum<number>("size"), eb.lit(0)).as("size"),
      ])
      .groupBy("author_id")
      .execute(),
  ]);

  return {
    users: users.count,
    uploads: uploads.count,
    storage: Number(uploads.size),
    views: views.total,
    viewsThisWeek: views.week,
    perUser: Object.fromEntries(
      perUser.map(row => [
        row.author_id,
        { uploads: row.uploads, storage: Number(row.size) },
      ]),
    ),
  };
});
