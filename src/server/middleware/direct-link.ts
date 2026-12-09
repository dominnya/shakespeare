/** A slug and its file's extension, e.g. `/bakuno.mp3`. */
const DIRECT_LINK = /^\/([0-9A-Za-z]{3,32})\.([0-9A-Za-z]{1,16})$/;

/**
 * ## Direct links
 *
 * `/<slug>.<extension>` serves the file itself, like `/<slug>/raw`, under a
 * name that ends in its extension. Chat apps go by that: Discord, for one,
 * only plays audio from links to audio files. Slugs never contain dots, so
 * these never shadow a page.
 */
export default defineEventHandler(async event => {
  if (event.method !== "GET" && event.method !== "HEAD") return;
  const match = DIRECT_LINK.exec(event.path.split("?")[0] ?? "");
  if (!match) return;

  const upload = await findStoredUpload(match[1] as string);
  if (!upload || upload.extension !== match[2]?.toLowerCase()) return;
  return sendUpload(event, upload);
});
