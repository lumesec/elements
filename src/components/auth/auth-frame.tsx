import type * as React from "react";

import { LumeSecMark } from "@/components/site/logo";

/** The sign-in and registration card: dot grid, crosshair corners, the mark, and a footer line. */
export function AuthFrame({ children, footer }: { children: React.ReactNode; footer: React.ReactNode }) {
  return (
    <div className="sl-page">
      <section className="sl-panel sl-open-top">
        <div className="sl-dot-grid relative grid min-h-[calc(100dvh-var(--header-height)-var(--banner-height))] place-items-center px-4 py-16">
          <div className="relative w-full max-w-[400px] rounded-2xl border border-border bg-background p-6 shadow-[var(--shadow-pop)] page-enter sm:p-8">
            <span className="sl-cross -top-1 -left-1" />
            <span className="sl-cross -top-1 -right-1" />
            <span className="sl-cross -bottom-1 -left-1" />
            <span className="sl-cross -right-1 -bottom-1" />
            <LumeSecMark className="h-6 w-auto" />
            <div className="mt-6">{children}</div>
            <p className="mt-6 border-t border-line pt-5 text-[13px] text-muted-foreground">{footer}</p>
          </div>
        </div>
      </section>
    </div>
  );
}
