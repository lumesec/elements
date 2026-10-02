"use client";

import * as React from "react";

import { cn } from "@/lib/utils";

const CMD = "npx shadcn@latest add @lumesec/hf-gauge";
const OUTPUT: { text: string; tone?: "ok" | "muted" | "path" }[] = [
  { text: "✔ Checking registry.", tone: "ok" },
  { text: "✔ Resolving @lumesec/hf-gauge and 2 dependencies.", tone: "ok" },
  { text: "✔ Created 6 files:", tone: "ok" },
  { text: "  - lib/lumesec/pixel.js", tone: "path" },
  { text: "  - lib/lumesec/react.ts", tone: "path" },
  { text: "  - components/lumesec/hf-gauge.element.js", tone: "path" },
  { text: "  - components/lumesec/hf-gauge.tsx", tone: "path" },
  { text: "ℹ Gauge docs: elements.lumesec.ai/components/pixel-hd/gauge", tone: "muted" },
];

/** Types the install command once it is visible, then prints the CLI output line by line. */
export function TerminalDemo({ className }: { className?: string }) {
  const ref = React.useRef<HTMLDivElement>(null);
  const [typed, setTyped] = React.useState(0);
  const [lines, setLines] = React.useState(0);
  const [started, setStarted] = React.useState(false);

  React.useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setTyped(CMD.length);
      setLines(OUTPUT.length);
      return;
    }
    const io = new IntersectionObserver((es) => es.some((e) => e.isIntersecting) && (setStarted(true), io.disconnect()), { threshold: 0.4 });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  React.useEffect(() => {
    if (!started) return;
    if (typed < CMD.length) {
      const id = window.setTimeout(() => setTyped((t) => t + 1), typed === 0 ? 300 : 24 + Math.random() * 40);
      return () => clearTimeout(id);
    }
    if (lines < OUTPUT.length) {
      const id = window.setTimeout(() => setLines((l) => l + 1), lines === 0 ? 420 : lines < 3 ? 260 : 90);
      return () => clearTimeout(id);
    }
  }, [started, typed, lines]);

  const done = typed >= CMD.length;
  return (
    <div ref={ref} className={cn("overflow-hidden rounded-xl border border-border bg-[var(--code-bg)] font-mono text-[12.5px] leading-[1.75]", className)}>
      <div className="flex h-9 items-center gap-2 border-b border-border px-3.5">
        <span className="flex gap-1.5" aria-hidden>
          <span className="size-2.5 rounded-full bg-border" />
          <span className="size-2.5 rounded-full bg-border" />
          <span className="size-2.5 rounded-full bg-border" />
        </span>
        <span className="ml-2 text-[11px] text-muted-foreground">~/app</span>
      </div>
      <div className="min-h-[248px] overflow-x-auto px-4 py-3.5" aria-label={`Terminal: ${CMD}`}>
        <p className="whitespace-pre-wrap break-all">
          <span className="text-muted-foreground">$ </span>
          {CMD.slice(0, typed)}
          {!done || lines === 0 ? <span className="ml-px inline-block h-[1.1em] w-[7px] translate-y-[3px] animate-[sl-caret_1s_steps(1)_infinite] bg-foreground" aria-hidden /> : null}
        </p>
        {OUTPUT.slice(0, lines).map((l, i) => (
          <p key={i} className={cn("animate-[sl-fade_.25s_ease] whitespace-pre", l.tone === "ok" ? "text-foreground" : l.tone === "path" ? "text-muted-foreground" : "text-muted-foreground")}>
            {l.tone === "ok" ? (
              <>
                <span className="text-success">{l.text.slice(0, 1)}</span>
                {l.text.slice(1)}
              </>
            ) : (
              l.text
            )}
          </p>
        ))}
      </div>
    </div>
  );
}
