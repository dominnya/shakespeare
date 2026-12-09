/**
 * Custom Discord layouts ("component embeds"): a link preview built from
 * Discord's own components instead of the Open Graph card. Pages opt in
 * with a JSON payload in `<head>`; Open Graph tags stay as the fallback.
 *
 * @see https://docs.discord.com/developers/link-previews/component-embeds
 */

export interface DiscordButton {
  label: string;
  /** Link template, e.g. `{download}` */
  url: string;
}

export type DiscordBlock =
  /** Markdown text */
  | { type: "text"; content: string }
  /** The upload itself: the image or video, a preview image otherwise */
  | { type: "media"; spoiler: boolean }
  /** Text with the preview image or a link button next to it */
  | {
      type: "section";
      content: string;
      accessory: "thumbnail" | "button";
      button: DiscordButton;
    }
  | { type: "separator"; divider: boolean; spacing: "small" | "large" }
  | { type: "buttons"; buttons: DiscordButton[] };

export type DiscordBlockType = DiscordBlock["type"];

export interface DiscordLayout {
  enabled: boolean;
  blocks: DiscordBlock[];
}

export const DISCORD_LIMITS = {
  blocks: 10,
  buttons: 5,
  content: 1000,
  label: 80,
  url: 512,
  /** Discord's limit for the whole payload, in bytes */
  payload: 3000,
} as const;

export const DISCORD_BLOCK_LABELS: Record<DiscordBlockType, string> = {
  text: "Text",
  media: "Media",
  section: "Text with thumbnail",
  separator: "Separator",
  buttons: "Buttons",
};

export function defaultDiscordBlock(type: DiscordBlockType): DiscordBlock {
  switch (type) {
    case "text":
      return { type, content: "### {title}" };
    case "media":
      return { type, spoiler: false };
    case "section":
      return {
        type,
        content: "**{author}**\n{type} · {size}",
        accessory: "thumbnail",
        button: { label: "Open", url: "{url}" },
      };
    case "separator":
      return { type, divider: true, spacing: "small" };
    case "buttons":
      return { type, buttons: [{ label: "Download", url: "{download}" }] };
  }
}

export const DEFAULT_DISCORD_LAYOUT: DiscordLayout = {
  enabled: false,
  blocks: [
    { type: "text", content: "-# {site}\n### {title}" },
    { type: "media", spoiler: false },
    {
      type: "buttons",
      buttons: [
        { label: "Open", url: "{url}" },
        { label: "Download", url: "{download}" },
      ],
    },
  ],
};

/** Placeholders for links, on top of the regular embed placeholders. */
export const DISCORD_LINK_PLACEHOLDERS: {
  name: keyof DiscordLinks;
  description: string;
}[] = [
  { name: "url", description: "Link to the upload's page" },
  { name: "raw", description: "Direct link to the file" },
  { name: "download", description: "Link that downloads the file" },
  { name: "profile", description: "Your profile" },
];

/** Placeholders reusing the regular link preview's fields. */
export const DISCORD_FIELD_PLACEHOLDERS = [
  { name: "site", description: "The site name" },
  { name: "title", description: "The title" },
  { name: "description", description: "The description" },
] as const;

export interface DiscordLinks {
  url: string;
  raw: string;
  download: string;
  profile: string;
}

function clampText(value: unknown, limit: number, fallback = ""): string {
  return typeof value === "string" ? value.slice(0, limit) : fallback;
}

function sanitizeButton(value: unknown): DiscordButton {
  const input = (value ?? {}) as Partial<Record<keyof DiscordButton, unknown>>;
  return {
    label: clampText(input.label, DISCORD_LIMITS.label).trim(),
    url: clampText(input.url, DISCORD_LIMITS.url).trim(),
  };
}

