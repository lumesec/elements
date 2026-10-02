"use client";

import * as React from "react";

import { ArrowUpRightIcon, ExpandIcon, MoonIcon, ReplayIcon, SunIcon } from "@/components/icons";
import { demoActions, demoSetups } from "@/components/preview/demo-setups";
import { DemoBoundary, isReactTag, useReactDemo } from "@/components/preview/react-demo";
import { loaders } from "@/generated/loaders";
import { track } from "@/lib/track";
import { cn } from "@/lib/utils";

export type PreviewProps = {
  tag: string;
  html: string;
  layout: "center" | "fill" | "wide";
  stageClass?: string;
  actions?: { act: string | null; label: string }[];
  tryText?: string | null;
  /** page: full toolbar. card: bare stage for grids. hero: borderless showcase. */
  variant?: "page" | "card" | "hero" | "view";
  minHeight?: number;
  className?: string;
  /** Load as soon as mounted instead of when scrolled near. */
  eager?: boolean;
  /** Native React component (renders its demo) or custom element (renders `html`). Inferred from the tag. */
  kind?: "react" | "element";
  /** Name shown in the toolbar for React components, e.g. `UiToggle`. */
  component?: string;
  /** Custom React content for the stage, instead of the component's demo. */
  children?: React.ReactNode;
};

const TAG_RE = /<([a-z][a-z0-9]*-[a-z0-9-]+)/g;

/** Every custom element used by a demo (e.g. a shell that hosts a map). */
function tagsIn(html: string, main: string) {
  const set = new Set([main]);
  for (const m of html.matchAll(TAG_RE)) if (loaders[m[1]]) set.add(m[1]);
  return [...set];
}

/** Ask every element to re-read its palette (they watch <html> for style changes). */
function repaintElements() {
  document.documentElement.style.setProperty("--elements-repaint", String(Date.now() % 100000));
}

export function useElementLoader(tags: string[], when: boolean) {
  const [ready, setReady] = React.useState(false);
  const key = tags.join(",");
  React.useEffect(() => {
    if (!when) return;
    let live = true;
    Promise.all(key.split(",").map((t) => loaders[t]?.()))
      .then(() => live && setReady(true))
      .catch((err) => console.error("[preview] failed to load", key, err));
    return () => {
      live = false;
    };
  }, [key, when]);
  return ready;
}

export function useNearViewport<T extends Element>(ref: React.RefObject<T | null>, eager = false, margin = "300px") {
  const [near, setNear] = React.useState(eager);
  React.useEffect(() => {
    if (near || !ref.current) return;
    const io = new IntersectionObserver((es) => es.some((e) => e.isIntersecting) && setNear(true), { rootMargin: margin });
    io.observe(ref.current);
    return () => io.disconnect();
  }, [near, ref, margin]);
  return near;
}

