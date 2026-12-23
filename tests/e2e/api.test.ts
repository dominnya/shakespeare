/**
 * End-to-end API tests against a running instance (`BASE_URL`).
 *
 * On a fresh instance the first account is created by the suite; otherwise
 * provide an administrator via E2E_ADMIN_USERNAME / E2E_ADMIN_PASSWORD.
 *
 *   docker compose up -d --build && BASE_URL=http://localhost:3000 bun run test:e2e
 */
import { beforeAll, describe, expect, test } from "bun:test";
import { randomBytes } from "node:crypto";
import { join } from "node:path";

import { encodePng } from "../../src/server/previews/png";
import { imageDimensions } from "../../src/server/utils/dimensions";
import { DEFAULT_EMBED, embedToParams } from "../../src/shared/utils/embed";
import { baseURL, Client, slugOf, upload } from "./client";

import type { UploadDetails, UploadItem } from "../../src/shared/types/api";

const adminUsername = process.env.E2E_ADMIN_USERNAME ?? "admin";
const adminPassword = process.env.E2E_ADMIN_PASSWORD ?? "correct-horse-battery";
const memberUsername = `member_${Date.now().toString(36)}`;
const memberPassword = "member-password-123";

const admin = new Client();
const member = new Client();
let memberId = "";
let apiKey = "";

beforeAll(async () => {
  const setup = await fetch(`${baseURL}/api/setup`).then(r => r.json());

  if (setup.needsSetup) {
    const response = await admin.json("/api/auth/sign-up/email", "POST", {
      email: `${adminUsername}@users.shakespeare.invalid`,
      name: "Administrator",
      username: adminUsername,
      password: adminPassword,
    });
    expect(response.status).toBe(200);
  } else {
    expect((await admin.signIn(adminUsername, adminPassword)).status).toBe(200);
  }
});

describe("setup & authentication", () => {
  test("first account is an administrator", async () => {
    const session = await admin
      .json("/api/auth/get-session", "GET")
      .then(r => r.json());
    expect(session.user.username).toBe(adminUsername);
    expect(session.user.role).toBe("admin");
  });

  test("public registration closes after setup", async () => {
    const response = await new Client().json(
      "/api/auth/sign-up/email",
      "POST",
      {
        email: "intruder@users.shakespeare.invalid",
        name: "Intruder",
        username: "intruder",
        password: "intruder-password",
      },
    );
    expect(response.status).toBe(403);
    expect(await fetch(`${baseURL}/api/setup`).then(r => r.json())).toEqual({
      needsSetup: false,
    });
  });

  test("wrong password is rejected", async () => {
    const response = await new Client().signIn(
      adminUsername,
      "not-the-password",
    );
    expect(response.status).toBe(401);
  });

  test("protected endpoints require a session", async () => {
    for (const path of [
      "/api/search",
      "/api/stats",
      "/api/user?username=admin",
    ]) {
      expect((await fetch(`${baseURL}${path}`)).status).toBe(401);
    }
  });

  test("admin creates a member who can sign in", async () => {
    const response = await admin.json("/api/auth/admin/create-user", "POST", {
      email: `${memberUsername}@users.shakespeare.invalid`,
      password: memberPassword,
      name: "Member",
      role: "user",
      data: { username: memberUsername },
    });
    expect(response.status).toBe(200);
    memberId = (await response.json()).user.id;

    const signIn = await member.signIn(memberUsername, memberPassword);
    expect(signIn.status).toBe(200);
    expect((await signIn.json()).user.role).toBe("user");
  });

  test("members can't use admin endpoints", async () => {
    expect((await member.request("/api/stats")).status).toBe(403);
    const response = await member.json("/api/auth/admin/list-users", "GET");
    expect(response.status).toBe(403);
  });
});