function sanitizeBlock(value: unknown): DiscordBlock | null {
  if (!value || typeof value !== "object") return null;
  const input = value as Record<string, unknown>;

  switch (input.type) {
    case "text":
      return {
        type: "text",
        content: clampText(input.content, DISCORD_LIMITS.content),
      };
    case "media":
      return { type: "media", spoiler: input.spoiler === true };
    case "section":
      return {
        type: "section",
        content: clampText(input.content, DISCORD_LIMITS.content),
        accessory: input.accessory === "button" ? "button" : "thumbnail",
        button: sanitizeButton(input.button),
      };
    case "separator":
      return {
        type: "separator",
        divider: input.divider !== false,
        spacing: input.spacing === "large" ? "large" : "small",
      };
    case "buttons":
      return {
        type: "buttons",
        buttons: (Array.isArray(input.buttons) ? input.buttons : [])
          .slice(0, DISCORD_LIMITS.buttons)
          .map(sanitizeButton),
      };
    default:
      return null;
  }
}

/** Validates a layout from untrusted input (stored JSON, query parameters). */
export function sanitizeDiscordLayout(value: unknown): DiscordLayout | null {
  if (!value || typeof value !== "object") return null;
  const input = value as Partial<Record<keyof DiscordLayout, unknown>>;
  return {
    enabled: input.enabled === true,
    blocks: (Array.isArray(input.blocks) ? input.blocks : [])
      .map(sanitizeBlock)
      .filter((block): block is DiscordBlock => block !== null)
      .slice(0, DISCORD_LIMITS.blocks),
  };
}

/*
 * Layouts travel with uploads as one query parameter. Base64url keeps the
 * JSON's braces away from ShareX, which reads `{...}` as its own syntax.
 */

export function encodeDiscordLayout(layout: DiscordLayout): string {
  const bytes = new TextEncoder().encode(JSON.stringify(layout));
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary)
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replace(/=+$/, "");
}

export function decodeDiscordLayout(value: unknown): DiscordLayout | null {
  if (typeof value !== "string" || !value || value.length > 8192) return null;
  try {
    const binary = atob(value.replaceAll("-", "+").replaceAll("_", "/"));
    const bytes = Uint8Array.from(binary, char => char.charCodeAt(0));
    return sanitizeDiscordLayout(JSON.parse(new TextDecoder().decode(bytes)));
  } catch {
    return null;
  }
}

/*
 * Discord's component types, as far as link previews use them.
 */

export interface DiscordMedia {
  url: string;
  description?: string;
  spoiler?: boolean;
}

export interface DiscordTextComponent {
  type: 10;
  content: string;
}

export interface DiscordLinkButtonComponent {
  type: 2;
  style: 5;
  label: string;
  url: string;
}

export interface DiscordThumbnailComponent {
  type: 11;
  media: { url: string };
  description?: string;
}

export type DiscordComponent =
  | DiscordTextComponent
  | {
      type: 9;
      components: DiscordTextComponent[];
      accessory: DiscordThumbnailComponent | DiscordLinkButtonComponent;
    }
  | { type: 12; items: { media: { url: string }; spoiler?: boolean }[] }
  | { type: 14; divider: boolean; spacing: 1 | 2 }
  | { type: 1; components: DiscordLinkButtonComponent[] };

export interface DiscordPayload {
  component: {
    type: 17;
    accent_color: number;
    components: DiscordComponent[];
  };
}

export interface DiscordContext {
  /** Values for placeholders in text: the embed's variables and fields */
  variables: Record<string, string>;
  links: DiscordLinks;
  /** Accent colour as `#rrggbb` */
  color: string;
  /** What media blocks show: the image or video itself, or a preview */
  media: string | null;
  /** Preview image for thumbnails */
  thumbnail: string | null;
}

