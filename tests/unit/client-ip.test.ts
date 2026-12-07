import { describe, expect, test } from "bun:test";

import {
  resolveClientIP,
  trustedProxies,
} from "../../src/server/utils/client-ip";

describe("resolveClientIP", () => {
  test("without trusted proxies only the socket address counts", () => {
    expect(resolveClientIP(null, "198.51.100.7", [])).toBe("198.51.100.7");
    // A client can't pick its own rate limit bucket
    expect(resolveClientIP("203.0.113.1", "198.51.100.7", [])).toBe(
      "198.51.100.7",
    );
  });

  test("behind a trusted proxy the forwarded client is used", () => {
    const proxies = trustedProxies("172.16.0.0/12, 127.0.0.1");
    expect(resolveClientIP("198.51.100.7", "172.18.0.5", proxies)).toBe(
      "198.51.100.7",
    );
  });

  test("values a client prepends behind a proxy are ignored", () => {
    const proxies = trustedProxies("172.16.0.0/12");
    // Client sent "X-Forwarded-For: 203.0.113.1", the proxy appended the real IP
    expect(
      resolveClientIP("203.0.113.1, 198.51.100.7", "172.18.0.5", proxies),
    ).toBe("198.51.100.7");
  });

  test("direct connections are still resolved when proxies are configured", () => {
    const proxies = trustedProxies("172.16.0.0/12");
    expect(resolveClientIP(null, "198.51.100.7", proxies)).toBe("198.51.100.7");
  });

  test("invalid input yields no address", () => {
    expect(resolveClientIP(null, undefined, [])).toBeNull();
    expect(resolveClientIP(null, "not-an-ip", [])).toBeNull();
  });
});
