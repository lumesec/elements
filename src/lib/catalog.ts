import collectionsJson from "@/generated/collections.json";
import elementsJson from "@/generated/elements.json";

import type { RegistryFile } from "@/lib/registry-files";

export type AttributeMeta = { name: string; prop: string; type: "string" | "number" | "boolean" };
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
};

export const elements = elementsJson as unknown as ElementMeta[];
export const collections = collectionsJson as unknown as CollectionMeta[];

export const totalComponents = elements.length;

const byTag = new Map(elements.map((e) => [e.tag, e]));
const byPath = new Map(elements.map((e) => [`${e.collection}/${e.slug}`, e]));

export const getElement = (tag: string) => byTag.get(tag);
export const getElementByPath = (collection: string, slug: string) => byPath.get(`${collection}/${slug}`);
export const getCollection = (slug: string) => collections.find((c) => c.slug === slug);
export const elementsIn = (collection: string) => elements.filter((e) => e.collection === collection);

export const elementHref = (e: Pick<ElementMeta, "collection" | "slug">) => `/components/${e.collection}/${e.slug}`;

/** Newest first: by kit date, then reverse catalog order inside a kit. */
export const newest = (n = 12) =>
  [...elements].sort((a, b) => b.added.localeCompare(a.added) || elements.indexOf(b) - elements.indexOf(a)).slice(0, n);

export function siblings(e: ElementMeta) {
  const list = elementsIn(e.collection);
  const i = list.findIndex((x) => x.tag === e.tag);
  return { prev: i > 0 ? list[i - 1] : null, next: i < list.length - 1 ? list[i + 1] : null };
}

/** Related: same group first, then same collection. */
export function related(e: ElementMeta, n = 4) {
  const same = elementsIn(e.collection).filter((x) => x.tag !== e.tag);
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
  "ln-egress",
  "px-orb",
  "hf-composer",
  "sv-trace",
  "px-otp",
  "hf-stat",
  "ui-send-button",
  "ln-throughput",
]
  .map((t) => byTag.get(t))
  .filter((e): e is ElementMeta => Boolean(e));
