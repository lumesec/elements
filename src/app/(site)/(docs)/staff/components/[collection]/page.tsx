import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { CollectionView } from "@/components/docs/collection-view";
import { HiddenLoaders } from "@/components/preview/hidden-loaders";
import { getHiddenCollection } from "@/lib/catalog";
import { requireAdmin, staffRobots } from "@/lib/staff";

// Served at /components/{collection} for the hidden collections (rewrite in next.config.ts); admins only.
export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ collection: string }> }): Promise<Metadata> {
  const { collection } = await params;
  const c = getHiddenCollection(collection);
  return { title: c ? `${c.title} components` : "Not found", robots: staffRobots };
}

export default async function StaffCollectionPage({ params }: { params: Promise<{ collection: string }> }) {
  await requireAdmin();
  const { collection } = await params;
  const c = getHiddenCollection(collection);
  if (!c) notFound();
  return (
    <>
      <HiddenLoaders />
      <CollectionView c={c} staff />
    </>
  );
}
