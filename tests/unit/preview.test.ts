import { describe, expect, test } from "bun:test";

import { DEFAULT_EMBED } from "../../src/shared/utils/embed";
import { formatDuration } from "../../src/shared/utils/media";
import { linkPreview, posterPath } from "../../src/shared/utils/preview";

import type { PreviewableUpload } from "../../src/shared/utils/preview";

const origin = "https://share.example";

function upload(overrides: Partial<PreviewableUpload> = {}): PreviewableUpload {
  return {
    filename: "Ab12",
    mimetype: "image/png",
    extension: "png",
    size: 60_000,
    createdAt: "2026-12-09T12:00:00.000Z",
    author: { name: "Kamil", username: "kamil" },
    embed: null,
    width: 800,
    height: 600,
    thumbnail: { width: 800, height: 600, type: "image/jpeg" },
    ...overrides,
  };
}

describe("link previews", () => {
  test("images show as they are, under links ending in their extension", () => {
    const preview = linkPreview(upload(), origin);
    expect(preview.image).toMatchObject({
      url: `${origin}/Ab12.png`,
      width: 800,
      height: 600,
      type: "image/png",
    });
    expect(preview.video).toBeNull();
    expect(preview.links).toEqual({
      url: `${origin}/Ab12`,
      raw: `${origin}/Ab12.png`,
      download: `${origin}/Ab12/raw?download`,
      profile: `${origin}/@kamil`,
    });
  });

  test("large images are swapped for the preview, sooner for WhatsApp", () => {
    const large = upload({ size: 1_000_000 });
    expect(linkPreview(large, origin).image?.url).toBe(`${origin}/Ab12.png`);
    expect(linkPreview(large, origin, { compact: true }).image?.url).toBe(
      `${origin}/Ab12/thumbnail.jpg`,
    );
    expect(linkPreview(upload({ size: 9_000_000 }), origin).image?.url).toBe(
      `${origin}/Ab12/thumbnail.jpg`,
    );
    // Without a preview the original is all there is
    expect(
      linkPreview(upload({ size: 9_000_000, thumbnail: null }), origin).image
        ?.url,
    ).toBe(`${origin}/Ab12.png`);
  });

  test("formats platforms don't show use the preview image", () => {
    const svg = upload({
      mimetype: "image/svg+xml",
      extension: "svg",
      thumbnail: { width: 600, height: 300, type: "image/png" },
    });
    expect(linkPreview(svg, origin).image?.url).toBe(
      `${origin}/Ab12/thumbnail.png`,
    );
    expect(linkPreview({ ...svg, thumbnail: null }, origin).image).toBeNull();
  });

  test("playable videos come with their poster frame", () => {
    const video = upload({ mimetype: "video/mp4", extension: "mp4" });
    const preview = linkPreview(video, origin);
    expect(preview.video).toEqual({
      url: `${origin}/Ab12.mp4`,
      type: "video/mp4",
      width: 800,
      height: 600,
    });
    expect(preview.image?.url).toBe(`${origin}/Ab12/thumbnail.jpg`);
    // Mastodon embeds the player
    expect(
      linkPreview(
        { ...video, embed: { ...DEFAULT_EMBED, enabled: false } },
        origin,
      ).oembed,
    ).toBe(true);
    expect(posterPath(video)).toBe("/Ab12/thumbnail.jpg");

    const mkv = upload({ mimetype: "video/x-matroska", extension: "mkv" });
    expect(linkPreview(mkv, origin).video).toBeNull();
    expect(posterPath(upload())).toBeNull();
  });

  test("audio and other files show their card", () => {
    const audio = linkPreview(
      upload({
        mimetype: "audio/mpeg",
        extension: "mp3",
        thumbnail: { width: 1200, height: 630, type: "image/png" },
      }),
      origin,
    );
    expect(audio.audio).toEqual({
      url: `${origin}/Ab12.mp3`,
      type: "audio/mpeg",
    });
    expect(audio.image?.url).toBe(`${origin}/Ab12/thumbnail.png`);
  });

  test("custom Discord layouts show the media itself", () => {
    const preview = linkPreview(
      upload({
        mimetype: "video/mp4",
        extension: "mp4",
        embed: {
          ...DEFAULT_EMBED,
          discord: {
            enabled: true,
            blocks: [
              { type: "media", spoiler: false },
              {
                type: "section",
                content: "{duration}",
                accessory: "thumbnail",
                button: { label: "", url: "" },
              },
            ],
          },
        },
        details: { duration: 84 },
      }),
      origin,
    );
    expect(preview.discord?.component.components).toEqual([
      { type: 12, items: [{ media: { url: `${origin}/Ab12.mp4` } }] },
      {
        type: 9,
        components: [{ type: 10, content: "1:24" }],
        accessory: {
          type: 11,
          media: { url: `${origin}/Ab12/thumbnail.jpg` },
        },
      },
    ]);
  });

  test("disabled embeds show only the media", () => {
    const preview = linkPreview(
      upload({ embed: { ...DEFAULT_EMBED, enabled: false } }),
      origin,
    );
    expect(preview.twitterCard).toBe("summary_large_image");
    expect(preview.discord).toBeNull();
    expect(preview.oembed).toBe(false);
  });

  test("durations", () => {
    expect(formatDuration(4.4)).toBe("0:04");
    expect(formatDuration(84)).toBe("1:24");
    expect(formatDuration(3723)).toBe("1:02:03");
  });
});
