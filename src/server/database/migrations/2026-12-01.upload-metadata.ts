import type { Kysely } from "kysely";

/**
 * - `width` / `height` of images & videos, read at upload time, so layouts
 *   can reserve space before media loads and embeds can state video sizes
 * - `embed`: link preview settings sent by the uploader (ShareX config)
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- migrations must not depend on the current schema
export async function up(db: Kysely<any>): Promise<void> {
  await db.schema
    .alterTable("upload")
    .addColumn("width", "integer")
    .addColumn("height", "integer")
    .addColumn("embed", "jsonb")
    .execute();
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- migrations must not depend on the current schema
export async function down(db: Kysely<any>): Promise<void> {
  await db.schema
    .alterTable("upload")
    .dropColumn("width")
    .dropColumn("height")
    .dropColumn("embed")
    .execute();
}
