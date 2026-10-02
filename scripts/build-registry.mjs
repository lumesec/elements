#!/usr/bin/env node
// Builds the shadcn registry and the plain-HTML modules.
//   registry.json              source manifest
//   .registry/r/*.json         `shadcn build` output, served by src/app/r/[name]/route.ts
//   public/cdn/{tag}.js        one ES module per custom element, engine inlined
//   public/cdn/{collection}.js every custom element of a collection
//
// Hidden collections (scripts/lib/catalog.mjs) are left out of registry.json, the index and the CDN. Their
// items are built to .registry/hidden from .registry/registry.hidden.json, and the /r route serves them
// to signed-in admins only.
//
// Native React components ship as one .tsx file plus the shared lib files they import. Custom elements
// ship as their typed module, a typed React wrapper and their engine.
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { build } from "esbuild";

import { HIDDEN_COLLECTIONS, HIDDEN_ENGINES, LIB_MODULES, libItemName } from "./lib/catalog.mjs";

const ROOT = process.cwd();
const SITE = (process.env.NEXT_PUBLIC_SITE_URL ?? "https://elements.lumesec.ai").replace(/\/$/, "");
const LIB = join(ROOT, "registry/lib/lumesec");
const COMPONENTS = join(ROOT, "registry/components/lumesec");
const elements = JSON.parse(readFileSync(join(ROOT, "src/generated/elements.json"), "utf8"));
const collections = JSON.parse(readFileSync(join(ROOT, "src/generated/collections.json"), "utf8"));

const r = (name) => `${SITE}/r/${name}.json`;
const read = (file) => readFileSync(file, "utf8");

function summary(el) {
  const f = join(ROOT, "content/meta", `${el.tag}.json`);
  if (existsSync(f)) {
    try {
      return JSON.parse(read(f)).summary;
    } catch {}
  }
  return (el.description[0] ?? el.title).slice(0, 200);
}

