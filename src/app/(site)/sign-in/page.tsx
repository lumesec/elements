import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";

import { AuthFrame } from "@/components/auth/auth-frame";
import { SignInForm } from "@/components/auth/sign-in-form";
import { getSession } from "@/lib/auth";

export const metadata: Metadata = { title: "Sign in", robots: { index: false, follow: true } };
export const dynamic = "force-dynamic";

/** Explains the `error` that the magic-link endpoint appends when a link cannot be used. */
function linkErrorMessage(code: string | undefined) {
  if (!code) return undefined;
  if (code === "new_user_signup_disabled") return "There is no account for that address. Create one first.";
  if (code === "INVALID_TOKEN" || code === "EXPIRED_TOKEN") return "That link has expired or was already used. Request a new one.";
  return "That link did not work. Request a new one.";
}

export default async function SignInPage({ searchParams }: { searchParams: Promise<{ next?: string; error?: string }> }) {
  const { next, error } = await searchParams;
  const target = next?.startsWith("/") && !next.startsWith("//") ? next : "/account";
  if (await getSession()) redirect(target);
  return (
    <AuthFrame
      footer={
        <>
          No account yet?{" "}
          <Link href="/sign-up" className="font-medium text-foreground underline underline-offset-2">
            Create one
          </Link>
        </>
      }
    >
      <SignInForm next={target} linkError={linkErrorMessage(error)} />
    </AuthFrame>
  );
}