describe("uploads", () => {
  let textSlug = "";

  test("ShareX upload with an API key returns a plain-text link", async () => {
    const created = await admin.json("/api/auth/api-key/create", "POST", {
      name: "e2e",
    });
    expect(created.status).toBe(200);
    apiKey = (await created.json()).key;

    const response = await upload(
      null,
      new File(["hello <b>world</b>"], "notes.html", { type: "text/html" }),
      { apiKey, query: "?type=pronounceable&length=8" },
    );
    expect(response.status).toBe(201);
    expect(response.headers.get("content-type")).toContain("text/plain");

    const url = await response.text();
    expect(url.startsWith("http")).toBe(true);
    textSlug = slugOf(url);
    expect(textSlug).toMatch(/^[a-z]{8}$/);
  });

  test("invalid API keys and anonymous uploads are rejected", async () => {
    const file = new File(["x"], "x.txt");
    expect((await upload(null, file, { apiKey: "shk_invalid" })).status).toBe(
      401,
    );
    expect((await upload(null, file)).status).toBe(401);
  });

  test("empty uploads are rejected", async () => {
    const response = await upload(admin, new File([], "empty.txt"));
    expect(response.status).toBe(400);
  });

  test("metadata is public and counts views", async () => {
    const first = await fetch(`${baseURL}/api/files?filename=${textSlug}`).then(
      r => r.json(),
    );
    const second = await fetch(
      `${baseURL}/api/files?filename=${textSlug}`,
    ).then(r => r.json());
    // The original name is private to the author
    expect(first.originalName).toBeNull();
    expect(first.author.username).toBe(adminUsername);
    expect(second.views).toBe(first.views + 1);

    const owner = await admin
      .request(`/api/files?filename=${textSlug}`)
      .then(r => r.json());
    expect(owner.originalName).toBe("notes.html");
  });

  test("markup is served as sandboxed plain text", async () => {
    const response = await fetch(`${baseURL}/${textSlug}/raw`);
    expect(response.headers.get("content-type")).toBe(
      "text/plain; charset=utf-8",
    );
    expect(response.headers.get("content-security-policy")).toContain(
      "sandbox",
    );
    expect(response.headers.get("x-content-type-options")).toBe("nosniff");
    expect(await response.text()).toBe("hello <b>world</b>");
  });

  test("range requests return partial content", async () => {
    const response = await fetch(`${baseURL}/${textSlug}/raw`, {
      headers: { range: "bytes=6-8" },
    });
    expect(response.status).toBe(206);
    expect(response.headers.get("content-range")).toBe("bytes 6-8/18");
    expect(await response.text()).toBe("<b>");

    const invalid = await fetch(`${baseURL}/${textSlug}/raw`, {
      headers: { range: "bytes=100-200" },
    });
    expect(invalid.status).toBe(416);
  });

  test("binary files download instead of rendering", async () => {
    const response = await upload(
      admin,
      new File([new Uint8Array([0, 1, 2, 3])], "data.bin", {
        type: "application/octet-stream",
      }),
    );
    const slug = slugOf(await response.text());
    const raw = await fetch(`${baseURL}/${slug}/raw`);
    expect(raw.headers.get("content-disposition")).toStartWith("attachment");
    expect(new Uint8Array(await raw.arrayBuffer())).toEqual(
      new Uint8Array([0, 1, 2, 3]),
    );
  });

  test("members only see their own uploads", async () => {
    const response = await upload(
      member,
      new File(["mine"], "mine.txt", { type: "text/plain" }),
    );
    expect(response.status).toBe(201);
    const memberSlug = slugOf(await response.text());

    const own = await member.request("/api/search").then(r => r.json());
    expect(own.map((item: { filename: string }) => item.filename)).toEqual([
      memberSlug,
    ]);

    const everything = await admin
      .request("/api/search?quantity=50")
      .then(r => r.json());
    const slugs = everything.map((item: { filename: string }) => item.filename);
    expect(slugs).toContain(memberSlug);
    expect(slugs).toContain(textSlug);
  });

  test("search filters by name and kind", async () => {
    const byName = await admin
      .request("/api/search?filename=notes")
      .then(r => r.json());
    expect(
      byName.some((item: { filename: string }) => item.filename === textSlug),
    ).toBe(true);

    const images = await admin
      .request("/api/search?kind=image")
      .then(r => r.json());
    expect(
      images.every((item: { mimetype: string }) =>
        item.mimetype.startsWith("image/"),
      ),
    ).toBe(true);

    // LIKE wildcards are matched literally
    const wildcard = await admin
      .request("/api/search?filename=%25")
      .then(r => r.json());
    expect(wildcard).toEqual([]);
  });

  test("search filters by upload time", async () => {
    const search = (range: string): Promise<UploadItem[]> =>
      admin.request(`/api/search?quantity=50&${range}`).then(r => r.json());
    const [newest] = await search("");
    expect(newest).toBeDefined();
    const at = new Date(newest!.createdAt).getTime();
    const iso = (time: number) =>
      encodeURIComponent(new Date(time).toISOString());

    // `from` is inclusive, `to` exclusive
    const inclusive = await search(`from=${iso(at)}&to=${iso(at + 1)}`);
    expect(inclusive.map(item => item.id)).toContain(newest!.id);
    expect(
      inclusive.every(item => new Date(item.createdAt).getTime() === at),
    ).toBe(true);
    const before = await search(`to=${iso(at)}`);
    expect(before.map(item => item.id)).not.toContain(newest!.id);
    expect(before.every(item => new Date(item.createdAt).getTime() < at)).toBe(
      true,
    );

    expect(await search(`from=${iso(Date.now() + 864e5)}`)).toEqual([]);
    // Unreadable dates are ignored like other unknown filters
    const ignored = await search("from=nope&to=nope");
    expect(ignored.map(item => item.id)).toContain(newest!.id);
  });

  test("repeated filters match any of their values", async () => {
    const search = (query: string): Promise<UploadItem[]> =>
      admin.request(`/api/search?quantity=50&${query}`).then(r => r.json());

    const files = await search("kind=text&kind=other");
    expect(files.some(item => item.type === "TEXT")).toBe(true);
    expect(files.some(item => item.type === "FILE")).toBe(true);
    expect(
      files.every(
        item =>
          item.type === "TEXT" ||
          (item.type === "FILE" && !/^(video|audio)\//.test(item.mimetype)),
      ),
    ).toBe(true);

    const people = await search(
      `username=${adminUsername}&username=${memberUsername}`,
    );
    expect(new Set(people.map(item => item.author.username))).toEqual(
      new Set([adminUsername, memberUsername]),
    );
  });

  test("statistics are private to their owner", async () => {
    const range = `from=${new Date(Date.now() - 864e5).toISOString()}&to=${new Date(Date.now() + 864e5).toISOString()}`;
    const own = await admin.request(`/api/views?${range}&tz=Europe/Berlin`);
    expect(own.status).toBe(200);
    expect((await own.json()).total).toBeGreaterThan(0);

    const foreign = await member.request(
      `/api/views?${range}&username=${adminUsername}`,
    );
    expect(foreign.status).toBe(403);

    const invalid = await admin.request("/api/views?from=nope&to=nope");
    expect(invalid.status).toBe(400);
  });

  test("members can't delete other people's uploads", async () => {
    const response = await member.json("/api/files", "DELETE", {
      filename: textSlug,
    });
    expect(response.status).toBe(403);
  });

  test("authors delete their uploads and the content disappears", async () => {
    const response = await admin.json("/api/files", "DELETE", {
      filename: textSlug,
    });
    expect(response.status).toBe(200);
    expect((await fetch(`${baseURL}/${textSlug}/raw`)).status).toBe(404);
    expect(
      (await fetch(`${baseURL}/api/files?filename=${textSlug}`)).status,
    ).toBe(404);
  });
});

describe("resumable & streamed uploads", () => {
  const MiB = 1024 * 1024;
  const bytes = (size: number) => new Uint8Array(randomBytes(size));
  const sha256 = (data: ArrayBuffer | Uint8Array) =>
    new Bun.CryptoHasher("sha256").update(data).digest("hex");
  const raw = (url: string) =>
    fetch(`${url}/raw`).then(response => response.arrayBuffer());

  const start = (client: Client, file: { name: string; size: number }) =>
    client.json("/api/uploads?length=6", "POST", { type: "", ...file });
  const sendPart = (
    client: Client,
    id: string,
    number: number,
    data: Uint8Array,
  ) =>
    client.request(`/api/uploads/${id}/parts/${number}`, {
      method: "PUT",
      body: data,
    });
  const complete = (client: Client, id: string) =>
    client.request(`/api/uploads/${id}/complete`, { method: "POST" });
  const cancel = (client: Client, id: string) =>
    client.request(`/api/uploads/${id}`, { method: "DELETE" });

  test("browser uploads arrive in parts, in any order, retried at will", async () => {
    const data = bytes(20 * MiB + 123);
    const started = await start(admin, { name: "clip.bin", size: data.length });
    expect(started.status).toBe(201);
    const { id, partSize, parts } = await started.json();
    expect([partSize, parts]).toEqual([16 * MiB, 2]);

    const part = (number: number) =>
      data.subarray((number - 1) * partSize, number * partSize);
    expect((await sendPart(admin, id, 2, part(2))).status).toBe(204);
    expect((await sendPart(admin, id, 1, part(1))).status).toBe(204);
    // A retried part replaces the earlier one
    expect((await sendPart(admin, id, 1, part(1))).status).toBe(204);

    const completed = await complete(admin, id);
    expect(completed.status).toBe(201);
    const url = await completed.text();
    expect(slugOf(url)).toHaveLength(6);
    expect(sha256(await raw(url))).toBe(sha256(data));
  });

  test("uploads complete only with every part, and can be cancelled", async () => {
    const data = bytes(17 * MiB);
    const { id, partSize } = await start(admin, {
      name: "partial.bin",
      size: data.length,
    }).then(r => r.json());
    await sendPart(admin, id, 1, data.subarray(0, partSize));

    const early = await complete(admin, id);
    expect(early.status).toBe(400);
    expect((await early.json()).message).toContain("Parts 2");

    expect((await cancel(admin, id)).status).toBe(204);
    expect((await complete(admin, id)).status).toBe(404);
  });

  test("parts outside the file or of the wrong length are refused", async () => {
    const { id } = await start(admin, { name: "a.bin", size: 10 }).then(r =>
      r.json(),
    );
    expect((await sendPart(admin, id, 2, bytes(10))).status).toBe(400);
    expect((await sendPart(admin, id, 1, bytes(9))).status).toBe(400);
    expect((await sendPart(admin, id, 1, bytes(10))).status).toBe(204);
    await cancel(admin, id);
  });

  test("uploads belong to whoever started them", async () => {
    const { id } = await start(admin, { name: "mine.bin", size: 10 }).then(r =>
      r.json(),
    );
    expect((await sendPart(member, id, 1, bytes(10))).status).toBe(404);
    expect((await cancel(member, id)).status).toBe(404);
    const anonymous = await fetch(`${baseURL}/api/uploads/${id}/parts/1`, {
      method: "PUT",
      body: bytes(10),
    });
    expect(anonymous.status).toBe(401);
    await cancel(admin, id);
  });

  test("files over the limit are refused before any part is sent", async () => {
    const response = await start(admin, {
      name: "huge.bin",
      size: 21 * 1024 * MiB,
    });
    expect(response.status).toBe(413);
  });

  test("ShareX uploads stream into storage in parts", async () => {
    const data = bytes(40 * MiB + 7);
    const response = await upload(
      null,
      new File([data], "recording.bin", { type: "application/octet-stream" }),
      { apiKey },
    );
    expect(response.status).toBe(201);
    expect(sha256(await raw(await response.text()))).toBe(sha256(data));
  });

  test("bodies of other requests are capped", async () => {
    const response = await fetch(`${baseURL}/api/setup`, {
      method: "POST",
      body: bytes(11 * MiB),
    });
    expect(response.status).toBe(413);
  });
});

describe("link previews & privacy", () => {
  // 1×1 PNG scaled up in the header: only the IHDR dimensions matter
  const png = new Uint8Array([
    0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48,
    0x44, 0x52, 0, 0, 0x03, 0x20, 0, 0, 0x02, 0x58, 8, 6, 0, 0, 0,
  ]);
  let slug = "";

  test("uploads record dimensions and embed settings", async () => {
    const query = new URLSearchParams({
      embed: "1",
      embed_site: "My Gallery",
      embed_author: "{author}",
      embed_title: "{type} by {username}",
      embed_description: "{size}",
      embed_color: "#ff0066",
      embed_image: "small",
    });
    const response = await upload(
      admin,
      new File([png], "private-name.png", { type: "image/png" }),
      { query: `?${query}` },
    );
    expect(response.status).toBe(201);
    slug = slugOf(await response.text());

    const owner = await admin
      .request(`/api/files?filename=${slug}`)
      .then(r => r.json());
    expect(owner.width).toBe(800);
    expect(owner.height).toBe(600);
    expect(owner.originalName).toBe("private-name.png");
    expect(owner.embed).toMatchObject({
      siteName: "My Gallery",
      title: "{type} by {username}",
      color: "#FF0066",
      largeImage: false,
    });
  });

  test("original names are hidden from everyone but the owner", async () => {
    const anonymous = await fetch(`${baseURL}/api/files?filename=${slug}`).then(
      r => r.json(),
    );
    expect(anonymous.originalName).toBeNull();

    const raw = await fetch(`${baseURL}/${slug}/raw?download`);
    expect(raw.headers.get("content-disposition")).toBe(
      `attachment; filename*=UTF-8''${slug}.png`,
    );

    const html = await fetch(`${baseURL}/${slug}`).then(r => r.text());
    expect(html).not.toContain("private-name");
  });

  test("the media page renders the configured embed", async () => {
    const html = await fetch(`${baseURL}/${slug}`).then(r => r.text());
    expect(html).toContain(
      `property="og:title" content="PNG image by ${adminUsername}"`,
    );
    expect(html).toContain('property="og:site_name" content="My Gallery"');
    expect(html).toContain('name="theme-color" content="#FF0066"');
    expect(html).toContain('name="twitter:card" content="summary"');
    expect(html).toContain('property="og:image:width" content="800"');
  });

  test("oEmbed provides author & provider lines", async () => {
    const oembed = await fetch(`${baseURL}/api/oembed?slug=${slug}`).then(r =>
      r.json(),
    );
    expect(oembed).toMatchObject({
      version: "1.0",
      type: "link",
      provider_name: "My Gallery",
    });
    expect(oembed.author_name).toBeTruthy();
    expect((await fetch(`${baseURL}/api/oembed?slug=nope`)).status).toBe(404);
  });

  test("disabled embeds show only the media", async () => {
    const response = await upload(
      admin,
      new File([png], "bare.png", { type: "image/png" }),
      { query: "?embed=0&embed_title=Hidden" },
    );
    const bare = slugOf(await response.text());
    const html = await fetch(`${baseURL}/${bare}`).then(r => r.text());
    expect(html).toContain('property="og:image"');
    expect(html).not.toContain('property="og:title"');
    expect(html).not.toContain("application/json+oembed");
  });
});

describe("preview images", () => {
  const fixture = (name: string, type: string) =>
    new File([Bun.file(join(import.meta.dir, "fixtures", name))], name, {
      type,
    });
  const meta = (html: string, property: string) =>
    new RegExp(`(?:property|name)="${property}" content="([^"]*)"`).exec(
      html,
    )?.[1];
  const info = (slug: string) =>
    fetch(`${baseURL}/api/files?filename=${slug}`).then(
      r => r.json() as Promise<UploadItem>,
    );

  async function shared(file: File, query = "") {
    const response = await upload(admin, file, { query });
    expect(response.status).toBe(201);
    return response.text();
  }

  /** Fetches an `og:image` and checks it's the size the page states. */
  async function image(html: string) {
    const url = meta(html, "og:image") as string;
    const response = await fetch(url);
    expect(response.status).toBe(200);
    const bytes = new Uint8Array(await response.arrayBuffer());
    return {
      url,
      type: response.headers.get("content-type"),
      dimensions: imageDimensions(bytes),
    };
  }

  test("videos get a poster frame and play on Discord & Mastodon", async () => {
    const slug = slugOf(await shared(fixture("clip.mp4", "video/mp4")));
    const html = await fetch(`${baseURL}/${slug}`).then(r => r.text());

    expect(meta(html, "og:type")).toBe("video.other");
    expect(meta(html, "og:video")).toBe(`${baseURL}/${slug}.mp4`);
    expect(meta(html, "og:video:type")).toBe("video/mp4");
    // Discord drops videos without an image
    const poster = await image(html);
    expect(poster.url).toBe(`${baseURL}/${slug}/thumbnail.jpg`);
    expect(poster.type).toBe("image/jpeg");
    expect(poster.dimensions).toEqual({ width: 320, height: 180 });

    const upload = await info(slug);
    expect(upload.details?.duration).toBeGreaterThan(0.5);
    expect(upload.thumbnail).toEqual({
      width: 320,
      height: 180,
      type: "image/jpeg",
    });

    const oembed = await fetch(`${baseURL}/api/oembed?slug=${slug}`).then(r =>
      r.json(),
    );
    expect(oembed.type).toBe("video");
    expect(oembed.html).toContain(`${baseURL}/${slug}/embed`);
    expect(oembed.thumbnail_url).toBe(poster.url);

    // The player may be framed by any site
    const player = await fetch(`${baseURL}/${slug}/embed`);
    expect(player.status).toBe(200);
    expect(await player.text()).toContain(`<video src="/${slug}/raw"`);
    expect(player.headers.get("x-frame-options")).toBeNull();
    expect(player.headers.get("content-security-policy")).toContain(
      "frame-ancestors *",
    );
    // Other pages still may not
    expect(
      (await fetch(`${baseURL}/${slug}`)).headers.get("x-frame-options"),
    ).toBe("SAMEORIGIN");
  });

  test("direct links serve the file under its extension", async () => {
    const link = await shared(fixture("clip.mp4", "video/mp4"), "?link=file");
    expect(link).toMatch(/\/[A-Za-z0-9]+\.mp4$/);

    const response = await fetch(link, { headers: { range: "bytes=0-9" } });
    expect(response.status).toBe(206);
    expect(response.headers.get("content-type")).toBe("video/mp4");

    // Audio links point at the file, everything else at the page
    const audio = await shared(
      fixture("tone.mp3", "audio/mpeg"),
      "?link=audio",
    );
    expect(audio).toMatch(/\.mp3$/);
    const text = await shared(new File(["hi"], "a.txt"), "?link=audio");
    expect(text).not.toMatch(/\.txt$/);
    expect((await fetch(text)).headers.get("content-type")).toContain(
      "text/html",
    );
  });

  test("audio gets a card with its cover art & tags", async () => {
    const slug = slugOf(await shared(fixture("tone.mp3", "audio/mpeg")));
    const html = await fetch(`${baseURL}/${slug}`).then(r => r.text());

    expect(meta(html, "og:audio")).toBe(`${baseURL}/${slug}.mp3`);
    const card = await image(html);
    expect(card.dimensions).toEqual({ width: 1200, height: 630 });
    expect((await info(slug)).details?.duration).toBeGreaterThan(1.5);
  });

  test("documents, text & archives get cards", async () => {
    const pdf = new File(
      [
        "%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 595 842]>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF",
      ],
      "invoice.pdf",
      { type: "application/pdf" },
    );
    const cases: [File, Partial<UploadDetails>][] = [
      [pdf, { pages: 1 }],
      [
        new File(["const answer = 42;\n"], "answer.txt", {
          type: "text/plain",
        }),
        {},
      ],
      [fixture("bundle.zip", "application/zip"), { files: 5 }],
      [fixture("notes.docx", "application/octet-stream"), {}],
    ];

    for (const [file, details] of cases) {
      const slug = slugOf(await shared(file));
      const html = await fetch(`${baseURL}/${slug}`).then(r => r.text());
      const card = await image(html);
      expect(card.url).toStartWith(`${baseURL}/${slug}/thumbnail.`);
      expect(card.dimensions).toEqual({ width: 1200, height: 630 });
      expect(meta(html, "twitter:card")).toBe("summary_large_image");
      expect((await info(slug)).details ?? {}).toMatchObject(details);
    }
  });

  test("SVGs are rasterized, as platforms don't show them", async () => {
    const svg = new File(
      [
        '<svg xmlns="http://www.w3.org/2000/svg" width="300" height="150"><rect width="300" height="150" fill="#5865F2"/></svg>',
      ],
      "logo.svg",
      { type: "image/svg+xml" },
    );
    const slug = slugOf(await shared(svg));
    const html = await fetch(`${baseURL}/${slug}`).then(r => r.text());
    const preview = await image(html);
    expect(preview.type).toBe("image/png");
    expect(preview.dimensions).toEqual({ width: 600, height: 300 });
    expect(await info(slug)).toMatchObject({ width: 300, height: 150 });
  });

  test("WhatsApp gets a small image instead of a large original", async () => {
    // Noise doesn't compress: well over WhatsApp's limit
    const pixels = new Uint8Array(500 * 400 * 4).map(
      () => (Math.random() * 256) | 0,
    );
    const large = new File([encodePng(pixels, 500, 400)], "noise.png", {
      type: "image/png",
    });
    const slug = slugOf(await shared(large));

    const page = (agent: string) =>
      fetch(`${baseURL}/${slug}`, { headers: { "user-agent": agent } }).then(
        r => r.text(),
      );
    expect(
      meta(await page("Mozilla/5.0 (compatible; Discordbot/2.0)"), "og:image"),
    ).toBe(`${baseURL}/${slug}.png`);
    const whatsapp = await image(await page("WhatsApp/2.24.1 A"));
    expect(whatsapp.url).toBe(`${baseURL}/${slug}/thumbnail.jpg`);
    expect(whatsapp.dimensions).toEqual({ width: 500, height: 400 });
  });

  test("custom Discord layouts are embedded for Discord", async () => {
    const layout = {
      enabled: true,
      blocks: [
        { type: "text", content: "### {title}\nby **{author}**" },
        { type: "media", spoiler: false },
        {
          type: "buttons",
          buttons: [
            { label: "Download", url: "{download}" },
            { label: "Broken", url: "not a link" },
          ],
        },
      ],
    };
    const params = new URLSearchParams({
      ...embedToParams({ ...DEFAULT_EMBED, color: "#5865F2", discord: layout }),
    } as Record<string, string>);
    const slug = slugOf(
      await shared(fixture("clip.mp4", "video/mp4"), `?${params}`),
    );
    const html = await fetch(`${baseURL}/${slug}`).then(r => r.text());

    const json =
      /<script[^>]* id="discord:component-embed" type="application\/json"[^>]*>([^<]+)<\/script>/.exec(
        html,
      )?.[1];
    expect(json).toBeDefined();
    const payload = JSON.parse(json as string);
    expect(payload.component.type).toBe(17);
    expect(payload.component.accent_color).toBe(0x5865f2);
    const [text, gallery, row] = payload.component.components;
    // The UI suite may have renamed the administrator
    expect(text.content).toMatch(/^### MP4 video · 8\.7 KB\nby \*\*.+\*\*$/);
    expect(gallery.items[0].media.url).toBe(`${baseURL}/${slug}.mp4`);
    // Links that aren't http(s) are dropped
    expect(row.components).toEqual([
      {
        type: 2,
        style: 5,
        label: "Download",
        url: `${baseURL}/${slug}/raw?download`,
      },
    ]);
    // The Open Graph card stays for everyone else
    expect(meta(html, "og:title")).toBe("MP4 video · 8.7 KB");
  });

  test("deleting an upload deletes its preview image", async () => {
    const slug = slugOf(await shared(new File(["bye"], "bye.txt")));
    const thumbnail = `${baseURL}/${slug}/thumbnail.png`;
    expect((await fetch(thumbnail)).status).toBe(200);

    const deleted = await admin.json("/api/files", "DELETE", {
      filename: slug,
    });
    expect(deleted.status).toBe(200);
    expect((await fetch(thumbnail)).status).toBe(404);
  });
});

describe("account management", () => {
  test("deleted API keys stop working", async () => {
    const keys = await admin
      .json("/api/auth/api-key/list", "GET")
      .then(r => r.json());
    const key = keys.apiKeys.find(
      (item: { name: string }) => item.name === "e2e",
    );
    expect(
      (await admin.json("/api/auth/api-key/delete", "POST", { keyId: key.id }))
        .status,
    ).toBe(200);

    const response = await upload(null, new File(["x"], "x.txt"), { apiKey });
    expect(response.status).toBe(401);
  });

  test("removing a user removes their uploads", async () => {
    const before = await admin
      .request(`/api/search?username=${memberUsername}`)
      .then(r => r.json());
    expect(before.length).toBe(1);

    const response = await admin.json("/api/auth/admin/remove-user", "POST", {
      userId: memberId,
    });
    expect(response.status).toBe(200);

    const after = await admin
      .request(`/api/search?username=${memberUsername}`)
      .then(r => r.json());
    expect(after).toEqual([]);
    expect((await fetch(`${baseURL}/${before[0].filename}/raw`)).status).toBe(
      404,
    );
    expect((await member.request("/api/search")).status).toBe(401);
  });
});
