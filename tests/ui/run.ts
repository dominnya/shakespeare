/**
 * Browser smoke test: signs in, walks every page at desktop & mobile sizes,
 * uploads a file and reports console errors, hydration warnings and failed
 * requests. Screenshots land in `tests/ui/screenshots`.
 *
 * Uses an installed Chrome (no browser download):
 *   BASE_URL=http://localhost:3000 UI_USERNAME=admin UI_PASSWORD=... bun run test:ui
 */
import { mkdir } from "node:fs/promises";
import { join } from "node:path";

import { chromium, type Page } from "playwright-core";

import { decodeDiscordLayout } from "../../src/shared/utils/discord";
import { addDays, dayOf, startOfDay } from "../../src/utils/calendar";

const baseURL = process.env.BASE_URL ?? "http://localhost:3000";
const username = process.env.UI_USERNAME ?? "admin";
const password = process.env.UI_PASSWORD ?? "correct-horse-battery";
const outDir = join(import.meta.dir, "screenshots");
const fixtures = join(import.meta.dir, "../e2e/fixtures");

await mkdir(outDir, { recursive: true });

const browser = await chromium.launch({
  channel: process.env.UI_BROWSER_CHANNEL ?? "chrome",
  headless: true,
});

const problems: string[] = [];

function watch(page: Page, label: string) {
  page.on("console", message => {
    const text = message.text();
    if (message.type() === "error" || /hydration|mismatch/i.test(text))
      problems.push(`[${label}] console ${message.type()}: ${text}`);
  });
  page.on("pageerror", error =>
    problems.push(`[${label}] page error: ${error.message}`),
  );
  page.on("response", response => {
    if (response.status() >= 400 && !response.url().includes("/doesnotexist"))
      problems.push(`[${label}] ${response.status()} ${response.url()}`);
  });
}

/** Waits until Nuxt hydrated so handlers are attached. */
async function hydrated(page: Page) {
  await page.waitForFunction(() => {
    const app = (window as { useNuxtApp?: () => { isHydrating?: boolean } })
      .useNuxtApp;
    return (
      document.querySelector("#__nuxt") &&
      !document.querySelector("button[type=submit]:disabled") &&
      (app ? !app().isHydrating : true)
    );
  });
}

async function shoot(page: Page, name: string) {
  await page.waitForLoadState("networkidle").catch(() => {});
  await page.waitForTimeout(400);
  await page.screenshot({ path: join(outDir, `${name}.png`), fullPage: true });
}

const viewports = {
  desktop: { width: 1280, height: 860 },
  mobile: { width: 390, height: 844 },
};

function check(condition: unknown, message: string) {
  if (!condition) problems.push(`[check] ${message}`);
}

/** Whether the page's title comes to match within a few seconds. */
function titleMatches(page: Page, pattern: RegExp, timeout = 5000) {
  return page
    .waitForFunction(
      source => new RegExp(source).test(document.title),
      pattern.source,
      { timeout },
    )
    .then(
      () => true,
      () => false,
    );
}

/** Upload percentage in the tab title, if any. */
async function titlePercent(page: Page) {
  const match = /^↑ (\d+)% · /.exec(await page.title());
  return match ? Number(match[1]) : undefined;
}

const generator = await browser.newPage();
let hue = 0;

/** Colourful, labelled test image of the given size. */
async function picture(_page: Page, width: number, height: number) {
  hue = (hue + 67) % 360;
  await generator.setViewportSize({ width, height });
  await generator.setContent(
    `<body style="margin:0;height:100vh;display:grid;place-items:center;
      background:linear-gradient(135deg,hsl(${hue} 70% 55%),hsl(${hue + 50} 70% 30%));
      color:white;font:600 28px system-ui">${width}×${height}</body>`,
  );
  return generator.screenshot({ type: "png" });
}

// A fresh instance is set up through the registration page first
const setup = await fetch(`${baseURL}/api/setup`).then(r => r.json());
if (setup.needsSetup) {
  const context = await browser.newContext({
    baseURL,
    viewport: viewports.desktop,
  });
  const page = await context.newPage();
  watch(page, "register");

  await page.goto("/");
  await page.waitForURL(url => url.pathname === "/register");
  await hydrated(page);
  await shoot(page, "desktop-register");

  // Client-side validation shows a tooltip instead of submitting
  // (required fields are filled so native validation doesn't step in)
  await page.fill("input[name=password]", password);
  await page.fill("input[name=password-confirm]", password);
  await page.fill("input[name=username]", "x");
  await page.click("button[type=submit]");
  await page.waitForSelector(".tooltip-content.active");
  await shoot(page, "desktop-register-validation");

  await page.fill("input[name=username]", username);
  await page.fill("input[name=nickname]", "Shakespeare Admin");

  // Avatars are picked as files (no links) and preview before saving
  check(
    !(await page.$("input[name=avatarUrl]")),
    "avatars can't be set by link",
  );
  await page.setInputFiles("input[name=avatar]", {
    name: "avatar.png",
    mimeType: "image/png",
    buffer: await picture(page, 96, 96),
  });
  check(
    (await page.getAttribute(".avatar-picker img", "src"))?.startsWith("blob:"),
    "picked avatar previews on registration",
  );
  await shoot(page, "desktop-register-avatar");

  await page.click("button[type=submit]");
  await page.waitForURL(url => url.pathname === "/", { timeout: 15_000 });
  check(
    (await page.getAttribute("#toolbar .profile img", "src"))?.endsWith("/raw"),
    "the picked avatar is the account's avatar",
  );
  await context.close();
}

