import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { ComponentView } from "@/components/docs/component-view";
import { HiddenLoaders } from "@/components/preview/hidden-loaders";
import { getHiddenCollection, getHiddenElementByPath } from "@/lib/catalog";
import { componentsSource } from "@/lib/source";
import { requireAdmin, staffRobots } from "@/lib/staff";

type Params = { collection: string; slug: string };

// Served at /components/{collection}/{slug} for the hidden collections (rewrite in next.config.ts); admins only.
export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<Params> }): Promise<Metadata> {
  const { collection, slug } = await params;
  const e = getHiddenElementByPath(collection, slug);
  return { title: e ? e.title : "Not found", robots: staffRobots };
}

export default async function StaffComponentPage({ params }: { params: Promise<Params> }) {
  await requireAdmin();
  const { collection, slug } = await params;
  const e = getHiddenElementByPath(collection, slug);
  const col = getHiddenCollection(collection);
  const page = componentsSource.getPage([collection, slug]);
  if (!e || !col || !page) notFound();
  return (
    <>
      <HiddenLoaders />
      <ComponentView e={e} col={col} page={page} staff />
    </>
  );
}
