import { fileURLToPath } from "node:url";

// Stylus can't resolve Nuxt aliases inside `additionalData`, so the theme is
// imported by absolute path. Forward slashes keep Windows paths from being
// read as escape sequences.
const themeDir = fileURLToPath(
  new URL("./src/assets/styles/theme", import.meta.url),
).replaceAll("\\", "/");

const preset = process.env.NITRO_PRESET || "bun";

// https://nuxt.com/docs/api/configuration/nuxt-config
export default defineNuxtConfig({
  srcDir: "src/",
  serverDir: "src/server",
  dir: {
    shared: "src/shared",
  },

  modules: [
    // Security headers, CSP, rate limiting & request size limits
    "nuxt-security",
  ],

  nitro: {
    // Override with NITRO_PRESET at build time (e.g. `vercel`, `node-server`)
    preset,
    // WebAssembly for preview images (SVG & PDF rendering) is read from
    // its packages at runtime, so they're copied along with the server.
    // Fonts for them are in `server/assets`.
    externals: {
      traceInclude: [
        "./node_modules/@resvg/resvg-wasm/index_bg.wasm",
        "./node_modules/@hyzyla/pdfium/dist/pdfium.wasm",
      ].map(path => fileURLToPath(new URL(path, import.meta.url))),
    },
  },

  // Production server entry resolving a trustworthy client IP for rate
  // limiting (see the file). Dev keeps Nitro's own worker entry.
  $production: {
    nitro: {
      entry:
        preset === "bun"
          ? fileURLToPath(new URL("./src/server/entry.bun.ts", import.meta.url))
          : undefined,
    },
  },

  typescript: {
    strict: true,
  },

  vue: {
    compilerOptions: {
      // Video.js 10 player parts (see components/ui/Player.vue)
      isCustomElement: tag => /^(video|audio)-player$|^media-/.test(tag),
    },
  },

  security: {
    headers: {
      // External avatars don't send CORP headers
      crossOriginEmbedderPolicy: false,
      // Off by default, which also greys out the players' fullscreen button
      permissionsPolicy: { fullscreen: ["self"] },
      contentSecurityPolicy: {
        "img-src": ["'self'", "data:", "blob:", "https:"],
        "media-src": ["'self'", "blob:"],
        "frame-src": ["'self'"],
        // Instances are commonly reached over plain HTTP on a LAN
        "upgrade-insecure-requests": false,
      },
    },
    // Per IP, slows down slug enumeration & scraping. Generous enough for
    // feeds full of media; auth endpoints have stricter Better Auth limits.
    rateLimiter: {
      tokensPerInterval: 600,
      interval: 60_000,
    },
    requestSizeLimiter: {
      maxRequestSizeInBytes: 2_000_000,
      maxUploadFileRequestInBytes: 8_000_000,
    },
    corsHandler: false,
  },

  routeRules: {
    // Search lives on the home page now
    "/search": { redirect: "/" },
    "/_nuxt/**": {
      security: { rateLimiter: false },
    },
    "/api/health": {
      security: { rateLimiter: false },
    },
    "/api/auth/**": {
      security: {
        // Passwords may legitimately contain markup-like characters
        xssValidator: false,
        rateLimiter: false,
      },
    },
    "/api/files": {
      security: {
        xssValidator: false,
        // Upload size is enforced against MAX_UPLOAD_SIZE in the handler
        requestSizeLimiter: false,
      },
    },
    "/api/uploads/**": {
      security: {
        // Parts are raw file bytes, streamed past these checks
        xssValidator: false,
        requestSizeLimiter: false,
        // A 20 GB upload is over a thousand part requests
        rateLimiter: false,
      },
    },
  },

  vite: {
    css: {
      preprocessorOptions: {
        stylus: {
          additionalData: `@import "${themeDir}/*.styl"\n`,
        },
      },
    },
  },

  app: {
    head: {
      htmlAttrs: { lang: "en" },
      // theme-color follows the picked theme, see plugins/theme.ts
      meta: [
        { name: "color-scheme", content: "dark" },
        { name: "apple-mobile-web-app-title", content: "Shakespeare" },
      ],
      link: [
        {
          rel: "icon",
          type: "image/png",
          href: "/favicon-96x96.png",
          sizes: "96x96",
        },
        { rel: "icon", type: "image/svg+xml", href: "/favicon.svg" },
        { rel: "shortcut icon", href: "/favicon.ico" },
        {
          rel: "apple-touch-icon",
          sizes: "180x180",
          href: "/apple-touch-icon.png",
        },
        { rel: "manifest", href: "/site.webmanifest" },
      ],
    },
    pageTransition: {
      name: "page",
      mode: "out-in",
    },
    layoutTransition: {
      name: "layout",
      mode: "out-in",
    },
  },

  experimental: {
    payloadExtraction: false,
  },

  devtools: {
    enabled: false,
  },

  compatibilityDate: "2026-11-30",
});