export function ComponentPreview({ tag, html, layout, stageClass, actions = [], tryText, variant = "page", minHeight, className, eager, kind, component, children }: PreviewProps) {
  const frameRef = React.useRef<HTMLDivElement>(null);
  const stageRef = React.useRef<HTMLDivElement>(null);
  const [nonce, setNonce] = React.useState(0);
  const [theme, setTheme] = React.useState<"light" | "dark" | null>(null);
  const isReact = kind ? kind === "react" : isReactTag(tag);
  const tags = React.useMemo(() => tagsIn(html, tag), [html, tag]);
  const near = useNearViewport(frameRef, eager);
  const elementsReady = useElementLoader(tags, near && !isReact);
  const Demo = useReactDemo(tag, near && isReact && !children);
  const ready = isReact ? Boolean(children) || Demo !== null : elementsReady;
  const label = isReact ? `<${component ?? tag} />` : `<${tag}>`;

  // demo wiring runs after the elements are defined, again after every replay
  React.useEffect(() => {
    const root = stageRef.current;
    if (isReact || !ready || !root) return;
    const cleanups = tags.map((t) => demoSetups[t]?.(root)).filter(Boolean) as (() => void)[];
    return () => cleanups.forEach((c) => c());
  }, [isReact, ready, tags, nonce]);

  React.useEffect(() => {
    if (theme) repaintElements();
  }, [theme]);

  const resolvedTheme = () => (theme ?? (document.documentElement.dataset.theme as "light" | "dark")) || "dark";

  const toolbar = variant === "page" || variant === "view";
  const extraClass = stageClass?.replace(/\bstage\b/, "").trim();

  return (
    <div
      ref={frameRef}
      data-theme={theme ?? undefined}
      className={cn(
        "group/preview relative isolate overflow-hidden bg-background text-foreground",
        variant === "page" && "rounded-xl border border-border",
        variant === "view" && "min-h-dvh",
        className,
      )}
    >
      {toolbar && (
        <div className="relative z-10 flex h-10 items-center justify-between gap-2 border-b border-border bg-surface/70 pr-1.5 pl-3.5 backdrop-blur">
          <span className="flex items-center gap-2 font-mono text-[11px] text-muted-foreground">
            <span className={cn("size-1.5 rounded-full transition-colors duration-500", ready ? "bg-success" : "bg-muted-foreground/40")} aria-hidden />
            {label}
            <span className="hidden sm:inline">{ready ? "· live" : "· loading"}</span>
          </span>
          <div className="flex items-center gap-0.5">
            <ToolButton
              label={`Preview in ${resolvedThemeLabel(theme)} theme`}
              onClick={() => {
                const next = resolvedTheme() === "dark" ? "light" : "dark";
                setTheme(next);
                track("preview_action", tag, { action: `theme:${next}` });
              }}
            >
              {(theme ?? "dark") === "dark" ? <SunIcon size={14} /> : <MoonIcon size={14} />}
            </ToolButton>
            <ToolButton
              label="Replay"
              onClick={() => {
                setNonce((n) => n + 1);
                track("preview_action", tag, { action: "replay" });
              }}
            >
              <ReplayIcon size={14} />
            </ToolButton>
            <ToolButton
              label="Fullscreen"
              onClick={() => {
                const el = frameRef.current;
                if (!el) return;
                if (document.fullscreenElement) document.exitFullscreen();
                else el.requestFullscreen?.();
              }}
            >
              <ExpandIcon size={14} />
            </ToolButton>
            {variant === "page" && (
              <a
                href={`/view/${tag}`}
                target="_blank"
                rel="noopener"
                aria-label="Open in a new tab"
                title="Open in a new tab"
                className="inline-flex size-7 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
              >
                <ArrowUpRightIcon size={14} />
              </a>
            )}
          </div>
        </div>
      )}
      <div className={cn("relative", variant !== "card" && "sl-dot-grid", variant === "view" && "min-h-[calc(100dvh-40px)] grid place-items-center")}>
        {variant === "page" && <Corners />}
        {isReact ? (
          <div
            key={nonce}
            ref={stageRef}
            data-layout={layout}
            data-kind="react"
            data-ready={ready || undefined}
            data-compact={variant === "card" || undefined}
            className={cn("stage elements-stage", extraClass, variant === "view" && "w-full")}
            style={minHeight ? { minHeight } : undefined}
          >
            <DemoBoundary tag={tag}>{children ?? (Demo ? <Demo /> : null)}</DemoBoundary>
          </div>
        ) : (
          <div
            key={nonce}
            ref={stageRef}
            data-layout={layout}
            data-ready={ready || undefined}
            data-compact={variant === "card" || undefined}
            className={cn("stage elements-stage", extraClass, variant === "view" && "w-full")}
            style={minHeight ? { minHeight } : undefined}
            // demo markup from the lab gallery: static, authored in this repo
            dangerouslySetInnerHTML={{ __html: html }}
          />
        )}
        {!ready && variant !== "card" && (
          <div className="pointer-events-none absolute inset-0 grid place-items-center" aria-hidden>
            <span className="font-mono text-[11px] text-muted-foreground animate-pulse">Loading {label}</span>
          </div>
        )}
      </div>
      {(tryText || actions.length > 0) && variant === "page" && (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-border bg-surface/70 px-3.5 py-2.5">
          {tryText && (
            <p className="min-w-0 flex-1 text-[13px] text-muted-foreground">
              <span className="mr-2 font-mono text-[11px] text-foreground">Try</span>
              <TryText text={tryText} />
            </p>
          )}
          {actions.length > 0 && (
            <div className="flex gap-1.5">
              {actions.map((a) => (
                <button
                  key={a.label}
                  type="button"
                  onClick={() => {
                    if (a.act && stageRef.current) demoActions[a.act]?.(stageRef.current);
                    track("preview_action", tag, { action: a.act ?? a.label });
                  }}
                  className="h-7 rounded-md border border-border bg-background px-2.5 text-[12px] font-medium transition-colors hover:border-input active:scale-[.97]"
                >
                  {a.label}
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/** The lab's try notes carry a "**Try:**" prefix and inline Markdown; the label is drawn separately. */
function TryText({ text }: { text: string }) {
  const clean = text.replace(/^\*\*Try:?\*\*:?\s*/i, "");
  return (
    <>
      {clean.split(/(`[^`]+`|\*\*[^*]+\*\*)/g).map((part, i) => {
        if (part.startsWith("`") && part.endsWith("`")) {
          return (
            <code key={i} className="rounded bg-muted px-1 font-mono text-[12px] text-foreground">
              {part.slice(1, -1)}
            </code>
          );
        }
        if (part.startsWith("**") && part.endsWith("**")) return <strong key={i} className="font-medium text-foreground">{part.slice(2, -2)}</strong>;
        return part;
      })}
    </>
  );
}

function resolvedThemeLabel(theme: "light" | "dark" | null) {
  return theme === "light" ? "dark" : "light";
}

function ToolButton({ label, onClick, children }: { label: string; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      className="inline-flex size-7 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground active:scale-95"
    >
      {children}
    </button>
  );
}

function Corners() {
  return (
    <>
      <span className="sl-cross top-2.5 left-2.5" />
      <span className="sl-cross top-2.5 right-2.5" />
      <span className="sl-cross bottom-2.5 left-2.5" />
      <span className="sl-cross right-2.5 bottom-2.5" />
    </>
  );
}
