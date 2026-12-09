import { db } from "../database";
import { assertMigrationSuccess, createMigrator } from "../database/migrator";

async function migrate() {
  if (process.env.AUTO_MIGRATE === "false") return;

  const results = assertMigrationSuccess(
    await createMigrator(db).migrateToLatest(),
  );
  for (const { migrationName } of results)
    console.info(`[shakespeare] Applied migration ${migrationName}`);
}

async function prepareStorage() {
  try {
    if ((await ensureBucket()) === "created")
      console.info("[shakespeare] Created storage bucket");
  } catch (error) {
    // Uploads fail until storage is reachable, the rest keeps working
    console.error("[shakespeare] Storage is not reachable", error);
  }
}

/**
 * Reads dimensions of uploads made before they were recorded, from the
 * stored objects' headers (range requests, not whole files).
 */
async function backfillDimensions() {
  const uploads = await db
    .selectFrom("upload")
    .select(["id", "key", "mimetype", "size"])
    .where("width", "is", null)
    .where("mimetype", "in", MEASURABLE_TYPES)
    .orderBy("id", "desc")
    .limit(500)
    .execute();

  let updated = 0;
  for (const upload of uploads) {
    const object = getStorage().file(upload.key);
    const size =
      upload.size ??
      (await object.stat().then(
        stat => stat.size,
        () => 0,
      ));
    if (!size) continue;

    const dimensions = await getDimensions(
      { size, slice: (start, end) => object.slice(start, end) },
      upload.mimetype,
    );
    if (!dimensions) continue;

    await db
      .updateTable("upload")
      .set({ ...dimensions, size })
      .where("id", "=", upload.id)
      .execute();
    updated++;
  }

  if (updated)
    console.info(`[shakespeare] Recorded dimensions of ${updated} upload(s)`);
}

/** Makes preview images for uploads from before they existed. */
async function backfillPreviews() {
  const count = await backfillThumbnails();
  if (count) console.info(`[shakespeare] Made previews of ${count} upload(s)`);
}

/** Drops uploads abandoned for a day, now and then every hour. */
function cleanUpAbandonedUploads() {
  const run = () =>
    abortStaleUploads()
      .then(count => {
        if (count)
          console.info(`[shakespeare] Dropped ${count} abandoned upload(s)`);
      })
      .catch(error =>
        console.error("[shakespeare] Dropping abandoned uploads failed", error),
      );
  run();
  setInterval(run, 60 * 60 * 1000).unref();
}

/** Applies pending migrations & creates the bucket when the server boots. */
export default defineNitroPlugin(() => {
  const tasks = Promise.all([migrate(), prepareStorage()]).then(() => {});
  trackStartup(tasks);
  tasks
    // Not part of readiness: the app works without dimensions & previews
    .then(() => {
      cleanUpAbandonedUploads();
      return backfillDimensions();
    })
    .then(backfillPreviews)
    .catch(error => {
      console.error("[shakespeare] Startup failed", error);
    });
});
