/**
 * ## oEmbed
 *
 * Linked from media pages. Discord reads the author & provider lines of a
 * link preview from here; Mastodon embeds videos with the `html` player.
 * Mirrors the upload's embed settings.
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

  const origin = publicOrigin(event);
  const { embed, image, video } = linkPreview(toUploadItem(row), origin);

  const response: Record<string, string | number> = {
    version: "1.0",
    ...(embed.enabled &&
      embed.siteName && {
        provider_name: embed.siteName,
        provider_url: origin,
      }),
    ...(embed.enabled &&
      embed.author && {
        author_name: embed.author,
        author_url: `${origin}/${row.filename}`,
      }),
    ...(embed.enabled && embed.title && { title: embed.title }),
    ...(image?.width &&
      image.height && {
        thumbnail_url: image.url,
        thumbnail_width: image.width,
        thumbnail_height: image.height,
      }),
  };

  if (!video) return { ...response, type: "link" };

  // Players are at most 640 pixels wide, in the video's proportions
  const ratio =
    video.width && video.height ? video.height / video.width : 9 / 16;
  const width = Math.min(video.width ?? 640, 640);
  const height = Math.round(width * ratio);
  return {
    ...response,
    type: "video",
    width,
    height,
    html: `<iframe src="${origin}/${encodeURIComponent(row.filename)}/embed" width="${width}" height="${height}" frameborder="0" allowfullscreen></iframe>`,
  };
});
