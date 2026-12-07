export interface Dimensions {
  width: number;
  height: number;
}

const HEADER_BYTES = 512 * 1024;

/** Formats {@link getDimensions} understands. */
export const MEASURABLE_TYPES = [
  "image/png",
  "image/jpeg",
  "image/gif",
  "image/webp",
  "image/bmp",
  "video/mp4",
  "video/quicktime",
];

/** Anything that can be read in ranges: uploaded files & stored objects. */
export interface RangeReadable {
  size: number;
  slice(start?: number, end?: number): { arrayBuffer(): Promise<ArrayBuffer> };
}
const MAX_MOOV_BYTES = 32 * 1024 * 1024;

/**
 * Reads display dimensions from image & video headers without decoding:
 * PNG, GIF, JPEG (EXIF rotation applied), WebP, BMP and MP4/MOV (track
 * rotation applied). Other formats resolve to `null`.
 */
export async function getDimensions(
  file: RangeReadable,
  mimetype: string,
): Promise<Dimensions | null> {
  try {
    if (mimetype === "video/mp4" || mimetype === "video/quicktime")
      return await mp4Dimensions(file);
    if (!mimetype.startsWith("image/")) return null;

    const bytes = new Uint8Array(
      await file.slice(0, HEADER_BYTES).arrayBuffer(),
    );
    return imageDimensions(bytes);
  } catch {
    // Malformed headers just mean unknown dimensions
    return null;
  }
}

export function imageDimensions(bytes: Uint8Array): Dimensions | null {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const ascii = (start: number, end: number) =>
    String.fromCharCode(...bytes.subarray(start, end));

  // PNG: IHDR is always the first chunk
  if (bytes[0] === 0x89 && ascii(1, 4) === "PNG")
    return valid(view.getUint32(16), view.getUint32(20));

  if (ascii(0, 4) === "GIF8")
    return valid(view.getUint16(6, true), view.getUint16(8, true));

  if (ascii(0, 2) === "BM")
    return valid(view.getInt32(18, true), Math.abs(view.getInt32(22, true)));

  if (ascii(0, 4) === "RIFF" && ascii(8, 12) === "WEBP") {
    const chunk = ascii(12, 16);
    if (chunk === "VP8 ")
      return valid(
        view.getUint16(26, true) & 0x3fff,
        view.getUint16(28, true) & 0x3fff,
      );
    if (chunk === "VP8L") {
      const bits = view.getUint32(21, true);
      return valid((bits & 0x3fff) + 1, ((bits >> 14) & 0x3fff) + 1);
    }
    if (chunk === "VP8X") {
      const uint24 = (offset: number) =>
        (bytes[offset] as number) |
        ((bytes[offset + 1] as number) << 8) |
        ((bytes[offset + 2] as number) << 16);
      return valid(uint24(24) + 1, uint24(27) + 1);
    }
    return null;
  }

  if (bytes[0] === 0xff && bytes[1] === 0xd8)
    return jpegDimensions(bytes, view);

  return null;
}

function jpegDimensions(bytes: Uint8Array, view: DataView): Dimensions | null {
  let offset = 2;
  let rotated = false;

  while (offset + 9 < bytes.length) {
    if (bytes[offset] !== 0xff) return null;
    const marker = bytes[offset + 1] as number;
    // Fill bytes before a marker
    if (marker === 0xff) {
      offset++;
      continue;
    }

    const length = view.getUint16(offset + 2);

    // APP1 Exif: orientations 5–8 rotate the image by 90°
    if (
      marker === 0xe1 &&
      String.fromCharCode(...bytes.subarray(offset + 4, offset + 8)) === "Exif"
    ) {
      const orientation = exifOrientation(view, offset + 10);
      rotated = orientation !== null && orientation >= 5 && orientation <= 8;
    }

    // Start-of-frame markers (excluding DHT, JPG and DAC)
    if (
      marker >= 0xc0 &&
      marker <= 0xcf &&
      marker !== 0xc4 &&
      marker !== 0xc8 &&
      marker !== 0xcc
    ) {
      const height = view.getUint16(offset + 5);
      const width = view.getUint16(offset + 7);
      return rotated ? valid(height, width) : valid(width, height);
    }

    offset += 2 + length;
  }

  return null;
}

