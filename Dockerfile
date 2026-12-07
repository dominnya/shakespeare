# syntax=docker/dockerfile:1

FROM oven/bun:1.4-alpine AS base
WORKDIR /app

# Dependencies are cached until the manifest or lockfile change
FROM base AS deps
COPY package.json bun.lock ./
RUN bun install --frozen-lockfile --ignore-scripts

FROM deps AS build
COPY . .
RUN bun --bun nuxt build

FROM base AS runtime
ENV NODE_ENV=production \
    HOST=0.0.0.0 \
    PORT=3000
COPY --from=build --chown=bun:bun /app/.output ./.output
USER bun
EXPOSE 3000
# Pending migrations are applied and the bucket created on startup
# (opt out with AUTO_MIGRATE=false)
CMD ["bun", ".output/server/index.mjs"]
