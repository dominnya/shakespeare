# syntax=docker/dockerfile:1

# The build runs on the builder's own platform: the server output is plain
# JavaScript (WebAssembly included), so only the runtime stage's package
# install runs per platform.
FROM --platform=$BUILDPLATFORM oven/bun:1.4-alpine AS deps
WORKDIR /app

# Dependencies are cached until the manifest or lockfile change
COPY package.json bun.lock ./
RUN bun install --frozen-lockfile --ignore-scripts

FROM deps AS build
COPY . .
RUN bun --bun nuxt build

FROM oven/bun:1.4-alpine AS runtime
WORKDIR /app
# Preview images of videos, audio and large images for link previews
RUN apk add --no-cache ffmpeg
ENV NODE_ENV=production \
    HOST=0.0.0.0 \
    PORT=3000
COPY --from=build --chown=bun:bun /app/.output ./.output
USER bun
EXPOSE 3000
# Pending migrations are applied and the bucket created on startup
# (opt out with AUTO_MIGRATE=false)
CMD ["bun", ".output/server/index.mjs"]
