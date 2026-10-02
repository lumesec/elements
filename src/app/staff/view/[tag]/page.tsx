import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { HiddenLoaders } from "@/components/preview/hidden-loaders";
import { ViewFrame } from "@/components/preview/view-frame";
import { getHiddenElement } from "@/lib/catalog";
import { requireAdmin, staffRobots } from "@/lib/staff";

// Served at /view/{tag} for the hidden collections (rewrite in next.config.ts); admins only.
export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ tag: string }> }): Promise<Metadata> {
  const { tag } = await params;
  const e = getHiddenElement(tag);
  return { title: e ? `${e.title} preview` : "Not found", robots: staffRobots };
}

export default async function StaffViewPage({ params }: { params: Promise<{ tag: string }> }) {
  await requireAdmin();
  const { tag } = await params;
  const e = getHiddenElement(tag);
  if (!e) notFound();
  return (
    <>
      <HiddenLoaders />
      <ViewFrame e={e} />
    </>
  );
}
