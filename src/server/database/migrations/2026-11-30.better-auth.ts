import { type Kysely, sql } from "kysely";

/**
 * Replaces the hand-rolled auth tables with the Better Auth schema
 * (core + username, admin & API key plugins) and moves existing data over:
 *
 * - users keep their numeric ID (as text), username, nickname & avatar
 * - SHA-256 password hashes are kept with a `legacy-sha256$` prefix and
 *   upgraded to argon2id on the next sign-in
 * - ShareX API keys are re-hashed so existing uploader configs keep working
 * - uploads store the object key instead of a public bucket URL
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- migrations must not depend on the current schema
export async function up(db: Kysely<any>): Promise<void> {
  await db.schema
    .createTable("user")
    .addColumn("id", "text", col => col.primaryKey())
    .addColumn("name", "text", col => col.notNull())
    .addColumn("email", "text", col => col.notNull().unique())
    .addColumn("emailVerified", "boolean", col =>
      col.notNull().defaultTo(false),
    )
    .addColumn("image", "text")
    .addColumn("createdAt", "timestamptz", col =>
      col.notNull().defaultTo(sql`now()`),
    )
    .addColumn("updatedAt", "timestamptz", col =>
      col.notNull().defaultTo(sql`now()`),
    )
    .addColumn("username", "text", col => col.unique())
    .addColumn("role", "text", col => col.defaultTo("user"))
    .addColumn("banned", "boolean", col => col.defaultTo(false))
    .addColumn("banReason", "text")
    .addColumn("banExpires", "timestamptz")
    .execute();

  await db.schema
    .createTable("session")
    .addColumn("id", "text", col => col.primaryKey())
    .addColumn("expiresAt", "timestamptz", col => col.notNull())
    .addColumn("token", "text", col => col.notNull().unique())
    .addColumn("createdAt", "timestamptz", col =>
      col.notNull().defaultTo(sql`now()`),
    )
    .addColumn("updatedAt", "timestamptz", col => col.notNull())
    .addColumn("ipAddress", "text")
    .addColumn("userAgent", "text")
    .addColumn("userId", "text", col =>
      col.notNull().references("user.id").onDelete("cascade"),
    )
    .addColumn("impersonatedBy", "text")
    .execute();

  await db.schema
    .createTable("account")
    .addColumn("id", "text", col => col.primaryKey())
    .addColumn("accountId", "text", col => col.notNull())
    .addColumn("providerId", "text", col => col.notNull())
    .addColumn("userId", "text", col =>
      col.notNull().references("user.id").onDelete("cascade"),
    )
    .addColumn("accessToken", "text")
    .addColumn("refreshToken", "text")
    .addColumn("idToken", "text")
    .addColumn("accessTokenExpiresAt", "timestamptz")
    .addColumn("refreshTokenExpiresAt", "timestamptz")
    .addColumn("scope", "text")
    .addColumn("password", "text")
    .addColumn("createdAt", "timestamptz", col =>
      col.notNull().defaultTo(sql`now()`),
    )
    .addColumn("updatedAt", "timestamptz", col => col.notNull())
    .execute();

  await db.schema
    .createTable("verification")
    .addColumn("id", "text", col => col.primaryKey())
    .addColumn("identifier", "text", col => col.notNull())
    .addColumn("value", "text", col => col.notNull())
    .addColumn("expiresAt", "timestamptz", col => col.notNull())
    .addColumn("createdAt", "timestamptz", col =>
      col.notNull().defaultTo(sql`now()`),
    )
    .addColumn("updatedAt", "timestamptz", col =>
      col.notNull().defaultTo(sql`now()`),
    )
    .execute();

  await db.schema
    .createTable("apikey")
    .addColumn("id", "text", col => col.primaryKey())
    .addColumn("configId", "text", col => col.notNull().defaultTo("default"))
    .addColumn("name", "text")
    .addColumn("start", "text")
    // Better Auth doesn't declare this relation; the FK removes keys with
    // their owner instead of leaving them behind
    .addColumn("referenceId", "text", col =>
      col.notNull().references("user.id").onDelete("cascade"),
    )
    .addColumn("prefix", "text")
    .addColumn("key", "text", col => col.notNull())
    .addColumn("refillInterval", "integer")
    .addColumn("refillAmount", "integer")
    .addColumn("lastRefillAt", "timestamptz")
    .addColumn("enabled", "boolean")
    .addColumn("rateLimitEnabled", "boolean")
    .addColumn("rateLimitTimeWindow", "integer")
    .addColumn("rateLimitMax", "integer")
    .addColumn("requestCount", "integer")
    .addColumn("remaining", "integer")
    .addColumn("lastRequest", "timestamptz")
    .addColumn("expiresAt", "timestamptz")
    .addColumn("createdAt", "timestamptz", col => col.notNull())
    .addColumn("updatedAt", "timestamptz", col => col.notNull())
    .addColumn("permissions", "text")
    .addColumn("metadata", "text")
    .execute();

  await db.schema
    .createIndex("session_userId_idx")
    .on("session")
    .column("userId")
    .execute();
  await db.schema
    .createIndex("account_userId_idx")
    .on("account")
    .column("userId")
    .execute();
  await db.schema
    .createIndex("verification_identifier_idx")
    .on("verification")
    .column("identifier")
    .execute();
  await db.schema
    .createIndex("apikey_configId_idx")
    .on("apikey")
    .column("configId")
    .execute();
  await db.schema
    .createIndex("apikey_referenceId_idx")
    .on("apikey")
    .column("referenceId")
    .execute();
  await db.schema
    .createIndex("apikey_key_idx")
    .on("apikey")
    .column("key")
    .execute();

  // One credential per legacy user (the old schema allowed several keys)
  const legacyUsers = sql`
    select distinct on (u.id)
      u.id, u.nickname, u.avatar_url, u.role, u.api_key,
      k.username, k.hashed_password
    from auth_user u
    join auth_key k on k.user_id = u.id
    order by u.id, k.primary_key desc, k.id
  `;

  await sql`
    insert into "user" (id, name, email, "emailVerified", image, username, role, banned)
    select
      l.id::text,
      coalesce(nullif(l.nickname, ''), l.username),
      l.username || '@users.shakespeare.invalid',
      false,
      l.avatar_url,
      l.username,
      lower(l.role::text),
      false
    from (${legacyUsers}) l
  `.execute(db);

  await sql`
    insert into account (id, "accountId", "providerId", "userId", password, "updatedAt")
    select
      gen_random_uuid()::text,
      l.id::text,
      'credential',
      l.id::text,
      'legacy-sha256$' || l.hashed_password,
      now()
    from (${legacyUsers}) l
  `.execute(db);

  // Same hashing as the API key plugin: unpadded base64url(SHA-256(key))
  await sql`
    insert into apikey (
      id, "configId", name, start, "referenceId", key, enabled,
      "rateLimitEnabled", "rateLimitTimeWindow", "rateLimitMax",
      "requestCount", "createdAt", "updatedAt"
    )
    select
      gen_random_uuid()::text,
      'default',
      'ShareX (migrated)',
      left(l.api_key, 6),
      l.id::text,
      translate(rtrim(encode(sha256(convert_to(l.api_key, 'UTF8')), 'base64'), '='), '+/', '-_'),
      true, true, 60000, 120, 0, now(), now()
    from (${legacyUsers}) l
  `.execute(db);

  // Uploads: integer author → text author referencing "user"
  await sql`delete from upload where author_id::text not in (select id from "user")`.execute(
    db,
  );
  await db.schema
    .alterTable("upload")
    .addColumn("author_ref", "text")
    .execute();
  await sql`update upload set author_ref = author_id::text`.execute(db);
  await db.schema.alterTable("upload").dropColumn("author_id").execute();
  await db.schema
    .alterTable("upload")
    .renameColumn("author_ref", "author_id")
    .execute();
  await db.schema
    .alterTable("upload")
    .alterColumn("author_id", col => col.setNotNull())
    .execute();
  await db.schema
    .alterTable("upload")
    .addForeignKeyConstraint("upload_author_id_fkey", ["author_id"], "user", [
      "id",
    ])
    .onDelete("cascade")
    .execute();

  // Uploads: public bucket URL → object key
  await db.schema.alterTable("upload").renameColumn("path", "key").execute();
  await sql`update upload set key = regexp_replace(key, '^.*/', '')`.execute(
    db,
  );
  await db.schema
    .alterTable("upload")
    .addColumn("size", "bigint")
    .addColumn("original_name", "text")
    .alterColumn("extension", col => col.setDefault(""))
    .execute();

  // The unique constraint already indexes filenames
  await db.schema.dropIndex("upload_filename_index").execute();
  await db.schema
    .createIndex("upload_author_id_created_at_index")
    .on("upload")
    .columns(["author_id", "created_at desc"])
    .execute();
  await db.schema
    .createIndex("upload_created_at_index")
    .on("upload")
    .column("created_at desc")
    .execute();
  await db.schema
    .createIndex("view_upload_id_created_at_index")
    .on("view")
    .columns(["upload_id", "created_at"])
    .execute();

  await db.schema.dropTable("auth_session").execute();
  await db.schema.dropTable("auth_key").execute();
  await db.schema.dropTable("auth_user").execute();
  await db.schema.dropType("role").execute();
}

export async function down(): Promise<void> {
  // New accounts have random text IDs and argon2id hashes, neither of which
  // fit the legacy schema, so there is no lossless way back.
  throw new Error(
    "The Better Auth migration is irreversible. Restore a database backup instead.",
  );
}