/** What a source file imports from the registry: lib modules, components, and shadcn's `cn`. */
function importsOf(text) {
  const lib = [...new Set([...text.matchAll(/from\s+["']@\/lib\/lumesec\/([\w-]+)["']/g)].map((m) => m[1]))];
  const components = [...new Set([...text.matchAll(/["']@\/components\/lumesec\/([a-z0-9-]+?)(?:\.element)?["']/g)].map((m) => m[1]))];
  return { lib, components, utils: /from\s+["']@\/lib\/utils["']/.test(text) };
}

/* ---------------------------------------------------------------- registry.json */
// Files carry alias-relative targets (@lib/…, @components/…): the CLI resolves them inside the
// project's own alias roots, keeps the lumesec/ sub-folders, and works the same on Windows.

const items = [];

items.push({
  name: "lumesec-theme",
  type: "registry:theme",
  title: "LumeSec accent tokens",
  description: "Adds the --lumesec accent tokens (Electric, its soft shade, shine, glint, success, warning, info) to your shadcn theme, with Tailwind colours.",
  cssVars: {
    theme: Object.fromEntries(
      ["lumesec", "lumesec-foreground", "lumesec-soft", "lumesec-shine", "lumesec-glint", "lumesec-success", "lumesec-warning", "lumesec-info"].map((n) => [`color-${n}`, `var(--${n})`]),
    ),
    light: {
      lumesec: "#6219f3",
      "lumesec-foreground": "#fafafa",
      "lumesec-soft": "#a685ff",
      "lumesec-shine": "#3f12b0",
      "lumesec-glint": "#c9bdff",
      "lumesec-success": "#00a14b",
      "lumesec-warning": "#d97706",
      "lumesec-info": "#1e40af",
    },
    dark: {
      lumesec: "#8654fb",
      "lumesec-foreground": "#fafafa",
      "lumesec-soft": "#a685ff",
      "lumesec-shine": "#ffffff",
      "lumesec-glint": "#ffffff",
      "lumesec-success": "#00c758",
      "lumesec-warning": "#eeb154",
      "lumesec-info": "#4ab8e8",
    },
  },
  categories: ["theme"],
});

/* shared lib modules: one item each, dependencies from their own imports */
function libFile(name) {
  for (const ext of ["ts", "tsx"]) if (existsSync(join(LIB, `${name}.${ext}`))) return { path: `registry/lib/lumesec/${name}.${ext}`, ext };
  return null;
}

const usedLibs = new Set();
const componentFiles = new Map();
for (const el of elements) {
  const files = [];
  if (el.kind === "react") files.push(`${el.tag}.tsx`);
  else {
    for (const ext of ["ts", "js", "d.ts"]) if (existsSync(join(COMPONENTS, `${el.tag}.element.${ext}`))) files.push(`${el.tag}.element.${ext}`);
    files.push(`${el.tag}.tsx`);
  }
  const imports = files.filter((f) => !f.endsWith(".d.ts")).map((f) => importsOf(read(join(COMPONENTS, f))));
  const merged = { lib: [...new Set(imports.flatMap((i) => i.lib))], components: [...new Set(imports.flatMap((i) => i.components))].filter((t) => t !== el.tag), utils: imports.some((i) => i.utils) };
  componentFiles.set(el.tag, { files, imports: merged });
  merged.lib.forEach((l) => usedLibs.add(l));
}

// close over lib → lib imports
const libQueue = [...usedLibs];
while (libQueue.length) {
  const name = libQueue.pop();
  const file = libFile(name);
  if (!file) throw new Error(`missing lib module @/lib/lumesec/${name}`);
  for (const dep of importsOf(read(join(ROOT, file.path))).lib) {
    if (!usedLibs.has(dep)) {
      usedLibs.add(dep);
      libQueue.push(dep);
    }
  }
}

for (const name of [...usedLibs].sort()) {
  const file = libFile(name);
  const deps = importsOf(read(join(ROOT, file.path)));
  const [title, description] = LIB_MODULES[name] ?? [name, `Shared module ${name}.`];
  items.push({
    name: libItemName(name),
    type: "registry:lib",
    title,
    description,
    registryDependencies: [...deps.lib.map((l) => r(libItemName(l))), ...(deps.utils ? ["utils"] : [])],
    files: [{ path: file.path, type: "registry:lib", target: `@lib/lumesec/${name}.${file.ext}` }],
    categories: ["core"],
  });
}

/* components */
for (const el of elements) {
  const { files, imports } = componentFiles.get(el.tag);
  const deps = [r("lumesec-theme"), ...imports.lib.map((l) => r(libItemName(l))), ...(imports.utils ? ["utils"] : [])];
  // demos that host other components (a shell around a map) pull them in too
  for (const t of new Set([...imports.components, ...(el.nested ?? []), ...(el.usage?.uses ?? [])])) if (t !== el.tag) deps.push(r(t));
  items.push({
    name: el.tag,
    type: "registry:component",
    title: el.title,
    // `shadcn search` and `view` show the description: say up front when a component only shows demo data
    description: el.data === "demo" ? `Demo data (a template: it cannot show your own data yet). ${summary(el)}` : summary(el),
    registryDependencies: [...new Set(deps)],
    files: files.map((f) => ({ path: `registry/components/lumesec/${f}`, type: "registry:component", target: `@components/lumesec/${f}` })),
    categories: [el.collection, (el.group ?? "").toLowerCase().replace(/[^a-z0-9]+/g, "-")].filter(Boolean),
    docs: `${el.title} docs: ${SITE}/components/${el.collection}/${el.slug}`,
    meta: { tag: el.tag, collection: el.collection, tier: el.tier, react: el.component, kind: el.kind, ...(el.data ? { data: el.data } : {}) },
  });
}

/* whole collections: `shadcn add @lumesec/pixel-ui` installs every component of a collection */
for (const c of collections) {
  const tags = elements.filter((e) => e.collection === c.slug).map((e) => e.tag);
  items.push({
    name: c.slug,
    type: "registry:item",
    title: `${c.title} collection`,
    description: `Every ${c.title} component (${tags.length}). ${c.summary}`,
    registryDependencies: tags.map((t) => r(t)),
    files: [],
    categories: [c.slug, "collection"],
    docs: `${c.title}: ${SITE}/components/${c.slug}`,
  });
}

/* hidden collections: their components, the engines only they use, and the collection items */
const hiddenSlugs = new Set(HIDDEN_COLLECTIONS.map((c) => c.slug));
const hiddenNames = new Set([
  ...elements.filter((e) => hiddenSlugs.has(e.collection)).map((e) => e.tag),
  ...HIDDEN_ENGINES.map((name) => libItemName(name)),
  ...hiddenSlugs,
]);
const publicItems = items.filter((i) => !hiddenNames.has(i.name));
const hiddenItems = items.filter((i) => hiddenNames.has(i.name));
const leaks = publicItems.filter((i) => i.registryDependencies?.some((d) => hiddenNames.has(d.replace(`${SITE}/r/`, "").replace(/\.json$/, ""))));
if (leaks.length) throw new Error(`public registry items depend on hidden ones: ${leaks.map((i) => i.name).join(", ")}`);

const manifest = (list) => ({ $schema: "https://ui.shadcn.com/schema/registry.json", name: "lumesec", homepage: SITE, items: list });
writeFileSync(join(ROOT, "registry.json"), JSON.stringify(manifest(publicItems), null, 2) + "\n");
mkdirSync(join(ROOT, ".registry"), { recursive: true });
writeFileSync(join(ROOT, ".registry/registry.hidden.json"), JSON.stringify(manifest(hiddenItems), null, 2) + "\n");
console.log(`registry.json: ${publicItems.length} public items, ${hiddenItems.length} hidden`);

/* ---------------------------------------------------------------- shadcn build */

const bin = join(ROOT, "node_modules/.bin", process.platform === "win32" ? "shadcn.CMD" : "shadcn");
for (const [source, dir] of [["registry.json", ".registry/r"], [".registry/registry.hidden.json", ".registry/hidden"]]) {
  const out = join(ROOT, dir);
  rmSync(out, { recursive: true, force: true });
  mkdirSync(out, { recursive: true });
  execFileSync(bin, ["build", source, "--output", out], { stdio: "inherit", shell: process.platform === "win32" });
}

/* ---------------------------------------------------------------- CDN modules (custom elements only) */

const cdn = join(ROOT, "public/cdn");
rmSync(cdn, { recursive: true, force: true });
mkdirSync(cdn, { recursive: true });
const alias = { "@/components/lumesec": COMPONENTS, "@/lib/lumesec": LIB };
const banner = { js: `/* LumeSec Elements · ${SITE} · MIT */` };
const customElements = elements.filter((e) => e.kind === "element" && !hiddenSlugs.has(e.collection));
const entryFile = (tag) => ["ts", "js"].map((ext) => join(COMPONENTS, `${tag}.element.${ext}`)).find((f) => existsSync(f));

await build({
  entryPoints: Object.fromEntries(customElements.map((e) => [e.tag, entryFile(e.tag)])),
  outdir: cdn,
  bundle: true,
  format: "esm",
  splitting: false,
  minify: true,
  target: "es2022",
  alias,
  banner,
  legalComments: "none",
  logLevel: "warning",
});

let bundles = 0;
for (const c of collections) {
  const tags = customElements.filter((e) => e.collection === c.slug).map((e) => e.tag);
  if (!tags.length || c.hidden) continue;
  bundles++;
  await build({
    stdin: { contents: tags.map((t) => `import "@/components/lumesec/${t}.element";`).join("\n"), resolveDir: ROOT, loader: "js" },
    outfile: join(cdn, `${c.slug}.js`),
    bundle: true,
    format: "esm",
    minify: true,
    target: "es2022",
    alias,
    banner,
    legalComments: "none",
    logLevel: "warning",
    resolveExtensions: [".ts", ".js"],
  });
}
console.log(`cdn: ${customElements.length} element modules, ${bundles} collection bundles`);
