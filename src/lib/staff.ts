import "server-only";

import { notFound } from "next/navigation";

import { isAdmin } from "@/lib/auth";

/**
 * Hidden collections exist only for signed-in admins. Anyone else gets the same 404 as for a page that does
 * not exist, so the response does not reveal that there is something behind the URL.
 */
export async function requireAdmin() {
  if (!(await isAdmin())) notFound();
}

/** Admin-only pages are never indexed or followed. */
export const staffRobots = { index: false, follow: false, nocache: true } as const;
