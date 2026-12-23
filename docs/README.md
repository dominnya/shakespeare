<p align="center">
  <img alt="Shakespeare logo" src="../public/logo/shakespeare.svg" width="450" />
</p>

<p align="center">
  Self-hosted file sharing with a ShareX-compatible API and a minimal,
  social-media-like dashboard.
</p>

## Features

- **ShareX uploads** — generate an API key and download a ready-made `.sxcu`
  config from the settings page
- **Browser uploads** — drag & drop, multiple files, paste from the clipboard
- **Shareable media pages** — images, video & audio in a themed player
  (keyboard shortcuts, fullscreen, picture-in-picture, speed), text previews
  and file cards; original file names stay private
- **Custom link previews** — configure how links render on Discord, Telegram
  and other chats, with a live preview for ten platforms and a builder for
  custom Discord layouts
- **Preview images for every file** — video poster frames, PDF first pages,
  audio cover art & waveforms, code snippets, archive contents and document
  cards, so any link shows something in a chat
- **Feed, search & profiles** — infinite scrolling; Discord-style search on
  the home page with `from:`, `has:`, `before:`, `after:` & `during:`
  filters, suggestions and history; weekly view statistics
- **Admin dashboard** — instance statistics, create users, change roles, ban,
  reset passwords, delete users together with their files
- **Secure by default** — argon2id passwords, hashed API keys, sandboxed file
  serving, strict CSP, rate limiting

## Stack

