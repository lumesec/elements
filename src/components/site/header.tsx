"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import * as React from "react";

import { ArrowRightIcon, BookIcon, CloseIcon, CollectionGlyph, GitHubIcon, GridIcon, LayersIcon, MenuIcon, SearchIcon } from "@/components/icons";
import { AccountButton } from "@/components/site/account-button";
import { BrandMenu } from "@/components/site/brand-menu";
import { useSearch } from "@/components/site/search-context";
import { ThemeToggle } from "@/components/site/theme";
import { site } from "@/config/site";
import { cn } from "@/lib/utils";

export type NavCollection = { slug: string; title: string; count: number };

type HeaderProps = {
  total: number;
  collections: NavCollection[];
};

const isActive = (pathname: string, href: string) => (href === "/" ? pathname === "/" : pathname === href || pathname.startsWith(`${href}/`));

/** Pill navigation with a highlight that glides to the hovered item and rests on the active one. */
function PillNav({ items }: { items: { href: string; label: string; count?: number; Icon: typeof GridIcon }[] }) {
  const pathname = usePathname();
  const listRef = React.useRef<HTMLDivElement>(null);
  const [hover, setHover] = React.useState<number | null>(null);
  const [box, setBox] = React.useState<{ x: number; w: number; on: boolean }>({ x: 0, w: 0, on: false });
  const activeIndex = items.findIndex((i) => isActive(pathname, i.href));
  const target = hover ?? (activeIndex >= 0 ? activeIndex : null);

  React.useLayoutEffect(() => {
    const list = listRef.current;
    if (!list) return;
    if (target === null) {
      setBox((b) => ({ ...b, on: false }));
      return;
    }
    const el = list.children[target + 1] as HTMLElement | undefined;
    if (!el) return;
    setBox({ x: el.offsetLeft, w: el.offsetWidth, on: true });
  }, [target, pathname]);

  return (
    <nav aria-label="Primary" className="hidden lg:block">
      <div
        ref={listRef}
        onMouseLeave={() => setHover(null)}
        className="relative flex items-center gap-0.5 rounded-full border border-border bg-card/80 p-1 shadow-[var(--shadow-drop-sm)]"
      >
        <span
          aria-hidden
          className={cn(
            "pointer-events-none absolute top-1 bottom-1 left-0 rounded-full bg-muted transition-[transform,width,opacity] duration-300 ease-[var(--ease-expo)]",
            box.on ? "opacity-100" : "opacity-0",
          )}
          style={{ transform: `translateX(${box.x}px)`, width: box.w }}
        />
        {items.map((item, i) => {
          const active = i === activeIndex;
          return (
            <Link
              key={item.href}
              href={item.href}
              onMouseEnter={() => setHover(i)}
              onFocus={() => setHover(i)}
              onBlur={() => setHover(null)}
              aria-current={active ? "page" : undefined}
              className={cn(
                "relative z-10 flex h-8 items-center gap-2 rounded-full px-3 text-[13.5px] font-medium tracking-[0.01em] transition-colors",
                active ? "text-foreground" : "text-muted-foreground hover:text-foreground",
              )}
            >
              <item.Icon size={15} />
              {item.label}
              {item.count !== undefined && (
                <span className="tabular rounded-[5px] bg-foreground px-1.5 py-px font-mono text-[10px] leading-4 text-background">{item.count}</span>
              )}
            </Link>
          );
        })}
      </div>
    </nav>
  );
}

function SearchButton() {
  const { open } = useSearch();
  const [mac, setMac] = React.useState(true);
  React.useEffect(() => setMac(/Mac|iPhone|iPad/.test(navigator.platform)), []);
  return (
    <>
      <button
        type="button"
        onClick={open}
        className="group hidden h-8 w-[200px] items-center gap-2 rounded-lg border border-border bg-surface/60 pr-1.5 pl-2.5 text-[13px] text-muted-foreground transition-[border-color,background-color] hover:border-input hover:bg-surface md:flex xl:w-[220px]"
      >
        <SearchIcon size={14} />
        <span className="flex-1 truncate text-left whitespace-nowrap">Search…</span>
        <span className="sl-kbd">{mac ? "⌘" : "Ctrl"}</span>
        <span className="sl-kbd -ml-1">K</span>
      </button>
      <button
        type="button"
        onClick={open}
        aria-label="Search"
        className="inline-flex size-8 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted/60 hover:text-foreground md:hidden"
      >
        <SearchIcon />
      </button>
    </>
  );
}

