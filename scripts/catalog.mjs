#!/usr/bin/env node
// Builds the component metadata from the registry sources, which are the source of truth:
//   content/catalog.json               curated entries: title, description, demo markup, group, layout
//   content/meta/{tag}.json            verified API notes (props for React components, attributes and
//                                      events for custom elements)
//   registry/components/lumesec/       native React components ({tag}.tsx with a demo in
//                                      registry/examples/{tag}-demo.tsx) and typed custom elements
//                                      ({tag}.element.ts)
// Writes:
//   registry/components/lumesec/{tag}.tsx   typed React wrapper, for custom elements only
//   src/generated/elements.json             metadata for docs, search, llms.txt and the registry
//   src/generated/collections.json          collection metadata with counts
//   src/generated/loaders.ts                lazy element loaders for live previews (hidden-loaders.ts: the
//                                           hidden collections, for the admin-only pages)
//   src/generated/demos.ts, react-tags.json React demos for live previews
//
// Run after adding or changing a component, its demo or its notes: `pnpm catalog`.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import ts from "typescript";

import { COLLECTIONS, ENGINES, HIDDEN_PREFIXES, LIB_MODULES, SITE_URL } from "./lib/catalog.mjs";
import { usageFor } from "./lib/usage.mjs";

const ROOT = process.cwd();
const COMPONENTS = join(ROOT, "registry/components/lumesec");
const LIB = join(ROOT, "registry/lib/lumesec");
const EXAMPLES = join(ROOT, "registry/examples");
const GENERATED = join(ROOT, "src/generated");

// --dry: analyse and report without writing anything
const DRY = process.argv.includes("--dry");
const write = (file, text) => {
  if (!DRY) writeFileSync(file, text.replace(/\r\n/g, "\n"));
};
const readJson = (file) => JSON.parse(readFileSync(file, "utf8"));
const pascal = (s) => s.split(/[-_\s]+/).filter(Boolean).map((p) => p[0].toUpperCase() + p.slice(1)).join("");
const camel = (s) => {
  const p = pascal(s);
  return p[0].toLowerCase() + p.slice(1);
};

const catalog = readJson(join(ROOT, "content/catalog.json"));
const collectionOf = Object.fromEntries(COLLECTIONS.map((c) => [c.slug, c]));
const knownTags = new Set(catalog.map((e) => e.tag));

/** Verified API notes written for the docs (content/meta/{tag}.json). */
function readNotes(tag) {
  const file = join(ROOT, "content/meta", `${tag}.json`);
  if (!existsSync(file)) return null;
  try {
    return readJson(file);
  } catch (error) {
    throw new Error(`content/meta/${tag}.json: ${error.message}`);
  }
}

/** A native React component: its .tsx is not a wrapper and it has a demo. */
function kindOf(tag) {
  const component = join(COMPONENTS, `${tag}.tsx`);
  const demo = join(EXAMPLES, `${tag}-demo.tsx`);
  if (existsSync(demo) && existsSync(component) && !readFileSync(component, "utf8").includes("useLumesecElement")) return "react";
  return "element";
}

function elementSource(tag) {
  for (const ext of ["ts", "js"]) {
    const file = join(COMPONENTS, `${tag}.element.${ext}`);
    if (existsSync(file)) return { file, ext, text: readFileSync(file, "utf8") };
  }
  throw new Error(`${tag}: neither a native React component nor a custom element module`);
}

/* ------------------------------------------------------------------ source analysis */

const LIFECYCLE = new Set([
  "constructor", "connectedCallback", "disconnectedCallback", "attributeChangedCallback", "adoptedCallback",
  "formResetCallback", "formDisabledCallback", "formStateRestoreCallback", "formAssociatedCallback",
]);

