import { isAPIError } from "better-auth/api";
import { headers } from "next/headers";

import { RESEND_SECONDS } from "@/lib/account-fields";
import { getAuth } from "@/lib/auth";
import { registrationSchema } from "@/lib/server/account-schema";
import { secondsUntilNextEmail, THROTTLE_MESSAGE } from "@/lib/server/throttle";

/** Where the link in the email leads after it signs the user in. */
const WELCOME_URL = "/account?welcome=1";
const RETURNING_URL = "/account";
/** Where an expired or used link leads; the sign-in page explains the `error` it receives. */
const ERROR_URL = "/sign-in";

function json(body: unknown, status: number, init?: HeadersInit) {
  return Response.json(body, { status, headers: init });
}

function throttled(seconds: number) {
  return json({ error: THROTTLE_MESSAGE, retryAfter: seconds }, 429, { "Retry-After": String(seconds) });
}

/**
 * Registers an account and emails its activation link.
 *
 * New addresses get an unverified account with name and company; the link verifies the email
 * when it is opened. An address that is already registered only gets a link. The response is
 * the same in both cases, so this route cannot be used to find out who has an account.
 */
export async function POST(request: Request) {
  if (!request.headers.get("content-type")?.includes("application/json")) {
    return json({ error: "Send the form as JSON." }, 415);
  }

  const auth = await getAuth();
  const ctx = await auth.$context;
  // Browsers always send Origin on POST; refuse cross-site form posts.
  const origin = request.headers.get("origin");
  if (origin && !ctx.isTrustedOrigin(origin)) return json({ error: "This origin is not allowed." }, 403);

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return json({ error: "Send the form as JSON." }, 400);
  }
  const parsed = registrationSchema.safeParse(body);
  if (!parsed.success) {
    const fields: Record<string, string> = {};
    for (const issue of parsed.error.issues) {
      const key = String(issue.path[0] ?? "form");
      fields[key] ??= issue.message;
    }
    return json({ error: "Check the highlighted fields.", fields }, 400);
  }
  const { name, company = null, email } = parsed.data;

  const wait = secondsUntilNextEmail(email);
  if (wait > 0) return throttled(wait);

  // Through the internal adapter, so the database hooks (admin role from ADMIN_EMAILS) still run.
  let existing = (await ctx.internalAdapter.findUserByEmail(email))?.user ?? null;
  if (!existing) {
    try {
      await ctx.internalAdapter.createUser({ email, name, company, emailVerified: false }, { method: "registration" });
    } catch (err) {
      // a parallel request created it first
      existing = (await ctx.internalAdapter.findUserByEmail(email))?.user ?? null;
      if (!existing) throw err;
    }
  } else if (!existing.emailVerified) {
    // Nobody has proven this address yet, so the latest registration's details win.
    await ctx.internalAdapter.updateUser(existing.id, { name, company });
  }

  try {
    await auth.api.signInMagicLink({
      body: { email, callbackURL: existing?.emailVerified ? RETURNING_URL : WELCOME_URL, errorCallbackURL: ERROR_URL },
      headers: await headers(),
    });
  } catch (err) {
    if (isAPIError(err) && err.statusCode === 429) return throttled(secondsUntilNextEmail(email) || RESEND_SECONDS);
    throw err;
  }

  return json({ ok: true }, 200);
}
