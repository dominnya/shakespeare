/**
 * Production server entry: Nitro's `bun` preset entry, extended to pass on a
 * trustworthy client IP.
 *
 * The stock entry drops the socket address, so rate limiters (Better Auth,
 * nuxt-security) either saw no IP at all — one bucket shared by every
 * client — or trusted a client-supplied `X-Forwarded-For`, which can be
 * spoofed to dodge limits. Here the client IP is resolved once and handed
 * downstream as a single-value `X-Forwarded-For`.
 *
 * The stock entry also reads every body into memory before handling it.
 * Here upload bodies stream to their handlers (see `utils/body.ts`) and
 * every other body is refused past a small cap, so no request can fill the
 * memory.
 */
import "#nitro-internal-pollyfills";
import { useNitroApp } from "nitropack/runtime";

import { BODY_HEADER, parkBody, readCapped, streamsBody } from "./utils/body";
import { resolveClientIP, trustedProxies } from "./utils/client-ip";
import {
  MAX_REQUEST_BODY,
  MULTIPART_OVERHEAD,
  maxUploadSize,
} from "./utils/limits";

const nitroApp = useNitroApp();
const proxies = trustedProxies(process.env.TRUSTED_PROXIES);

function toPort(value: string | undefined) {
  const port = Number.parseInt(value ?? "", 10);
  return Number.isNaN(port) ? undefined : port;
}

const server = Bun.serve({
  port: process.env.NITRO_PORT || process.env.PORT || 3000,
  hostname: process.env.NITRO_HOST || process.env.HOST,
  idleTimeout: toPort(process.env.NITRO_BUN_IDLE_TIMEOUT),
  maxRequestBodySize: maxUploadSize() + MULTIPART_OVERHEAD,
  async fetch(request, server) {
    const url = new URL(request.url);
    const headers = new Headers(request.headers);
    // Only this entry may point a handler at a parked body
    headers.delete(BODY_HEADER);

    const ip = resolveClientIP(
      headers.get("x-forwarded-for"),
      server.requestIP(request)?.address,
      proxies,
    );
    if (ip) headers.set("x-forwarded-for", ip);
    else headers.delete("x-forwarded-for");

    // Uploads go quiet while parts are stored and assembled
    if (
      url.pathname === "/api/files" ||
      url.pathname.startsWith("/api/uploads")
    )
      server.timeout(request, 0);

    let body: ArrayBuffer | undefined;
    let dropParkedBody = () => {};
    if (request.body && streamsBody(request.method, url.pathname)) {
      dropParkedBody = parkBody(request.body, headers);
    } else if (request.body) {
      const read = await readCapped(request, MAX_REQUEST_BODY);
      if (!read)
        return new Response("Request body too large.", { status: 413 });
      body = read;
    }

    try {
      return await nitroApp.localFetch(url.pathname + url.search, {
        host: url.hostname,
        protocol: url.protocol,
        headers,
        method: request.method,
        redirect: request.redirect,
        body,
      });
    } finally {
      dropParkedBody();
    }
  },
});

console.log(`Listening on ${server.url}...`);
