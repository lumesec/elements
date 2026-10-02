import { eq } from "drizzle-orm";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { JoinWaitlist, ProfileForm, SignOutButton } from "@/components/auth/account-actions";
import { ArrowRightIcon, CheckIcon } from "@/components/icons";
import { getDb, schema } from "@/db";
import { getSession, isAdmin } from "@/lib/auth";

export const metadata: Metadata = { title: "Account", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

export default async function AccountPage({ searchParams }: { searchParams: Promise<{ welcome?: string }> }) {
  const session = await getSession();
  if (!session) redirect("/sign-in?next=/account");
  const { welcome } = await searchParams;
  const db = await getDb();
  const [row] = await db.select().from(schema.waitlist).where(eq(schema.waitlist.email, session.user.email.toLowerCase()));
  const admin = await isAdmin();
  const { name, email, company } = session.user;

  return (
    <div className="sl-page">
      <section className="sl-panel sl-open-top">
        <div className="flex flex-col gap-6 px-4 pt-12 pb-10 sm:flex-row sm:items-end sm:justify-between sm:px-8">
          <div className="min-w-0">
            <p className="sl-eyebrow">
              <span className="text-foreground">Account</span>
              <span data-sep />
              <span className="truncate">{email}</span>
            </p>
            <h1 className="mt-4 text-[44px] leading-none font-medium tracking-[-0.04em] break-words">{name}</h1>
            {company && <p className="mt-3 text-[15px] text-muted-foreground">{company}</p>}
          </div>
          <div className="flex items-center gap-2">
            {admin && (
              <Link href="/admin" className="group/a inline-flex h-9 items-center gap-1.5 rounded-lg bg-muted px-3 text-[13px] font-medium hover:bg-muted/70">
                Statistics
                <ArrowRightIcon size={13} className="transition-transform group-hover/a:translate-x-0.5" />
              </Link>
            )}
            <SignOutButton />
          </div>
        </div>
      </section>
      {welcome === "1" && (
        <section className="sl-panel">
          <div role="status" className="flex items-start gap-3 px-4 py-4 sm:px-8">
            <CheckIcon size={15} className="mt-[3px] shrink-0 text-success" />
            <p className="text-[14px] leading-relaxed">
              <span className="font-medium">Welcome to LumeSec Elements.</span>{" "}
              <span className="text-muted-foreground">
                Your account is active and you are signed in. Next time, sign in with a link sent to <span className="break-all text-foreground">{email}</span>.
              </span>
            </p>
          </div>
        </section>
      )}
      <section className="sl-panel">
        <div className="grid gap-px bg-border md:grid-cols-2">
          <div className="bg-background p-6 sm:p-8">
            <p className="font-mono text-[11px] text-muted-foreground">Elements Pro</p>
            <h2 className="mt-3 text-[24px] font-medium tracking-[-0.02em]">Templates and composite blocks</h2>
            <p className="mt-2 max-w-[48ch] text-[14.5px] leading-relaxed text-muted-foreground">
              Application layouts built from these components: operations dashboards, admin consoles and AI workspaces. Pro items will install with a licence key; the free components stay free.
            </p>
            <div className="mt-6">
              <JoinWaitlist joined={Boolean(row)} />
            </div>
          </div>
          <div className="bg-background p-6 sm:p-8">
            <h2 className="font-mono text-[11px] font-normal text-muted-foreground">Your data</h2>
            <div className="mt-4">
              <ProfileForm name={name} company={company ?? ""} />
            </div>
            <dl className="mt-6 grid gap-3 border-t border-line pt-4 text-[14px]">
              <div className="flex justify-between gap-4 border-b border-line pb-3">
                <dt className="text-muted-foreground">Email</dt>
                <dd className="min-w-0 break-all text-right">{email}</dd>
              </div>
              <div className="flex justify-between gap-4 border-b border-line pb-3">
                <dt className="text-muted-foreground">Member since</dt>
                <dd className="font-mono text-[13px]">{new Date(session.user.createdAt).toISOString().slice(0, 10)}</dd>
              </div>
              <div className="flex justify-between gap-4">
                <dt className="text-muted-foreground">Role</dt>
                <dd>{admin ? "Admin" : "Member"}</dd>
              </div>
            </dl>
            <p className="mt-6 text-[12.5px] leading-relaxed text-muted-foreground">
              To change your email address or delete your account, write to{" "}
              <a href="mailto:hello@lumesec.ai" className="underline underline-offset-2">
                hello@lumesec.ai
              </a>
              .
            </p>
          </div>
        </div>
      </section>
      <div className="h-16 border-x border-border" aria-hidden />
    </div>
  );
}
