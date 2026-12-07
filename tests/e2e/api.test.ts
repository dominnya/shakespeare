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

import { baseURL, Client, slugOf, upload } from "./client";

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
