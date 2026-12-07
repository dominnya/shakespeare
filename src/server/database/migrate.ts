/**
 * Database migration CLI.
 *
 * - `bun run db:migrate` — apply every pending migration
 * - `bun run db:rollback` — revert the latest migration
 *
 * The server also applies pending migrations on startup unless
 * `AUTO_MIGRATE=false` is set (see `server/plugins/startup.ts`).
 */
import { db } from ".";
import { assertMigrationSuccess, createMigrator } from "./migrator";

const migrator = createMigrator(db);
const direction = process.argv[2] === "down" ? "down" : "up";

try {
  const results = assertMigrationSuccess(
    direction === "down"
      ? await migrator.migrateDown()
      : await migrator.migrateToLatest(),
  );

  if (results.length === 0) console.info("Database is up to date");

  for (const { migrationName, direction } of results)
    console.info(
      `${direction === "Up" ? "Applied" : "Reverted"} ${migrationName}`,
    );
} catch (error) {
  console.error(error);
  process.exitCode = 1;
} finally {
  await db.destroy();
}
