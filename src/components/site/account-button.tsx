"use client";

import Link from "next/link";

import { UserIcon } from "@/components/icons";
import { authClient } from "@/lib/auth-client";
import { cn } from "@/lib/utils";

export function AccountButton({ className }: { className?: string }) {
  const { data, isPending } = authClient.useSession();
  const user = data?.user;
  if (isPending) return <span className={cn("hidden h-8 w-[62px] sm:block", className)} aria-hidden />;
  if (!user) {
    return (
      <Link
        href="/sign-in"
        className={cn("hidden h-8 items-center rounded-lg px-2.5 text-[13px] font-medium text-muted-foreground transition-colors hover:bg-muted/60 hover:text-foreground sm:inline-flex", className)}
      >
        Sign in
      </Link>
    );
  }
  const initials = (user.name || user.email || "?").split(/[\s@.]+/).filter(Boolean).slice(0, 2).map((s) => s[0]?.toUpperCase()).join("");
  return (
    <Link
      href={(user as { role?: string }).role === "admin" ? "/admin" : "/account"}
      aria-label="Your account"
      className={cn("hidden size-8 items-center justify-center rounded-full border border-border bg-muted font-mono text-[11px] font-medium text-foreground transition-colors hover:border-input sm:inline-flex", className)}
    >
      {user.image ? <img src={user.image} alt="" className="size-full rounded-full object-cover" /> : initials || <UserIcon size={14} />}
    </Link>
  );
}
