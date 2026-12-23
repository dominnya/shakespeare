/** Public author details attached to uploads. */
export interface UploadAuthor {
  id: string;
  name: string;
  username: string | null;
  image: string | null;
}

export type UploadType = "FILE" | "IMAGE" | "TEXT" | "URL";

/** Facts read from a file when its preview image was made. */
export interface UploadDetails {
  /** Length of videos & audio in seconds */
  duration?: number;
  /** Pages of PDF documents */
  pages?: number;
  /** Entries of ZIP archives */
  files?: number;
}

/** Image representing an upload in link previews, at `/<filename>/thumbnail`. */
export interface UploadThumbnail {
  width: number;
  height: number;
  /** `image/jpeg` or `image/png` */
  type: string;
}

/**
 * ### Upload
 *
 * Returned by `GET /api/files` and `GET /api/search`.
 */
export interface UploadItem {
  id: number;
  /** Slug the upload is reachable at (`/<filename>`) */
  filename: string;
  /** Name of the file as it was uploaded, only shown to its author & admins */
  originalName: string | null;
  mimetype: string;
  extension: string;
  /** Size in bytes, unknown for uploads made before it was recorded */
  size: number | null;
  /** Pixel dimensions of images & videos, when they could be read */
  width: number | null;
  height: number | null;
  type: UploadType;
  createdAt: string;
  views: number;
  author: UploadAuthor;
  /** Link preview settings chosen by the uploader */
  embed: import("../utils/embed").EmbedSettings | null;
  /** Preview image, `null` until made or when none could be */
  thumbnail: UploadThumbnail | null;
  details: UploadDetails | null;
}

/** Narrows search results by media category. */
export type MediaKind = "image" | "video" | "audio" | "text" | "other";

/**
 * ### GET `/api/search` query
 */
export interface SearchQuery {
  /** Uploads per page (1–50, defaults to 30) */
  quantity?: number;
  /** Page number starting at 1 */
  page?: number;
  /** Matches the slug or the original file name */
  filename?: string;
  /** Only uploads by these users (admins only for other users) */
  username?: string | string[];
  /** Only uploads of these kinds */
  kind?: MediaKind | MediaKind[];
  /** Uploaded at or after this instant (ISO 8601) */
  from?: string;
  /** Uploaded before this instant (ISO 8601) */
  to?: string;
}

/**
 * ### GET `/api/views` response
 *
 * Views per day in the requested time zone, days without views omitted.
 */
export interface ViewsResponse {
  days: { date: string; views: number }[];
  total: number;
}

/**
 * ### GET `/api/user` response
 */
export interface PublicUser {
  id: string;
  name: string;
  username: string;
  image: string | null;
  role: string | null;
  createdAt: string;
}

/**
 * ### GET `/api/setup` response
 */
export interface SetupStatus {
  /** No account exists yet, the first sign-up becomes the administrator */
  needsSetup: boolean;
}

/**
 * ### GET `/api/stats` response (administrators)
 */
export interface InstanceStats {
  users: number;
  uploads: number;
  /** Stored bytes, excluding uploads made before sizes were recorded */
  storage: number;
  views: number;
  viewsThisWeek: number;
  perUser: Record<string, { uploads: number; storage: number }>;
}
