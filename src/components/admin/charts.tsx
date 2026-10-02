"use client";

import Link from "next/link";
import * as React from "react";

import { cn } from "@/lib/utils";

const fmt = (n: number) => n.toLocaleString("en-US");
const fmtDay = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-GB", { day: "2-digit", month: "short", timeZone: "UTC" });

/** A round upper bound for the y-axis. */
function niceMax(v: number) {
  if (v <= 4) return 4;
  const p = 10 ** Math.floor(Math.log10(v));
  const m = v / p;
  return (m <= 2 ? 2 : m <= 5 ? 5 : 10) * p;
}

/** Single-series daily area chart: one axis, crosshair and tooltip, arrow keys move the cursor. */
export function AreaChart({ title, data, height = 176 }: { title: string; data: { date: string; value: number }[]; height?: number }) {
  const wrap = React.useRef<HTMLDivElement>(null);
  const [w, setW] = React.useState(640);
  const [hover, setHover] = React.useState<number | null>(null);
  const id = React.useId();

  React.useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setW(Math.max(240, e.contentRect.width)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const padL = 36;
  const padR = 8;
  const padT = 10;
  const padB = 22;
  const max = niceMax(Math.max(0, ...data.map((d) => d.value)));
  const innerW = w - padL - padR;
  const innerH = height - padT - padB;
  const x = (i: number) => padL + (data.length <= 1 ? innerW / 2 : (i / (data.length - 1)) * innerW);
  const y = (v: number) => padT + innerH - (v / max) * innerH;
  const line = data.map((d, i) => `${i ? "L" : "M"}${x(i).toFixed(1)},${y(d.value).toFixed(1)}`).join("");
  const area = `${line}L${x(data.length - 1).toFixed(1)},${padT + innerH}L${x(0).toFixed(1)},${padT + innerH}Z`;
  const total = data.reduce((s, d) => s + d.value, 0);
  const h = hover !== null ? data[hover] : null;

  const pick = (clientX: number) => {
    const r = wrap.current!.getBoundingClientRect();
    const rel = Math.min(Math.max(clientX - r.left - padL, 0), innerW);
    setHover(Math.round((rel / innerW) * (data.length - 1)));
  };

  return (
    <figure className="m-0">
      <figcaption className="sr-only">
        {title}: {fmt(total)} over {data.length} days.
      </figcaption>
      <div
        ref={wrap}
        className="relative outline-none"
        tabIndex={0}
        role="img"
        aria-label={`${title}, ${data.length} days, total ${fmt(total)}. Use the arrow keys to read each day.`}
        onPointerMove={(e) => pick(e.clientX)}
        onPointerLeave={() => setHover(null)}
        onKeyDown={(e) => {
          if (e.key === "ArrowRight") setHover((v) => Math.min(data.length - 1, (v ?? -1) + 1));
          if (e.key === "ArrowLeft") setHover((v) => Math.max(0, (v ?? data.length) - 1));
          if (e.key === "Escape") setHover(null);
        }}
        onBlur={() => setHover(null)}
      >
        <svg width={w} height={height} className="block overflow-visible">
          <defs>
            <linearGradient id={`${id}-fill`} x1="0" x2="0" y1="0" y2="1">
              <stop offset="0" stopColor="var(--electric)" stopOpacity="0.16" />
              <stop offset="1" stopColor="var(--electric)" stopOpacity="0" />
            </linearGradient>
          </defs>
          {[0, 0.5, 1].map((k) => (
            <g key={k}>
              <line x1={padL} x2={w - padR} y1={y(max * k)} y2={y(max * k)} stroke="var(--line)" strokeWidth="1" />
              <text x={padL - 8} y={y(max * k)} dy="0.32em" textAnchor="end" className="fill-muted-foreground font-mono text-[10px] tabular-nums">
                {fmt(Math.round(max * k))}
              </text>
            </g>
          ))}
          <path d={area} fill={`url(#${id}-fill)`} />
          <path d={line} fill="none" stroke="var(--electric)" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
          {[0, Math.floor((data.length - 1) / 2), data.length - 1].map((i) => (
            <text key={i} x={x(i)} y={height - 4} textAnchor={i === 0 ? "start" : i === data.length - 1 ? "end" : "middle"} className="fill-muted-foreground font-mono text-[10px]">
              {data[i] ? fmtDay(data[i].date) : ""}
            </text>
          ))}
          {h && hover !== null && (
            <g pointerEvents="none">
              <line x1={x(hover)} x2={x(hover)} y1={padT} y2={padT + innerH} stroke="var(--muted-foreground)" strokeWidth="1" strokeDasharray="2 3" />
              <circle cx={x(hover)} cy={y(h.value)} r="4.5" fill="var(--electric)" stroke="var(--background)" strokeWidth="2" />
            </g>
          )}
        </svg>
        {h && hover !== null && (
          <div
            className="pointer-events-none absolute top-0 z-10 rounded-lg border border-border bg-card px-2.5 py-1.5 shadow-[var(--shadow-pop)]"
            style={{ left: Math.min(Math.max(x(hover) - 60, 0), w - 120), width: 120 }}
          >
            <p className="font-mono text-[10.5px] text-muted-foreground">{fmtDay(h.date)}</p>
            <p className="tabular text-[14px] font-medium">{fmt(h.value)}</p>
          </div>
        )}
      </div>
      <details className="mt-2">
        <summary className="cursor-pointer font-mono text-[11px] text-muted-foreground hover:text-foreground">Table</summary>
        <table className="mt-2 w-full font-mono text-[11.5px]">
          <tbody>
            {data.map((d) => (
              <tr key={d.date} className="border-b border-line">
                <td className="py-1 text-muted-foreground">{d.date}</td>
                <td className="tabular py-1 text-right">{fmt(d.value)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </figure>
  );
}

/** Ranked horizontal bars. Values in text ink; the bar carries magnitude only. */
export function BarList({ items, empty = "No data yet.", unit }: { items: { label: string; value: number; href?: string }[]; empty?: string; unit?: string }) {
  const max = Math.max(1, ...items.map((i) => i.value));
  if (!items.length) return <p className="py-6 text-center font-mono text-[12px] text-muted-foreground">{empty}</p>;
  return (
    <ol className="grid gap-1">
      {items.map((it) => {
        const row = (
          <>
            <span className="absolute inset-y-0 left-0 rounded-[4px] bg-muted transition-colors group-hover/bar:bg-[color-mix(in_oklab,var(--electric)_22%,var(--muted))]" style={{ width: `${Math.max(2, (it.value / max) * 100)}%` }} aria-hidden />
            <span className="relative min-w-0 flex-1 truncate">{it.label}</span>
            <span className="tabular relative font-mono text-[12px] text-muted-foreground">
              {fmt(it.value)}
              {unit ? ` ${unit}` : ""}
            </span>
          </>
        );
        const cls = "group/bar relative flex items-center gap-3 overflow-hidden rounded-[4px] px-2.5 py-1.5 text-[13px]";
        return (
          <li key={it.label}>
            {it.href ? (
              <Link href={it.href} className={cn(cls, "hover:text-foreground")}>
                {row}
              </Link>
            ) : (
              <div className={cls}>{row}</div>
            )}
          </li>
        );
      })}
    </ol>
  );
}

export function StatTile({ label, value, prev, days, note }: { label: string; value: number; prev?: number; days: number; note?: string }) {
  const delta = prev === undefined ? null : prev === 0 ? (value > 0 ? 1 : 0) : (value - prev) / prev;
  const up = (delta ?? 0) >= 0;
  return (
    <div className="bg-background p-5">
      <p className="font-mono text-[11px] text-muted-foreground">{label}</p>
      <p className="tabular mt-2 text-[34px] leading-none font-medium tracking-[-0.03em]">{fmt(value)}</p>
      <p className="mt-2.5 font-mono text-[11px] text-muted-foreground">
        {prev === 0 ? (
          value > 0 ? "New in this period" : "No activity yet"
        ) : delta !== null ? (
          <>
            <span className="text-foreground">
              {up ? "▲" : "▼"} {Math.abs(Math.round(delta * 100))}%
            </span>{" "}
            vs previous {days} days
          </>
        ) : (
          note
        )}
      </p>
    </div>
  );
}
