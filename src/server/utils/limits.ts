const MiB = 1024 * 1024;

/** Largest accepted upload: MAX_UPLOAD_SIZE in bytes, 20 GiB by default. */
export function maxUploadSize(): number {
  const configured = Number(process.env.MAX_UPLOAD_SIZE);
  return Number.isFinite(configured) && configured > 0
    ? configured
    : 20 * 1024 * MiB;
}

/** Room for multipart boundaries & headers around an uploaded file. */
export const MULTIPART_OVERHEAD = MiB;

/**
 * Bodies of everything but uploads (forms, JSON) are small. Bigger ones are
 * refused before they're read, so they can't fill the memory.
 */
export const MAX_REQUEST_BODY = 10 * MiB;

/** S3 multipart limits: parts but the last need 5 MiB, at most 10,000 parts. */
const MIN_PART_SIZE = 16 * MiB;
const MAX_PARTS = 10_000;

/**
 * Size of the pieces a file of `size` bytes is stored in: 16 MiB, or more
 * for files that would otherwise need over 10,000 of them.
 */
export function partSizeFor(size: number): number {
  return Math.max(MIN_PART_SIZE, Math.ceil(size / MAX_PARTS / MiB) * MiB);
}

export function partCount(size: number, partSize: number): number {
  return Math.max(1, Math.ceil(size / partSize));
}

/** Length of part `number` (1-based), or `null` when it's out of range. */
export function partLength(
  size: number,
  partSize: number,
  number: number,
): number | null {
  const count = partCount(size, partSize);
  if (!Number.isInteger(number) || number < 1 || number > count) return null;
  return number < count ? partSize : size - partSize * (count - 1);
}