let largeImagePath = "";

const longXlsxName =
  "report-f3c3e269-66d2-4b1a-9c3e-6b0a1f2e9d77-quarterly-final-v2.xlsx";

for (const [device, viewport] of Object.entries(viewports)) {
  const context = await browser.newContext({ baseURL, viewport });
  await context.grantPermissions(["clipboard-read", "clipboard-write"], {
    origin: baseURL,
  });
  const page = await context.newPage();
  watch(page, device);

  await page.goto("/login");
  await shoot(page, `${device}-login`);
  await hydrated(page);
  await page.fill("input[name=username]", username);
  await page.fill("input[name=password]", password);
  await page.click("button[type=submit]");
  await page.waitForURL(url => url.pathname === "/", { timeout: 15_000 });

  let fileCardPath = "";

  if (device === "desktop") {
    // Mixed uploads: wide, tall, square & large images, a long-named
    // spreadsheet, text
    await page.goto("/upload");
    await page.waitForLoadState("networkidle");
    check(
      (await page.getAttribute(".sharex .link", "href")) === "/settings/sharex",
      "the upload page links to the ShareX settings",
    );
    const files = [
      {
        name: "wide.png",
        mimeType: "image/png",
        buffer: await picture(page, 640, 360),
      },
      {
        name: "tall.png",
        mimeType: "image/png",
        buffer: await picture(page, 360, 720),
      },
      {
        name: "square.png",
        mimeType: "image/png",
        buffer: await picture(page, 420, 420),
      },
      {
        name: "large.png",
        mimeType: "image/png",
        buffer: await picture(page, 2400, 1600),
      },
      {
        name: longXlsxName,
        mimeType:
          "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        buffer: Buffer.from("PK fake spreadsheet"),
      },
      {
        name: "notes.txt",
        mimeType: "text/plain",
        buffer: Buffer.from("hello\nworld"),
      },
    ];
    await page.setInputFiles("input[type=file]", files);
    await page.waitForFunction(
      count => document.querySelectorAll(".item .link").length === count,
      files.length,
      { timeout: 30_000 },
    );
    await shoot(page, `${device}-upload-done`);
    const uploaded = await page.$$eval(".item", items =>
      items.map(item => ({
        name: item.querySelector(".name")?.textContent?.trim(),
        path: item.querySelector(".link")?.getAttribute("href"),
      })),
    );
    fileCardPath =
      uploaded.find(item => item.name === longXlsxName)?.path ?? "";
    largeImagePath =
      uploaded.find(item => item.name === "large.png")?.path ?? "";

    // A slow upload: its progress shows beside the Upload icon, closing the
    // tab asks first, and it carries on while browsing other pages
    const network = await page.context().newCDPSession(page);
    const throttle = (uploadThroughput: number) =>
      network.send("Network.emulateNetworkConditions", {
        offline: false,
        latency: 0,
        downloadThroughput: -1,
        uploadThroughput,
      });
    await throttle(3 * 1024 * 1024);
    await page.setInputFiles("input[type=file]", [
      {
        name: "background.bin",
        mimeType: "application/octet-stream",
        buffer: Buffer.alloc(20 * 1024 * 1024, 7),
      },
    ]);
    await page.waitForSelector("#toolbar .upload-progress");
    check(
      await titleMatches(page, /^↑ \d+% · Upload · Shakespeare$/),
      `the tab title counts the upload: ${await page.title()}`,
    );
    const startPercent = (await titlePercent(page)) ?? 0;

    // Chrome only asks about leaving pages the user interacted with
    await page.locator(".upload").click({ position: { x: 5, y: 5 } });
    const leaving = page.waitForEvent("dialog");
    await page.close({ runBeforeUnload: true });
    const prompt = await leaving;
    check(
      prompt.type() === "beforeunload",
      "closing the tab mid-upload asks first",
    );
    await prompt.dismiss();

    await page.click("#toolbar a[href='/settings']");
    await page.waitForURL(url => url.pathname === "/settings");
    check(
      await page.$("#toolbar .upload-progress"),
      "upload progress stays in the navbar on other pages",
    );
    check(
      await titleMatches(page, /^↑ \d+% · Settings · Shakespeare$/),
      `the tab title keeps counting on other pages: ${await page.title()}`,
    );
    check(
      await page
        .waitForFunction(
          start => {
            const match = /^↑ (\d+)% · /.exec(document.title);
            return match && Number(match[1]) > start;
          },
          startPercent,
          { timeout: 15_000 },
        )
        .then(
          () => true,
          () => false,
        ),
      `the tab title's percentage goes up from ${startPercent}%`,
    );
    await page.click("#toolbar a[href='/upload']");
    await page.waitForFunction(
      count => document.querySelectorAll(".item .link").length === count,
      files.length + 1,
      { timeout: 60_000 },
    );
    check(
      (await page.textContent(".item .name")) === "background.bin",
      "the background upload is listed on return",
    );
    await page.waitForSelector("#toolbar .upload-progress", {
      state: "detached",
    });
    check(
      await titleMatches(page, /^Upload · Shakespeare$/),
      `the tab title is back to normal once done: ${await page.title()}`,
    );
    await throttle(-1);

    // Video & audio play in Shakespeare's own Video.js player
    await page.goto("/upload");
    await page.waitForLoadState("networkidle");
    await page.setInputFiles(
      "input[type=file]",
      ["clip.mp4", "tone.mp3"].map(name => join(fixtures, name)),
    );
    const linkOf = (name: string) =>
      page
        .waitForFunction(
          name =>
            [...document.querySelectorAll(".item")]
              .find(item => item.querySelector(".name")?.textContent === name)
              ?.querySelector(".link")
              ?.getAttribute("href"),
          name,
          { timeout: 30_000 },
        )
        .then(handle => handle.jsonValue() as Promise<string>);
    const [videoPath, audioPath] = await Promise.all(
      ["clip.mp4", "tone.mp3"].map(linkOf),
    );

    await page.goto(videoPath);
    await page.waitForLoadState("networkidle");
    check(
      await page.isVisible(".player .start"),
      "videos open on a play button",
    );
    check(
      await page.$eval(
        ".player .fullscreen",
        el => !(el as HTMLElement).hidden,
      ),
      "the video player can go fullscreen",
    );
    await shoot(page, "desktop-player-video");
    await page.click(".player .start");
    await page.waitForSelector(".controls .play[data-started]");
    check(
      await page.evaluate(
        () => !!document.activeElement?.closest("media-container"),
      ),
      "focus stays in the player once it plays",
    );
    await page.keyboard.press("m");
    check(
      await page
        .waitForSelector(".player .mute[data-muted]", { timeout: 2000 })
        .then(
          () => true,
          () => false,
        ),
      "m mutes the video",
    );

    await page.goto(audioPath);
    await page.waitForLoadState("networkidle");
    await page.click(".controls .play");
    check(
      await page
        .waitForFunction(
          () => (document.querySelector("audio")?.currentTime ?? 0) > 0,
          null,
          { timeout: 5000 },
        )
        .then(
          () => true,
          () => false,
        ),
      "the audio player plays",
    );
    await shoot(page, "desktop-player-audio");

    // In grids, where players have no room, audio shows as a file card
    await page.goto(`/@${username}`);
    await page.waitForLoadState("networkidle");
    check(
      await page
        .locator(".masonry .file", { hasText: "tone.mp3" })
        .first()
        .isVisible(),
      "audio uploads show up in the profile grid",
    );

    // Settings: the avatar sits above the tabs and applies once picked
    await page.goto("/settings");
    await page.waitForLoadState("networkidle");
    check(
      await page.evaluate(() => {
        const picker = document.querySelector(".avatar-picker");
        const tabs = document.querySelector(".tabs");
        const nickname = document.querySelector("input[name=name]");
        const follows = (a: Element | null, b: Element | null) =>
          !!a &&
          !!b &&
          !!(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
        return follows(picker, tabs) && follows(tabs, nickname);
      }),
      "avatar, then tabs, then the account settings",
    );
    check(
      (await page.getAttribute(".tabs .current", "aria-current")) === "page",
      "the account tab is current on /settings",
    );
    const savedAvatar = await page.getAttribute(".avatar-picker img", "src");
    await page.setInputFiles("input[name=avatar]", {
      name: "new-avatar.png",
      mimeType: "image/png",
      buffer: await picture(page, 80, 80),
    });
    await page.waitForFunction(previous => {
      const src = document
        .querySelector(".avatar-picker img")
        ?.getAttribute("src");
      return !!src && !src.startsWith("blob:") && src !== previous;
    }, savedAvatar);
    await page.waitForSelector(".toast:has-text('Avatar updated')");
    check(
      (await page.getAttribute("#toolbar .profile img", "src")) ===
        (await page.getAttribute(".avatar-picker img", "src")),
      "the navbar shows the new avatar",
    );
    await shoot(page, "desktop-settings-avatar");

    await page.fill("input[name=name]", "Shakespeare Admin");
    await page.click("button:has-text('Save profile')");
    // Closed overlays fade out but stay in the page
    const saved = ".overlay.show [aria-label='Profile saved']";
    await page.waitForSelector(saved);
    await page.keyboard.press("Escape");
    await page.waitForSelector(saved, { state: "detached" });

    // ShareX creator: custom selects, embed editor and preview
    await page.click(".tabs a:has-text('ShareX')");
    await page.waitForURL(url => url.pathname === "/settings/sharex");
    await page.waitForSelector("#slug-type");
    await page.waitForLoadState("networkidle");

    await page.click("#slug-type");
    await page.waitForSelector("[role=listbox]");
    check(
      !(await page.$("[role=listbox] [data-active]")),
      "pointer-opened select highlights an option",
    );
    await page.keyboard.press("Escape");
    await page.waitForSelector("[role=listbox]", { state: "detached" });
    await page.focus("#slug-type");
    await page.keyboard.press("Enter");
    await page.waitForSelector(
      "[role=listbox] [data-active][aria-selected=true]",
    );
    await page.keyboard.press("ArrowDown");
    await page.keyboard.press("Enter");
    await page.click("#slug-length");
    await page.click("[role=option]:has-text('6 characters')");
    check(
      /\/bakuno$/.test((await page.textContent(".example code")) ?? ""),
      "link example follows the selected style & length",
    );

    await page.fill("#embed-title", "Shot by ");
    await page.click("#embed-title");
    await page.keyboard.press("End");
    await page.click(".chip:has-text('{author}')");
    check(
      (await page.inputValue("#embed-title")) === "Shot by {author}",
      "placeholder is inserted at the cursor",
    );
    await page.fill("#embed-description", "{type} · {size}");
    await page.click("[aria-label='Use #5865F2']");
    await page.click("[role=radio]:has-text('Thumbnail')");

    // Link previews on every platform, then other kinds of files
    const pick = async (select: string, option: string) => {
      await page.click(select);
      await page.click(`[role=listbox] [role=option]:has-text('${option}')`);
    };
    const previewShot = async (name: string) => {
      await page.locator(".preview").scrollIntoViewIfNeeded();
      await page.waitForTimeout(250);
      await page
        .locator(".preview")
        .screenshot({ path: join(outDir, `embed-${name}.png`) });
    };
    const platforms = [
      "Discord",
      "Telegram",
      "WhatsApp",
      "iMessage",
      "Slack",
      "X",
      "Bluesky",
      "Mastodon",
      "Facebook",
      "LinkedIn",
    ];
    for (const platform of platforms) {
      await pick("#preview-platform", platform);
      check(
        await page.$(`.stage[data-platform='${platform.toLowerCase()}']`),
        `${platform} preview renders`,
      );
      await previewShot(platform.toLowerCase());
    }
    for (const kind of ["Video", "Audio", "Document"]) {
      await pick("#preview-sample", kind);
      for (const platform of ["Discord", "Telegram"]) {
        await pick("#preview-platform", platform);
        await previewShot(`${platform}-${kind}`.toLowerCase());
      }
    }

    // Audio links pointing at the file: Discord shows its audio player
    await pick("#link-mode", "File for audio");
    await pick("#preview-sample", "Audio");
    await pick("#preview-platform", "Discord");
    check(await page.$(".stage .audio"), "Discord plays direct audio links");
    await previewShot("discord-audio-direct");
    await pick("#preview-sample", "Image");

    // Custom Discord layout replaces the card on Discord only
    await page.click("[aria-label='Custom Discord layout']");
    await page.waitForSelector(".builder .block");
    check(
      (await page.$$(".builder .block")).length === 3,
      "the default layout has three blocks",
    );
    await page.click(".builder [data-add='section']");
    const section = page.locator(".builder .block[data-type='section']");
    await section.locator("textarea").fill("**{author}** shared ");
    await section.locator("textarea").press("End");
    await page.click(".builder .chip:has-text('{type}')");
    check(
      (await section.locator("textarea").inputValue()) ===
        "**{author}** shared {type}",
      "builder placeholders go into the focused field",
    );
    await page.click(".builder [data-add='separator']");
    await section.locator("[aria-label='Move up']").click();
    check(
      (await page.getAttribute(".builder .block:nth-child(3)", "data-type")) ===
        "section",
      "blocks move up",
    );
    check(
      await page.$(".stage .container .section"),
      "the preview shows the custom layout",
    );
    await previewShot("discord-layout");
    await pick("#preview-platform", "Telegram");
    check(
      !(await page.$(".stage .container")),
      "other platforms keep the card",
    );
    await pick("#preview-platform", "Discord");
    await shoot(page, `${device}-settings-sharex`);

    const [download] = await Promise.all([
      page.waitForEvent("download"),
      page.click("button:has-text('Create key & download')"),
    ]);
    await page.waitForSelector(".new-key code");
    const config = JSON.parse(
      await Bun.file((await download.path()) as string).text(),
    );
    check(config.Parameters.type === "pronounceable", "config: link style");
    check(config.Parameters.length === "6", "config: link length");
    // Escaped, or ShareX would read {author} as its own syntax and fail
    check(
      config.Parameters.embed_title === "Shot by \\{author\\}",
      "config: embed title",
    );
    check(config.Parameters.embed_color === "#5865F2", "config: embed colour");
    check(
      config.Parameters.embed_image === "small",
      "config: embed image size",
    );
    check(config.Parameters.link === "audio", "config: copied link");
    const layout = decodeDiscordLayout(config.Parameters.embed_discord);
    check(
      layout?.enabled && layout.blocks.length === 5,
      "config: custom Discord layout",
    );

    // Upload exactly as ShareX would and check what chat apps get to see
    const form = new FormData();
    form.append(
      config.FileFormName,
      new File([await picture(page, 300, 200)], "secret-holiday-photo.png", {
        type: "image/png",
      }),
    );
    // ShareX drops the backslashes that escape its syntax before sending
    const sent = Object.entries(
      config.Parameters as Record<string, string>,
    ).map(([key, value]) => [key, value.replace(/\\(.)/g, "$1")]);
    const response = await fetch(
      `${config.RequestURL}?${new URLSearchParams(sent)}`,
      { method: config.RequestMethod, headers: config.Headers, body: form },
    );
    const link = await response.text();
    check(
      response.status === 201,
      `ShareX upload failed with ${response.status}`,
    );
    check(/\/[a-z]{6}$/.test(link), "ShareX link uses the configured style");

    const html = await fetch(link).then(r => r.text());
    check(
      /property="og:title" content="Shot by [^"{}\\]+"/.test(html),
      "og:title from the embed, with {author} filled in",
    );
    check(html.includes('content="#5865F2"'), "theme-color from the embed");
    check(html.includes('content="summary"'), "thumbnail twitter card");
    check(html.includes("application/json+oembed"), "oEmbed link");
    check(
      /id="discord:component-embed"[^>]*>[^<]*"type":9/.test(html),
      "custom Discord layout in the page",
    );
    check(
      html.includes('property="og:image:width" content="300"'),
      "image dimensions",
    );
    check(
      !html.includes("secret-holiday-photo"),
      "original file name stays private",
    );
    const oembed = await fetch(
      `${link.replace(/\/[^/]+$/, "")}/api/oembed?slug=${link.split("/").pop()}`,
    ).then(r => r.json());
    check(oembed.provider_name === "Shakespeare", "oEmbed provider");
    check(
      typeof oembed.author_name === "string" && oembed.author_name,
      "oEmbed author",
    );

    // Interface: themes apply at once, survive reloads, render server-side
    await page.click(".tabs a:has-text('Interface')");
    await page.waitForURL(url => url.pathname === "/settings/interface");
    const background = () =>
      page.evaluate(() => getComputedStyle(document.body).backgroundColor);
    const defaultBackground = await background();
    await page.click(".theme:has-text('Moss')");
    check(
      (await background()) === "rgb(39, 44, 38)",
      "picking a preset applies it",
    );
    await shoot(page, "desktop-settings-interface");
    await page.reload();
    check(
      (await background()) === "rgb(39, 44, 38)",
      "the theme survives a reload",
    );
    const cookies = await context.cookies();
    check(
      cookies.find(cookie => cookie.name === "theme")?.value === "moss",
      "the theme is kept in a cookie",
    );
    const themed = await fetch(`${baseURL}/settings/interface`, {
      headers: {
        cookie: cookies
          .map(cookie => `${cookie.name}=${cookie.value}`)
          .join("; "),
      },
    }).then(response => response.text());
    check(
      themed.includes("--cs-background:#272C26"),
      "the server renders the picked theme",
    );
    check(
      themed.includes('content="#272C26"'),
      "theme-color follows the theme",
    );

    // Custom starts from the theme in use, colours apply as they're picked
    await page.click(".theme:has-text('Custom')");
    check(
      (await background()) === "rgb(39, 44, 38)",
      "a new custom palette starts from the theme in use",
    );
    await page.fill("input[type=color][name=background]", "#202833");
    check(
      (await background()) === "rgb(32, 40, 51)",
      "custom colours apply as they're picked",
    );
    await page.click(".chip:has-text('Clay')");
    check(
      (await page.inputValue("input[name=background]")) === "#2f2925",
      "a custom palette can start from a preset",
    );
    await shoot(page, "desktop-settings-custom");
    await page.reload();
    check(
      (await background()) === "rgb(47, 41, 37)",
      "the custom palette survives a reload",
    );

    // Back to the default for the screenshots that follow (once the reloaded
    // page reacts to clicks)
    await hydrated(page);
    await page.click(".theme:has-text('Graphite')");
    check(
      (await background()) === defaultBackground,
      "the default theme comes back",
    );
    check(
      !(await context.cookies()).some(cookie => cookie.name === "theme"),
      "the default theme needs no cookie",
    );
  }

  for (const path of [
    "/",
    "/upload",
    "/settings",
    "/settings/sharex",
    "/settings/interface",
    "/dashboard",
  ]) {
    await page.goto(path);
    await shoot(page, `${device}-${path.replace(/[/@]/g, "") || "home"}`);
  }

  // Settings shows the avatar exactly where the profile page does
  await page.goto(`/@${username}`);
  await page.waitForLoadState("networkidle");
  const onProfile = await page.locator("#header .avatar").boundingBox();
  await page.goto("/settings");
  await page.waitForLoadState("networkidle");
  const onSettings = await page.locator(".avatar-picker").boundingBox();
  check(
    onProfile &&
      onSettings &&
      (["x", "y", "width", "height"] as const).every(
        side => Math.abs(onProfile[side] - onSettings[side]) < 1,
      ),
    `avatar lines up between profile and settings on ${device}: ${JSON.stringify({ onProfile, onSettings })}`,
  );

  // Profile grid: both columns should end up about equally tall
  await page.goto(`/@${username}`);
  await shoot(page, `${device}-profile`);
  const balance = await page.$$eval(".masonry .column", columns => {
    const heights = columns.map(
      column => column.getBoundingClientRect().height,
    );
    const tallest = Math.max(
      ...columns.flatMap(column =>
        [...column.children].map(cell => cell.getBoundingClientRect().height),
      ),
    );
    return {
      difference: Math.abs((heights[0] ?? 0) - (heights[1] ?? 0)),
      tallest,
    };
  });
  check(
    balance.difference <= balance.tallest,
    `masonry columns unbalanced by ${Math.round(balance.difference)}px`,
  );

  // File card: friendly type, truncated name, no overflow, no original name
  if (fileCardPath) {
    await page.goto(fileCardPath);
    await page.waitForLoadState("networkidle");
    const card = await page.$eval(".file", element => {
      const meta = element.querySelector(".file-meta") as HTMLElement;
      const name = element.querySelector(".file-name") as HTMLElement;
      return {
        meta: meta.textContent?.trim(),
        name: name.textContent?.trim(),
        overflows:
          element.scrollWidth > element.clientWidth + 1 ||
          (meta.scrollWidth > meta.clientWidth + 1 &&
            getComputedStyle(meta).textOverflow !== "ellipsis"),
      };
    });
    check(
      card.meta?.startsWith("Excel spreadsheet"),
      `file type label: ${card.meta}`,
    );
    check(!card.overflows, "file card overflows");
    // Owners receive the name in the API payload, it's just never rendered
    check(
      // rendered text only, textContent includes the payload script
      !(await page.innerText("body")).includes("report-f3c3e269"),
      "media page shows the original name",
    );
    await shoot(page, `${device}-media-file`);
  }

  // Images open in a Telegram-like viewer
  if (largeImagePath) {
    await page.goto(largeImagePath);
    await page.waitForLoadState("networkidle");
    const isOpen = () => page.$eval(".viewer", el => el.matches(".show"));
    const percent = async () =>
      Number((await page.textContent(".viewer .scale"))?.replace(/\D/g, ""));
    const box = async () =>
      (await page.locator(".viewer .image").boundingBox())!;
    const settled = () => page.waitForTimeout(350);

    await page.click("img[role=button]");
    await page.waitForSelector(".viewer.show");
    await settled();
    const fitted = Math.round(
      Math.min(
        1,
        (viewport.width - 32) / 2400,
        (viewport.height - 128) / 1600,
      ) * 100,
    );
    check(
      (await percent()) === fitted,
      `viewer fits the image at ${fitted}%: ${await percent()}%`,
    );
    check(
      await page.evaluate(
        () => getComputedStyle(document.documentElement).overflow === "hidden",
      ),
      "the page behind the viewer doesn't scroll",
    );
    await page.screenshot({ path: join(outDir, `${device}-viewer.png`) });

    if (device === "desktop") {
      await page.keyboard.press("Equal");
      await settled();
      check(
        (await percent()) === Math.round(fitted * Math.SQRT2),
        "+ zooms in",
      );

      const before = await box();
      const at = {
        x: before.x + before.width * 0.3,
        y: before.y + before.height * 0.6,
      };
      await page.mouse.move(at.x, at.y);
      await page.mouse.wheel(0, -100);
      await settled();
      const after = await box();
      check(
        after.width > before.width * 1.3 &&
          Math.abs((at.x - after.x) / after.width - 0.3) < 0.01 &&
          Math.abs((at.y - after.y) / after.height - 0.6) < 0.01,
        `wheel zooms around the cursor: ${JSON.stringify({ before, after })}`,
      );
      await page.screenshot({
        path: join(outDir, `${device}-viewer-zoomed.png`),
      });

      await page.keyboard.press("Digit0");
      await settled();
      check((await percent()) === fitted, "0 fits a zoomed image");
      await page.keyboard.press("Control+Digit0");
      await settled();
      check((await percent()) === 100, "Ctrl+0 shows the actual size");

      const start = await box();
      await page.mouse.move(640, 430);
      await page.mouse.down();
      await page.mouse.move(340, 230, { steps: 5 });
      await page.mouse.up();
      const moved = await box();
      check(
        Math.abs(moved.x - start.x + 300) < 1 &&
          Math.abs(moved.y - start.y + 200) < 1 &&
          (await isOpen()),
        `dragging pans: ${JSON.stringify({ start, moved })}`,
      );

      await page.mouse.dblclick(640, 430);
      await settled();
      check((await percent()) === fitted, "double click fits again");

      await page.keyboard.press("Control+KeyC");
      await page.waitForSelector(".toast:has-text('Image copied')");
      check(
        (
          await page.evaluate(async () =>
            (await navigator.clipboard.read()).flatMap(item => item.types),
          )
        ).includes("image/png"),
        "Ctrl+C copies the image",
      );
      const [saved] = await Promise.all([
        page.waitForEvent("download"),
        page.keyboard.press("Control+KeyS"),
      ]);
      check(
        saved.suggestedFilename().endsWith(".png"),
        `Ctrl+S downloads the image: ${saved.suggestedFilename()}`,
      );

      await page.keyboard.press("Escape");
      await settled();
      check(
        !(await isOpen()) &&
          (await page.evaluate(() =>
            document.activeElement?.matches("img[role=button]"),
          )),
        "Escape closes the viewer & refocuses the image",
      );
      await page.keyboard.press("Enter");
      await page.waitForSelector(".viewer.show");
    }

    await page.mouse.click(8, viewport.height - 8);
    await settled();
    check(!(await isOpen()), `backdrop click closes the viewer on ${device}`);
  }

  // Media page actions live in the menu next to the author
  await page.goto("/");
  await page.locator("article.post .stretched").first().click();
  await page.waitForURL(url => url.pathname !== "/");
  await page.waitForLoadState("networkidle");

  const highlighted = () =>
    page.$$eval("[role=menu] [data-active]", items =>
      items.map(item => item.textContent?.trim()),
    );
  const trigger = page.locator("button[aria-label='Upload actions']");
  const menuClosed = () =>
    page
      .waitForSelector("[role=menu]", { state: "detached", timeout: 2000 })
      .then(
        () => true,
        () => false,
      );

  // Pointer: nothing is highlighted until an item is hovered
  await trigger.click();
  await page.waitForSelector("[role=menu]");
  check((await highlighted()).length === 0, "pointer open highlights an item");

  const download = page.locator("[role=menuitem]:has-text('Download')");
  await download.hover();
  check(
    JSON.stringify(await highlighted()) === '["Download"]',
    `hover highlights only the hovered item: ${await highlighted()}`,
  );
  await shoot(page, `${device}-media-menu`);

  // Press on an item, drag away and release: no lingering highlight
  const box = await page.locator("[role=menu]").boundingBox();
  await download.hover();
  await page.mouse.down();
  await page.mouse.move(
    (box?.x ?? 0) - 40,
    (box?.y ?? 0) + (box?.height ?? 0) + 40,
  );
  await page.mouse.up();
  check((await highlighted()).length === 0, "pressed item stays highlighted");

  // Keyboard: arrows still work without a highlight
  await page.keyboard.press("ArrowDown");
  check(
    JSON.stringify(await highlighted()) === '["Copy link"]',
    "ArrowDown highlights the first item",
  );
  await page.keyboard.press("Escape");
  check(await menuClosed(), "Escape closes the menu");

  // Keyboard open starts on the first item
  await trigger.focus();
  await page.keyboard.press("Enter");
  await page.waitForSelector("[role=menu]");
  check(
    JSON.stringify(await highlighted()) === '["Copy link"]' &&
      (await page.evaluate(() =>
        document.activeElement?.textContent?.trim(),
      )) === "Copy link",
    "keyboard open focuses the first item",
  );
  await page.keyboard.press("Escape");
  await menuClosed();

  await trigger.click();
  await page.click("[role=menuitem]:has-text('Copy link')");
  await page.waitForSelector(".toast:has-text('Link copied')");
  const copied = await page.evaluate(() => navigator.clipboard.readText());
  check(copied === page.url(), `copied link ${copied}`);

  // Search is on the home page: filters are typed or picked as on Discord
  await page.goto("/search");
  await page.waitForURL(url => url.pathname === "/");
  await page.waitForLoadState("networkidle");
  check(
    !(await page.$("#toolbar a[href='/search']")),
    "search has no page of its own",
  );
  const searchBox = page.locator("[role=combobox]");
  const suggestions = () =>
    page.$$eval("[role=option]", options =>
      options.map(option =>
        (option.querySelector(".title") ?? option).textContent?.trim(),
      ),
    );
  const chipsShown = () =>
    page.$$eval(".field .chip", chips =>
      chips.map(chip => chip.textContent?.replace(/\s+/g, " ").trim()),
    );
  // First pages only: full ones go on to load the next by themselves
  const nextSearch = () =>
    page
      .waitForRequest(
        request =>
          request.url().includes("/api/search?") &&
          new URL(request.url()).searchParams.get("page") === "1",
      )
      .then(request => new URL(request.url()).searchParams);

  await searchBox.click();
  check(
    (await suggestions()).join() ===
      "From a specific user,Of a specific type,Before a date,After a date,On a date",
    `focusing the search lists the filters: ${await suggestions()}`,
  );
  await shoot(page, `${device}-search-filters`);
  const panel = await page.locator("[data-dropdown-panel]").boundingBox();
  await page.mouse.move(panel!.x + panel!.width / 2, panel!.y + 40);
  await page.mouse.wheel(0, 600);
  await page.waitForTimeout(300);
  check(
    (await page.evaluate(() => window.scrollY)) === 0,
    "wheeling over the suggestions doesn't scroll the page",
  );

  // Users are suggested for `from:`, Enter takes the first match
  let searched = nextSearch();
  await searchBox.pressSequentially(`from: ${username.slice(0, 3)}`);
  await page.waitForSelector(`[role=option]:has-text('@${username}')`);
  await page.keyboard.press("Enter");
  check(
    (await searched).get("username") === username,
    "from: searches a user's uploads",
  );

  searched = nextSearch();
  await searchBox.pressSequentially("has: ima");
  check(
    (await suggestions()).join() === "Images",
    "has: suggests the matching types",
  );
  await page.keyboard.press("Enter");
  check((await searched).get("kind") === "image", "has: image searches images");

  // Dates come from a calendar, which the arrow keys reach too
  const today = dayOf(new Date());
  const weekAgo = addDays(today, -7);
  searched = nextSearch();
  await searchBox.pressSequentially("after: ");
  await page.waitForSelector("[role=grid]");
  await page.keyboard.press("ArrowDown");
  check(
    (await page.evaluate(() =>
      document.activeElement?.getAttribute("data-day"),
    )) === today,
    "the calendar is entered on today",
  );
  check(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
    `the open calendar doesn't scroll the page sideways on ${device}`,
  );
  await shoot(page, `${device}-search-calendar`);
  await page.keyboard.press("ArrowUp");
  await page.keyboard.press("Enter");
  check(
    (await searched).get("from") === startOfDay(weekAgo, 1).toISOString(),
    "after: searches from the end of the picked day, as on Discord",
  );

  searched = nextSearch();
  await searchBox.pressSequentially("ui");
  await page.keyboard.press("Enter");
  const all = await searched;
  check(
    all.get("filename") === "ui" &&
      all.get("kind") === "image" &&
      all.get("username") === username,
    `the rest of the text searches names, with the filters: ${all}`,
  );
  const latest = await page.evaluate(
    () =>
      JSON.parse(localStorage.getItem("shakespeare:search-history") ?? "[]")[0],
  );
  check(
    latest === `from: ${username} has: image after: ${weekAgo} ui`,
    `Enter saves the search it ran to the history: ${latest}`,
  );
  check(
    (await chipsShown()).length === 3,
    `filters show as chips: ${await chipsShown()}`,
  );

  // Backspace takes chips off; has: & from: repeat, matching any of them
  await searchBox.fill("");
  await page.keyboard.press("Backspace");
  searched = nextSearch();
  await searchBox.pressSequentially("has: ");
  check(
    !(await suggestions()).includes("Images"),
    "types already searched for aren't offered again",
  );
  await searchBox.pressSequentially("video ");
  check(
    JSON.stringify(await chipsShown()) ===
      JSON.stringify([`from: ${username}`, "has: image", "has: video"]),
    `typed filters turn into chips and add up: ${await chipsShown()}`,
  );
  check(
    (await searched).getAll("kind").join() === "image,video",
    "two has: filters search for either type",
  );

  // History: searches come back with a click and can be cleared
  await page.click(".field .clear");
  await page.waitForSelector(".option .entry");
  await shoot(page, `${device}-search-history`);
  searched = nextSearch();
  await page.click(".option .entry:has-text('ui')");
  const replayed = await searched;
  check(
    replayed.get("filename") === "ui" && replayed.get("kind") === "image",
    `a history entry searches again: ${replayed}`,
  );
  await page.click(".field .clear");
  await page.click("[aria-label='Clear the search history']");
  check(!(await page.$(".option .entry")), "the trash clears the history");
  await page.keyboard.press("Escape");
  check(
    await page
      .waitForSelector("[role=listbox]", { state: "detached", timeout: 2000 })
      .then(
        () => true,
        () => false,
      ),
    "Escape closes the suggestions",
  );

  await context.close();
}

// Shared media pages are public
const anonymous = await browser.newContext({
  baseURL,
  viewport: viewports.desktop,
});
const page = await anonymous.newPage();
watch(page, "anonymous");
await page.goto("/");
await page.waitForURL(url => url.pathname === "/login");
await page.goto("/doesnotexist");
await shoot(page, "anonymous-not-found");
await anonymous.close();

await browser.close();

console.info(`Screenshots: ${outDir}`);
if (problems.length) {
  console.error(`\n${problems.length} problem(s):\n${problems.join("\n")}`);
  process.exitCode = 1;
} else {
  console.info(
    "No console errors, hydration warnings, failed requests or failed checks",
  );
}
