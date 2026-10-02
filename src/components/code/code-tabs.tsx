"use client";

import * as React from "react";

import { cn } from "@/lib/utils";

const EVENT = "elements:tabs";

/** Shared choice across every tab group with the same `group` (e.g. the package manager). */
function useSyncedChoice(group: string | undefined, values: string[], initial: string) {
  const [value, setValue] = React.useState(initial);
  React.useEffect(() => {
    if (!group) return;
    try {
      const stored = localStorage.getItem(`tabs:${group}`);
      if (stored && values.includes(stored)) setValue(stored);
    } catch {}
    const on = (e: Event) => {
      const d = (e as CustomEvent<{ group: string; value: string }>).detail;
      if (d.group === group && values.includes(d.value)) setValue(d.value);
    };
    window.addEventListener(EVENT, on);
    return () => window.removeEventListener(EVENT, on);
  }, [group, values]);
  const set = React.useCallback(
    (v: string) => {
      setValue(v);
      if (!group) return;
      try {
        localStorage.setItem(`tabs:${group}`, v);
      } catch {}
      window.dispatchEvent(new CustomEvent(EVENT, { detail: { group, value: v } }));
    },
    [group],
  );
  return [value, set] as const;
}

export type TabItem = { value: string; label: React.ReactNode; content: React.ReactNode; aside?: React.ReactNode };

/** Tabs with a sliding underline; panels are rendered on the server and only toggled here. */
export function CodeTabs({ items, group, className, variant = "line", headerRight }: { items: TabItem[]; group?: string; className?: string; variant?: "line" | "pill"; headerRight?: React.ReactNode }) {
  const values = React.useMemo(() => items.map((i) => i.value), [items]);
  const [value, setValue] = useSyncedChoice(group, values, items[0]?.value ?? "");
  const listRef = React.useRef<HTMLDivElement>(null);
  const [bar, setBar] = React.useState({ x: 0, w: 0 });
  const id = React.useId();

  React.useLayoutEffect(() => {
    const list = listRef.current;
    const i = values.indexOf(value);
    const el = list?.querySelectorAll<HTMLElement>("[role=tab]")[i];
    if (el) setBar({ x: el.offsetLeft, w: el.offsetWidth });
  }, [value, values]);

  const active = items.find((i) => i.value === value) ?? items[0];
  return (
    <div className={className}>
      <div className="flex items-center justify-between gap-2 border-b border-border">
        <div
          ref={listRef}
          role="tablist"
          className="relative flex items-center gap-1"
          onKeyDown={(e) => {
            const i = values.indexOf(value);
            if (e.key === "ArrowRight") setValue(values[(i + 1) % values.length]);
            if (e.key === "ArrowLeft") setValue(values[(i - 1 + values.length) % values.length]);
          }}
        >
          {items.map((it) => (
            <button
              key={it.value}
              type="button"
              role="tab"
              id={`${id}-${it.value}`}
              aria-selected={it.value === value}
              aria-controls={`${id}-panel`}
              tabIndex={it.value === value ? 0 : -1}
              onClick={() => setValue(it.value)}
              className={cn(
                "relative flex h-9 items-center gap-1.5 px-2 font-mono text-[12px] transition-colors",
                it.value === value ? "text-foreground" : "text-muted-foreground hover:text-foreground",
                variant === "pill" && "h-8",
              )}
            >
              {it.label}
            </button>
          ))}
          <span
            aria-hidden
            className="pointer-events-none absolute -bottom-px left-0 h-px bg-foreground transition-[transform,width] duration-300 ease-[var(--ease-expo)]"
            style={{ transform: `translateX(${bar.x}px)`, width: bar.w }}
          />
        </div>
        <div className="flex items-center gap-1 pr-1">
          {active?.aside}
          {headerRight}
        </div>
      </div>
      <div role="tabpanel" id={`${id}-panel`} aria-labelledby={`${id}-${active?.value}`}>
        {active?.content}
      </div>
    </div>
  );
}
