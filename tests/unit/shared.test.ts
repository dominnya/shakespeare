import { describe, expect, test } from "bun:test";

import {
  placeholderEmail,
  validatePassword,
  validateUsername,
} from "../../src/shared/utils/accounts";
import { formatBytes, getMediaKind } from "../../src/shared/utils/media";

describe("accounts", () => {
  test("usernames", () => {
    expect(validateUsername("crazy_joe168")).toBeUndefined();
    expect(validateUsername("CrazyJoe")).toBeUndefined();
    expect(validateUsername("jo")).toContain("at least");
    expect(validateUsername("a".repeat(21))).toContain("at most");
    expect(validateUsername("joe!")).toContain("only include");
  });

  test("passwords", () => {
    expect(validatePassword("12345678")).toBeUndefined();
    expect(validatePassword("1234567")).toContain("at least 8");
  });

  test("placeholder emails use the reserved .invalid TLD", () => {
    expect(placeholderEmail("CrazyJoe")).toBe(
      "crazyjoe@users.shakespeare.invalid",
    );
  });
});

describe("media", () => {
  test.each([
    ["image/png", "image"],
    ["video/webm", "video"],
    ["audio/ogg", "audio"],
    ["text/html", "text"],
    ["application/json", "text"],
    ["application/ld+json", "text"],
    ["application/zip", "other"],
  ])("%s is %s", (mimetype, kind) => {
    expect(getMediaKind(mimetype)).toBe(
      kind as ReturnType<typeof getMediaKind>,
    );
  });

  test("formatBytes", () => {
    expect(formatBytes(512)).toBe("512 B");
    expect(formatBytes(1536)).toBe("1.5 KB");
    expect(formatBytes(100 * 1024 * 1024)).toBe("100.0 MB");
  });
});
