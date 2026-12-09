import type { MediaKind } from "#shared/types/api";
import type { DiscordPayload } from "#shared/utils/discord";
import type { ResolvedEmbed } from "#shared/utils/embed";

export type PreviewPlatform =
  | "discord"
  | "telegram"
  | "whatsapp"
  | "imessage"
  | "slack"
  | "x"
  | "bluesky"
  | "mastodon"
  | "facebook"
  | "linkedin";

export const PREVIEW_PLATFORMS: {
  label: string;
  value: PreviewPlatform;
  hint: string;
}[] = [
  { label: "Discord", value: "discord", hint: "Plays videos, custom layouts" },
  { label: "Telegram", value: "telegram", hint: "Plays videos" },
  { label: "WhatsApp", value: "whatsapp", hint: "Small images only" },
  { label: "iMessage", value: "imessage", hint: "Plays videos" },
  { label: "Slack", value: "slack", hint: "Image previews" },
  { label: "X", value: "x", hint: "Image cards" },
  { label: "Bluesky", value: "bluesky", hint: "Image cards" },
  { label: "Mastodon", value: "mastodon", hint: "Plays videos" },
  { label: "Facebook", value: "facebook", hint: "Messenger too" },
  { label: "LinkedIn", value: "linkedin", hint: "Image cards" },
];

/** Everything a platform mock-up draws, decided like the real page does. */
export interface PreviewCard {
  /** Link as it appears in the message */
  url: string;
  host: string;
  embed: ResolvedEmbed;
  kind: MediaKind;
  /** Preview image (`og:image`), a placeholder is drawn without one */
  image: string | null;
  /** Width / height of the image */
  aspect: number;
  /** A video platforms play inline (`og:video`), as the page links it */
  video: string | null;
  /** Length of videos & audio, e.g. `0:42` */
  duration: string;
  /** The link points at the file itself, not its page */
  direct: boolean;
  /** Public file name, e.g. `bakuno.mp3` */
  fileName: string;
  size: string;
  /** Custom Discord layout */
  discord: DiscordPayload | null;
  /** Maps URLs in the Discord layout to ones that load in the preview */
  media: (url: string) => string;
  sender: { name: string; avatar: string | null };
  /** Shown where the image would be, e.g. "Your video" */
  placeholder: string;
}
