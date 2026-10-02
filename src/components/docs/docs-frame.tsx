"use client";

import { usePathname } from "next/navigation";
import * as React from "react";

import { CloseIcon } from "@/components/icons";
import { SidebarNav } from "@/components/docs/sidebar";
import { SubNav } from "@/components/docs/sub-nav";
import type { Nav } from "@/lib/nav";
import { useAdminNav } from "@/lib/use-admin-nav";

/** Sub-navigation, the sidebar column and its mobile drawer around the docs pages. */
export function DocsFrame({ nav: publicNav, children }: { nav: Nav; children: React.ReactNode }) {
  // a signed-in admin also sees the hidden collections
  const hidden = useAdminNav();
  const nav = React.useMemo(() => (hidden.length ? { ...publicNav, collections: [...publicNav.collections, ...hidden] } : publicNav), [publicNav, hidden]);
  const [drawer, setDrawer] = React.useState(false);
  const pathname = usePathname();
  React.useEffect(() => setDrawer(false), [pathname]);
  React.useEffect(() => {
    if (!drawer) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setDrawer(false);
    window.addEventListener("keydown", onKey);
    document.documentElement.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.documentElement.style.overflow = "";
    };
  }, [drawer]);

  const cols = publicNav.collections.map((c) => ({ slug: c.slug, title: c.title, count: c.count }));

  return (
    <>
      <SubNav collections={cols} onMenu={() => setDrawer(true)} />
      <div className="sl-page">
        <div className="relative grid border-x border-border lg:grid-cols-[264px_minmax(0,1fr)]">
          <aside
            aria-label="Documentation"
            className="sticky top-[calc(var(--header-height)+var(--subnav-height))] hidden h-[calc(100dvh-var(--header-height)-var(--subnav-height))] border-r border-border lg:block"
          >
            <SidebarNav nav={nav} />
          </aside>
          {/* full-bleed hairlines inside the content stop at the sidebar and the page rail */}
          <div className="min-w-0 overflow-x-clip">{children}</div>
        </div>
      </div>
      {drawer && (
        <div className="fixed inset-0 z-[60] lg:hidden" role="dialog" aria-modal="true" aria-label="Documentation navigation">
          <button type="button" aria-label="Close navigation" className="absolute inset-0 bg-background/70 backdrop-blur-sm animate-[sl-fade_.2s_ease]" onClick={() => setDrawer(false)} />
          <div className="absolute inset-y-0 left-0 flex w-[min(320px,86vw)] flex-col border-r border-border bg-background shadow-[var(--shadow-pop)] animate-[sl-fade-up_.3s_var(--ease-expo)]">
            <div className="flex h-12 items-center justify-between border-b border-border px-4">
              <span className="font-mono text-[12px] text-muted-foreground">Navigation</span>
              <button type="button" aria-label="Close navigation" onClick={() => setDrawer(false)} className="inline-flex size-8 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted/60">
                <CloseIcon />
              </button>
            </div>
            <div className="min-h-0 flex-1">
              <SidebarNav nav={nav} onNavigate={() => setDrawer(false)} />
            </div>
          </div>
        </div>
      )}
    </>
  );
}
