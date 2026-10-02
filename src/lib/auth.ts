import "server-only";

import { betterAuth } from "better-auth";
import { drizzleAdapter } from "better-auth/adapters/drizzle";
import { APIError } from "better-auth/api";
import { nextCookies } from "better-auth/next-js";
import { admin, magicLink } from "better-auth/plugins";
import { eq } from "drizzle-orm";
import { headers } from "next/headers";

import { getDb, schema } from "@/db";
import { LINK_MINUTES } from "@/lib/account-fields";
import { type EmailMessage, sendEmail } from "@/lib/email";
import { companySchema, nameSchema } from "@/lib/server/account-schema";
import { ipAddressOptions } from "@/lib/server/client-ip";
import { activationEmail, noAccountEmail, signInEmail } from "@/lib/server/auth-emails";
import { claimEmailSlot, THROTTLE_MESSAGE } from "@/lib/server/throttle";

const adminEmails = (process.env.ADMIN_EMAILS ?? "")
  .split(",")
  .map((e) => e.trim().toLowerCase())
  .filter(Boolean);

/** Extra origins allowed to call the auth API, for example a tunnel to the dev server. */
const trustedOrigins = (process.env.BETTER_AUTH_TRUSTED_ORIGINS ?? "")
  .split(",")
  .map((origin) => origin.trim())
  .filter(Boolean);

/**
 * Sends the email behind every magic-link request. Which of the three emails goes out depends
 * on the account, but the API response is the same, so the form cannot be used to find out
 * whether an address is registered.
 */
async function sendMagicLinkEmail({ email, url }: { email: string; url: string }) {
  if (!claimEmailSlot(email)) throw new APIError("TOO_MANY_REQUESTS", { message: THROTTLE_MESSAGE });
  const db = await getDb();
  const [existing] = await db
    .select({ name: schema.user.name, emailVerified: schema.user.emailVerified })
    .from(schema.user)
    .where(eq(schema.user.email, email.toLowerCase()))
    .limit(1);
  let message: EmailMessage;
  if (!existing) message = noAccountEmail({ registerUrl: new URL("/sign-up", url).toString() });
  else if (existing.emailVerified) message = signInEmail({ name: existing.name, url });
  else message = activationEmail({ name: existing.name, url });
  await sendEmail(email, message);
}

/** `update-user` passes the name through unchecked; hold it to the same limits as registration. */
function checkNameUpdate<T extends { name?: unknown }>(data: T): T {
  if (data.name === undefined) return data;
  const parsed = nameSchema.safeParse(data.name);
  if (!parsed.success) throw new APIError("BAD_REQUEST", { message: parsed.error.issues[0]?.message ?? "Enter your name." });
  return { ...data, name: parsed.data };
}

async function create() {
  const db = await getDb();
  return betterAuth({
    appName: "LumeSec Elements",
    baseURL: process.env.BETTER_AUTH_URL ?? process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000",
    secret: process.env.BETTER_AUTH_SECRET ?? (process.env.NODE_ENV === "production" ? undefined : "dev-only-secret-change-me-0123456789abcdef"),
    trustedOrigins,
    database: drizzleAdapter(db, { provider: "pg", schema }),
    user: {
      additionalFields: {
        company: { type: "string", required: false, input: true, validator: { input: companySchema } },
      },
    },
    session: { expiresIn: 60 * 60 * 24 * 30, updateAge: 60 * 60 * 24, cookieCache: { enabled: true, maxAge: 300 } },
    // the client address drives rate limiting; the session hook below keeps it out of the database
    advanced: { cookiePrefix: "elements", ipAddress: ipAddressOptions },
    databaseHooks: {
      session: {
        create: {
          // no IP addresses in the session table
          before: async (s) => ({ data: { ...s, ipAddress: null } }),
        },
      },
      user: {
        create: {
          // the allow-list in ADMIN_EMAILS decides who sees /admin
          before: async (u) => ({ data: { ...u, role: adminEmails.includes(u.email.toLowerCase()) ? "admin" : "user" } }),
        },
        update: {
          before: async (data) => ({ data: checkNameUpdate(data) }),
        },
      },
    },
    plugins: [
      admin({ defaultRole: "user", adminRoles: ["admin"] }),
      // Accounts come only from /api/register; the first link a new account opens verifies its email.
      magicLink({ expiresIn: LINK_MINUTES * 60, disableSignUp: true, storeToken: "hashed", sendMagicLink: sendMagicLinkEmail }),
      nextCookies(),
    ],
  });
}

type Auth = Awaited<ReturnType<typeof create>>;

/**
 * Module-level rather than on globalThis: the database connection is the expensive part and
 * is cached in @/db, so a dev reload of this file picks up config changes without a restart.
 */
let instance: Promise<Auth> | undefined;

/** The better-auth instance, created on first use. */
export function getAuth() {
  instance ??= create().catch((err: unknown) => {
    instance = undefined;
    throw err;
  });
  return instance;
}

/** The session of the current request, or null. */
export async function getSession() {
  const auth = await getAuth();
  return auth.api.getSession({ headers: await headers() });
}

/** Whether the current request belongs to an admin (role, or an address in ADMIN_EMAILS). */
export async function isAdmin() {
  const s = await getSession();
  const u = s?.user as { role?: string; email?: string } | undefined;
  if (!u) return false;
  return u.role === "admin" || adminEmails.includes((u.email ?? "").toLowerCase());
}
