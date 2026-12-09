import { buildDiscordPayload } from "./discord";
import { embedVariables, resolveEmbed } from "./embed";
import { getMediaKind } from "./media";

import type { UploadThumbnail } from "../types/api";
import type { DiscordLinks, DiscordPayload } from "./discord";
import type { EmbeddableUpload, ResolvedEmbed } from "./embed";

/** Videos Discord, Telegram & iMessage play from a link. */
export const PLAYABLE_VIDEOS = new Set([
  "video/mp4",
  "video/webm",
  "video/quicktime",
]);

/** Images every platform shows as they are. */
export const WEB_IMAGES = new Set([
  "image/png",
  "image/jpeg",
  "image/gif",
  "image/webp",
]);

/** Larger originals are swapped for the preview image (X caps at 5 MB). */
const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
/** WhatsApp drops images above roughly 300 KB. */
const MAX_COMPACT_IMAGE_BYTES = 300 * 1024;

export interface PreviewImage {
  url: string;
  width?: number;
  height?: number;
  type?: string;
  alt: string;
}

export interface PreviewMedia {
  url: string;
  type: string;
  width?: number;
  height?: number;
}

export interface LinkPreview {
  links: DiscordLinks;
  embed: ResolvedEmbed;
  /** `og:image`: the image itself, else the preview image */
  image: PreviewImage | null;
  /** `og:video`, for videos platforms can play */
  video: PreviewMedia | null;
  audio: PreviewMedia | null;
  twitterCard: "summary" | "summary_large_image";
  /** Custom Discord layout, when the uploader made one */
  discord: DiscordPayload | null;
  /** Discord's author & provider lines and Mastodon's player use oEmbed */
  oembed: boolean;
}

export interface PreviewableUpload extends EmbeddableUpload {
  thumbnail: UploadThumbnail | null;
}

/** Path of an upload's preview image, with the extension of its format. */
export function thumbnailPath(
  filename: string,
  thumbnail: UploadThumbnail,
): string {
  const extension = thumbnail.type === "image/png" ? "png" : "jpg";
  return `/${encodeURIComponent(filename)}/thumbnail.${extension}`;
}

/** Poster frame of a video upload, for players; `null` for other files. */
export function posterPath(upload: {
  filename: string;
  mimetype: string;
  thumbnail: UploadThumbnail | null;
}): string | null {
  return upload.thumbnail && getMediaKind(upload.mimetype) === "video"
    ? thumbnailPath(upload.filename, upload.thumbnail)
    : null;
}

/**
 * What an upload's page tells link previews: which image, video & audio,
 * the card and Discord layout. `compact` is for crawlers that only take
 * small images (WhatsApp).
 */
export function linkPreview(
  upload: PreviewableUpload,
  origin: string,
  { compact = false }: { compact?: boolean } = {},
): LinkPreview {
  const embed = resolveEmbed(upload);
  const kind = getMediaKind(upload.mimetype);
  const slug = encodeURIComponent(upload.filename);

  // Links end in the file's extension where platforms go by it
  const raw = upload.extension
    ? `${origin}/${slug}.${upload.extension}`
    : `${origin}/${slug}/raw`;
  const links: DiscordLinks = {
    url: `${origin}/${slug}`,
    raw,
    download: `${origin}/${slug}/raw?download`,
    profile: upload.author.username
      ? `${origin}/@${encodeURIComponent(upload.author.username)}`
      : origin,
  };

  const alt = embed.pageTitle;
  const thumbnail: PreviewImage | null = upload.thumbnail
    ? {
        url: origin + thumbnailPath(upload.filename, upload.thumbnail),
        width: upload.thumbnail.width,
        height: upload.thumbnail.height,
        type: upload.thumbnail.type,
        alt,
      }
    : null;
  const original: PreviewImage | null =
    kind === "image" && WEB_IMAGES.has(upload.mimetype)
      ? {
          url: raw,
          width: upload.width ?? undefined,
          height: upload.height ?? undefined,
          type: upload.mimetype,
          alt,
        }
      : null;

  const limit = compact ? MAX_COMPACT_IMAGE_BYTES : MAX_IMAGE_BYTES;
  const image =
    original && (!thumbnail || (upload.size ?? 0) <= limit)
      ? original
      : thumbnail;

  const video: PreviewMedia | null =
    kind === "video" && PLAYABLE_VIDEOS.has(upload.mimetype)
      ? {
          url: raw,
          type: upload.mimetype,
          width: upload.width ?? undefined,
          height: upload.height ?? undefined,
        }
      : null;
  const audio: PreviewMedia | null =
    kind === "audio" ? { url: raw, type: upload.mimetype } : null;

  const card = embed.enabled ? embed : null;

  const discord = card
    ? buildDiscordPayload(card.discord, {
        variables: {
          ...embedVariables(upload),
          site: card.siteName,
          title: card.title,
          description: card.description,
        },
        links,
        color: card.color,
        media: video?.url ?? original?.url ?? thumbnail?.url ?? null,
        thumbnail: original?.url ?? thumbnail?.url ?? null,
      })
    : null;

  return {
    links,
    embed,
    image,
    video,
    audio,
    twitterCard: !card || card.largeImage ? "summary_large_image" : "summary",
    discord,
    oembed: !!video || (!!card && !!(card.author || card.siteName)),
  };
}
