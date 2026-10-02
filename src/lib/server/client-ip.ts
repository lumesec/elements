import "server-only";

import type { BetterAuthOptions } from "better-auth";
import { getIP } from "better-auth/api";

/**
 * Proxies whose X-Forwarded-For entries are skipped when looking for the client address: loopback
 * and private ranges (Caddy, Coolify's Traefik and the Docker network), plus anything listed in
 * TRUSTED_PROXIES (comma-separated IPs or CIDR ranges).
 */
const trustedProxies = [
  "127.0.0.0/8",
  "10.0.0.0/8",
  "172.16.0.0/12",
  "192.168.0.0/16",
  "::1/128",
  "fc00::/7",
  ...(process.env.TRUSTED_PROXIES ?? "")
    .split(",")
    .map((entry) => entry.trim())
    .filter(Boolean),
];

/** better-auth's `advanced.ipAddress`, shared so the app's own limits key on the same address. */
export const ipAddressOptions = { ipAddressHeaders: ["x-forwarded-for"], trustedProxies };

const options: BetterAuthOptions = { advanced: { ipAddress: ipAddressOptions } };

/** The client address behind the proxies, or null when the header chain has no untrusted hop. Used for rate limits only, never stored. */
export function clientIp(headers: Headers) {
  return getIP(headers, options);
}
