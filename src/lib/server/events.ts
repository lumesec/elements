import "server-only";

import { getDb, schema } from "@/db";

const BOT = /bot|crawl|spider|slurp|preview|facebookexternalhit|headless|lighthouse|pingdom|monitor|curl|wget|python|httpclient/i;

export const EVENT_TYPES = new Set([
  "page_view",
  "copy_code",
  "copy_install",
  "copy_page",
  "open_in",
  "feedback",
  "preview_action",
  "search",
  "registry_download",
  "cdn_download",
]);

export function deviceOf(ua: string | null) {
  if (!ua) return "unknown";
  if (BOT.test(ua)) return "bot";
  if (/ipad|tablet/i.test(ua)) return "tablet";
  if (/mobi|android|iphone/i.test(ua)) return "mobile";
  return "desktop";
}

/** The shadcn CLI and other tools fetch registry items; count them as a separate client. */
export function clientOf(ua: string | null) {
  if (!ua) return "unknown";
  if (/shadcn/i.test(ua)) return "shadcn";
  if (/node|undici/i.test(ua)) return "node";
  return deviceOf(ua);
}

const clip = (v: unknown, n: number) => (typeof v === "string" && v.length ? v.slice(0, n) : null);

export async function recordEvent(input: {
  type: string;
  item?: unknown;
  path?: unknown;
  ref?: unknown;
  meta?: unknown;
  headers: Headers;
  device?: string;
}) {
  if (!EVENT_TYPES.has(input.type)) return;
  const ua = input.headers.get("user-agent");
  const device = input.device ?? deviceOf(ua);
  if (device === "bot") return;
  const meta = input.meta && typeof input.meta === "object" && !Array.isArray(input.meta) ? Object.fromEntries(Object.entries(input.meta as Record<string, unknown>).slice(0, 8).map(([k, v]) => [k.slice(0, 32), typeof v === "string" ? v.slice(0, 120) : v])) : null;
  try {
    const db = await getDb();
    await db.insert(schema.event).values({
      type: input.type,
      item: clip(input.item, 120),
      path: clip(input.path, 300),
      ref: clip(input.ref, 120),
      country: clip(input.headers.get("x-vercel-ip-country") ?? input.headers.get("cf-ipcountry"), 2),
      device,
      meta,
    });
  } catch (err) {
    console.error("[events] insert failed", err);
  }
}
