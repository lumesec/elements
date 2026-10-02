import { and, eq, gte, isNull } from "drizzle-orm";

import { getDb, schema } from "@/db";
import { clientIp } from "@/lib/server/client-ip";
import { withinLimit } from "@/lib/server/throttle";

const NOTE_WINDOW_MS = 60 * 60 * 1000;
const cleanNote = (value: unknown) => (typeof value === "string" && value.trim() ? value.trim().slice(0, 1000) : null);
/** A site path; the admin page renders it as a link. */
const isSitePath = (value: unknown): value is string => typeof value === "string" && value.startsWith("/") && !value.startsWith("//");
const limited = (req: Request) => {
  const ip = clientIp(req.headers);
  return ip !== null && !withinLimit(`feedback:${ip}`, 30, 10 * 60 * 1000);
};

/** Records a vote ("Was this page helpful?"), optionally with a note. Returns the id so a note can follow. */
export async function POST(req: Request) {
  if (limited(req)) return new Response(null, { status: 429 });
  let body: { path?: unknown; helpful?: unknown; note?: unknown };
  try {
    body = await req.json();
  } catch {
    return new Response(null, { status: 400 });
  }
  if (!isSitePath(body.path) || typeof body.helpful !== "boolean") return new Response(null, { status: 400 });
  try {
    const db = await getDb();
    const [row] = await db
      .insert(schema.feedback)
      .values({ path: body.path.slice(0, 300), helpful: body.helpful, note: cleanNote(body.note) })
      .returning({ id: schema.feedback.id });
    return Response.json({ id: row?.id ?? null });
  } catch (err) {
    console.error("[feedback] insert failed", err);
    return new Response(null, { status: 500 });
  }
}

/** Adds a note to a vote made in the last hour that has none yet, so a vote is never counted twice. */
export async function PATCH(req: Request) {
  if (limited(req)) return new Response(null, { status: 429 });
  let body: { id?: unknown; note?: unknown };
  try {
    body = await req.json();
  } catch {
    return new Response(null, { status: 400 });
  }
  const note = cleanNote(body.note);
  if (typeof body.id !== "number" || !Number.isInteger(body.id) || !note) return new Response(null, { status: 400 });
  try {
    const db = await getDb();
    const { feedback } = schema;
    await db
      .update(feedback)
      .set({ note })
      .where(and(eq(feedback.id, body.id), isNull(feedback.note), gte(feedback.createdAt, new Date(Date.now() - NOTE_WINDOW_MS))));
    return new Response(null, { status: 204 });
  } catch (err) {
    console.error("[feedback] note failed", err);
    return new Response(null, { status: 500 });
  }
}
