"use client";

import Link from "next/link";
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
import { COMPANY_MAX, EMAIL_MAX, LINK_MINUTES, NAME_MAX, RESEND_SECONDS } from "@/lib/account-fields";
import { cn } from "@/lib/utils";

type Field = "name" | "company" | "email" | "consent";
type Values = { name: string; company: string; email: string; consent: boolean };
type FieldErrors = Partial<Record<Field, string>>;

type RegisterResult = { ok: true } | { ok: false; message: string; fields?: FieldErrors; retryAfter?: number };

const FIELD_ORDER: Field[] = ["name", "company", "email", "consent"];

/** The same rules as the server, with short messages that fit the label row. */
function validate(values: Values): FieldErrors {
  const errors: FieldErrors = {};
  const name = values.name.trim();
  if (!name) errors.name = "Required";
  else if (name.length > NAME_MAX) errors.name = `At most ${NAME_MAX} characters`;
  if (values.company.trim().length > COMPANY_MAX) errors.company = `At most ${COMPANY_MAX} characters`;
  const email = values.email.trim();
  if (!email) errors.email = "Required";
  else if (!looksLikeEmail(email)) errors.email = "Enter a valid email address";
  if (!values.consent) errors.consent = "Accept the privacy policy to continue.";
  return errors;
}

function isFieldErrors(value: unknown): value is FieldErrors {
  return typeof value === "object" && value !== null && Object.values(value).every((v) => typeof v === "string");
}

async function register(values: Values): Promise<RegisterResult> {
  let response: Response;
  try {
    response = await fetch("/api/register", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: values.name.trim(), company: values.company.trim(), email: values.email.trim(), consent: values.consent }),
    });
  } catch {
    return { ok: false, message: "The server could not be reached. Try again." };
  }
  if (response.ok) return { ok: true };
  if (response.status === 429) {
    const seconds = Number(response.headers.get("Retry-After")) || RESEND_SECONDS;
    return { ok: false, message: "Wait a minute, then try again.", retryAfter: seconds };
  }
  const body: unknown = await response.json().catch(() => null);
  const fields = typeof body === "object" && body !== null && "fields" in body && isFieldErrors(body.fields) ? body.fields : undefined;
  return { ok: false, message: fields ? "Check the highlighted fields." : "The account could not be created. Try again.", fields };
}

/**
 * Registration: name, optional company, email and the privacy consent. On success the card
 * switches to "Check your inbox"; the activation link in the email signs the user in.
 */
export function SignUpForm() {
  const [state, setState] = React.useState<"form" | "sent">("form");
  const [values, setValues] = React.useState<Values>({ name: "", company: "", email: "", consent: false });
  const [errors, setErrors] = React.useState<FieldErrors>({});
  const [message, setMessage] = React.useState("");
  const [messageTone, setMessageTone] = React.useState<"error" | "info">("error");
  const [pending, setPending] = React.useState(false);
  const cooldown = useCooldown();
  const formRef = React.useRef<HTMLFormElement>(null);
  const emailRef = React.useRef<HTMLInputElement>(null);
  const sentHeadingRef = React.useRef<HTMLHeadingElement>(null);

  useFocusOnSwitch(state, emailRef, sentHeadingRef);

  function update<K extends keyof Values>(key: K, value: Values[K]) {
    setValues((current) => ({ ...current, [key]: value }));
    if (errors[key]) setErrors((current) => ({ ...current, [key]: undefined }));
  }

  function focusFirstError(found: FieldErrors) {
    const first = FIELD_ORDER.find((field) => found[field]);
    if (first) formRef.current?.querySelector<HTMLInputElement>(`[name="${first}"]`)?.focus();
  }

  function fail(result: Extract<RegisterResult, { ok: false }>) {
    setMessageTone("error");
    if (result.fields) {
      setErrors(result.fields);
      focusFirstError(result.fields);
    }
    setMessage(result.fields?.consent ?? result.message);
    if (result.retryAfter) cooldown.start(result.retryAfter);
  }

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const found = validate(values);
    setErrors(found);
    if (Object.values(found).some(Boolean)) {
      setMessageTone("error");
      setMessage(found.consent && Object.keys(found).length === 1 ? found.consent : "Check the highlighted fields.");
      focusFirstError(found);
      return;
    }
    setMessage("");
    setPending(true);
    const result = await register(values);
    setPending(false);
    if (!result.ok) {
      fail(result);
      return;
    }
    cooldown.start();
    setState("sent");
  }

  async function onResend() {
    setMessage("");
    setPending(true);
    const result = await register(values);
    setPending(false);
    if (!result.ok) {
      fail(result);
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
        <h1 className="text-[26px] font-medium tracking-[-0.03em]">Create an account</h1>
        <p className="mt-2 text-[14px] leading-relaxed text-muted-foreground">
          The components are free without an account. An account keeps your place on the Elements Pro list.
        </p>
      </div>
      <form ref={formRef} onSubmit={onSubmit} noValidate className="grid gap-3">
        <TextField
          id="sign-up-name"
          label="Name"
          name="name"
          autoComplete="name"
          required
          maxLength={NAME_MAX}
          value={values.name}
          error={errors.name}
          onChange={(event) => update("name", event.target.value)}
        />
        <TextField
          id="sign-up-company"
          label="Company"
          hint="optional"
          name="company"
          autoComplete="organization"
          maxLength={COMPANY_MAX}
          value={values.company}
          error={errors.company}
          onChange={(event) => update("company", event.target.value)}
        />
        <TextField
          ref={emailRef}
          id="sign-up-email"
          label="Email"
          name="email"
          type="email"
          inputMode="email"
          autoComplete="email"
          autoCapitalize="none"
          spellCheck={false}
          required
          maxLength={EMAIL_MAX}
          value={values.email}
          error={errors.email}
          onChange={(event) => update("email", event.target.value)}
        />
        <div className="mt-1 flex items-start gap-2.5">
          <input
            id="sign-up-consent"
            name="consent"
            type="checkbox"
            required
            checked={values.consent}
            aria-invalid={errors.consent ? true : undefined}
            aria-describedby={errors.consent ? "sign-up-consent-error" : undefined}
            onChange={(event) => update("consent", event.target.checked)}
            className={cn("mt-[3px] size-4 shrink-0 rounded accent-foreground", errors.consent && "outline-2 outline-offset-2 outline-destructive")}
          />
          <label htmlFor="sign-up-consent" className="text-[13px] leading-5 text-muted-foreground">
            I have read and accept the{" "}
            <Link href="/privacy" target="_blank" rel="noopener" className="text-foreground underline underline-offset-2">
              privacy policy
              <span className="sr-only"> (opens in a new tab)</span>
            </Link>
            .
          </label>
          <span id="sign-up-consent-error" className="sr-only">
            {errors.consent}
          </span>
        </div>
        <FormMessage tone={state === "form" ? messageTone : "error"}>
          {state === "form" ? message : ""}
        </FormMessage>
        <button type="submit" disabled={pending} className={primaryButtonClassName}>
          {pending && state === "form" ? "Creating your account…" : "Create account"}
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
        We sent an activation link to
        {/* one truncated line, so the card height does not depend on the address */}
        <strong className="block truncate font-medium text-foreground">{values.email.trim()}.</strong>
        It expires in {LINK_MINUTES} minutes.
      </p>
      <p>Open it to activate your account and sign in. If nothing arrives within a few minutes, check your spam folder.</p>
    </LinkSent>
  );

  return <StateStack active={state} form={form} sent={sent} />;
}
