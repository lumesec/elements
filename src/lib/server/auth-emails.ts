import "server-only";

import { LINK_MINUTES } from "@/lib/account-fields";
import { type EmailMessage, renderEmail } from "@/lib/email";

const PRODUCT = "LumeSec Elements";
const EXPIRY = `The link expires in ${LINK_MINUTES} minutes and works once.`;

function greeting(name: string) {
  return name ? `Hi ${name},` : "Hi,";
}

/** Sent to an account whose email address is not verified yet. Opening the link verifies it and signs in. */
export function activationEmail({ name, url }: { name: string; url: string }): EmailMessage {
  return renderEmail({
    subject: `Activate your ${PRODUCT} account`,
    preheader: `Open the link to activate your account. ${EXPIRY}`,
    heading: "Activate your account",
    paragraphs: [greeting(name), `Open the link below to activate your ${PRODUCT} account. It signs you in at the same time.`],
    action: { label: "Activate account", url },
    note: `${EXPIRY} If you did not register, ignore this email and the account stays inactive.`,
    origin: new URL(url).origin,
  });
}

/** Sent to an active account. */
export function signInEmail({ name, url }: { name: string; url: string }): EmailMessage {
  return renderEmail({
    subject: `Sign in to ${PRODUCT}`,
    preheader: `Your sign-in link. ${EXPIRY}`,
    heading: "Sign in",
    paragraphs: [greeting(name), `Use the link below to sign in to ${PRODUCT}.`],
    action: { label: "Sign in", url },
    note: `${EXPIRY} If you did not ask for it, ignore this email. Nobody can sign in without the link.`,
    origin: new URL(url).origin,
  });
}

/** Sent when someone asks for a link for an address with no account. Same API response as the other two. */
export function noAccountEmail({ registerUrl }: { registerUrl: string }): EmailMessage {
  return renderEmail({
    subject: `No ${PRODUCT} account for this address`,
    preheader: "A sign-in link was requested for this address, but there is no account for it.",
    heading: "No account for this address",
    paragraphs: [
      `A sign-in link was requested for this email address on ${PRODUCT}, but no account uses it.`,
      "To create an account, register with your name and email address.",
    ],
    action: { label: "Create an account", url: registerUrl },
    note: "If you did not ask for a link, ignore this email. Nothing has changed.",
    origin: new URL(registerUrl).origin,
  });
}
