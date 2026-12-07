import { describe, expect, test } from "bun:test";

import {
  DEFAULT_EMBED,
  embedFromParams,
  embedToParams,
  renderEmbedTemplate,
  resolveEmbed,
  sanitizeEmbed,
} from "../../src/shared/utils/embed";
import { describeFile } from "../../src/shared/utils/media";

const upload = {
  filename: "Ab12",
  mimetype: "image/png",
  extension: "png",
  size: 61_644,
  createdAt: "2026-11-30T19:22:00.000Z",
  author: { name: "Kamil", username: "kamil" },
  embed: null,
};

describe("embed parameters", () => {
  test("round-trip through query parameters", () => {
    const settings = {
      ...DEFAULT_EMBED,
      title: "Shot by {author}",
      color: "#5865F2",
      largeImage: false,
    };
    expect(embedFromParams(embedToParams(settings))).toEqual(settings);
  });

  test("absent parameters mean default rendering", () => {
    expect(embedFromParams({ type: "classic", length: "4" })).toBeNull();
  });

  test("untrusted input is clamped and validated", () => {
    const settings = embedFromParams({
      embed: "0",
      embed_title: "x".repeat(500),
      embed_color: "red; background:url(x)",
    });
    expect(settings?.enabled).toBe(false);
    expect(settings?.title.length).toBe(128);
    expect(settings?.color).toBe(DEFAULT_EMBED.color);
    expect(sanitizeEmbed("nope")).toBeNull();
  });
});

describe("rendering", () => {
  test("fills placeholders and keeps unknown ones", () => {
    const text = renderEmbedTemplate("{author} · {nope}", {
      author: "Kamil",
      username: "kamil",
      type: "PNG image",
      size: "1 KB",
      date: "Nov 30, 2026",
      slug: "Ab12",
    });
    expect(text).toBe("Kamil · {nope}");
  });

  test("default embed for uploads without settings", () => {
    const embed = resolveEmbed(upload);
    expect(embed.title).toBe("PNG image · 60.2 KB");
    expect(embed.author).toBe("Kamil");
    expect(embed.siteName).toBe("Shakespeare");
  });

  test("drops separators left over by empty values", () => {
    const embed = resolveEmbed({
      ...upload,
      size: null,
      embed: { ...DEFAULT_EMBED, title: "{type} · {size}" },
    });
    expect(embed.title).toBe("PNG image");
  });

  test("never exposes the original file name", () => {
    const embed = resolveEmbed({
      ...upload,
      embed: { ...DEFAULT_EMBED, title: "{slug} on {date}" },
    });
    expect(embed.title).toBe("Ab12 on Nov 30, 2026");
  });
});

describe("describeFile", () => {
  test.each([
    [
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "xlsx",
      "Excel spreadsheet",
    ],
    ["application/pdf", "pdf", "PDF document"],
    ["application/zip", "zip", "ZIP archive"],
    ["image/png", "png", "PNG image"],
    ["video/mp4", "", "MP4 video"],
    ["application/octet-stream", "bin", "BIN file"],
    ["application/octet-stream", "", "File"],
  ])("%s (.%s) → %s", (mimetype, extension, label) => {
    expect(describeFile(mimetype, extension).label).toBe(label);
  });
});
