"use client";

import * as React from "react";

import { useCopy } from "@/components/code/copy-button";
import { CheckIcon, CopyIcon } from "@/components/icons";
import { track } from "@/lib/track";
import { cn } from "@/lib/utils";

const PMS = [
  { id: "npm", run: "npx" },
  { id: "pnpm", run: "pnpm dlx" },
  { id: "yarn", run: "yarn dlx" },
  { id: "bun", run: "bunx --bun" },
];

/** One-line install command with a package-manager switch that remembers the choice. */
export function InstallChip({ item = "effort-slider", className }: { item?: string; className?: string }) {
  const [pm, setPm] = React.useState("npm");
  const { copied, copy } = useCopy();
  const listRef = React.useRef<HTMLDivElement>(null);
  const [bar, setBar] = React.useState({ x: 0, w: 0 });

  React.useEffect(() => {
    try {
      const v = localStorage.getItem("tabs:pm");
      if (v && PMS.some((p) => p.id === v)) setPm(v);
    } catch {}
  }, []);
  React.useLayoutEffect(() => {
    const el = listRef.current?.querySelector<HTMLElement>(`[data-pm="${pm}"]`);
    if (el) setBar({ x: el.offsetLeft, w: el.offsetWidth });
  }, [pm]);

  const run = PMS.find((p) => p.id === pm)!.run;
  const cmd = `${run} shadcn@latest add @lumesec/${item}`;

  return (
    <div className={cn("overflow-hidden rounded-xl border border-border bg-surface/70 backdrop-blur", className)}>
      <div ref={listRef} className="relative flex items-center gap-1 border-b border-border px-2">
        {PMS.map((p) => (
          <button
            key={p.id}
            type="button"
            data-pm={p.id}
            onClick={() => {
              setPm(p.id);
              try {
                localStorage.setItem("tabs:pm", p.id);
              } catch {}
            }}
            aria-pressed={pm === p.id}
            className={cn("h-8 px-2 font-mono text-[11.5px] transition-colors", pm === p.id ? "text-foreground" : "text-muted-foreground hover:text-foreground")}
          >
            {p.id}
          </button>
        ))}
        <span aria-hidden className="absolute -bottom-px left-0 h-px bg-foreground transition-[transform,width] duration-300 ease-[var(--ease-expo)]" style={{ transform: `translateX(${bar.x}px)`, width: bar.w }} />
      </div>
      <button
        type="button"
        onClick={() => {
          copy(cmd);
          track("copy_install", item, { source: "home" });
        }}
        className="group/cmd flex w-full items-center gap-3 px-3.5 py-3 text-left"
        aria-label={`Copy: ${cmd}`}
      >
        <span className="font-mono text-[13px] text-muted-foreground">$</span>
        <span className="min-w-0 flex-1 truncate font-mono text-[13px]">
          <span className="text-muted-foreground">{run} shadcn@latest add </span>
          <span className="text-foreground">@lumesec/{item}</span>
        </span>
        <span className="relative flex size-6 items-center justify-center text-muted-foreground transition-colors group-hover/cmd:text-foreground">
          <CopyIcon size={14} className={cn("transition-all duration-300", copied ? "scale-50 opacity-0" : "opacity-100")} />
          <CheckIcon size={14} className={cn("absolute text-success transition-all duration-300", copied ? "scale-100 opacity-100" : "scale-50 opacity-0")} />
        </span>
      </button>
    </div>
  );
}
