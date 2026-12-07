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

const baseURL = process.env.BASE_URL ?? "http://localhost:3000";
const username = process.env.UI_USERNAME ?? "admin";
const password = process.env.UI_PASSWORD ?? "correct-horse-battery";
const outDir = join(import.meta.dir, "screenshots");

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
  await page.click("button[type=submit]");
  await page.waitForURL(url => url.pathname === "/", { timeout: 15_000 });
  await context.close();
}

function check(condition: unknown, message: string) {
  if (!condition) problems.push(`[check] ${message}`);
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
    // Mixed uploads: wide, tall & square images, a long-named spreadsheet, text
    await page.goto("/upload");
    await page.waitForLoadState("networkidle");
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

    // ShareX creator: custom selects, embed editor and preview
    await page.goto("/settings");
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
    await page.locator(".preview").scrollIntoViewIfNeeded();
    await page
      .locator(".preview")
      .screenshot({ path: join(outDir, "embed-discord.png") });
    await page.click("[role=radio]:has-text('Telegram')");
    await page
      .locator(".preview")
      .screenshot({ path: join(outDir, "embed-telegram.png") });
    await page.click("[role=radio]:has-text('Discord')");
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
  }

  for (const path of ["/", "/search", "/upload", "/settings", "/dashboard"]) {
    await page.goto(path);
    await shoot(page, `${device}-${path.replace(/[/@]/g, "") || "home"}`);
  }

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

  // Search with the filter panel open
  await page.goto("/search");
  await page.waitForLoadState("networkidle");
  await page.fill("input[type=search]", "ui");
  await page.click("button[aria-label=Filters]");
  await shoot(page, `${device}-search-filter`);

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
