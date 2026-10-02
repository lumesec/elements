"use client";

import { useRouter } from "next/navigation";
import * as React from "react";

import { FormMessage, primaryButtonClassName, TextField } from "@/components/auth/form-parts";
import { CheckIcon } from "@/components/icons";
import { COMPANY_MAX, NAME_MAX } from "@/lib/account-fields";
import { authClient } from "@/lib/auth-client";
import { cn } from "@/lib/utils";

export function JoinWaitlist({ joined: initial }: { joined: boolean }) {
  const [joined, setJoined] = React.useState(initial);
  const [pending, setPending] = React.useState(false);
  if (joined) {
    return (
      <p className="flex items-center gap-2 text-[14px]">
        <CheckIcon size={15} className="text-success" />
        You are on the list. We will email you when Elements Pro opens.
      </p>
    );
  }
  return (
    <button
      type="button"
      disabled={pending}
      onClick={async () => {
        setPending(true);
        const res = await fetch("/api/waitlist", { method: "POST" });
        setPending(false);
        if (res.ok) setJoined(true);
      }}
      className="h-10 rounded-lg bg-primary px-4 text-[14px] font-medium text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-50"
    >
      {pending ? "Adding you…" : "Join the Elements Pro list"}
    </button>
  );
}

type Profile = { name: string; company: string };

/** Edits the account's name and company. The email address is the sign-in identity and stays fixed. */
export function ProfileForm({ name, company }: Profile) {
  const router = useRouter();
  const [values, setValues] = React.useState<Profile>({ name, company });
  const [saved, setSaved] = React.useState<Profile>({ name, company });
  const [errors, setErrors] = React.useState<Partial<Profile>>({});
  const [message, setMessage] = React.useState("");
  const [messageTone, setMessageTone] = React.useState<"error" | "info">("info");
  const [pending, setPending] = React.useState(false);
  const nameRef = React.useRef<HTMLInputElement>(null);
  const companyRef = React.useRef<HTMLInputElement>(null);

  const next = { name: values.name.trim(), company: values.company.trim() };
  const dirty = next.name !== saved.name || next.company !== saved.company;

  function update(key: keyof Profile, value: string) {
    setValues((current) => ({ ...current, [key]: value }));
    setErrors((current) => ({ ...current, [key]: undefined }));
    setMessage("");
  }

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const found: Partial<Profile> = {};
    if (!next.name) found.name = "Required";
    else if (next.name.length > NAME_MAX) found.name = `At most ${NAME_MAX} characters`;
    if (next.company.length > COMPANY_MAX) found.company = `At most ${COMPANY_MAX} characters`;
    setErrors(found);
    if (found.name || found.company) {
      setMessageTone("error");
      setMessage("Check the highlighted fields.");
      (found.name ? nameRef : companyRef).current?.focus();
      return;
    }
    setPending(true);
    let failure: string | null = null;
    try {
      const { error } = await authClient.updateUser({ name: next.name, company: next.company });
      if (error) failure = error.message || "Your changes could not be saved. Try again.";
    } catch {
      failure = "The server could not be reached. Try again.";
    }
    setPending(false);
    if (failure) {
      setMessageTone("error");
      setMessage(failure);
      return;
    }
    setValues(next);
    setSaved(next);
    setMessageTone("info");
    setMessage("Saved.");
    router.refresh();
  }

  return (
    <form onSubmit={onSubmit} noValidate className="grid gap-3">
      <TextField
        ref={nameRef}
        id="account-name"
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
        ref={companyRef}
        id="account-company"
        label="Company"
        hint="optional"
        name="company"
        autoComplete="organization"
        maxLength={COMPANY_MAX}
        value={values.company}
        error={errors.company}
        onChange={(event) => update("company", event.target.value)}
      />
      <div className="mt-1 flex items-center justify-between gap-4">
        <FormMessage tone={messageTone}>{message}</FormMessage>
        <button type="submit" disabled={pending || !dirty} className={cn(primaryButtonClassName, "h-9 shrink-0 px-3 text-[13px]")}>
          {pending ? "Saving…" : "Save changes"}
        </button>
      </div>
    </form>
  );
}

export function SignOutButton() {
  const router = useRouter();
  return (
    <button
      type="button"
      onClick={async () => {
        await authClient.signOut();
        router.push("/");
        router.refresh();
      }}
      className="h-9 rounded-lg border border-border px-3 text-[13px] font-medium transition-colors hover:border-input"
    >
      Sign out
    </button>
  );
}
