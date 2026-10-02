import { isAdmin } from "@/lib/auth";
import { getHiddenNav } from "@/lib/nav";

export const dynamic = "force-dynamic";

/** Navigation entries of the hidden collections. Signed-in admins only; everyone else gets a 404. */
export async function GET() {
  if (!(await isAdmin())) return Response.json({ error: "Not found" }, { status: 404 });
  return Response.json({ collections: getHiddenNav() }, { headers: { "Cache-Control": "private, no-store", "X-Robots-Tag": "noindex" } });
}
