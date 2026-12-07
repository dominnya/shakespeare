import { Kysely, PostgresDialect } from "kysely";
import pg from "pg";

import type { DB } from "./schema";

const connectionString = process.env.DATABASE_URL;

if (!connectionString) {
  throw new Error(
    "Missing DATABASE_URL environment variable (e.g. postgres://user:password@localhost:5432/shakespeare)",
  );
}

// int8 (file sizes, counts) as numbers rather than strings; values stay far
// below Number.MAX_SAFE_INTEGER. Matches `typeMapping` in .kysely-codegenrc.json
pg.types.setTypeParser(pg.types.builtins.INT8, Number);

export const pool = new pg.Pool({
  connectionString,
  max: 10,
});

export const db = new Kysely<DB>({
  dialect: new PostgresDialect({ pool }),
});
