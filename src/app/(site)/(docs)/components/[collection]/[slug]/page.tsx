import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { Feedback } from "@/components/docs/feedback";
import { PageActions } from "@/components/docs/page-actions";
import { Chip, PageHeader, PrevNext } from "@/components/docs/page-parts";
import { DocsRail } from "@/components/docs/rail";
import { CollectionGlyph } from "@/components/icons";
import { getMDXComponents } from "@/components/mdx";
import { RelatedComponents } from "@/components/mdx/related";
import { site } from "@/config/site";
import { elements, getCollection, getElementByPath, siblings } from "@/lib/catalog";
import { breadcrumbJsonLd, componentJsonLd, JsonLd, ogImage } from "@/lib/seo";
import { componentsSource } from "@/lib/source";
import { absoluteUrl } from "@/lib/utils";

type Params = { collection: string; slug: string };

export function generateStaticParams() {
  return elements.map((e) => ({ collection: e.collection, slug: e.slug }));
}

export const dynamicParams = false;

export async function generateMetadata({ params }: { params: Promise<Params> }): Promise<Metadata> {
  const { collection, slug } = await params;
  const e = getElementByPath(collection, slug);
  const page = componentsSource.getPage([collection, slug]);
  const col = getCollection(collection);
  if (!e || !page || !col) return {};
  const title = `${e.title} · ${col.title} component`;
  const url = `/components/${collection}/${slug}`;
  return {
    title,
    description: page.data.description,
    keywords: [e.title, e.tag, `${e.title} component`, `react ${e.title.toLowerCase()}`, `shadcn ${e.title.toLowerCase()}`, col.title, "web component"],
    alternates: { canonical: url, types: { "text/markdown": `${url}.md` } },
    openGraph: { type: "article", title, description: page.data.description, url, modifiedTime: e.added, images: ogImage(url, title) },
    twitter: { card: "summary_large_image", title, description: page.data.description, images: ogImage(url, title) },
  };
}

export default async function ComponentPage({ params }: { params: Promise<Params> }) {
  const { collection, slug } = await params;
  const e = getElementByPath(collection, slug);
  const page = componentsSource.getPage([collection, slug]);
  const col = getCollection(collection);
  if (!e || !page || !col) notFound();

  const MDX = page.data.body;
  const path = `/components/${collection}/${slug}`;
  const { prev, next } = siblings(e);
  const registryUrl = `${site.url}/r/${e.tag}.json`;

  return (
    <div className="grid xl:grid-cols-[minmax(0,1fr)_288px]">
      <JsonLd
        data={[
          componentJsonLd(e, path, col.title),
          breadcrumbJsonLd([
            { name: "Components", path: "/components" },
            { name: col.title, path: `/components/${collection}` },
            { name: e.title, path },
          ]),
        ]}
      />
      <article className="min-w-0 px-5 pt-8 pb-20 sm:px-10">
        <div className="mx-auto max-w-[840px]">
          <PageHeader
            crumbs={[
              { name: "Components", href: "/components" },
              { name: col.title, href: `/components/${collection}` },
              { name: e.title },
            ]}
            meta={
              <>
                <Chip>
                  <CollectionGlyph slug={collection} size={12} />
                  {e.kind === "react" ? `<${e.component} />` : `<${e.tag}>`}
                </Chip>
                <Chip mono={false}>{e.kind === "react" ? "React" : "Custom element"}</Chip>
                {e.group && <Chip mono={false}>{e.group}</Chip>}
                {e.formAssociated && <Chip mono={false}>Form control</Chip>}
                <Chip className="border-transparent bg-muted text-foreground">Free</Chip>
              </>
            }
            title={e.title}
            description={page.data.description}
            actions={<PageActions url={absoluteUrl(path)} markdownPath={`${path}.md`} registryUrl={registryUrl} item={e.tag} />}
          />
          <div className="prose mt-8">
            <MDX components={getMDXComponents({ RelatedComponents })} />
          </div>
          {/* the rail holds the feedback on wide screens */}
          <Feedback path={path} className="mt-12 border-t border-border pt-6 xl:hidden" />
          <PrevNext
            prev={prev ? { title: prev.title, href: `/components/${prev.collection}/${prev.slug}`, meta: prev.tag } : null}
            next={next ? { title: next.title, href: `/components/${next.collection}/${next.slug}`, meta: next.tag } : null}
          />
        </div>
      </article>
      <DocsRail toc={page.data.toc} path={path} file={`content/components/${collection}/${slug}.mdx`} title={e.title} />
    </div>
  );
}
