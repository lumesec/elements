"use client";

import * as React from "react";

import { RESEND_SECONDS } from "@/lib/account-fields";
import { cn } from "@/lib/utils";

/** Text input styles shared by the sign-in, registration and account forms. */
export const inputClassName = cn(
  "h-10 w-full rounded-lg border border-border bg-surface/60 px-3 text-[14px] outline-none",
  "transition-[border-color,background-color,box-shadow] placeholder:text-muted-foreground/70",
  "focus-visible:border-ring focus-visible:bg-background focus-visible:ring-[3px] focus-visible:ring-ring/20",
  "aria-invalid:border-destructive aria-invalid:focus-visible:ring-destructive/20",
);

/** Filled button in the theme's primary ink. */
export const primaryButtonClassName =
  "inline-flex h-10 items-center justify-center rounded-lg bg-primary px-4 text-[14px] font-medium text-primary-foreground transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50";

/** Outlined button for secondary actions. */
export const secondaryButtonClassName =
  "inline-flex h-10 items-center justify-center rounded-lg border border-border px-4 text-[14px] font-medium transition-colors hover:border-input hover:bg-surface disabled:cursor-not-allowed disabled:opacity-60 disabled:hover:bg-transparent";

/** Quiet text button, used for "Use a different email". */
export const textButtonClassName =
  "inline-flex h-9 items-center justify-center rounded-lg px-3 text-[13px] font-medium text-muted-foreground transition-colors hover:text-foreground";

/** Loose check that matches the browser's own `type="email"` rule closely enough for instant feedback. */
export function looksLikeEmail(value: string) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

export type TextFieldProps = Omit<React.ComponentProps<"input">, "id" | "className"> & {
  id: string;
  label: string;
  /** Short note in the label row, for example "optional". */
  hint?: string;
  /** Replaces the hint and marks the input invalid. */
  error?: string;
};

/**
 * Label, input, and a hint or error on the label row. The message never adds a line, so an
 * error does not move the form.
 */
export function TextField({ id, label, hint, error, ...input }: TextFieldProps) {
  const messageId = `${id}-message`;
  const message = error ?? hint;
  return (
    <div className="grid gap-1.5">
      <div className="flex items-baseline justify-between gap-3">
        <label htmlFor={id} className="shrink-0 text-[13px] font-medium">
          {label}
        </label>
        {message && (
          <span id={messageId} className={cn("min-w-0 truncate text-right font-mono text-[11px]", error ? "text-destructive" : "text-muted-foreground")}>
            {message}
          </span>
        )}
      </div>
      <input id={id} aria-invalid={error ? true : undefined} aria-describedby={message ? messageId : undefined} className={inputClassName} {...input} />
    </div>
  );
}

/**
 * One reserved line for form messages. Always rendered as the same live region (its role never
 * changes, which screen readers need to announce updates reliably), so the form below it does
 * not move.
 */
export function FormMessage({ id, tone = "error", children }: { id?: string; tone?: "error" | "info"; children?: React.ReactNode }) {
  return (
    <p id={id} role="status" className={cn("min-h-5 text-[13px] leading-5", tone === "error" ? "text-destructive" : "text-muted-foreground")}>
      {children}
    </p>
  );
}

/** Counts down from `start(seconds)` to zero, once per second. */
export function useCooldown() {
  const [until, setUntil] = React.useState<number | null>(null);
  const [remaining, setRemaining] = React.useState(0);

  React.useEffect(() => {
    if (until === null) return;
    const timer = window.setInterval(() => {
      const left = Math.max(0, Math.ceil((until - Date.now()) / 1000));
      setRemaining(left);
      if (left === 0) window.clearInterval(timer);
    }, 250);
    return () => window.clearInterval(timer);
  }, [until]);

  const start = React.useCallback((seconds: number = RESEND_SECONDS) => {
    setUntil(Date.now() + seconds * 1000);
    setRemaining(seconds);
  }, []);

  return { remaining, start };
}

/**
 * Moves focus into the panel that just became active: the heading of "Check your inbox", or the
 * email input (selected) on the way back. Does nothing on the first render.
 */
export function useFocusOnSwitch(
  state: "form" | "sent",
  formTarget: React.RefObject<HTMLInputElement | null>,
  sentTarget: React.RefObject<HTMLElement | null>,
) {
  const previous = React.useRef(state);
  React.useEffect(() => {
    if (previous.current === state) return;
    previous.current = state;
    if (state === "sent") {
      sentTarget.current?.focus();
      return;
    }
    formTarget.current?.focus();
    formTarget.current?.select();
  }, [state, formTarget, sentTarget]);
}

/**
 * Two states of one card (the form and "Check your inbox") stacked in the same grid cell. The
 * card keeps the height of the taller one, so switching states does not move the page.
 */
export function StateStack({ active, form, sent }: { active: "form" | "sent"; form: React.ReactNode; sent: React.ReactNode }) {
  return (
    <div className="grid">
      <div className={cn("[grid-area:1/1]", active !== "form" && "invisible")} inert={active !== "form"}>
        {form}
      </div>
      <div className={cn("[grid-area:1/1] self-center", active !== "sent" && "invisible")} inert={active !== "sent"}>
        {sent}
      </div>
    </div>
  );
}

type LinkSentProps = {
  /** Receives focus when the panel becomes active. */
  headingRef: React.Ref<HTMLHeadingElement>;
  children: React.ReactNode;
  remaining: number;
  pending: boolean;
  message: string;
  messageTone: "error" | "info";
  onResend: () => void;
  onChangeEmail: () => void;
};

/** "Check your inbox" panel: the message, a resend button with a cooldown, and a way back to the form. */
export function LinkSent({ headingRef, children, remaining, pending, message, messageTone, onResend, onChangeEmail }: LinkSentProps) {
  let resendLabel = "Send the link again";
  if (pending) resendLabel = "Sending…";
  else if (remaining > 0) resendLabel = `Send again in ${remaining} s`;
  return (
    <div className="grid gap-5">
      <div>
        <h1 ref={headingRef} tabIndex={-1} className="text-[26px] font-medium tracking-[-0.03em] outline-none">
          Check your inbox
        </h1>
        <div className="mt-2 grid gap-2 text-[14px] leading-relaxed text-muted-foreground">{children}</div>
      </div>
      <div className="grid gap-2">
        <FormMessage tone={messageTone}>{message}</FormMessage>
        <button type="button" onClick={onResend} disabled={pending || remaining > 0} className={cn(secondaryButtonClassName, "tabular-nums")}>
          {resendLabel}
        </button>
        <button type="button" onClick={onChangeEmail} className={textButtonClassName}>
          Use a different email
        </button>
      </div>
    </div>
  );
}