/** Orientation tag (0x0112) from the first IFD of a TIFF header. */
function exifOrientation(view: DataView, tiff: number): number | null {
  const little = view.getUint16(tiff) === 0x4949;
  const ifd = tiff + view.getUint32(tiff + 4, little);
  const entries = view.getUint16(ifd, little);

  for (let i = 0; i < entries; i++) {
    const entry = ifd + 2 + i * 12;
    if (view.getUint16(entry, little) === 0x0112)
      return view.getUint16(entry + 8, little);
  }
  return null;
}

interface Box {
  type: string;
  start: number;
  /** Offset of the payload */
  body: number;
  end: number;
}

/** Iterates ISO-BMFF boxes within `[start, end)` of `view`. */
function* boxes(view: DataView, start: number, end: number): Generator<Box> {
  let offset = start;
  while (offset + 8 <= end) {
    let size = view.getUint32(offset);
    const type = String.fromCharCode(
      view.getUint8(offset + 4),
      view.getUint8(offset + 5),
      view.getUint8(offset + 6),
      view.getUint8(offset + 7),
    );
    let body = offset + 8;
    if (size === 1) {
      size = Number(view.getBigUint64(offset + 8));
      body += 8;
    } else if (size === 0) size = end - offset;
    if (size < 8) return;

    yield { type, start: offset, body, end: Math.min(offset + size, end) };
    offset += size;
  }
}

async function mp4Dimensions(file: RangeReadable): Promise<Dimensions | null> {
  // Locate `moov` among top-level boxes; it may sit at the end of the file
  let offset = 0;
  while (offset + 16 <= file.size) {
    const header = new DataView(
      await file.slice(offset, offset + 16).arrayBuffer(),
    );
    const box = boxes(header, 0, 16).next().value;
    if (!box) return null;

    const size =
      header.getUint32(0) === 1
        ? Number(header.getBigUint64(8))
        : header.getUint32(0) || file.size - offset;

    if (box.type === "moov") {
      if (size > MAX_MOOV_BYTES) return null;
      const moov = new DataView(
        await file.slice(offset, offset + size).arrayBuffer(),
      );
      return trackDimensions(moov, box.body - box.start, moov.byteLength);
    }

    offset += size;
  }
  return null;
}

/** Dimensions of the first visual track, honouring its rotation matrix. */
export function trackDimensions(
  view: DataView,
  start: number,
  end: number,
): Dimensions | null {
  for (const trak of boxes(view, start, end)) {
    if (trak.type !== "trak") continue;

    for (const tkhd of boxes(view, trak.body, trak.end)) {
      if (tkhd.type !== "tkhd") continue;

      const version = view.getUint8(tkhd.body);
      // version/flags, times & ids, reserved, layer/group/volume/reserved
      const matrix = tkhd.body + 4 + (version === 1 ? 32 : 20) + 8 + 8;
      const width = view.getUint32(matrix + 36) / 65536;
      const height = view.getUint32(matrix + 40) / 65536;
      if (!width || !height) continue;

      // a = 0 and d = 0: rotated by 90° or 270°
      const rotated =
        view.getInt32(matrix) === 0 && view.getInt32(matrix + 16) === 0;
      return rotated ? valid(height, width) : valid(width, height);
    }
  }
  return null;
}

function valid(width: number, height: number): Dimensions | null {
  const w = Math.round(width);
  const h = Math.round(height);
  return w > 0 && h > 0 && w <= 65535 && h <= 65535
    ? { width: w, height: h }
    : null;
}
