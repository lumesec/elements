"use client";

import * as React from "react";

import { CheckIcon, CopyIcon } from "@/components/icons";
import { track, type TrackType } from "@/lib/track";
import { cn } from "@/lib/utils";

export function useCopy(timeout = 1600) {
  const [copied, setCopied] = React.useState(false);
  const copy = React.useCallback(
    async (text: string) => {
      try {
        await navigator.clipboard.writeText(text);
      } catch {
        const ta = document.createElement("textarea");
        ta.value = text;
        ta.style.cssText = "position:fixed;opacity:0";
        document.body.appendChild(ta);
        ta.select();
        document.execCommand("copy");
        ta.remove();
      }
      setCopied(true);
      window.setTimeout(() => setCopied(false), timeout);
    },
    [timeout],
  );
  return { copied, copy };
}

export function CopyButton({
  text,
  getText,
  event = "copy_code",
  item,
  label = "Copy",
  className,
}: {
  text?: string;
  getText?: () => string;
  event?: TrackType;
  item?: string;
  label?: string;
  className?: string;
}) {
  const { copied, copy } = useCopy();
  return (
    <button
      type="button"
      aria-label={copied ? "Copied" : label}
      title={copied ? "Copied" : label}
      onClick={() => {
        const value = text ?? getText?.() ?? "";
        copy(value);
        track(event, item ?? null);
      }}
      className={cn(
        "relative inline-flex size-7 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground active:scale-95",
        className,
      )}
    >
      <CopyIcon size={14} className={cn("transition-all duration-300 ease-[var(--ease-expo)]", copied ? "scale-50 opacity-0" : "scale-100 opacity-100")} />
      <CheckIcon size={14} className={cn("absolute text-success transition-all duration-300 ease-[var(--ease-expo)]", copied ? "scale-100 opacity-100" : "scale-50 opacity-0")} />
      <span className="sr-only" aria-live="polite">
        {copied ? "Copied" : ""}
      </span>
    </button>
  );
}