/** Characters Discord's markdown reads as formatting. */
export function escapeDiscordMarkdown(text: string): string {
  return text.replace(/[\\*_~`|>#[\]]/g, "\\$&");
}

/** Fills placeholders in one pass, so filled-in values are never re-read. */
function fill(
  template: string,
  values: Record<string, string>,
  transform: (value: string, name: string) => string = value => value,
): string {
  return template.replace(/\{(\w+)\}/g, (token, name: string) =>
    name in values ? transform(values[name] as string, name) : token,
  );
}

function linkButton(
  button: DiscordButton,
  context: DiscordContext,
): DiscordLinkButtonComponent | null {
  const url = fill(button.url, { ...context.links }).trim();
  const label = fill(button.label, {
    ...context.variables,
    ...context.links,
  }).trim();
  if (!label || !/^https?:\/\/\S+$/.test(url) || url.length > 2048) return null;
  return { type: 2, style: 5, label: label.slice(0, 80), url };
}

/**
 * Discord's component payload for a layout, or `null` when nothing in it
 * renders (e.g. only empty blocks), so the Open Graph card is used.
 * Text is cut down when the payload would exceed Discord's size limit.
 */
export function buildDiscordPayload(
  layout: DiscordLayout,
  context: DiscordContext,
): DiscordPayload | null {
  if (!layout.enabled) return null;

  // Links go in as they are, other values can't add formatting
  const values = { ...context.variables, ...context.links };
  const text = (template: string) =>
    fill(template, values, (value, name) =>
      name in context.links ? value : escapeDiscordMarkdown(value),
    ).trim();

  const components: DiscordComponent[] = [];
  for (const block of layout.blocks) {
    switch (block.type) {
      case "text": {
        const content = text(block.content);
        if (content) components.push({ type: 10, content });
        break;
      }
      case "media":
        if (context.media)
          components.push({
            type: 12,
            items: [
              {
                media: { url: context.media },
                ...(block.spoiler && { spoiler: true }),
              },
            ],
          });
        break;
      case "section": {
        const content = text(block.content);
        const accessory =
          block.accessory === "button"
            ? linkButton(block.button, context)
            : context.thumbnail
              ? ({
                  type: 11,
                  media: { url: context.thumbnail },
                } satisfies DiscordThumbnailComponent)
              : null;
        if (!content) break;
        // A section needs its accessory, plain text works without one
        components.push(
          accessory
            ? { type: 9, components: [{ type: 10, content }], accessory }
            : { type: 10, content },
        );
        break;
      }
      case "separator":
        components.push({
          type: 14,
          divider: block.divider,
          spacing: block.spacing === "large" ? 2 : 1,
        });
        break;
      case "buttons": {
        const buttons = block.buttons
          .map(button => linkButton(button, context))
          .filter(button => button !== null);
        if (buttons.length) components.push({ type: 1, components: buttons });
        break;
      }
    }
  }

  // Separators alone don't make a preview
  if (!components.some(component => component.type !== 14)) return null;

  const payload: DiscordPayload = {
    component: {
      type: 17,
      accent_color: Number.parseInt(context.color.slice(1), 16) || 0,
      components,
    },
  };
  return fitPayload(payload);
}

const encoder = new TextEncoder();

export function payloadBytes(payload: DiscordPayload): number {
  return encoder.encode(JSON.stringify(payload)).length;
}

/** Shortens the longest texts until the payload fits Discord's limit. */
function fitPayload(payload: DiscordPayload): DiscordPayload | null {
  const texts = payload.component.components.flatMap(component =>
    component.type === 10
      ? [component]
      : component.type === 9
        ? component.components
        : [],
  );

  for (let attempt = 0; attempt < 20; attempt++) {
    const excess = payloadBytes(payload) - DISCORD_LIMITS.payload;
    if (excess <= 0) return payload;
    const longest = texts.reduce<DiscordTextComponent | undefined>(
      (best, item) =>
        !best || item.content.length > best.content.length ? item : best,
      undefined,
    );
    if (!longest || longest.content.length <= 1) return null;
    const keep = Math.max(longest.content.length - excess - 1, 1);
    longest.content = `${longest.content.slice(0, keep).trimEnd()}…`;
  }
  return null;
}
