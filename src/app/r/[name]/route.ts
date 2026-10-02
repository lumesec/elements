import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { after } from "next/server";

import { clientOf, recordEvent } from "@/lib/server/events";

const NAME = /^[a-z0-9][a-z0-9-]*\.json$/;

/**
 * shadcn registry items. Served through a route (not /public) so every install is counted
 * and pro items can require a key. Responses are cached at the edge.
 */
export async function GET(req: Request, ctx: { params: Promise<{ name: string }> }) {
  const { name } = await ctx.params;
  if (!NAME.test(name)) return Response.json({ error: "Not found" }, { status: 404 });

  let body: string;
  try {
    body = await readFile(join(process.cwd(), ".registry/r", name), "utf8");
  } catch {
    return Response.json({ error: `Item ${name.replace(/\.json$/, "")} is not in the LumeSec Elements registry.` }, { status: 404 });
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

  return new Response(body, {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Access-Control-Allow-Origin": "*",
      // browser cache only, so each CLI install reaches the route and is counted
      "Cache-Control": "public, max-age=60",
    },
  });
}
