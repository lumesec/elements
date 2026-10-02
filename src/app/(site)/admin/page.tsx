import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { AreaChart, BarList, StatTile } from "@/components/admin/charts";
import { getSession, isAdmin } from "@/lib/auth";
import { getStats, type Range, RANGES } from "@/lib/server/stats";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Statistics", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

function Panel({ title, note, children, className }: { title: string; note?: string; children: React.ReactNode; className?: string }) {
  return (
    <section className={cn("bg-background p-5 sm:p-6", className)}>
      <header className="mb-4 flex items-baseline justify-between gap-3">
        <h2 className="text-[15px] font-medium">{title}</h2>
        {note && <span className="font-mono text-[11px] text-muted-foreground">{note}</span>}
      </header>
      {children}
    </section>
  );
}

export default async function AdminPage({ searchParams }: { searchParams: Promise<{ days?: string }> }) {
  const session = await getSession();
  if (!session) redirect("/sign-in?next=/admin");
  if (!(await isAdmin())) redirect("/account");

  const sp = await searchParams;
  const days = (RANGES.includes(Number(sp.days) as Range) ? Number(sp.days) : 30) as Range;
  const s = await getStats(days);
  const fbTotal = s.totals.feedback.yes + s.totals.feedback.no;

  return (
    <div className="sl-page">
      <section className="sl-panel sl-open-top">
        <div className="flex flex-col gap-6 px-4 pt-12 pb-8 sm:flex-row sm:items-end sm:justify-between sm:px-8">
          <div>
            <p className="sl-eyebrow">
              <span className="text-foreground">Admin</span>
              <span data-sep />
              <span>Statistics</span>
              <span data-sep />
              <span>cookieless, no personal data</span>
            </p>
            <h1 className="mt-4 text-[44px] leading-none font-medium tracking-[-0.04em]">Statistics</h1>
          </div>
          <nav aria-label="Time range" className="flex items-center gap-1 rounded-full border border-border p-1">
            {RANGES.map((r) => (
              <Link
                key={r}
                href={`/admin?days=${r}`}
                aria-current={r === days ? "page" : undefined}
                className={cn("rounded-full px-3 py-1 font-mono text-[12px] transition-colors", r === days ? "bg-foreground text-background" : "text-muted-foreground hover:text-foreground")}
              >
                {r} days
              </Link>
            ))}
          </nav>
        </div>
      </section>

      <section className="sl-panel">
        <div className="grid gap-px bg-border sm:grid-cols-2 lg:grid-cols-5">
          <StatTile label="Page views" value={s.totals.views.now} prev={s.totals.views.prev} days={days} />
          <StatTile label="Registry installs" value={s.totals.installs.now} prev={s.totals.installs.prev} days={days} />
          <StatTile label="Copies" value={s.totals.copies.now} prev={s.totals.copies.prev} days={days} />
          <StatTile label="Accounts" value={s.totals.users.now} days={days} note={`${s.totals.users.added} new in ${days} days`} />
          <StatTile label="Pro waitlist" value={s.totals.waitlist} days={days} note={fbTotal ? `${Math.round((s.totals.feedback.yes / fbTotal) * 100)}% found pages helpful` : "No page feedback yet"} />
        </div>
      </section>

      <div className="sl-stripe" aria-hidden />

      <section className="sl-panel">
        <div className="grid gap-px bg-border lg:grid-cols-3">
          <Panel title="Page views" note="per day">
            <AreaChart title="Page views per day" data={s.series.views} />
          </Panel>
          <Panel title="Registry installs" note="per day">
            <AreaChart title="Registry installs per day" data={s.series.installs} />
          </Panel>
          <Panel title="Install commands copied" note="per day">
            <AreaChart title="Install commands copied per day" data={s.series.copies} />
          </Panel>
        </div>
      </section>

      <div className="sl-stripe" aria-hidden />

      <section className="sl-panel">
        <div className="grid gap-px bg-border md:grid-cols-2 xl:grid-cols-3">
          <Panel title="Most installed" note="registry items">
            <BarList items={s.ranked.topInstalls} />
          </Panel>
          <Panel title="Most viewed components" note="page views">
            <BarList items={s.ranked.topComponents} />
          </Panel>
          <Panel title="Top pages" note="page views">
            <BarList items={s.ranked.topPages} />
          </Panel>
          <Panel title="Referrers" note="host only">
            <BarList items={s.ranked.referrers} empty="No external referrers yet." />
          </Panel>
          <Panel title="Countries" note="from the edge, when present">
            <BarList items={s.ranked.countries} empty="No country data. It is set by the hosting edge." />
          </Panel>
          <Panel title="Searches" note="gallery filter">
            <BarList items={s.ranked.searches} empty="No searches yet." />
          </Panel>
          <Panel title="Devices" note="page views">
            <BarList items={s.ranked.devices} />
          </Panel>
          <Panel title="Install clients" note="registry requests">
            <BarList items={s.ranked.clients} />
          </Panel>
          <Panel title="Recent sign-ups">
            {s.recentUsers.length ? (
              <ul className="divide-y divide-line text-[13px]">
                {s.recentUsers.map((u) => (
                  <li key={u.email} className="flex items-center justify-between gap-3 py-2">
                    <span className="min-w-0">
                      <span className="block truncate">
                        {u.name}
                        {u.company && <span className="text-muted-foreground"> · {u.company}</span>}
                      </span>
                      <span className="block truncate font-mono text-[11px] text-muted-foreground">{u.email}</span>
                    </span>
                    <span className="shrink-0 text-right font-mono text-[11px] text-muted-foreground">
                      {u.role === "admin" ? "admin · " : ""}
                      {u.at.slice(0, 10)}
                      {!u.verified && <span className="block">not activated</span>}
                    </span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="py-6 text-center font-mono text-[12px] text-muted-foreground">No accounts yet.</p>
            )}
          </Panel>
        </div>
      </section>

      <div className="sl-stripe" aria-hidden />

      <section className="sl-panel">
        <Panel title="Page feedback" note={`${s.totals.feedback.yes} yes · ${s.totals.feedback.no} no`}>
          {s.notes.length ? (
            <ul className="divide-y divide-line">
              {s.notes.map((n, i) => (
                <li key={i} className="grid gap-1 py-3 sm:grid-cols-[220px_1fr_auto] sm:gap-6">
                  <Link href={n.path} className="truncate font-mono text-[12px] text-muted-foreground hover:text-foreground">
                    {n.path}
                  </Link>
                  <p className={cn("text-[13.5px]", !n.note && "text-muted-foreground")}>{n.note ?? "No note"}</p>
                  <span className="font-mono text-[11px] text-muted-foreground">
                    {n.helpful ? "Helpful" : "Not helpful"} · {n.at.slice(0, 10)}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p className="py-6 text-center font-mono text-[12px] text-muted-foreground">No page feedback in this range.</p>
          )}
        </Panel>
      </section>
      <div className="h-16 border-x border-border" aria-hidden />
    </div>
  );
}
