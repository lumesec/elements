import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { ArrowLeftIcon } from "@/components/icons";
import { ComponentPreview } from "@/components/preview/component-preview";
import { LumeSecMark } from "@/components/site/logo";
import { ThemeToggle } from "@/components/site/theme";
import { elementHref, elements, getElement } from "@/lib/catalog";

export function generateStaticParams() {
  return elements.map((e) => ({ tag: e.tag }));
}

export const dynamicParams = false;

export async function generateMetadata({ params }: { params: Promise<{ tag: string }> }): Promise<Metadata> {
  const { tag } = await params;
  const e = getElement(tag);
  return { title: e ? `${e.title} preview` : "Preview", robots: { index: false, follow: true }, alternates: e ? { canonical: elementHref(e) } : undefined };
}

/** A component on its own, for screenshots, demos and testing at any size. */
export default async function ViewPage({ params }: { params: Promise<{ tag: string }> }) {
  const { tag } = await params;
  const e = getElement(tag);
  if (!e) notFound();
  return (
    <div className="flex min-h-dvh flex-col">
      <header className="flex h-11 items-center justify-between border-b border-border px-3">
        <Link href={elementHref(e)} className="flex items-center gap-2 rounded-md px-2 py-1 text-[13px] text-muted-foreground transition-colors hover:text-foreground">
          <ArrowLeftIcon size={14} />
          <LumeSecMark className="h-[13px] w-auto" />
          <span className="font-medium text-foreground">{e.title}</span>
          <span className="font-mono text-[11.5px]">{e.kind === "react" ? `<${e.component} />` : `<${e.tag}>`}</span>
        </Link>
        <ThemeToggle />
      </header>
      <ComponentPreview variant="view" tag={e.tag} kind={e.kind} component={e.component} html={e.stage} layout={e.layout} stageClass={e.stageClass} actions={e.kind === "element" ? e.actions : []} tryText={e.tryText} eager className="flex-1" />
    </div>
  );
}
