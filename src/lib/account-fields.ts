/**
 * Limits and timings shared by the auth config, the registration route and the account forms.
 * Client-safe: no server imports.
 */

/** Longest accepted name, in characters. */
export const NAME_MAX = 80;

/** Longest accepted company name, in characters. */
export const COMPANY_MAX = 120;

/** Longest accepted email address (the SMTP path limit). */
export const EMAIL_MAX = 254;

/** How long a sign-in or activation link stays valid. */
export const LINK_MINUTES = 15;

/** Minimum gap between two emails to the same address. */
export const RESEND_SECONDS = 60;
