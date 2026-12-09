import {
  decodeDiscordLayout,
  DEFAULT_DISCORD_LAYOUT,
  encodeDiscordLayout,
  sanitizeDiscordLayout,
} from "./discord";
import { describeFile, formatBytes, formatDuration } from "./media";

import type { UploadDetails } from "../types/api";
import type { DiscordLayout } from "./discord";

/**
 * Link preview ("embed") settings for an upload, i.e. what Discord,
 * Telegram & co. show when the link is shared. Chosen in the ShareX config
 * creator and sent with every upload as `embed_*` query parameters.
 */
export interface EmbedSettings {
  /** `false` shows the bare media without a text card */
  enabled: boolean;
  /** Small line on top, e.g. the instance name */
  siteName: string;
  /** Author line above the title (Discord) */
  author: string;
  title: string;
  description: string;
  /** Accent colour as `#rrggbb` (Discord's side bar) */
  color: string;
  /** Large image below the text instead of a thumbnail next to it */
  largeImage: boolean;
  /** Custom Discord layout, used instead of the card on Discord */
  discord: DiscordLayout;
}

export const DEFAULT_EMBED: EmbedSettings = {
  enabled: true,
  siteName: "Shakespeare",
  author: "{author}",
  title: "{type} · {size}",
  description: "",
  color: "#C9C9C9",
  largeImage: true,
  discord: DEFAULT_DISCORD_LAYOUT,
};

/** A fresh copy of the defaults, safe to edit. */
export function defaultEmbed(): EmbedSettings {
  return structuredClone(DEFAULT_EMBED);
}

export const EMBED_LIMITS = {
  siteName: 64,
  author: 64,
  title: 128,
  description: 256,
} as const;

export interface EmbedVariables {
  author: string;
  username: string;
  type: string;
  size: string;
  date: string;
  slug: string;
  duration: string;
  dimensions: string;
}

export const EMBED_PLACEHOLDERS: {
  name: keyof EmbedVariables;
  description: string;
}[] = [
  { name: "author", description: "Your display name" },
  { name: "username", description: "Your username" },
  { name: "type", description: "Kind of file, e.g. PNG image" },
  { name: "size", description: "File size, e.g. 1.2 MB" },
  { name: "date", description: "Upload date" },
  { name: "slug", description: "The link code" },
  { name: "duration", description: "Length of videos & audio, e.g. 1:24" },
  {
    name: "dimensions",
    description: "Size of images & videos, e.g. 1920×1080",
  },
];

/** Replaces `{placeholder}` tokens; unknown tokens are kept as typed. */
export function renderEmbedTemplate(
  template: string,
  variables: EmbedVariables,
): string {
  return template
    .replace(/\{(\w+)\}/g, (token, name: string) =>
      name in variables ? variables[name as keyof EmbedVariables] : token,
    )
    .trim();
}

const COLOR = /^#[0-9a-f]{6}$/i;

function text(value: unknown, limit: number, fallback: string): string {
  return typeof value === "string" ? value.trim().slice(0, limit) : fallback;
}

/** Validates settings from untrusted input (stored JSON, request bodies). */
export function sanitizeEmbed(value: unknown): EmbedSettings | null {
  if (!value || typeof value !== "object") return null;
  const input = value as Partial<Record<keyof EmbedSettings, unknown>>;

  return {
    enabled: input.enabled !== false,
    siteName: text(
      input.siteName,
      EMBED_LIMITS.siteName,
      DEFAULT_EMBED.siteName,
    ),
    author: text(input.author, EMBED_LIMITS.author, ""),
    title: text(input.title, EMBED_LIMITS.title, ""),
    description: text(input.description, EMBED_LIMITS.description, ""),
    color:
      typeof input.color === "string" && COLOR.test(input.color)
        ? input.color.toUpperCase()
        : DEFAULT_EMBED.color,
    largeImage: input.largeImage !== false,
    discord:
      sanitizeDiscordLayout(input.discord) ??
      structuredClone(DEFAULT_DISCORD_LAYOUT),
  };
}

/** Query parameters understood by `POST /api/files`. */
export function embedToParams(settings: EmbedSettings): Record<string, string> {
  return {
    embed: settings.enabled ? "1" : "0",
    embed_site: settings.siteName,
    embed_author: settings.author,
    embed_title: settings.title,
    embed_description: settings.description,
    embed_color: settings.color,
    embed_image: settings.largeImage ? "large" : "small",
    // Only sent when used, it's the longest parameter by far
    ...(settings.discord.enabled && {
      embed_discord: encodeDiscordLayout(settings.discord),
    }),
  };
}

/** Reads `embed_*` query parameters, or `null` when none were sent. */
export function embedFromParams(
  query: Record<string, unknown>,
): EmbedSettings | null {
  if (
    !Object.keys(query).some(key => key === "embed" || key.startsWith("embed_"))
  )
    return null;

  return sanitizeEmbed({
    enabled: query.embed !== "0" && query.embed !== "false",
    siteName: query.embed_site ?? "",
    author: query.embed_author ?? "",
    title: query.embed_title ?? "",
    description: query.embed_description ?? "",
    color: query.embed_color,
    largeImage: query.embed_image !== "small",
    discord: decodeDiscordLayout(query.embed_discord),
  });
}

export interface ResolvedEmbed extends EmbedSettings {
  /** Fallback document title when the embed has none */
  pageTitle: string;
}

export interface EmbeddableUpload {
  filename: string;
  mimetype: string;
  extension: string;
  size: number | null;
  createdAt: string;
  author: { name: string; username: string | null };
  embed: EmbedSettings | null;
  width?: number | null;
  height?: number | null;
  details?: UploadDetails | null;
}

export function embedVariables(upload: EmbeddableUpload): EmbedVariables {
  return {
    author: upload.author.name || upload.author.username || "",
    username: upload.author.username ?? "",
    type: describeFile(upload.mimetype, upload.extension).label,
    size: upload.size ? formatBytes(upload.size) : "",
    // UTC keeps server-rendered previews independent of the host's zone
    date: new Date(upload.createdAt).toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
      timeZone: "UTC",
    }),
    slug: upload.filename,
    duration: upload.details?.duration
      ? formatDuration(upload.details.duration)
      : "",
    dimensions:
      upload.width && upload.height ? `${upload.width}×${upload.height}` : "",
  };
}

/**
 * The upload's embed with placeholders filled in. Uploads without settings
 * (browser uploads, older ShareX configs) use {@link DEFAULT_EMBED}.
 */
export function resolveEmbed(upload: EmbeddableUpload): ResolvedEmbed {
  const settings = upload.embed ?? DEFAULT_EMBED;
  const variables = embedVariables(upload);
  const render = (template: string) =>
    renderEmbedTemplate(template, variables)
      // Drop separators left dangling by empty placeholders, e.g. "PNG image · "
      .replace(/^[\s·|,-]+|[\s·|,-]+$/g, "");

  const title = render(settings.title);

  return {
    ...settings,
    siteName: render(settings.siteName),
    author: render(settings.author),
    title,
    description: render(settings.description),
    pageTitle: title || variables.type,
  };
}
