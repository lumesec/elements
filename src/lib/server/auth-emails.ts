import "server-only";

import { LINK_MINUTES } from "@/lib/account-fields";
import { type EmailMessage, renderEmail } from "@/lib/email";

/** Sent to an account whose email address is not verified yet. Opening the link verifies it and signs in. */
export function activationEmail({ name, url }: { name: string; url: string }): EmailMessage {
  return renderEmail({
    subject: "Activate your LumeSec Elements account",
    preview: "One click and your Elements account is active.",
    eyebrow: "Registration",
    heading: name ? `Welcome, ${name}.` : "Welcome.",
    body: "Confirm your email address to activate your account. You'll be signed in at the same time.",
    action: { label: "Activate account", url },
    expiresMinutes: LINK_MINUTES,
    note: "Didn't register? Ignore this email. The account stays inactive.",
  });
}

/** Sent to an active account. */
export function signInEmail({ url }: { name: string; url: string }): EmailMessage {
  return renderEmail({
    subject: "Your LumeSec Elements sign-in link",
    preview: "One click and you're in. No password.",
    eyebrow: "Sign-in",
    heading: "Sign in to Elements",
    body: "Click the button to sign in. No password needed.",
    action: { label: "Sign in", url },
    expiresMinutes: LINK_MINUTES,
  });
}

/** Sent when someone asks for a link for an address with no account. Same API response as the other two. */
export function noAccountEmail({ registerUrl }: { registerUrl: string }): EmailMessage {
  return renderEmail({
    subject: "No LumeSec Elements account for this address",
    preview: "A sign-in link was requested, but this address has no account.",
    eyebrow: "Sign-in",
    heading: "No account for this address",
    body: "A sign-in link was requested for this address, but no Elements account uses it. Create one with your name and email address.",
    action: { label: "Create an account", url: registerUrl },
  });
}
