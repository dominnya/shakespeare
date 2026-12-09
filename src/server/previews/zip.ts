import { inflateRawSync } from "node:zlib";

import type { RangeReadable } from "../utils/dimensions";

/*
 * Reads ZIP archives in ranges: the central directory at the end lists the
 * entries, and single entries are read on their own. Many formats are ZIP
 * archives underneath (Office & OpenDocument files, EPUB, CBZ, 3MF, ...)
 * and some carry a ready-made preview image inside.
 */

export interface ZipEntry {
  name: string;
  /** Uncompressed size */
  size: number;
  compressedSize: number;
  /** 0 stored, 8 deflated */
  method: number;
  /** Offset of the local header */
  offset: number;
  directory: boolean;
  encrypted: boolean;
}

const EOCD = 0x06054b50;
const ZIP64_LOCATOR = 0x07064b50;
const ZIP64_EOCD = 0x06064b50;
const CENTRAL_HEADER = 0x02014b50;
const LOCAL_HEADER = 0x04034b50;
const MAX_DIRECTORY_BYTES = 8 * 1024 * 1024;

async function read(
  file: RangeReadable,
  start: number,
  end: number,
): Promise<DataView> {
  const buffer = await file.slice(start, end).arrayBuffer();
  return new DataView(buffer);
}

/** Whether the bytes start like a ZIP archive. */
export function isZip(bytes: Uint8Array): boolean {
  return (
    bytes[0] === 0x50 && bytes[1] === 0x4b && bytes[2] === 3 && bytes[3] === 4
  );
}

/**
 * Entries of a ZIP archive (ZIP64 included), or `null` when it isn't one
 * or its directory is unreasonably large.
 */
export async function readZipEntries(
  file: RangeReadable,
): Promise<ZipEntry[] | null> {
  // The end record is at most 64 KB of comment away from the end
  const tailStart = Math.max(0, file.size - (22 + 0xffff));
  const tail = await read(file, tailStart, file.size);

  let eocd = -1;
  for (let offset = tail.byteLength - 22; offset >= 0; offset--) {
    if (tail.getUint32(offset, true) === EOCD) {
      eocd = offset;
      break;
    }
  }
  if (eocd < 0) return null;

  let count = tail.getUint16(eocd + 10, true);
  let directorySize = tail.getUint32(eocd + 12, true);
  let directoryOffset = tail.getUint32(eocd + 16, true);

  if (
    count === 0xffff ||
    directorySize === 0xffffffff ||
    directoryOffset === 0xffffffff
  ) {
    const locator = eocd - 20;
    if (locator < 0 || tail.getUint32(locator, true) !== ZIP64_LOCATOR)
      return null;
    const recordOffset = Number(tail.getBigUint64(locator + 8, true));
    const record = await read(file, recordOffset, recordOffset + 56);
    if (record.getUint32(0, true) !== ZIP64_EOCD) return null;
    count = Number(record.getBigUint64(32, true));
    directorySize = Number(record.getBigUint64(40, true));
    directoryOffset = Number(record.getBigUint64(48, true));
  }

  if (
    directorySize > MAX_DIRECTORY_BYTES ||
    directoryOffset + directorySize > file.size
  )
    return null;

  const directory = await read(
    file,
    directoryOffset,
    directoryOffset + directorySize,
  );
  const bytes = new Uint8Array(
    directory.buffer,
    directory.byteOffset,
    directory.byteLength,
  );
  const decoder = new TextDecoder();
  const entries: ZipEntry[] = [];

  let offset = 0;
  for (let index = 0; index < count; index++) {
    if (
      offset + 46 > directory.byteLength ||
      directory.getUint32(offset, true) !== CENTRAL_HEADER
    )
      break;

    const flags = directory.getUint16(offset + 8, true);
    const method = directory.getUint16(offset + 10, true);
    let compressedSize = directory.getUint32(offset + 20, true);
    let size = directory.getUint32(offset + 24, true);
    const nameLength = directory.getUint16(offset + 28, true);
    const extraLength = directory.getUint16(offset + 30, true);
    const commentLength = directory.getUint16(offset + 32, true);
    let localOffset = directory.getUint32(offset + 42, true);

    const nameStart = offset + 46;
    const name = decoder.decode(
      bytes.subarray(nameStart, nameStart + nameLength),
    );

    // ZIP64 sizes & offset live in an extra field, in this order
    let extra = nameStart + nameLength;
    const extraEnd = extra + extraLength;
    while (extra + 4 <= extraEnd) {
      const id = directory.getUint16(extra, true);
      const length = directory.getUint16(extra + 2, true);
      if (id === 0x0001) {
        let field = extra + 4;
        const next = () => {
          const value = Number(directory.getBigUint64(field, true));
          field += 8;
          return value;
        };
        if (size === 0xffffffff) size = next();
        if (compressedSize === 0xffffffff) compressedSize = next();
        if (localOffset === 0xffffffff) localOffset = next();
      }
      extra += 4 + length;
    }

    entries.push({
      name,
      size,
      compressedSize,
      method,
      offset: localOffset,
      directory: name.endsWith("/"),
      encrypted: (flags & 1) === 1,
    });
    offset = extraEnd + commentLength;
  }

  return entries;
}

/** Contents of one entry, or `null` if it's too large or can't be read. */
export async function readZipEntry(
  file: RangeReadable,
  entry: ZipEntry,
  maxBytes: number,
): Promise<Uint8Array | null> {
  if (
    entry.encrypted ||
    entry.size > maxBytes ||
    entry.compressedSize > maxBytes ||
    (entry.method !== 0 && entry.method !== 8)
  )
    return null;

  const header = await read(file, entry.offset, entry.offset + 30);
  if (header.getUint32(0, true) !== LOCAL_HEADER) return null;
  const start =
    entry.offset + 30 + header.getUint16(26, true) + header.getUint16(28, true);
  const data = new Uint8Array(
    await file.slice(start, start + entry.compressedSize).arrayBuffer(),
  );

  try {
    return entry.method === 0
      ? data
      : new Uint8Array(inflateRawSync(data, { maxOutputLength: maxBytes }));
  } catch {
    return null;
  }
}
