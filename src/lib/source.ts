import { components, docs } from "fumadocs-mdx:collections/server";
import { type InferPageType, loader } from "fumadocs-core/source";

export const docsSource = loader({
  baseUrl: "/docs",
  source: docs.toFumadocsSource(),
});

export const componentsSource = loader({
  baseUrl: "/components",
  source: components.toFumadocsSource(),
});

export type DocPage = InferPageType<typeof docsSource>;
export type ComponentPage = InferPageType<typeof componentsSource>;
