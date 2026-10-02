"use client";

import * as React from "react";

import {
  FormMessage,
  LinkSent,
  looksLikeEmail,
  primaryButtonClassName,
  StateStack,
  TextField,
  useCooldown,
  useFocusOnSwitch,
} from "@/components/auth/form-parts";
import { EMAIL_MAX, LINK_MINUTES, RESEND_SECONDS } from "@/lib/account-fields";
import { authClient } from "@/lib/auth-client";

const ERROR_URL = "/sign-in";

type SendResult = { ok: true } | { ok: false; message: string; retryAfter?: number };

async function requestLink(email: string, callbackURL: string): Promise<SendResult> {
  try {
    const { error } = await authClient.signIn.magicLink({ email, callbackURL, errorCallbackURL: ERROR_URL });
    if (!error) return { ok: true };
    if (error.status === 429) return { ok: false, message: "Wait a minute, then try again.", retryAfter: RESEND_SECONDS };
    return { ok: false, message: "The link could not be sent. Try again." };
  } catch {
    return { ok: false, message: "The server could not be reached. Try again." };
  }
}

/**
 * Magic-link sign-in: an email field, then a "Check your inbox" state with a resend button
 * (60 s cooldown) and a way back. The same message shows whether or not the address has an
 * account; the email itself says which.
 */
export function SignInForm({ next = "/account", linkError }: { next?: string; linkError?: string }) {
  const [state, setState] = React.useState<"form" | "sent">("form");
  const [email, setEmail] = React.useState("");
  const [fieldError, setFieldError] = React.useState<string | undefined>();
  const [message, setMessage] = React.useState("");
  const [messageTone, setMessageTone] = React.useState<"error" | "info">("error");
  const [pending, setPending] = React.useState(false);
  const cooldown = useCooldown();
  const emailRef = React.useRef<HTMLInputElement>(null);
  const sentHeadingRef = React.useRef<HTMLHeadingElement>(null);

  useFocusOnSwitch(state, emailRef, sentHeadingRef);

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const address = email.trim();
    if (!looksLikeEmail(address)) {
      setFieldError(address ? "Enter a valid email address" : "Required");
      emailRef.current?.focus();
      return;
    }
    setFieldError(undefined);
    setMessage("");
    setPending(true);
    const result = await requestLink(address, next);
    setPending(false);
    if (!result.ok) {
      setMessageTone("error");
      setMessage(result.message);
      if (result.retryAfter) cooldown.start(result.retryAfter);
      return;
    }
    setEmail(address);
    cooldown.start();
    setState("sent");
  }

  async function onResend() {
    setPending(true);
    setMessage("");
    const result = await requestLink(email, next);
    setPending(false);
    if (!result.ok) {
      setMessageTone("error");
      setMessage(result.message);
      if (result.retryAfter) cooldown.start(result.retryAfter);
      return;
    }
    setMessageTone("info");
    setMessage("We sent the link again.");
    cooldown.start();
  }

  function onChangeEmail() {
    setMessage("");
    setState("form");
  }

  const form = (
    <div className="grid gap-5">
      <div>
        <h1 className="text-[26px] font-medium tracking-[-0.03em]">Sign in</h1>
        <p className="mt-2 text-[14px] leading-relaxed text-muted-foreground">Enter the email address of your account. We send you a link that signs you in.</p>
      </div>
      {linkError && (
        <p className="rounded-lg border border-[color-mix(in_oklab,var(--destructive)_40%,var(--border))] px-3 py-2 text-[13px] leading-5" role="alert">
          {linkError}
        </p>
      )}
      <form onSubmit={onSubmit} noValidate className="grid gap-2">
        <TextField
          ref={emailRef}
          id="sign-in-email"
          label="Email"
          name="email"
          type="email"
          inputMode="email"
          autoComplete="email"
          autoCapitalize="none"
          spellCheck={false}
          required
          maxLength={EMAIL_MAX}
          value={email}
          error={fieldError}
          onChange={(event) => {
            setEmail(event.target.value);
            if (fieldError) setFieldError(undefined);
          }}
        />
        <FormMessage tone={state === "form" ? messageTone : "error"}>{state === "form" ? message : ""}</FormMessage>
        <button type="submit" disabled={pending} className={primaryButtonClassName}>
          {pending && state === "form" ? "Sending…" : "Email me a link"}
        </button>
      </form>
    </div>
  );

  const sent = (
    <LinkSent
      headingRef={sentHeadingRef}
      remaining={cooldown.remaining}
      pending={pending}
      message={state === "sent" ? message : ""}
      messageTone={messageTone}
      onResend={onResend}
      onChangeEmail={onChangeEmail}
    >
      <p>
        We sent an email to
        {/* one truncated line, so the card height does not depend on the address */}
        <strong className="block truncate font-medium text-foreground">{email}.</strong>
        Open the link in it to sign in. It expires in {LINK_MINUTES} minutes.
      </p>
      <p>If nothing arrives within a few minutes, check your spam folder.</p>
    </LinkSent>
  );

  return <StateStack active={state} form={form} sent={sent} />;
}
