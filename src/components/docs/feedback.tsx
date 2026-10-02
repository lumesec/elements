"use client";

import * as React from "react";

import { CheckIcon, ThumbDownIcon, ThumbUpIcon } from "@/components/icons";
import { track } from "@/lib/track";
import { cn } from "@/lib/utils";

/** "Was this page helpful?" with an optional note on No. */
export function Feedback({ path, className }: { path: string; className?: string }) {
  const [answer, setAnswer] = React.useState<boolean | null>(null);
  const [note, setNote] = React.useState("");
  const [sent, setSent] = React.useState(false);

  const send = (helpful: boolean, text?: string) =>
    fetch("/api/feedback", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ path, helpful, note: text ?? null }) }).catch(() => {});

  return (
    <div className={className}>
      <p className="mb-2.5 font-mono text-[11px] text-muted-foreground">Was this page helpful?</p>
      {sent ? (
        <p className="flex items-center gap-2 text-[13px] text-muted-foreground page-enter">
          <CheckIcon size={14} className="text-success" />
          Thank you. It goes straight to the team.
        </p>
      ) : (
        <>
          <div className="flex gap-1.5">
            {[
              { v: true, label: "Yes", Icon: ThumbUpIcon },
              { v: false, label: "No", Icon: ThumbDownIcon },
            ].map(({ v, label, Icon }) => (
              <button
                key={label}
                type="button"
                aria-pressed={answer === v}
                onClick={() => {
                  setAnswer(v);
                  track("feedback", path, { helpful: v });
                  if (v) {
                    send(true);
                    setSent(true);
                  }
                }}
                className={cn(
                  "inline-flex h-8 items-center gap-1.5 rounded-lg border border-border px-3 text-[13px] transition-colors hover:border-input active:scale-[.97]",
                  answer === v && "border-input bg-muted",
                )}
              >
                <Icon size={14} />
                {label}
              </button>
            ))}
          </div>
          {answer === false && (
            <form
              className="mt-3 grid gap-2 page-enter"
              onSubmit={(e) => {
                e.preventDefault();
                send(false, note.trim() || undefined);
                setSent(true);
              }}
            >
              <textarea
                value={note}
                onChange={(e) => setNote(e.target.value)}
                rows={3}
                maxLength={1000}
                placeholder="What was missing or wrong?"
                aria-label="What was missing or wrong?"
                className="resize-none rounded-lg border border-border bg-surface/60 px-2.5 py-2 text-[13px] outline-none focus:border-input"
              />
              <button type="submit" className="h-8 justify-self-start rounded-lg bg-primary px-3 text-[13px] font-medium text-primary-foreground transition-opacity hover:opacity-90">
                Send
              </button>
            </form>
          )}
        </>
      )}
    </div>
  );
}
