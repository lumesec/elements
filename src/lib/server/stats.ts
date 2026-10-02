import "server-only";

import { and, count, desc, eq, gte, isNotNull, like, lt, sql } from "drizzle-orm";

import { getDb, schema } from "@/db";

const { event, feedback, user, waitlist } = schema;

export type Range = 7 | 30 | 90;
export const RANGES: Range[] = [7, 30, 90];

export type Series = { date: string; value: number }[];
export type Ranked = { label: string; value: number; href?: string }[];

const DAY = 86_400_000;
const isoDay = (d: Date) => d.toISOString().slice(0, 10);

function fillDays(rows: { d: string; n: number }[], days: number): Series {
  const map = new Map(rows.map((r) => [r.d, r.n]));
  const out: Series = [];
  const start = new Date(Date.now() - (days - 1) * DAY);
  for (let i = 0; i < days; i++) {
    const day = isoDay(new Date(start.getTime() + i * DAY));
    out.push({ date: day, value: map.get(day) ?? 0 });
  }
  return out;
}

/** Everything the admin dashboard shows, for the last `days` days and the period before. */
export async function getStats(days: Range) {
  const db = await getDb();
  const now = Date.now();
  const since = new Date(now - days * DAY);
  const before = new Date(now - 2 * days * DAY);
  const inRange = gte(event.createdAt, since);

  const daily = async (type: string) => {
    const rows = await db
      .select({ d: sql<string>`to_char(date_trunc('day', ${event.createdAt}), 'YYYY-MM-DD')`, n: count() })
      .from(event)
      .where(and(eq(event.type, type), inRange))
      .groupBy(sql`1`);
    return fillDays(rows.map((r) => ({ d: r.d, n: Number(r.n) })), days);
  };

  const total = async (types: string[], from: Date, to?: Date) => {
    const conds = [sql`${event.type} in (${sql.join(types.map((t) => sql`${t}`), sql`, `)})`, gte(event.createdAt, from)];
    if (to) conds.push(lt(event.createdAt, to));
    const [r] = await db.select({ n: count() }).from(event).where(and(...conds));
    return Number(r?.n ?? 0);
  };

  const ranked = async (column: typeof event.item | typeof event.path | typeof event.ref | typeof event.country | typeof event.device, where: ReturnType<typeof and>, limit = 8) => {
    const rows = await db
      .select({ label: column, value: count() })
      .from(event)
      .where(and(where, isNotNull(column)))
      .groupBy(column)
      .orderBy(desc(count()))
      .limit(limit);
    return rows.map((r) => ({ label: String(r.label), value: Number(r.value) }));
  };

  const [views, installs, copies] = await Promise.all([daily("page_view"), daily("registry_download"), daily("copy_install")]);

  const [viewsNow, viewsPrev, installsNow, installsPrev, copiesNow, copiesPrev] = await Promise.all([
    total(["page_view"], since),
    total(["page_view"], before, since),
    total(["registry_download"], since),
    total(["registry_download"], before, since),
    total(["copy_install", "copy_code", "copy_page"], since),
    total(["copy_install", "copy_code", "copy_page"], before, since),
  ]);

  const [topInstalls, topComponents, topPages, referrers, countries, devices, clients, searches] = await Promise.all([
    ranked(event.item, and(eq(event.type, "registry_download"), inRange, sql`${event.item} not like 'lumesec-%'`)),
    ranked(event.path, and(eq(event.type, "page_view"), inRange, like(event.path, "/components/%/%"))),
    ranked(event.path, and(eq(event.type, "page_view"), inRange)),
    ranked(event.ref, and(eq(event.type, "page_view"), inRange)),
    ranked(event.country, and(eq(event.type, "page_view"), inRange)),
    ranked(event.device, and(eq(event.type, "page_view"), inRange), 4),
    ranked(event.device, and(eq(event.type, "registry_download"), inRange), 4),
    ranked(event.item, and(eq(event.type, "search"), inRange)),
  ]);

  const [fb] = await db
    .select({ yes: sql<number>`count(*) filter (where ${feedback.helpful})`, no: sql<number>`count(*) filter (where not ${feedback.helpful})` })
    .from(feedback)
    .where(gte(feedback.createdAt, since));
  const notes = await db
    .select({ path: feedback.path, helpful: feedback.helpful, note: feedback.note, at: feedback.createdAt })
    .from(feedback)
    .where(and(isNotNull(feedback.note), gte(feedback.createdAt, since)))
    .orderBy(desc(feedback.createdAt))
    .limit(8);

  const [users] = await db.select({ n: count() }).from(user);
  const [newUsers] = await db.select({ n: count() }).from(user).where(gte(user.createdAt, since));
  const recentUsers = await db
    .select({ name: user.name, email: user.email, company: user.company, verified: user.emailVerified, role: user.role, at: user.createdAt })
    .from(user)
    .orderBy(desc(user.createdAt))
    .limit(6);
  const [list] = await db.select({ n: count() }).from(waitlist);

  return {
    days,
    series: { views, installs, copies },
    totals: {
      views: { now: viewsNow, prev: viewsPrev },
      installs: { now: installsNow, prev: installsPrev },
      copies: { now: copiesNow, prev: copiesPrev },
      users: { now: Number(users?.n ?? 0), added: Number(newUsers?.n ?? 0) },
      waitlist: Number(list?.n ?? 0),
      feedback: { yes: Number(fb?.yes ?? 0), no: Number(fb?.no ?? 0) },
    },
    ranked: {
      topInstalls: topInstalls.map((r) => ({ ...r, href: undefined })),
      topComponents: topComponents.map((r) => ({ ...r, href: r.label, label: r.label.replace(/^\/components\//, "") })),
      topPages: topPages.map((r) => ({ ...r, href: r.label })),
      referrers,
      countries,
      devices,
      clients,
      searches,
    },
    notes: notes.map((n) => ({ ...n, at: n.at.toISOString() })),
    recentUsers: recentUsers.map((u) => ({ ...u, at: u.at.toISOString() })),
  };
}

export type Stats = Awaited<ReturnType<typeof getStats>>;
