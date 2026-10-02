"use client";

import * as React from "react";

import { useCopy } from "@/components/code/copy-button";
import { ArrowUpRightIcon, CheckIcon, ChevronDownIcon, CopyIcon, MarkdownIcon } from "@/components/icons";
import { track } from "@/lib/track";
import { cn } from "@/lib/utils";

type Props = {
  /** Absolute URL of the page. */
  url: string;
  /** Site-relative path of the Markdown twin. */
  markdownPath: string;
  /** shadcn registry item URL, enables "Open in v0". */
  registryUrl?: string;
  item?: string;
};

const mdCache = new Map<string, Promise<string>>();

export function PageActions({ url, markdownPath, registryUrl, item }: Props) {
  const { copied, copy } = useCopy();
  const [open, setOpen] = React.useState(false);
  const menuRef = React.useRef<HTMLDivElement>(null);

  React.useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => !menuRef.current?.contains(e.target as Node) && setOpen(false);
    const key = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("pointerdown", close);
    window.addEventListener("keydown", key);
    return () => {
      window.removeEventListener("pointerdown", close);
      window.removeEventListener("keydown", key);
    };
  }, [open]);

  const mdUrl = `${new URL(url).origin}${markdownPath}`;
  const prompt = `Read ${mdUrl} so I can ask questions about it.`;
  const targets = [
    { id: "chatgpt", label: "Open in ChatGPT", href: `https://chatgpt.com/?hints=search&q=${encodeURIComponent(prompt)}` },
    { id: "claude", label: "Open in Claude", href: `https://claude.ai/new?q=${encodeURIComponent(prompt)}` },
    { id: "perplexity", label: "Open in Perplexity", href: `https://www.perplexity.ai/search?q=${encodeURIComponent(prompt)}` },
    ...(registryUrl ? [{ id: "v0", label: "Open in v0", href: `https://v0.dev/chat/api/open?url=${encodeURIComponent(registryUrl)}` }] : []),
  ];

  return (
    <div className="flex flex-wrap items-center gap-1">
      <button
        type="button"
        onClick={async () => {
          if (!mdCache.has(markdownPath)) mdCache.set(markdownPath, fetch(markdownPath).then((r) => r.text()));
          copy(await mdCache.get(markdownPath)!);
          track("copy_page", item ?? markdownPath);
        }}
        className="inline-flex h-7 items-center gap-1.5 rounded-md px-2 text-[12.5px] text-muted-foreground transition-colors hover:bg-muted/60 hover:text-foreground"
      >
        {copied ? <CheckIcon size={13} className="text-success" /> : <CopyIcon size={13} />}
        {copied ? "Copied" : "Copy page"}
      </button>
      <a href={markdownPath} className="inline-flex h-7 items-center gap-1.5 rounded-md px-2 text-[12.5px] text-muted-foreground transition-colors hover:bg-muted/60 hover:text-foreground">
        <MarkdownIcon size={13} />
        View as Markdown
      </a>
      <div ref={menuRef} className="relative">
        <button
          type="button"
          aria-haspopup="menu"
          aria-expanded={open}
          onClick={() => setOpen((v) => !v)}
          className="inline-flex h-7 items-center gap-1 rounded-md px-2 text-[12.5px] text-muted-foreground transition-colors hover:bg-muted/60 hover:text-foreground"
        >
          Open in
          <ChevronDownIcon size={13} className={cn("transition-transform duration-300", open && "rotate-180")} />
        </button>
        {open && (
          <div role="menu" className="absolute top-8 left-0 z-50 w-52 rounded-xl border border-border bg-card p-1 shadow-[var(--shadow-pop)] animate-[sl-fade-up_.2s_var(--ease-expo)]">
            {targets.map((t) => (
              <a
                key={t.id}
                role="menuitem"
                href={t.href}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => {
                  track("open_in", item ?? markdownPath, { target: t.id });
                  setOpen(false);
                }}
                className="flex items-center justify-between rounded-lg px-2.5 py-2 text-[13px] hover:bg-muted"
              >
                {t.label}
                <ArrowUpRightIcon size={13} className="text-muted-foreground" />
              </a>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
