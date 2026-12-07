import { describe, expect, test } from "bun:test";

import {
  escapeLike,
  getExtension,
  getUploadType,
  randomSlug,
  sanitizeMimetype,
} from "../../src/server/utils/files";

describe("randomSlug", () => {
  test("respects type and length", () => {
    expect(randomSlug("classic", 12)).toMatch(/^[0-9a-zA-Z]{12}$/);
    expect(randomSlug("numbers", 6)).toMatch(/^\d{6}$/);
  });

  test("pronounceable slugs alternate consonants and vowels", () => {
    for (let i = 0; i < 50; i++) {
      const slug = randomSlug("pronounceable", 7);
      expect(slug).toMatch(/^[a-z]{7}$/);
      const pattern = slug.replace(/[aeiou]/g, "V").replace(/[^V]/g, "C");
      expect(pattern).toMatch(/^(VC)*V?$|^(CV)*C?$/);
    }
  });

  test("is not trivially repetitive", () => {
    const slugs = new Set(
      Array.from({ length: 1000 }, () => randomSlug("classic", 8)),
    );
    expect(slugs.size).toBe(1000);
  });

  test("uses the whole alphabet roughly uniformly", () => {
    const counts = new Map<string, number>();
    for (const char of randomSlug("numbers", 50_000))
      counts.set(char, (counts.get(char) ?? 0) + 1);
    expect(counts.size).toBe(10);
    for (const count of counts.values()) {
      expect(count).toBeGreaterThan(4_500);
      expect(count).toBeLessThan(5_500);
    }
  });
});

describe("getExtension", () => {
  test.each([
    ["photo.PNG", "png"],
    ["archive.tar.gz", "gz"],
    ["C:\\Users\\me\\notes.txt", "txt"],
    ["../../etc/passwd", ""],
    [".bashrc", ""],
    ["no-extension", ""],
    ["weird.ex<t>", ""],
    ["toolong.abcdefghijklmnopq", ""],
  ])("%s → %p", (name, extension) => {
    expect(getExtension(name)).toBe(extension);
  });
});

describe("sanitizeMimetype", () => {
  test("keeps valid types without parameters", () => {
    expect(sanitizeMimetype("Image/PNG", "a.png")).toBe("image/png");
    expect(sanitizeMimetype("text/plain; charset=utf-8", "a.txt")).toBe(
      "text/plain",
    );
  });

  test("guesses from the file name when the type is unusable", () => {
    expect(sanitizeMimetype("", "clip.mp4")).toBe("video/mp4");
    expect(sanitizeMimetype("../../etc", "image.png")).toBe("image/png");
    expect(sanitizeMimetype("", "unknown")).toBe("application/octet-stream");
  });
});

test("getUploadType", () => {
  expect(getUploadType("image/webp")).toBe("IMAGE");
  expect(getUploadType("text/markdown")).toBe("TEXT");
  expect(getUploadType("application/json")).toBe("TEXT");
  expect(getUploadType("video/mp4")).toBe("FILE");
});

test("escapeLike escapes wildcards", () => {
  expect(escapeLike(String.raw`100%_done\x`)).toBe(String.raw`100\%\_done\\x`);
});
