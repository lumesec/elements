import { readFile } from "node:fs/promises";
import { join } from "node:path";

import { isAdmin } from "@/lib/auth";
import { hiddenElements } from "@/lib/catalog";
import { highlight } from "@/lib/highlight";
import { registryFiles } from "@/lib/registry-files";

// Served at /source/... for the files of the hidden collections (rewrite in next.config.ts); admins only.
export const dynamic = "force-dynamic";

const allowed = () => new Set(hiddenElements.flatMap((e) => registryFiles(e).flatMap((f) => (f.types ? [f.source, f.types] : [f.source]))));

/** Highlighted source of one registry file of a hidden collection, for the Manual install tab. */
export async function GET(_req: Request, ctx: { params: Promise<{ path: string[] }> }) {
  const { path } = await ctx.params;
  const rel = path.join("/");
  if (!allowed().has(rel) || !(await isAdmin())) return new Response("Not found", { status: 404 });
  // static "registry" prefix keeps file tracing to that folder
  const code = await readFile(join(process.cwd(), "registry", ...path.slice(1)), "utf8");
  const html = await highlight(code.replace(/\n+$/, ""), rel.endsWith(".tsx") ? "tsx" : rel.endsWith(".js") ? "js" : "ts");
  return Response.json({ code, html, lines: code.split("\n").length }, { headers: { "Cache-Control": "private, no-store" } });
}
