import { db } from "../database";

/**
 * ## Get user by username
 *
 * Public profile details, available to signed-in users.
 */
export default defineEventHandler(async (event): Promise<PublicUser> => {
  await requireUser(event);
  const { username } = getQuery(event);

  if (typeof username !== "string" || !username)
    throw createError({
      statusCode: 400,
      statusMessage: "Bad Request",
      message: "Missing required parameter - username.",
    });

  const user = await db
    .selectFrom("user")
    .select(["id", "name", "username", "image", "role", "createdAt"])
    .where("username", "=", username.toLowerCase())
    .executeTakeFirst();

  if (!user?.username)
    throw createError({
      statusCode: 404,
      statusMessage: "Not Found",
      message: "User not found.",
    });

  return {
    ...user,
    username: user.username,
    createdAt: user.createdAt.toISOString(),
  };
});
