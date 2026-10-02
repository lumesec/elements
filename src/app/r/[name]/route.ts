import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { after } from "next/server";

import { isAdmin } from "@/lib/auth";
import { clientOf, recordEvent } from "@/lib/server/events";

const NAME = /^[a-z0-9][a-z0-9-]*\.json$/;

/**
 * shadcn registry items. Served through a route (not /public) so every install is counted
 * and pro items can require a key. Responses carry an ETag and must be revalidated, so a
 * release is visible at once and an unchanged item costs a 304.
 */
export async function GET(req: Request, ctx: { params: Promise<{ name: string }> }) {
  const { name } = await ctx.params;
  if (!NAME.test(name)) return Response.json({ error: "Not found" }, { status: 404 });

  const missing = () => Response.json({ error: `Item ${name.replace(/\.json$/, "")} is not in the LumeSec Elements registry.` }, { status: 404 });
  let body: string;
  try {
    body = await readFile(join(process.cwd(), ".registry/r", name), "utf8");
  } catch {
    // items of hidden collections exist only for a signed-in admin; everyone else gets the same 404
    try {
      body = await readFile(join(process.cwd(), ".registry/hidden", name), "utf8");
    } catch {
      return missing();
    }
    if (!(await isAdmin())) return missing();
    return new Response(body, { headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "private, no-store", "X-Robots-Tag": "noindex" } });
  }

  const item = JSON.parse(body) as { meta?: { tier?: string } };
  if (item.meta?.tier === "pro") {
    const auth = req.headers.get("authorization") ?? "";
    // Pro items are served to holders of a licence key. Keys arrive with Elements Pro.
    if (!auth.startsWith("Bearer ")) {
      return Response.json({ error: "This is an Elements Pro item. Add your licence key to components.json." }, { status: 401 });
    }
  }

  const headers = new Headers(req.headers);
  after(() =>
    recordEvent({
      type: "registry_download",
      item: name.replace(/\.json$/, ""),
      path: `/r/${name}`,
      headers,
      device: clientOf(headers.get("user-agent")),
    }),
  );

  const etag = `"${createHash("sha1").update(body).digest("base64url").slice(0, 16)}"`;
  const cache = {
    "Access-Control-Allow-Origin": "*",
    // revalidated on every request: each CLI install reaches the route and is counted, and the index and
    // items never lag behind a release
    "Cache-Control": "public, no-cache",
    ETag: etag,
  };
  if (req.headers.get("if-none-match") === etag) return new Response(null, { status: 304, headers: cache });

  return new Response(body, {
    headers: { "Content-Type": "application/json; charset=utf-8", ...cache },
  });
}
