import { sql } from "kysely";

import { db } from "../database";

/**
 * ## Health check
 *
 * Responds once startup tasks (migrations, bucket) finished and the
 * database is reachable. Used by the Docker health check.
 */
export default defineEventHandler(async event => {
  try {
    await waitForStartup();
    await sql`select 1`.execute(db);
    return { status: "ok" };
  } catch (error) {
    console.error("Health check failed", error);
    setResponseStatus(event, 503);
    return { status: "unavailable" };
  }
});
