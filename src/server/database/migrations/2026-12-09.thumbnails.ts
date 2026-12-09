import type { Kysely } from "kysely";

/**
 * Preview images for link previews, made when an upload finishes:
 * - `thumbnail_key` / `_width` / `_height`: the stored image, its format
 *   by extension (`.jpg` or `.png`)
 * - `details`: facts read along the way (duration, pages, ...)
 * - `processed_at`: when that happened, `null` for uploads still waiting
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- migrations must not depend on the current schema
export async function up(db: Kysely<any>): Promise<void> {
  await db.schema
    .alterTable("upload")
    .addColumn("thumbnail_key", "text")
    .addColumn("thumbnail_width", "integer")
    .addColumn("thumbnail_height", "integer")
    .addColumn("details", "jsonb")
    .addColumn("processed_at", "timestamptz")
    .execute();
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- migrations must not depend on the current schema
export async function down(db: Kysely<any>): Promise<void> {
  await db.schema
    .alterTable("upload")
    .dropColumn("thumbnail_key")
    .dropColumn("thumbnail_width")
    .dropColumn("thumbnail_height")
    .dropColumn("details")
    .dropColumn("processed_at")
    .execute();
}
