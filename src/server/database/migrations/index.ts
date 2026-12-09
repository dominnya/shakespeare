import * as initial from "./2024-07-20.initial";
import * as betterAuth from "./2026-11-30.better-auth";
import * as uploadMetadata from "./2026-12-01.upload-metadata";
import * as uploadSessions from "./2026-12-07.upload-sessions";
import * as thumbnails from "./2026-12-09.thumbnails";

import type { Migration } from "kysely/migration";

/** Every migration, keyed by name. Names sort in execution order. */
export const migrations: Record<string, Migration> = {
  "2024-07-20.initial": initial,
  "2026-11-30.better-auth": betterAuth,
  "2026-12-01.upload-metadata": uploadMetadata,
  "2026-12-07.upload-sessions": uploadSessions,
  "2026-12-09.thumbnails": thumbnails,
};
