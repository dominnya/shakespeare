import { sql } from "kysely";

import type { Kysely } from "kysely";

/**
 * Unfinished uploads, stored as S3 multipart uploads:
 * - `upload_session` reserves the link (`filename` is unique) and remembers
 *   the multipart upload until the file is complete or abandoned
 * - `upload_session_part` collects the ETag of each stored part
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- migrations must not depend on the current schema
export async function up(db: Kysely<any>): Promise<void> {
  await db.schema
    .createTable("upload_session")
    .addColumn("id", "text", col => col.primaryKey())
    .addColumn("author_id", "text", col =>
      col.notNull().references("user.id").onDelete("cascade"),
    )
    .addColumn("filename", "text", col => col.notNull().unique())
    .addColumn("key", "text", col => col.notNull())
    .addColumn("upload_id", "text", col => col.notNull())
    .addColumn("original_name", "text")
    .addColumn("mimetype", "text", col => col.notNull())
    .addColumn("extension", "text", col => col.notNull().defaultTo(""))
    .addColumn("size", "bigint")
    .addColumn("part_size", "bigint", col => col.notNull())
    .addColumn("embed", "jsonb")
    .addColumn("created_at", "timestamptz", col =>
      col.notNull().defaultTo(sql`now()`),
    )
    .execute();

  await db.schema
    .createTable("upload_session_part")
    .addColumn("session_id", "text", col =>
      col.notNull().references("upload_session.id").onDelete("cascade"),
    )
    .addColumn("number", "integer", col => col.notNull())
    .addColumn("etag", "text", col => col.notNull())
    .addPrimaryKeyConstraint("upload_session_part_pkey", [
      "session_id",
      "number",
    ])
    .execute();
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- migrations must not depend on the current schema
export async function down(db: Kysely<any>): Promise<void> {
  await db.schema.dropTable("upload_session_part").execute();
  await db.schema.dropTable("upload_session").execute();
}
