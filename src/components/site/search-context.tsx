"use client";

import dynamic from "next/dynamic";
import * as React from "react";

const CommandMenu = dynamic(() => import("@/components/site/command-menu").then((m) => m.CommandMenu), { ssr: false });

const SearchContext = React.createContext<{ open: () => void } | null>(null);

export function SearchProvider({ children }: { children: React.ReactNode }) {
  const [open, setOpen] = React.useState(false);
  const [loaded, setLoaded] = React.useState(false);

  React.useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.key === "k" && (e.metaKey || e.ctrlKey)) || (e.key === "/" && !isTyping(e))) {
        e.preventDefault();
        setLoaded(true);
        setOpen((v) => !v);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const value = React.useMemo(
    () => ({
      open: () => {
        setLoaded(true);
        setOpen(true);
      },
    }),
    [],
  );

  return (
    <SearchContext.Provider value={value}>
      {children}
      {loaded && <CommandMenu open={open} onOpenChange={setOpen} />}
    </SearchContext.Provider>
  );
}

function isTyping(e: KeyboardEvent) {
  const t = e.composedPath()[0] as HTMLElement | undefined;
  if (!t) return false;
  return t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName);
}

export function useSearch() {
  const ctx = React.useContext(SearchContext);
  if (!ctx) throw new Error("useSearch outside SearchProvider");
  return ctx;
}
