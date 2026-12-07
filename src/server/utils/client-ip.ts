import { getIPFromHeader, isValidIP } from "@better-auth/core/utils/ip";

/** Parses `TRUSTED_PROXIES` (comma-separated IPs or CIDR ranges). */
export function trustedProxies(value: string | undefined): string[] {
  return (value ?? "")
    .split(",")
    .map(entry => entry.trim())
    .filter(Boolean);
}

/**
 * Resolves the client IP of a request.
 *
 * Without trusted proxies only the socket address counts and any
 * `X-Forwarded-For` sent by the client is ignored. With trusted proxies the
 * socket address is appended to the forwarded chain, which is then walked
 * from the right, skipping trusted hops — values a client prepends itself
 * are never reached.
 */
export function resolveClientIP(
  forwardedFor: string | null,
  socketAddress: string | undefined,
  proxies: string[],
): string | null {
  const socket =
    socketAddress && isValidIP(socketAddress) ? socketAddress : null;

  if (proxies.length === 0) return socket;

  const chain = [forwardedFor, socket].filter(Boolean).join(",");
  if (!chain) return null;

  return getIPFromHeader(chain, { trustedProxies: proxies });
}