/** Classes in a module: members (methods, accessors, fields) and observed attributes. */
function classesIn(text, fileName) {
  const sf = ts.createSourceFile(fileName, text, ts.ScriptTarget.Latest, true);
  const classes = [];
  const visit = (node) => {
    if (ts.isClassDeclaration(node) && node.name) {
      const members = [];
      let observed = [];
      for (const m of node.members) {
        const name = m.name && (ts.isIdentifier(m.name) || ts.isStringLiteral(m.name)) ? m.name.text : null;
        if (!name) continue;
        const isStatic = m.modifiers?.some((mod) => mod.kind === ts.SyntaxKind.StaticKeyword);
        if (isStatic && name === "observedAttributes") {
          observed = [...m.getText(sf).matchAll(/['"]([a-z][a-z0-9-]*)['"]/g)].map((x) => x[1]);
          continue;
        }
        if (isStatic) continue;
        const isPrivate = m.modifiers?.some((mod) => mod.kind === ts.SyntaxKind.PrivateKeyword || mod.kind === ts.SyntaxKind.ProtectedKeyword);
        const kind = ts.isGetAccessor(m) ? "get" : ts.isSetAccessor(m) ? "set" : ts.isMethodDeclaration(m) ? "method" : "field";
        members.push({ name, kind, private: Boolean(isPrivate) });
      }
      classes.push({ name: node.name.text, members, observed });
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);
  return classes;
}

/** Attribute names and their types detected from attribute reads (fallback when there are no notes). */
function detectAttributes(code) {
  const attrs = new Map();
  const rank = { number: 3, boolean: 2, string: 1 };
  const add = (name, type) => {
    if (/^(data|aria)-/.test(name)) return;
    const current = attrs.get(name);
    if (!current || rank[type] > rank[current]) attrs.set(name, type);
  };
  for (const m of code.matchAll(/this\.num\(\s*['"]([a-z][a-z0-9-]*)['"]/g)) add(m[1], "number");
  for (const m of code.matchAll(/this\.hasAttribute\(\s*['"]([a-z][a-z0-9-]*)['"]/g)) add(m[1], "boolean");
  for (const m of code.matchAll(/this\.getAttribute\(\s*['"]([a-z][a-z0-9-]*)['"]/g)) add(m[1], "string");
  return attrs;
}

/** Event names fired by the module (fallback when there are no notes). */
function detectEvents(code) {
  const events = new Set();
  for (const m of code.matchAll(/\.emit(?:<[^()]*?>)?\(\s*['"]([a-z][\w-]*)['"]/g)) events.add(m[1]);
  for (const m of code.matchAll(/new (?:Custom)?Event(?:<[^()]*?>)?\(\s*['"]([a-z][\w-]*)['"]/g)) events.add(m[1]);
  return [...events];
}

/** Other components a module renders or imports. */
function nestedTags(tag, code) {
  const found = new Set();
  for (const m of code.matchAll(/<([a-z][a-z0-9]*-[a-z0-9-]+)[\s>/]/g)) found.add(m[1]);
  for (const m of code.matchAll(/@\/components\/lumesec\/([a-z0-9-]+?)(?:\.element)?["']/g)) found.add(m[1]);
  found.delete(tag);
  return [...found].filter((t) => knownTags.has(t)).sort();
}

/* ------------------------------------------------------------------ typed notes -> TS */

const ALLOWED_REFS = new Set(["Record", "Array", "ReadonlyArray", "Promise", "Date", "File", "FileList", "Blob", "FormData", "Map", "Set", "HTMLElement", "Element", "Event"]);

/** True when `src` parses as a TypeScript type using only built-in names. */
function validTs(src) {
  const sf = ts.createSourceFile("t.ts", `type __T = ${src};`, ts.ScriptTarget.Latest, true);
  if (sf.parseDiagnostics?.length || sf.statements.length !== 1) return false;
  let ok = true;
  const visit = (n) => {
    if (ts.isTypeReferenceNode(n) && !ALLOWED_REFS.has(n.typeName.getText(sf))) ok = false;
    ts.forEachChild(n, visit);
  };
  visit(sf);
  return ok;
}

/** Notes write attribute types loosely ("number", "low | medium", "'a' | 'b'"); turn them into prop types. */
function propType(raw) {
  const t = String(raw ?? "string").trim();
  if (/^bool/i.test(t)) return "boolean";
  if (/^number\b/i.test(t) && !t.includes("|")) return "number";
  const words = t.split("|").map((w) => w.trim());
  if (words.length > 1 && words.every((w) => /^[a-z][\w-]*$/i.test(w) && !["string", "number", "boolean"].includes(w))) return words.map((w) => JSON.stringify(w)).join(" | ");
  if (words.length > 1 && validTs(t)) return t.replace(/'/g, '"');
  return "string";
}

const jsdoc = (text, indent = "  ") => (text ? `${indent}/** ${String(text).replace(/\*\//g, "*\\/").replace(/\s+/g, " ").trim()} */\n` : "");
const RESERVED_PROPS = new Set(["children", "className", "style", "ref", "key", "id", "slot"]);

/* ------------------------------------------------------------------ element wrappers */

/** The wrapper's note on data: demo-only components say so where the developer reads the props. */
function dataDoc(notes) {
  const kind = notes?.data?.kind;
  if (kind !== "demo" && kind !== "input") return "";
  const note = String(notes.data.note ?? "").replace(/\*\//g, "*\/").replace(/\s+/g, " ").trim();
  return kind === "demo"
    ? `
 *
 * Demo data: ${note} It cannot show your own data yet; use it as a template.`
    : `
 *
 * Data: ${note}`;
}

function wrapper(entry, info) {
  const name = entry.component;
  const collection = collectionOf[entry.collection];
  const notes = info.notes;
  const attrs = info.attributeNotes.filter((a) => a?.name && !RESERVED_PROPS.has(camel(a.name)) && !/^(data|aria)-/.test(a.name));
  const events = info.eventNotes;
  const propNames = attrs.map((a) => camel(a.name));
  const eventProps = events.map((e) => `on${pascal(e.name)}`);
  const omit = [...new Set([...propNames, ...eventProps])].map((n) => JSON.stringify(n)).join(" | ") || "never";

  const detail = (event) => {
    if (info.eventMap) return `ElementModule.${info.eventMap}[${JSON.stringify(event.name)}]`;
    const s = String(event.detail ?? "").trim().replace(/'/g, '"');
    if (!s || s === "{}") return "CustomEvent<Record<string, never>>";
    return `CustomEvent<${validTs(s) ? s : "Record<string, unknown>"}>`;
  };

  const docUrl = `${SITE_URL}/components/${entry.collection}/${entry.slug}`;
  const summary = String(notes?.summary ?? entry.description?.[0] ?? "").replace(/\*\//g, "*\\/");
  const body = [
    ...attrs.map((a) => `${jsdoc(`${a.description ?? `\`${a.name}\` attribute.`}${a.default !== undefined && a.default !== "" ? ` Default: \`${a.default}\`.` : ""}`)}  ${camel(a.name)}?: ${a.tsType ? a.tsType : propType(a.type)};`),
    ...events.map((e) => `${jsdoc(e.description ?? `Fires on \`${e.name}\`.`)}  on${pascal(e.name)}?: (event: ${detail(e)}) => void;`),
  ].join("\n");

  return `"use client";

import { useLumesecElement, type LumesecElementProps } from "@/lib/lumesec/react";
import "@/components/lumesec/${entry.tag}.element";
import type * as ElementModule from "@/components/lumesec/${entry.tag}.element";

/** The \`<${entry.tag}>\` element, with its properties and methods. */
export type ${name}Element = ElementModule.${info.className};

${body ? `export interface ${name}Props extends Omit<LumesecElementProps<${name}Element>, ${omit}> {
${body}
}` : `export type ${name}Props = LumesecElementProps<${name}Element>;`}

/**
 * ${entry.title} · \`<${entry.tag}>\` · LumeSec Elements, ${collection.title}.
 * ${summary}${dataDoc(notes)}
 * @see ${docUrl}
 */
export function ${name}({ ${[...propNames, ...eventProps].join(", ")}${propNames.length || eventProps.length ? ", " : ""}...props }: ${name}Props) {
  return useLumesecElement(
    "${entry.tag}",
    props,
    ${attrs.length ? `{ ${attrs.map((a) => `${JSON.stringify(a.name)}: ${camel(a.name)}`).join(", ")} }` : "{}"},
    ${events.length ? `{ ${events.map((e) => `${JSON.stringify(e.name)}: on${pascal(e.name)}`).join(", ")} }` : "{}"},
  );
}
`;
}

/* ------------------------------------------------------------------ install files */

const libImports = (text) => [...new Set([...text.matchAll(/from\s+["']@\/lib\/lumesec\/([\w-]+)["']/g)].map((m) => m[1]))];

function libPath(name) {
  for (const ext of ["ts", "tsx", "js"]) if (existsSync(join(LIB, `${name}.${ext}`))) return `registry/lib/lumesec/${name}.${ext}`;
  throw new Error(`missing lib module @/lib/lumesec/${name}`);
}

/** Lib modules a set of files needs, dependencies first. */
function libClosure(texts) {
  const ordered = [];
  const seen = new Set();
  const visit = (name) => {
    if (seen.has(name)) return;
    seen.add(name);
    const path = libPath(name);
    if (!path.endsWith(".js")) for (const dep of libImports(readFileSync(join(ROOT, path), "utf8"))) visit(dep);
    ordered.push(name);
  };
  texts.flatMap(libImports).forEach(visit);
  return ordered;
}

/** The files to copy for a manual install, in order: shared modules, then the component. */
function installFiles(tag, kind, texts) {
  const files = libClosure(texts).map((name) => {
    const source = libPath(name);
    const ext = source.split(".").pop();
    const types = ext === "js" ? source.replace(/\.js$/, ".d.ts") : null;
    return {
      target: `lib/lumesec/${name}.${ext}`,
      source,
      ...(types && existsSync(join(ROOT, types)) ? { types } : {}),
      title: LIB_MODULES[name]?.[0] ?? name,
      note: ENGINES.has(name) ? "Shared by every component of this family. Copy it once." : "Shared by several components. Copy it once.",
    };
  });
  if (kind === "react") {
    files.push({ target: `components/lumesec/${tag}.tsx`, source: `registry/components/lumesec/${tag}.tsx`, title: "The component", note: "React and Tailwind. Uses `cn` from `@/lib/utils`." });
    return files;
  }
  const typed = existsSync(join(COMPONENTS, `${tag}.element.ts`));
  files.push(
    typed
      ? { target: `components/lumesec/${tag}.element.ts`, source: `registry/components/lumesec/${tag}.element.ts`, title: "The element", note: "Framework-free TypeScript. Importing it registers the tag." }
      : { target: `components/lumesec/${tag}.element.js`, source: `registry/components/lumesec/${tag}.element.js`, types: `registry/components/lumesec/${tag}.element.d.ts`, title: "The element", note: "Framework-free JavaScript. Importing it registers the tag. Copy it with its .d.ts." },
    { target: `components/lumesec/${tag}.tsx`, source: `registry/components/lumesec/${tag}.tsx`, title: "React wrapper", note: "Typed props and event handlers." },
  );
  return files;
}

/* ------------------------------------------------------------------ build */

const meta = [];

for (const entry of catalog) {
  const notes = readNotes(entry.tag);
  const kind = kindOf(entry.tag);

  if (kind === "react") {
    const source = readFileSync(join(COMPONENTS, `${entry.tag}.tsx`), "utf8");
    if (!notes || notes.kind !== "react") console.warn(`! ${entry.tag}: React component without React notes (content/meta/${entry.tag}.json)`);
    const controls = (notes?.playground?.controls ?? []).map((c) => ({ name: c.name, kind: c.kind, options: c.options ?? null, default: c.default ?? null }));
    meta.push({
      ...entry,
      name: entry.tag,
      kind,
      props: (notes?.props ?? []).map((p) => ({ name: p.name, type: p.type, default: p.default ?? "-" })),
      attributes: [],
      events: [],
      methods: (notes?.ref?.methods ?? []).map((m) => String(m.signature).match(/^([A-Za-z_$][\w$]*)/)?.[1]).filter(Boolean),
      properties: [],
      collisions: [],
      observed: [],
      controls,
      playgroundProps: notes?.playground?.props ?? {},
      formAssociated: Boolean(notes?.form),
      data: notes?.data?.kind ?? null,
      dataNote: notes?.data?.note ?? null,
      nested: nestedTags(entry.tag, source),
      lines: source.split("\n").length,
      files: installFiles(entry.tag, "react", [source]),
      usage: { react: notes?.usage ?? "", html: null, uses: [entry.tag, ...nestedTags(entry.tag, readFileSync(join(EXAMPLES, `${entry.tag}-demo.tsx`), "utf8"))] },
    });
    continue;
  }

  const source = elementSource(entry.tag);
  const classes = classesIn(source.text, source.file);
  const exported = source.text.match(/export\s*\{\s*([A-Za-z_$][\w$]*)/)?.[1] ?? source.text.match(/export\s+class\s+([A-Za-z_$][\w$]*)/)?.[1];
  const cls = classes.find((c) => c.name === exported) ?? classes[0];
  if (!cls) throw new Error(`${entry.tag}: no class found in ${source.file}`);
  const eventMap = source.ext === "ts" && new RegExp(`export\\s+interface\\s+${cls.name}EventMap\\b`).test(source.text) ? `${cls.name}EventMap` : null;

  const detected = detectAttributes(source.text);
  for (const o of cls.observed) if (!detected.has(o) && !/^(data|aria)-/.test(o)) detected.set(o, "string");
  const attributeNotes = notes?.attributes ?? [...detected.entries()].map(([name, type]) => ({ name, type }));
  const eventNotes = notes?.events ?? detectEvents(source.text).map((name) => ({ name }));
  const members = cls.members.filter((m) => !m.private);
  const setters = new Set(members.filter((m) => m.kind === "set").map((m) => m.name));

  const info = { notes, className: cls.name, eventMap, attributeNotes, eventNotes };
  const wrapperFile = join(COMPONENTS, `${entry.tag}.tsx`);
  // never overwrite a hand-written component (a native React port in progress)
  if (existsSync(wrapperFile) && !readFileSync(wrapperFile, "utf8").includes("useLumesecElement")) {
    console.warn(`! ${entry.tag}: ${entry.tag}.tsx is not a generated wrapper; left untouched`);
  } else {
    write(wrapperFile, wrapper(entry, info));
  }

  meta.push({
    ...entry,
    name: entry.tag,
    kind,
    props: [],
    attributes: attributeNotes
      .filter((a) => a?.name && !/^(data|aria)-/.test(a.name))
      .map((a) => {
        if (a.type === "json") return { name: a.name, prop: camel(a.name), type: "json" };
        const t = propType(a.type);
        return { name: a.name, prop: camel(a.name), type: t === "boolean" ? "boolean" : t === "number" ? "number" : "string" };
      }),
    events: eventNotes.map((e) => ({ name: e.name, prop: `on${pascal(e.name)}`, detail: [...String(e.detail ?? "").matchAll(/([A-Za-z_$][\w$]*)\??\s*:/g)].map((m) => m[1]) })),
    methods: (notes?.methods ?? []).map((m) => String(m.signature).match(/^([A-Za-z_$][\w$]*)/)?.[1]).filter(Boolean),
    properties: (notes?.properties ?? members.filter((m) => m.kind === "get").map((m) => ({ name: m.name, readonly: !setters.has(m.name) }))).map((p) => ({ name: p.name, writable: !p.readonly })),
    // attribute names React 19 would assign as properties (see registry/lib/lumesec/react.ts)
    collisions: attributeNotes.map((a) => a.name).filter((a) => members.some((m) => m.name === a && !(m.kind === "get" && setters.has(a)) && !LIFECYCLE.has(a))),
    observed: cls.observed,
    // control hints for the docs playground: allowed values and defaults from the verified notes
    // JSON data has no playground control
    controls: (notes?.attributes ?? [])
      .filter((a) => a?.name && !/^(data|aria)-/.test(a.name) && a.type !== "json")
      .map((a) => {
        const t = propType(a.type);
        const options = t.includes('"') ? [...t.matchAll(/"([^"]*)"/g)].map((m) => m[1]) : null;
        return { name: a.name, kind: options ? "enum" : t === "boolean" ? "boolean" : t === "number" ? "number" : "string", options, default: a.default ?? null };
      }),
    playgroundProps: {},
    formAssociated: /extends\s+FormMixin\(|static\s+(get\s+)?formAssociated|attachInternals\(/.test(source.text),
    // "input": shows your data (demo data until you pass it); "demo": shows invented data only; null: no data
    data: notes?.data?.kind ?? null,
    dataNote: notes?.data?.note ?? null,
    nested: nestedTags(entry.tag, source.text),
    lines: source.text.split("\n").length,
    files: installFiles(entry.tag, "element", [source.text, readFileSync(wrapperFile, "utf8")]),
  });
}

const byTag = new Map(meta.map((m) => [m.tag, m]));
for (const m of meta) if (m.kind === "element") m.usage = usageFor(m, byTag);

const reactTags = meta.filter((m) => m.kind === "react").map((m) => m.tag);
const elementTags = meta.filter((m) => m.kind === "element").map((m) => m.tag);

write(join(GENERATED, "elements.json"), JSON.stringify(meta, null, 2) + "\n");
write(
  join(GENERATED, "collections.json"),
  JSON.stringify(
    COLLECTIONS.map((c) => {
      const items = meta.filter((m) => m.collection === c.slug);
      return {
        ...c,
        count: items.length,
        kind: items.every((m) => m.kind === "react") ? "react" : items.every((m) => m.kind === "element") ? "element" : "mixed",
        kits: [...new Set(items.map((m) => m.kit))],
        family: items.find((m) => m.family)?.family ?? null,
        groups: [...new Set(items.map((m) => m.group).filter(Boolean))],
        updated: items.map((m) => m.added).sort().at(-1),
      };
    }),
    null,
    2,
  ) + "\n",
);
// hidden collections get their own loader module, imported only by the admin-only pages, so the public
// client bundles never reference their element modules
const hiddenTag = (t) => HIDDEN_PREFIXES.some((p) => t.startsWith(p));
const loaderLines = (tags) => tags.map((t) => `  ${JSON.stringify(t)}: () => import("@/components/lumesec/${t}.element"),`).join("\n");
write(
  join(GENERATED, "loaders.ts"),
  `// Generated by scripts/catalog.mjs. Lazy element loaders for live previews.
export const loaders: Record<string, () => Promise<unknown>> = {
${loaderLines(elementTags.filter((t) => !hiddenTag(t)))}
};
`,
);
write(
  join(GENERATED, "hidden-loaders.ts"),
  `// Generated by scripts/catalog.mjs. Element loaders of the hidden collections, for the admin-only pages.
export const hiddenLoaders: Record<string, () => Promise<unknown>> = {
${loaderLines(elementTags.filter(hiddenTag))}
};
`,
);
write(
  join(GENERATED, "demos.ts"),
  `// Generated by scripts/catalog.mjs. React demos for native React components.
import type { ComponentType } from "react";

export const demos: Record<string, () => Promise<{ default: ComponentType }>> = {
${reactTags.map((t) => `  ${JSON.stringify(t)}: () => import("@/examples/${t}-demo"),`).join("\n")}
};

/** Component modules, for the docs playground. */
export const reactModules: Record<string, () => Promise<Record<string, unknown>>> = {
${reactTags.map((t) => `  ${JSON.stringify(t)}: () => import("@/components/lumesec/${t}"),`).join("\n")}
};
`,
);
write(join(GENERATED, "react-tags.json"), JSON.stringify(reactTags, null, 2) + "\n");

const byCollection = Object.fromEntries(COLLECTIONS.map((c) => [c.slug, meta.filter((m) => m.collection === c.slug).length]));
console.log(`catalog: ${meta.length} components (${reactTags.length} React, ${elementTags.length} elements)`, byCollection);
