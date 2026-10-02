import Link from "next/link";

import { ArrowRightIcon, LockIcon } from "@/components/icons";

/** Shown in place of install and usage code for Elements Pro items. */
export function LockedCode({ title }: { title: string }) {
  return (
    <div className="not-prose sl-hatch relative my-5 overflow-hidden rounded-xl border border-border">
      <div className="m-3 flex flex-col items-start gap-3 rounded-lg border border-border bg-background p-5 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-3">
          <span className="mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-lg border border-border text-muted-foreground">
            <LockIcon size={15} />
          </span>
          <div>
            <p className="text-[14.5px] font-medium">{title} is part of Elements Pro</p>
            <p className="mt-1 text-[13px] text-muted-foreground">The preview is free to try. Source and registry access come with a Pro licence key.</p>
          </div>
        </div>
        <Link href="/account" className="group/l inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg bg-primary px-3 text-[13px] font-medium text-primary-foreground hover:opacity-90">
          Join the list
          <ArrowRightIcon size={13} className="transition-transform group-hover/l:translate-x-0.5" />
        </Link>
      </div>
    </div>
  );
}
