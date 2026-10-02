import { after } from "next/server";

import { clientIp } from "@/lib/server/client-ip";
import { recordEvent } from "@/lib/server/events";
import { withinLimit } from "@/lib/server/throttle";

export async function POST(req: Request) {
  const ip = clientIp(req.headers);
  // dropped quietly: the client never retries an event
  if (ip && !withinLimit(`track:${ip}`, 300, 10 * 60 * 1000)) return new Response(null, { status: 204 });
  const text = await req.text();
  if (text.length > 4000) return new Response(null, { status: 413 });
  let body: { type?: string; item?: unknown; path?: unknown; ref?: unknown; meta?: unknown };
  try {
    body = JSON.parse(text);
  } catch {
    return new Response(null, { status: 400 });
  }
  if (typeof body.type !== "string") return new Response(null, { status: 400 });
  const headers = new Headers(req.headers);
  after(() => recordEvent({ type: body.type!, item: body.item, path: body.path, ref: body.ref, meta: body.meta, headers }));
  return new Response(null, { status: 204 });
}