function MobileMenu({ collections, total }: { collections: NavCollection[]; total: number }) {
  const [open, setOpen] = React.useState(false);
  const pathname = usePathname();
  React.useEffect(() => setOpen(false), [pathname]);
  React.useEffect(() => {
    document.documentElement.style.overflow = open ? "hidden" : "";
    return () => {
      document.documentElement.style.overflow = "";
    };
  }, [open]);
  return (
    <div className="lg:hidden">
      <button
        type="button"
        aria-label={open ? "Close menu" : "Open menu"}
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className="inline-flex size-8 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted/60 hover:text-foreground"
      >
        {open ? <CloseIcon /> : <MenuIcon />}
      </button>
      {open && (
        <div className="fixed inset-x-0 top-[var(--header-height)] bottom-0 z-50 overflow-y-auto border-t border-border bg-background px-4 pt-4 pb-10 page-enter">
          <nav aria-label="Mobile" className="grid gap-1">
            {[
              { href: "/components", label: "Components", meta: String(total) },
              { href: "/docs", label: "Docs", meta: "" },
              { href: "/docs/installation", label: "Installation", meta: "" },
              { href: "/docs/changelog", label: "Changelog", meta: "" },
            ].map((l) => (
              <Link key={l.href} href={l.href} className="flex items-center justify-between rounded-lg px-3 py-3 text-[17px] font-medium hover:bg-muted/60">
                {l.label}
                <span className="font-mono text-[12px] text-muted-foreground">{l.meta}</span>
              </Link>
            ))}
          </nav>
          <p className="mt-6 px-3 font-mono text-[12px] text-muted-foreground">Collections</p>
          <div className="mt-2 grid gap-1">
            {collections.map((c) => (
              <Link key={c.slug} href={`/components/${c.slug}`} className="flex items-center gap-3 rounded-lg px-3 py-2.5 text-[15px] hover:bg-muted/60">
                <CollectionGlyph slug={c.slug} className="text-muted-foreground" />
                <span className="flex-1">{c.title}</span>
                <span className="tabular font-mono text-[12px] text-muted-foreground">{c.count}</span>
              </Link>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

export function Banner() {
  return (
    <div className="relative z-50 bg-foreground text-background">
      <Link
        href="/components/service-map"
        className="group mx-auto flex h-[var(--banner-height)] max-w-[var(--container)] items-center justify-center gap-2 px-4 text-[13px] font-medium"
      >
        <span className="font-mono text-[11px] opacity-60">New</span>
        <span className="h-3 w-px bg-background/25" aria-hidden />
        <span className="truncate">Service Map: 30 components for hosts, ports and routes</span>
        <ArrowRightIcon size={14} className="shrink-0 transition-transform duration-300 ease-[var(--ease-expo)] group-hover:translate-x-1" />
      </Link>
    </div>
  );
}

export function Header({ total, collections }: HeaderProps) {
  const items = [
    { href: "/components", label: "Components", count: total, Icon: GridIcon },
    { href: "/collections", label: "Collections", count: collections.length, Icon: LayersIcon },
    { href: "/docs", label: "Docs", Icon: BookIcon },
  ];
  return (
    <header className="sticky top-0 z-40 bg-background/80 px-2 backdrop-blur-xl supports-[backdrop-filter]:bg-background/70">
      <div className="relative mx-auto grid h-[var(--header-height)] max-w-[calc(var(--container)-16px)] grid-cols-[1fr_auto] lg:grid-cols-[1fr_auto_1fr] items-center gap-4 border-x border-border pr-2 pl-4 before:pointer-events-none before:absolute before:-left-[100vw] before:top-0 before:h-px before:w-[200vw] before:bg-border after:pointer-events-none after:absolute after:-left-[100vw] after:bottom-0 after:h-px after:w-[200vw] after:bg-border in-data-[layout=full]:max-w-none">
        <BrandMenu />
        <PillNav items={items} />
        <div className="flex items-center justify-end gap-1">
          <SearchButton />
          <a
            href={site.repo.url}
            target="_blank"
            rel="noopener noreferrer"
            aria-label="GitHub repository"
            className="hidden size-8 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted/60 hover:text-foreground sm:inline-flex"
          >
            <GitHubIcon />
          </a>
          <ThemeToggle />
          <span className="mx-1.5 hidden h-4 w-px bg-border sm:block" aria-hidden />
          <AccountButton />
          <MobileMenu collections={collections} total={total} />
        </div>
      </div>
    </header>
  );
}
