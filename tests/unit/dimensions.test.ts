import { describe, expect, test } from "bun:test";

import { getDimensions } from "../../src/server/utils/dimensions";

function bytes(...parts: (number[] | string | Uint8Array)[]): Uint8Array {
  const chunks = parts.map(part =>
    typeof part === "string"
      ? new TextEncoder().encode(part)
      : part instanceof Uint8Array
        ? part
        : new Uint8Array(part),
  );
  const result = new Uint8Array(chunks.reduce((sum, c) => sum + c.length, 0));
  let offset = 0;
  for (const chunk of chunks) {
    result.set(chunk, offset);
    offset += chunk.length;
  }
  return result;
}

const u16be = (n: number) => [n >> 8, n & 255];
const u16le = (n: number) => [n & 255, n >> 8];
const u32be = (n: number) => [
  (n >>> 24) & 255,
  (n >> 16) & 255,
  (n >> 8) & 255,
  n & 255,
];
const u32le = (n: number) => u32be(n).reverse();

const dimensions = (data: Uint8Array, mimetype: string) =>
  getDimensions(new Blob([data]), mimetype);

describe("images", () => {
  test("PNG", async () => {
    const png = bytes(
      [0x89],
      "PNG\r\n\x1a\n",
      u32be(13),
      "IHDR",
      u32be(640),
      u32be(480),
    );
    expect(await dimensions(png, "image/png")).toEqual({
      width: 640,
      height: 480,
    });
  });

  test("GIF", async () => {
    const gif = bytes("GIF89a", u16le(320), u16le(200));
    expect(await dimensions(gif, "image/gif")).toEqual({
      width: 320,
      height: 200,
    });
  });

  test("BMP stored top-down", async () => {
    const bmp = bytes("BM", new Uint8Array(16), u32le(800), u32le(-600 >>> 0));
    expect(await dimensions(bmp, "image/bmp")).toEqual({
      width: 800,
      height: 600,
    });
  });

  test("WebP (extended)", async () => {
    const webp = bytes(
      "RIFF",
      u32le(30),
      "WEBP",
      "VP8X",
      u32le(10),
      u32le(0),
      [1919 & 255, (1919 >> 8) & 255, 0],
      [1079 & 255, (1079 >> 8) & 255, 0],
    );
    expect(await dimensions(webp, "image/webp")).toEqual({
      width: 1920,
      height: 1080,
    });
  });

  test("WebP (lossless)", async () => {
    const packed = (99 & 0x3fff) | ((49 & 0x3fff) << 14);
    const webp = bytes(
      "RIFF",
      u32le(20),
      "WEBP",
      "VP8L",
      u32le(8),
      [0x2f],
      u32le(packed),
    );
    expect(await dimensions(webp, "image/webp")).toEqual({
      width: 100,
      height: 50,
    });
  });

  test("JPEG honours the EXIF orientation", async () => {
    const tiff = bytes(
      "II",
      u16le(42),
      u32le(8),
      u16le(1),
      u16le(0x0112),
      u16le(3),
      u32le(1),
      u16le(6),
      u16le(0),
      u32le(0),
    );
    const app1 = bytes(
      [0xff, 0xe1],
      u16be(2 + 6 + tiff.length),
      "Exif\0\0",
      tiff,
    );
    const sof = bytes(
      [0xff, 0xc0],
      u16be(17),
      [8],
      u16be(3000),
      u16be(4000),
      new Uint8Array(12),
    );
    const jpeg = bytes([0xff, 0xd8], app1, sof);
    // Stored landscape 4000×3000, displayed portrait
    expect(await dimensions(jpeg, "image/jpeg")).toEqual({
      width: 3000,
      height: 4000,
    });
  });

  test("unknown or broken data", async () => {
    expect(
      await dimensions(bytes("not an image at all"), "image/png"),
    ).toBeNull();
    expect(
      await dimensions(bytes([0xff, 0xd8, 0x00]), "image/jpeg"),
    ).toBeNull();
    expect(await dimensions(bytes("hello"), "text/plain")).toBeNull();
  });
});

describe("MP4", () => {
  function box(type: string, ...body: Uint8Array[]) {
    const content = bytes(...body);
    return bytes(u32be(8 + content.length), type, content);
  }

  function tkhd(width: number, height: number, matrix: number[]) {
    return box(
      "tkhd",
      bytes(
        [0, 0, 0, 7],
        new Uint8Array(20),
        new Uint8Array(16),
        ...matrix.map(n => bytes(u32be(n >>> 0))),
        u32be(width * 65536),
        u32be(height * 65536),
      ),
    );
  }

  const identity = [0x10000, 0, 0, 0, 0x10000, 0, 0, 0, 0x40000000];
  const rotate90 = [0, 0x10000, 0, -0x10000, 0, 0, 0, 0, 0x40000000];

  test("reads the video track, even when moov comes last", async () => {
    const audio = box("trak", tkhd(0, 0, identity));
    const video = box("trak", tkhd(1920, 1080, identity));
    const mp4 = bytes(
      box("ftyp", bytes("isom")),
      box("mdat", new Uint8Array(64)),
      box("moov", audio, video),
    );
    expect(await dimensions(mp4, "video/mp4")).toEqual({
      width: 1920,
      height: 1080,
    });
  });

  test("applies the rotation matrix of phone recordings", async () => {
    const mp4 = bytes(
      box("ftyp", bytes("isom")),
      box("moov", box("trak", tkhd(1920, 1080, rotate90))),
    );
    expect(await dimensions(mp4, "video/quicktime")).toEqual({
      width: 1080,
      height: 1920,
    });
  });
});
