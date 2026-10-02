import collectionsJson from "@/generated/collections.json";
import elementsJson from "@/generated/elements.json";

import type { RegistryFile } from "@/lib/registry-files";

export type AttributeMeta = { name: string; prop: string; type: "string" | "number" | "boolean" | "json" };
export type EventMeta = { name: string; prop: string; detail: string[] };
export type PropMeta = { name: string; type: string; default: string };
export type ControlMeta = { name: string; kind: "enum" | "boolean" | "number" | "string"; options: string[] | null; default: string | null };

export type ElementMeta = {
  tag: string;
  /** Native React component, or framework-free custom element with a React wrapper. */
  kind: "react" | "element";
  name: string;
  component: string;
  collection: string;
  slug: string;
  family: string | null;
  kit: string;
  title: string;
  description: string[];
  tryText: string | null;
  group: string | null;
  stage: string;
  stageClass: string;
  layout: "center" | "fill" | "wide";
  markup: string;
  shared: string[] | null;
  actions: { act: string | null; label: string }[];
  /** React props (native React components). */
  props: PropMeta[];
  attributes: AttributeMeta[];
  events: EventMeta[];
  methods: string[];
  properties: { name: string; writable: boolean }[];
  collisions: string[];
  observed: string[];
  /** Docs playground controls. */
  controls: ControlMeta[];
  /** Base props for the docs playground (native React components). */
  playgroundProps: Record<string, unknown>;
  formAssociated: boolean;
  /** `input`: shows your data (demo data until you pass it). `demo`: shows invented data only. `null`: shows no data. */
  data: "input" | "demo" | null;
  /** One sentence on what the data is and what can be set. */
  dataNote: string | null;
  nested: string[];
  added: string;
  lines: number;
  tier: "free" | "pro";
  /** Files for a manual install, in order. */
  files: RegistryFile[];
  /** `html` is null for native React components. */
  usage: { react: string; html: string | null; uses: string[] };
};

export type CollectionMeta = {
  slug: string;
  title: string;
  prefix: string;
  summary: string;
  description: string;
  count: number;
  /** Native React components, custom elements, or both. */
  kind: "react" | "element" | "mixed";
  kits: string[];
  family: string | null;
  groups: string[];
  updated: string;
  /** Only a signed-in admin sees it; see `hiddenElements`. */
  hidden?: boolean;
};

const allCollections = collectionsJson as unknown as CollectionMeta[];
const allElements = elementsJson as unknown as ElementMeta[];
const hiddenSlugs = new Set(allCollections.filter((c) => c.hidden).map((c) => c.slug));

/**
 * The public catalog. Collections marked `hidden` (scripts/lib/catalog.mjs) are left out of everything built
 * from these: pages, lists, navigation, search, sitemap, llms.txt, registry and counts.
 */
export const elements = allElements.filter((e) => !hiddenSlugs.has(e.collection));
export const collections = allCollections.filter((c) => !c.hidden);

/** Hidden collections and their components. Only for the admin-only `/staff` routes and `/api/admin/nav`. */
export const hiddenCollections = allCollections.filter((c) => c.hidden);
export const hiddenElements = allElements.filter((e) => hiddenSlugs.has(e.collection));
/** Whether a collection slug belongs to a hidden collection. */
export const isHiddenCollection = (slug: string) => hiddenSlugs.has(slug);
/** Whether a tag belongs to a hidden collection, including tags of components that do not exist. */
export const isHiddenTag = (tag: string) => hiddenCollections.some((c) => tag.startsWith(c.prefix));

export const totalComponents = elements.length;

const byTag = new Map(elements.map((e) => [e.tag, e]));
const byPath = new Map(elements.map((e) => [`${e.collection}/${e.slug}`, e]));
const hiddenByTag = new Map(hiddenElements.map((e) => [e.tag, e]));

export const getElement = (tag: string) => byTag.get(tag);
export const getElementByPath = (collection: string, slug: string) => byPath.get(`${collection}/${slug}`);
export const getCollection = (slug: string) => collections.find((c) => c.slug === slug);
export const elementsIn = (collection: string) => elements.filter((e) => e.collection === collection);

/** A public component, or with `staff` (admin-only pages) also a hidden one. */
export const findElement = (tag: string, staff = false) => byTag.get(tag) ?? (staff ? hiddenByTag.get(tag) : undefined);

/** Admin-only lookups in the hidden collections. */
export const getHiddenElement = (tag: string) => hiddenByTag.get(tag);
export const getHiddenElementByPath = (collection: string, slug: string) => hiddenElements.find((e) => e.collection === collection && e.slug === slug);
export const getHiddenCollection = (slug: string) => hiddenCollections.find((c) => c.slug === slug);
export const hiddenElementsIn = (collection: string) => hiddenElements.filter((e) => e.collection === collection);

export const elementHref = (e: Pick<ElementMeta, "collection" | "slug">) => `/components/${e.collection}/${e.slug}`;

/** Newest first: by kit date, then reverse catalog order inside a kit. */
export const newest = (n = 12) =>
  [...elements].sort((a, b) => b.added.localeCompare(a.added) || elements.indexOf(b) - elements.indexOf(a)).slice(0, n);

export function siblings(e: ElementMeta) {
  const list = isHiddenCollection(e.collection) ? hiddenElementsIn(e.collection) : elementsIn(e.collection);
  const i = list.findIndex((x) => x.tag === e.tag);
  return { prev: i > 0 ? list[i - 1] : null, next: i < list.length - 1 ? list[i + 1] : null };
}

/** Related: same group first, then same collection. */
export function related(e: ElementMeta, n = 4) {
  const same = (isHiddenCollection(e.collection) ? hiddenElementsIn(e.collection) : elementsIn(e.collection)).filter((x) => x.tag !== e.tag);
  const group = same.filter((x) => x.group === e.group);
  const rest = same.filter((x) => x.group !== e.group);
  return [...group, ...rest].slice(0, n);
}

/** Featured components for the landing page and empty states. */
export const featured = [
  "effort-slider",
  "ui-context-meter",
  "hf-gauge",
  "ui-dial",
  "px-orb",
  "hf-composer",
  "px-otp",
  "hf-stat",
  "hf-area",
  "px-splitflap",
  "hf-leaderboard",
  "ui-send-button",
]
  .map((t) => byTag.get(t))
  .filter((e): e is ElementMeta => Boolean(e));
