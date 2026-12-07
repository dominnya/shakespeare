/**
 * ## oEmbed
 *
 * Discord reads the author & provider lines of a link preview from here
 * (linked from media pages). Mirrors the upload's embed settings.
 *
 * @see {@link https://oembed.com oEmbed}
 */
export default defineEventHandler(async event => {
  const { slug } = getQuery(event);

  const row =
    typeof slug === "string" && slug
      ? await selectUploads()
          .where("upload.filename", "=", slug)
          .executeTakeFirst()
      : undefined;

  if (!row)
    throw createError({
      statusCode: 404,
      statusMessage: "Not Found",
      message: "File not found.",
    });

  const embed = resolveEmbed(toUploadItem(row));
  const origin = publicOrigin(event);

  if (!embed.enabled) return { version: "1.0", type: "link" };

  return {
    version: "1.0",
    type: "link",
    ...(embed.siteName && {
      provider_name: embed.siteName,
      provider_url: origin,
    }),
    ...(embed.author && {
      author_name: embed.author,
      author_url: `${origin}/${row.filename}`,
    }),
  };
});
