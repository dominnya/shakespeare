/**
 * Production server entry: Nitro's `bun` preset entry, extended to pass on a
 * trustworthy client IP.
 *
 * The stock entry drops the socket address, so rate limiters (Better Auth,
 * nuxt-security) either saw no IP at all — one bucket shared by every
 * client — or trusted a client-supplied `X-Forwarded-For`, which can be
 * spoofed to dodge limits. Here the client IP is resolved once and handed
 * downstream as a single-value `X-Forwarded-For`.
 */
import "#nitro-internal-pollyfills";
import { useNitroApp } from "nitropack/runtime";

import { resolveClientIP, trustedProxies } from "./utils/client-ip";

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
  maxRequestBodySize: 128 * 1024 * 1024,
  async fetch(request, server) {
    const url = new URL(request.url);
    const headers = new Headers(request.headers);

    const ip = resolveClientIP(
      headers.get("x-forwarded-for"),
      server.requestIP(request)?.address,
      proxies,
    );
    if (ip) headers.set("x-forwarded-for", ip);
    else headers.delete("x-forwarded-for");

    return nitroApp.localFetch(url.pathname + url.search, {
      host: url.hostname,
      protocol: url.protocol,
      headers,
      method: request.method,
      redirect: request.redirect,
      body: request.body ? await request.arrayBuffer() : undefined,
    });
  },
});

console.log(`Listening on ${server.url}...`);
