import { getDb, schema } from "@/db";
import { getSession } from "@/lib/auth";

/** Join the Elements Pro list with the signed-in account's email. */
export async function POST() {
  const session = await getSession();
  if (!session) return Response.json({ error: "Sign in first." }, { status: 401 });
  const db = await getDb();
  await db
    .insert(schema.waitlist)
    .values({ email: session.user.email.toLowerCase(), userId: session.user.id })
    .onConflictDoNothing();
  return Response.json({ ok: true });
}
