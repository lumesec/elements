import { after } from "next/server";

import { getDb, schema } from "@/db";

export async function POST(req: Request) {
  let body: { path?: unknown; helpful?: unknown; note?: unknown };
  try {
    body = await req.json();
  } catch {
    return new Response(null, { status: 400 });
  }
  if (typeof body.path !== "string" || typeof body.helpful !== "boolean") return new Response(null, { status: 400 });
  const path = body.path.slice(0, 300);
  const note = typeof body.note === "string" && body.note.trim() ? body.note.trim().slice(0, 1000) : null;
  after(async () => {
    try {
      const db = await getDb();
      await db.insert(schema.feedback).values({ path, helpful: body.helpful as boolean, note });
    } catch (err) {
      console.error("[feedback] insert failed", err);
    }
  });
  return new Response(null, { status: 204 });
}