|                           |                                                                                |
| ------------------------- | ------------------------------------------------------------------------------ |
| Runtime & package manager | [Bun](https://bun.sh)                                                          |
| Framework                 | [Nuxt 4](https://nuxt.com) (Vue 3, Nitro `bun` preset)                         |
| Auth                      | [Better Auth](https://www.better-auth.com) — username, admin & API key plugins |
| Database                  | PostgreSQL via [Kysely](https://kysely.dev)                                    |
| Storage                   | Any S3-compatible service, through Bun's native S3 client                      |
| Security                  | [nuxt-security](https://nuxt-security.vercel.app)                              |
| Media player              | [Video.js 10](https://videojs.org) custom elements, styled with the theme      |

## Install

The `shakespeare` CLI is the recommended way to run an instance, see the
[main README](../README.md) and [the CLI section](#cli) below.

### Manual install (Docker Compose)

```sh
cp .env.example .env
# Set BETTER_AUTH_SECRET, e.g. with: openssl rand -base64 32
docker compose up -d --build
```

Open <http://localhost:3000> and create the first account — it becomes the
administrator. Further accounts are created from the **Dashboard**; public
registration closes after setup.

The compose stack runs PostgreSQL 18, [RustFS](https://rustfs.com) for
S3-compatible storage and the app. Migrations and bucket creation happen
automatically when the app starts.

## Development

Requires Bun 1.4+ and Docker (for the backing services).

```sh
cp .env.example .env              # and set BETTER_AUTH_SECRET
docker compose up -d postgres storage
bun install
bun run dev                       # http://localhost:3000
```

| Script                            |                                                              |
| --------------------------------- | ------------------------------------------------------------ |
| `bun run dev`                     | Dev server with HMR                                          |
| `bun run build` / `bun run start` | Production build / serve it                                  |
| `bun run db:migrate`              | Apply pending migrations (also runs on server start)         |
| `bun run db:rollback`             | Revert the latest migration                                  |
| `bun run db:types`                | Regenerate `src/server/database/schema.ts` from the database |
| `bun run lint` / `bun run format` | ESLint + Prettier check / fix                                |
| `bun run typecheck`               | Type-check app and server                                    |
| `bun run test`                    | Unit tests                                                   |
| `bun run test:e2e`                | API tests against a running instance (`BASE_URL`)            |
| `bun run test:ui`                 | Browser smoke test with screenshots (uses installed Chrome)  |

### Project layout

```
src/
  pages/ components/ layouts/   Vue app
  middleware/auth.global.ts     Route access (`definePageMeta({ auth })`)
  server/
    api/                        REST endpoints (ShareX: POST /api/files)
    api/auth/[...all].ts        Better Auth
    routes/[media]/raw.ts       Streams stored files (range requests)
    database/                   Kysely client, schema types, migrations
    utils/                      Auth, storage, upload helpers (auto-imported)
  shared/                       Types & helpers used by app and server
tests/                          unit, e2e & ui suites
cli/                            The shakespeare CLI (Go)
.github/workflows/release.yml   Publishes the image and CLI on release
```

## CLI

`cli/` holds the `shakespeare` command, written in Go with
[Bubble Tea](https://github.com/charmbracelet/bubbletea) for the live progress
view. It runs on the server and drives Docker:

- `install` installs Docker when missing (the official `get.docker.com`
  script on Linux, Homebrew and Colima on macOS), writes the settings and starts
  the stack. It's safe to run again.
- `update` replaces the binary with the newest release (checked against the
  release's `checksums.txt`), then pulls the matching image and recreates the
  containers.
- `backup` / `restore` handle one `.tar.gz` holding `manifest.json`, the `.env`,
  a `pg_dump` and every stored object under `files/`. Objects are copied with a
  short-lived [rclone](https://rclone.org) container, so storage needs no
  published port.
- `status`, `start`, `stop`, `restart`, `logs` and `uninstall` do what they
  say. `uninstall` keeps the data unless given `--purge`.

An install lives in `/opt/shakespeare` on Linux (`~/shakespeare` elsewhere,
`--dir` or `SHAKESPEARE_DIR` to change it):

| File               |                                                                                                         |
| ------------------ | ------------------------------------------------------------------------------------------------------- |
| `.env`             | Settings and generated secrets, edited by hand                                                          |
| `compose.yml`      | Rendered from [`cli/internal/stack/compose.yml`](../cli/internal/stack/compose.yml), replaced on update |
| `shakespeare.json` | Image, project name and install dates                                                                   |
| `backups/`         | Default backup location                                                                                 |

Unlike the development `docker-compose.yml`, the managed stack publishes only
the app port and uses random database and storage passwords.

### Code layout

Every command is a plan of steps. `flow` turns the plan into the live board,
so a step is just a function that does its work and returns what to show
once it's done; starting, finishing and failing bars is handled for it:

```go
flow.Run(ctx, "backing up",
	flow.Group("Database",
		flow.Step("Export", j.export),
		flow.Step("Add to backup", j.addDatabase),
	),
	flow.Group("Files",
		ops.Helper(),
		flow.Track("", []string{"Copy from storage", "Add to backup"}, j.copyFiles),
	),
)
```

| Package                 |                                                                          |
| ----------------------- | ------------------------------------------------------------------------ |
| `cli/internal/commands` | One file per command: flags, prompts, its plan and its steps             |
| `cli/internal/flow`     | The step engine and the live view (`Step`, `Group`, `Parallel`, `Track`) |
| `cli/internal/ops`      | Steps shared by commands: Docker, images, services, ready check          |
| `cli/internal/stack`    | An install: directory, `.env`, compose template, database                |
| `cli/internal/backup`   | The backup archive format and the rclone helper                          |
| `cli/internal/docker`   | The docker CLI, Compose and image pulls through the Engine API           |
| `cli/internal/release`  | GitHub releases and self-update                                          |
| `cli/internal/system`   | The host: OS, disk, ports, downloads, sudo                               |
| `cli/internal/ui`       | Colors, formatting, panels and prompts                                   |

### Building and testing locally

```sh
cd cli
go test ./...
go build -o dist/shakespeare .                    # this platform
GOOS=linux GOARCH=amd64 go build -o dist/shakespeare_linux_amd64 .
```

Without a published image, test with a local one. Hidden flags keep a test
install apart from anything else on the machine:

```sh
docker build -t shakespeare:dev .
dist/shakespeare install --image shakespeare:dev --project shakespeare-test --dir /tmp/shakespeare-test --port 3210
```

To try it on another server, copy the binary over and load the image there with
`docker save shakespeare:dev | ssh server docker load`. `--plain` prints line
by line instead of the live view, which suits CI logs.

## Releasing

Publishing a GitHub release tagged `vX.Y.Z` runs
[`release.yml`](../.github/workflows/release.yml):

1. Builds the app image for `linux/amd64` and `linux/arm64` and pushes
   `dominnya/shakespeare` to Docker Hub as `X.Y.Z`, `X.Y`, `X` and `latest`.
2. Then builds the CLI for Linux, macOS and Windows (amd64 and arm64) and
   attaches the binaries, `install.sh` and `checksums.txt` to the release.

A CLI of version `X.Y.Z` installs image `X.Y.Z`. The workflow needs the
`DOCKERHUB_USERNAME` and `DOCKERHUB_TOKEN` repository secrets.

## Configuration

All settings are environment variables (see [`.env.example`](../.env.example)).

| Variable                                    | Required | Description                                                             |
| ------------------------------------------- | -------- | ----------------------------------------------------------------------- |
| `BETTER_AUTH_SECRET`                        | yes      | Random secret for signing sessions                                      |
| `BETTER_AUTH_URL`                           | yes      | Public URL, e.g. `https://share.example.com`                            |
| `DATABASE_URL`                              | yes      | PostgreSQL connection string                                            |
| `S3_ENDPOINT`                               | yes      | S3 endpoint **including the scheme**                                    |
| `S3_BUCKET_NAME`                            | yes      | Bucket, created on startup if missing                                   |
| `S3_ACCESS_KEY_ID` / `S3_SECRET_ACCESS_KEY` | yes      | S3 credentials                                                          |
| `S3_REGION`                                 | no       | Defaults to `us-east-1`                                                 |
| `S3_VIRTUAL_HOSTED_STYLE`                   | no       | `true` for providers requiring virtual-hosted URLs                      |
| `MAX_UPLOAD_SIZE`                           | no       | Bytes, default 20 GiB                                                   |
| `UPLOAD_MEMORY_BUDGET`                      | no       | Bytes of upload data held in memory at once, default 256 MiB            |
| `AUTO_MIGRATE`                              | no       | `false` to skip migrations on startup                                   |
| `TRUSTED_PROXIES`                           | no       | Reverse proxies (IPs/CIDRs) allowed to set `X-Forwarded-For`, see below |
| `BETTER_AUTH_TRUSTED_ORIGINS`               | no       | Extra origins allowed to sign in (comma-separated)                      |
| `FFMPEG_PATH` / `FFPROBE_PATH`              | no       | ffmpeg & ffprobe for preview images, found on the `PATH` by default     |

## ShareX

1. **Settings → ShareX uploader**: pick the link style (letters & numbers,
   pronounceable, numbers), length and what copied links point at
2. Configure the **link preview** — what Discord, Telegram & co. show when a
   link is shared — with a live preview for each platform and kind of file
3. **Create key & download** and open the `.sxcu` file

Browser uploads use the same settings (remembered per browser).

### Link previews

| Setting             | Shown as                                         |
| ------------------- | ------------------------------------------------ |
| Rich preview        | Off: only the media, no text card                |
| Site name           | Small top line (`og:site_name`, oEmbed provider) |
| Author              | Line above the title on Discord (oEmbed author)  |
| Title / Description | `og:title` / `og:description`                    |
| Accent colour       | Discord's side bar (`theme-color`)               |
| Image               | Large below the text, or a thumbnail next to it  |

Text fields accept placeholders: `{author}`, `{username}`, `{type}`
(e.g. "PNG image"), `{size}`, `{date}`, `{slug}`, `{duration}` (videos &
audio) and `{dimensions}` (images & videos). The settings travel with each
upload as `embed_*` query parameters, so existing links keep their look.
Original file names are never shown on public pages — files are presented
under their link code.

**Copied link** decides what upload links point at: the page with its preview
(default), the file itself (`/bakuno.mp3`), or the file for audio only.
Discord only plays audio from direct links; pages give it a card instead.
It's the `link` query parameter: `page`, `file` or `audio`.

### Preview images

Every upload gets a preview image when it finishes, served at
`/<slug>/thumbnail.jpg` (or `.png`) and used as `og:image`:

| Upload                                  | Preview image                                               |
| --------------------------------------- | ----------------------------------------------------------- |
| PNG, JPEG, GIF, WebP                    | The original; a scaled copy for WhatsApp and above 5 MB     |
| Other images (SVG, AVIF, HEIC, TIFF, …) | A scaled PNG/JPEG copy                                      |
| Video                                   | A frame from the start — Discord only plays videos with one |
| Audio                                   | A card with the cover art, title, artist and waveform       |
| PDF                                     | A card with the first page and the page count               |
| Text & code                             | A card with the first lines                                 |
| Word, OpenDocument, iWork, EPUB, CBZ, … | A card with the preview they carry, or their text           |
| ZIP archives                            | A card listing the files                                    |
| Anything else                           | A card with the kind of file and its size                   |

Cards are drawn with WebAssembly ([resvg](https://github.com/linebender/resvg),
[PDFium](https://pdfium.googlesource.com/pdfium/)); video frames, cover art,
waveforms and scaled images need ffmpeg, which the Docker image includes.
Without it those fall back to cards. Uploads from before preview images are
processed in the background after startup.

What platforms do with them:

| Platform                              | Video                 | Audio                   | Everything else  |
| ------------------------------------- | --------------------- | ----------------------- | ---------------- |
| Discord                               | Plays inline          | Plays from direct links | Preview image    |
| Telegram, iMessage                    | Plays inline          | Preview image           | Preview image    |
| Mastodon                              | Plays (oEmbed player) | Preview image           | Preview image    |
| WhatsApp                              | Preview image         | Preview image           | Small image only |
| Slack, X, Bluesky, Facebook, LinkedIn | Preview image         | Preview image           | Preview image    |

### Custom Discord layouts

The **Custom Discord layout** builder composes Discord's own components:
text (markdown and placeholders, plus `{site}`, `{title}`, `{description}` and
the links `{url}`, `{raw}`, `{download}` and `{profile}`), the media itself,
text with the preview image or a button beside it, separators and up to five
link buttons. Pages carry it as a
[component embed](https://docs.discord.com/developers/link-previews/component-embeds)
for Discord; the regular card stays for every other platform and as Discord's
fallback. The layout travels with uploads as `embed_discord`.

Any HTTP client works the same way:

```sh
curl -H "Authorization: $API_KEY" -F "file=@picture.png" \
  "https://share.example.com/api/files?type=pronounceable&length=6"
# → https://share.example.com/bakuno
```

## Deployment

### Docker Compose behind a reverse proxy

Set `BETTER_AUTH_URL` to the public HTTPS URL and proxy to port 3000. Example
with Caddy:

```caddy
share.example.com {
  request_body {
    max_size 21GB
  }
  reverse_proxy localhost:3000
}
```

With nginx, the equivalent is `client_max_body_size 21g;` plus
`proxy_request_buffering off;`, so uploads stream through instead of being
spooled to disk first.

Set `TRUSTED_PROXIES` to the proxy's address (for a proxy container on the
compose network, `172.16.0.0/12` covers Docker's default ranges). Rate limits
are tracked per client IP: without this setting every request appears to come
from the proxy, and forwarded headers from untrusted sources are ignored so
clients can't spoof their address.

### Large uploads

Memory use doesn't grow with file size:

- The browser uploads files in 16 MiB parts, four at a time, retrying failed
  parts (`/api/uploads`). No request is larger than a part, so proxies with
  their own body limits, like Cloudflare's 100 MB, don't get in the way.
- ShareX and other clients send one `multipart/form-data` request
  (`/api/files`), which is cut into parts as it streams in.
- Each part goes straight into an S3 multipart upload. A budget
  (`UPLOAD_MEMORY_BUDGET`, 256 MiB) caps how much upload data is held at
  once; past it, uploads wait their turn instead of exhausting memory.
- Uploads nobody finishes are dropped from storage after a day.

To use managed services instead of the bundled ones, remove the `postgres` /
`storage` services from `docker-compose.yml` and point the variables at them.

### S3 providers

| Provider              | `S3_ENDPOINT`                                   | Notes                     |
| --------------------- | ----------------------------------------------- | ------------------------- |
| AWS S3                | `https://s3.<region>.amazonaws.com`             | Set `S3_REGION`           |
| Cloudflare R2         | `https://<account-id>.r2.cloudflarestorage.com` | `S3_REGION=auto`          |
| Backblaze B2          | `https://s3.<region>.backblazeb2.com`           | Set `S3_REGION`           |
| Garage, MinIO, RustFS | `http://<host>:<port>`                          | Path-style is the default |

Buckets stay private — files are streamed through the app, so no public
bucket policy is needed.

### Without Docker

```sh
bun install --frozen-lockfile
bun run build
bun run start          # .output/server/index.mjs on port 3000 (HOST/PORT)
```

Other Nitro presets can be selected at build time with `NITRO_PRESET`, but the
server relies on Bun APIs (S3 client, password hashing), so the target has to
run Bun.

## Upgrading from the pre-Better Auth version

The `2026-11-30.better-auth` migration converts existing data automatically:
users keep their usernames, nicknames, avatars and roles, existing ShareX API
keys keep working, and uploads stay attached to their authors. Old SHA-256
password hashes are accepted once and upgraded to argon2id at the next sign-in.
The migration can't be reverted — back up the database first. Storage
configuration changes slightly: `S3_ENDPOINT` now needs a scheme
(`https://…`; a bare host still defaults to HTTPS) and `OVERRIDE_URL` is no
longer used.

## License

[MIT](../LICENSE)
