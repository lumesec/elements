import type * as React from "react";

/** Plain long-form page in the Screen Line frame (imprint, privacy). */
export function LegalPage({ eyebrow, title, updated, children }: { eyebrow: string; title: string; updated: string; children: React.ReactNode }) {
  return (
    <div className="sl-page">
      <section className="sl-panel sl-open-top">
        <div className="px-4 pt-14 pb-10 sm:px-8 sm:pt-20">
          <p className="sl-eyebrow">
            <span className="text-foreground">{eyebrow}</span>
            <span data-sep />
            <span>Updated {updated}</span>
          </p>
          <h1 className="mt-5 text-[clamp(40px,6vw,72px)] leading-[0.95] font-medium tracking-[-0.05em]">{title}</h1>
        </div>
      </section>
      <section className="sl-panel">
        <div className="prose max-w-[760px] px-4 py-12 sm:px-8">{children}</div>
      </section>
      <div className="h-16 border-x border-border" aria-hidden />
    </div>
  );
}
