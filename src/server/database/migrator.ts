import { type MigrationResultSet, Migrator } from "kysely/migration";

import { migrations } from "./migrations";

import type { Kysely } from "kysely";

// Migrations are imported statically (instead of read from disk) so they are
// bundled into the production server and can run on startup.
export function createMigrator<T>(db: Kysely<T>) {
  return new Migrator({
    db,
    provider: { getMigrations: async () => migrations },
  });
}

export function assertMigrationSuccess({ error, results }: MigrationResultSet) {
  for (const result of results ?? []) {
    if (result.status === "Error")
      console.error(`Migration "${result.migrationName}" failed`);
  }

  if (error) throw error;
  return results ?? [];
}
