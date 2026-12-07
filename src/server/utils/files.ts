import { getMediaKind } from "../../shared/utils/media";

import type { UploadType } from "../../shared/types/api";

export type SlugType = "classic" | "numbers" | "pronounceable";

const alphabets = {
  classic: "0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ",
  numbers: "0123456789",
  consonants: "bcdfghjklmnprstvz",
  vowels: "aeiou",
};

export const SLUG_MIN_LENGTH = 3;
export const SLUG_MAX_LENGTH = 32;

/** Uniformly picks a character using rejection sampling (no modulo bias). */
function randomCharacter(alphabet: string): string {
  const limit = 256 - (256 % alphabet.length);
  const byte = new Uint8Array(1);
  do crypto.getRandomValues(byte);
  while ((byte[0] as number) >= limit);
  return alphabet.charAt((byte[0] as number) % alphabet.length);
}

/**
 * Generates an unguessable slug. Pronounceable slugs alternate consonants
 * and vowels, e.g. `bakuno`.
 */
export function randomSlug(type: SlugType, length: number): string {
  let slug = "";
  const startWithVowel = randomCharacter("01") === "1";

  for (let i = 0; i < length; i++) {
    if (type === "pronounceable") {
      const vowel = (i % 2 === 0) === startWithVowel;
      slug += randomCharacter(vowel ? alphabets.vowels : alphabets.consonants);
    } else {
      slug += randomCharacter(alphabets[type]);
    }
  }

  return slug;
}

/** Lowercase extension of a file name, or an empty string. */
export function getExtension(filename: string): string {
  const base = filename.split(/[\\/]/).pop() ?? "";
  const dot = base.lastIndexOf(".");
  if (dot <= 0) return "";

  const extension = base.slice(dot + 1).toLowerCase();
  return /^[a-z0-9]{1,16}$/.test(extension) ? extension : "";
}

/** Normalizes a client-provided MIME type, guessing from the name if needed. */
export function sanitizeMimetype(mimetype: string, filename: string): string {
  const essence = (mimetype.split(";")[0] ?? "").trim().toLowerCase();
  if (/^[a-z]+\/[a-z0-9.+-]+$/.test(essence)) return essence;

  const guessed = Bun.file(filename || "file").type.split(";")[0] ?? "";
  return guessed || "application/octet-stream";
}

export function getUploadType(mimetype: string): UploadType {
  const kind = getMediaKind(mimetype);
  if (kind === "image") return "IMAGE";
  if (kind === "text") return "TEXT";
  return "FILE";
}

/** Escapes `%`, `_` and `\` for use inside a LIKE pattern. */
export function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, "\\$&");
}
