"use client";

import * as React from "react";

import { authClient } from "@/lib/auth-client";
import type { NavCollection } from "@/lib/nav";

const NONE: NavCollection[] = [];
/** One request per signed-in user and page load. */
let cache: { user: string; request: Promise<NavCollection[]> } | null = null;

/**
 * The hidden collections as navigation, for a signed-in admin. Empty for everyone else: visitors make no
 * request, and other signed-in users get a 404 from /api/admin/nav. Nothing about the hidden collections is
 * in the page or its bundles until that request succeeds.
 */
export function useAdminNav(): NavCollection[] {
  const { data } = authClient.useSession();
  const user = data?.user?.id ?? null;
  const [state, setState] = React.useState<{ user: string; collections: NavCollection[] } | null>(null);

  React.useEffect(() => {
    if (!user) return;
    if (cache?.user !== user) {
      const request = fetch("/api/admin/nav", { cache: "no-store" })
        .then((res): Promise<{ collections?: NavCollection[] }> | { collections?: NavCollection[] } => (res.ok ? res.json() : {}))
        .then((body) => body.collections ?? NONE)
        .catch(() => NONE);
      cache = { user, request };
    }
    let live = true;
    void cache.request.then((collections) => live && setState({ user, collections }));
    return () => {
      live = false;
    };
  }, [user]);

  return state && state.user === user ? state.collections : NONE;
}
