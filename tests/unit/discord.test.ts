import { describe, expect, test } from "bun:test";

import {
  buildDiscordPayload,
  DEFAULT_DISCORD_LAYOUT,
  decodeDiscordLayout,
  DISCORD_LIMITS,
  encodeDiscordLayout,
  payloadBytes,
  sanitizeDiscordLayout,
} from "../../src/shared/utils/discord";
import {
  DEFAULT_EMBED,
  embedFromParams,
  embedToParams,
} from "../../src/shared/utils/embed";
import { discordMarkdown } from "../../src/utils/discordMarkdown";

import type {
  DiscordContext,
  DiscordLayout,
} from "../../src/shared/utils/discord";

const context: DiscordContext = {
  variables: { author: "*Kamil*", title: "PNG image", type: "PNG image" },
  links: {
    url: "https://share.example/Ab12",
    raw: "https://share.example/Ab12.png",
    download: "https://share.example/Ab12/raw?download",
    profile: "https://share.example/@kamil",
  },
  color: "#5865F2",
  media: "https://share.example/Ab12.png",
  thumbnail: "https://share.example/Ab12/thumbnail.jpg",
};

const layout = (blocks: DiscordLayout["blocks"]): DiscordLayout => ({
  enabled: true,
  blocks,
});

describe("Discord layouts", () => {
  test("untrusted layouts are validated and clamped", () => {
    const sanitized = sanitizeDiscordLayout({
      enabled: true,
      blocks: [
        { type: "text", content: "x".repeat(5000) },
        { type: "script", content: "nope" },
        { type: "buttons", buttons: Array(9).fill({ label: "a", url: "b" }) },
        ...Array(20).fill({ type: "separator" }),
      ],
    });
    expect(sanitized?.blocks.length).toBe(DISCORD_LIMITS.blocks);
    expect(sanitized?.blocks[0]).toEqual({
      type: "text",
      content: "x".repeat(DISCORD_LIMITS.content),
    });
    expect(sanitized?.blocks[1]?.type).toBe("buttons");
    expect(
      (sanitized?.blocks[1] as { buttons: unknown[] }).buttons.length,
    ).toBe(5);
    expect(sanitizeDiscordLayout("nope")).toBeNull();
  });

  test("layouts round-trip through a query parameter", () => {
    const original = layout([
      { type: "text", content: "### Zażółć {title} 🎉" },
      { type: "media", spoiler: true },
    ]);
    const encoded = encodeDiscordLayout(original);
    // No characters ShareX reads as its own syntax
    expect(encoded).toMatch(/^[A-Za-z0-9_-]+$/);
    expect(decodeDiscordLayout(encoded)).toEqual(original);
    expect(decodeDiscordLayout("%%%")).toBeNull();
  });

  test("embed parameters carry the layout only when it's used", () => {
    expect(embedToParams(DEFAULT_EMBED).embed_discord).toBeUndefined();
    const settings = {
      ...DEFAULT_EMBED,
      discord: { ...DEFAULT_DISCORD_LAYOUT, enabled: true },
    };
    expect(embedFromParams(embedToParams(settings))).toEqual(settings);
  });

  test("placeholders are filled, values can't add formatting", () => {
    const payload = buildDiscordPayload(
      layout([{ type: "text", content: "**{author}** sent [it]({url})" }]),
      context,
    );
    expect(payload?.component.accent_color).toBe(0x5865f2);
    expect(payload?.component.components[0]).toEqual({
      type: 10,
      content: "**\\*Kamil\\*** sent [it](https://share.example/Ab12)",
    });
  });

  test("buttons need a label and an http(s) link", () => {
    const payload = buildDiscordPayload(
      layout([
        {
          type: "buttons",
          buttons: [
            { label: "Download", url: "{download}" },
            { label: "", url: "{url}" },
            { label: "Bad", url: "javascript:alert(1)" },
          ],
        },
      ]),
      context,
    );
    expect(payload?.component.components).toEqual([
      {
        type: 1,
        components: [
          { type: 2, style: 5, label: "Download", url: context.links.download },
        ],
      },
    ]);
  });

  test("sections fall back to text without an accessory", () => {
    const payload = buildDiscordPayload(
      layout([
        {
          type: "section",
          content: "Hi",
          accessory: "thumbnail",
          button: { label: "", url: "" },
        },
      ]),
      { ...context, thumbnail: null },
    );
    expect(payload?.component.components).toEqual([
      { type: 10, content: "Hi" },
    ]);
  });

  test("empty layouts fall back to the regular card", () => {
    expect(buildDiscordPayload({ ...layout([]), enabled: true }, context)).toBe(
      null,
    );
    expect(
      buildDiscordPayload(
        layout([{ type: "separator", divider: true, spacing: "large" }]),
        context,
      ),
    ).toBeNull();
    expect(
      buildDiscordPayload(
        { enabled: false, blocks: DEFAULT_DISCORD_LAYOUT.blocks },
        context,
      ),
    ).toBeNull();
  });

  test("payloads are cut down to Discord's size limit", () => {
    const payload = buildDiscordPayload(
      layout(
        Array.from({ length: 5 }, () => ({
          type: "text" as const,
          content: "ü".repeat(DISCORD_LIMITS.content),
        })),
      ),
      context,
    );
    expect(payload).not.toBeNull();
    expect(payloadBytes(payload!)).toBeLessThanOrEqual(DISCORD_LIMITS.payload);
  });
});

describe("Discord markdown previews", () => {
  test("formatting", () => {
    expect(discordMarkdown("# Title\n-# small\n**bold** *it* ~~no~~")).toBe(
      "<h1>Title</h1><small>small</small><p><strong>bold</strong> <em>it</em> <s>no</s></p>",
    );
    expect(discordMarkdown("[site](https://a.example/?x=1&y=2)")).toBe(
      '<p><a href="https://a.example/?x=1&amp;y=2" target="_blank" rel="noopener noreferrer">site</a></p>',
    );
    expect(discordMarkdown("\\*not italic\\*")).toBe("<p>*not italic*</p>");
  });

  test("markup is never rendered", () => {
    const html = discordMarkdown(
      "<img src=x onerror=alert(1)> [x](javascript:alert(1)) `<b>`\n```\n<script>\n```",
    );
    expect(html).not.toContain("<img");
    expect(html).not.toContain("<script");
    expect(html).not.toContain('href="javascript');
    expect(html).toContain("&lt;img src=x onerror=alert(1)&gt;");
    expect(html).toContain("<code>&lt;b&gt;</code>");
  });
});
