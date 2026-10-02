#!/usr/bin/env node
// Checks that keep the registry honest. Run after `pnpm catalog`.
//   1. the registry sources contain no type escape hatches
//   2. every custom element module imports on the server without touching the DOM
//   3. every native React demo renders on the server (no window/document during render)
//   4. the site type-checks (strict), registry included
//   5. every React usage snippet shown in the docs type-checks
//   6. the registry passes the ESLint config of a stock create-next-app project
import { execFileSync } from "node:child_process";
import { mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";

const ROOT = process.cwd();
const TMP = join(ROOT, ".data/verify");
const meta = JSON.parse(readFileSync(join(ROOT, "src/generated/elements.json"), "utf8"));
const tsc = join(ROOT, "node_modules/.bin", process.platform === "win32" ? "tsc.CMD" : "tsc");
const alias = {
  "@/components/lumesec": join(ROOT, "registry/components/lumesec"),
  "@/lib/lumesec": join(ROOT, "registry/lib/lumesec"),
  "@/examples": join(ROOT, "registry/examples"),
  "@/lib/utils": join(ROOT, "src/lib/utils.ts"),
};
let failed = 0;

const step = async (name, fn) => {
  process.stdout.write(`• ${name} … `);
  try {
    const note = await fn();
    console.log(`ok${note ? ` (${note})` : ""}`);
  } catch (err) {
    failed++;
    console.log("FAILED");
    console.error(String(err?.stdout ?? err?.message ?? err).slice(0, 4000));
  }
};

rmSync(TMP, { recursive: true, force: true });
mkdirSync(TMP, { recursive: true });

const elementTags = meta.filter((m) => m.kind === "element").map((m) => m.tag);
const reactTags = meta.filter((m) => m.kind === "react").map((m) => m.tag);

await step("no type escape hatches in the registry", async () => {
  const offenders = [];
  for (const dir of ["registry/components/lumesec", "registry/lib/lumesec", "registry/examples"]) {
    for (const file of readdirSync(join(ROOT, dir))) {
      if (!/\.tsx?$/.test(file) || file.endsWith(".d.ts")) continue;
      const lines = readFileSync(join(ROOT, dir, file), "utf8").split("\n");
      lines.forEach((line, i) => {
        // mixins need `any[]` constructor arguments (TS2545); the engines document that one use
        // comments may mention `any`; code may not
        const code = line.replace(/\/\/.*$/, "").replace(/^\s*\*.*$/, "");
        const hatch = /@ts-(ignore|nocheck|expect-error)/.test(line) || (/\bas any\b|:\s*any\b|<any>|any\[\]/.test(code) && !/new \(\.\.\.args: any\[\]\)/.test(code));
        if (hatch) offenders.push(`${dir}/${file}:${i + 1}: ${line.trim()}`);
      });
    }
  }
  if (offenders.length) throw new Error(offenders.join("\n"));
  return "clean";
});

await step("server import of every custom element", async () => {
  await build({
    stdin: { contents: elementTags.map((t) => `import "@/components/lumesec/${t}.element";`).join("\n"), resolveDir: ROOT, loader: "js" },
    bundle: true,
    format: "esm",
    platform: "node",
    outfile: join(TMP, "ssr.mjs"),
    logLevel: "silent",
    alias,
  });
  await import(pathToFileURL(join(TMP, "ssr.mjs")).href);
  return `${elementTags.length} modules`;
});

await step("server render of every React demo", async () => {
  if (!reactTags.length) return "none yet";
  const entry = [
    `import { createElement } from "react";`,
    `import { renderToString } from "react-dom/server";`,
    ...reactTags.map((t, i) => `import Demo${i} from "@/examples/${t}-demo";`),
    `export const demos = { ${reactTags.map((t, i) => `${JSON.stringify(t)}: Demo${i}`).join(", ")} };`,
    `export const render = (Demo) => renderToString(createElement(Demo));`,
  ].join("\n");
  await build({
    stdin: { contents: entry, resolveDir: ROOT, loader: "tsx" },
    bundle: true,
    format: "esm",
    platform: "node",
    jsx: "automatic",
    outfile: join(TMP, "react-ssr.mjs"),
    logLevel: "silent",
    external: ["react", "react-dom", "react/jsx-runtime", "clsx", "tailwind-merge"],
    alias,
  });
  const { demos, render } = await import(pathToFileURL(join(TMP, "react-ssr.mjs")).href);
  const errors = [];
  for (const [tag, Demo] of Object.entries(demos)) {
    try {
      const html = render(Demo);
      if (!html) errors.push(`${tag}: rendered nothing`);
    } catch (error) {
      errors.push(`${tag}: ${error?.message ?? error}`);
    }
  }
  if (errors.length) throw new Error(errors.join("\n"));
  return `${reactTags.length} demos`;
});

await step("site type-check", async () => {
  execFileSync(tsc, ["--noEmit", "-p", "tsconfig.json"], { stdio: "pipe", shell: process.platform === "win32" });
});

await step("usage snippets type-check", async () => {
  const dir = join(TMP, "usage");
  mkdirSync(dir, { recursive: true });
  const snippets = meta.filter((m) => m.usage?.react);
  for (const m of snippets) writeFileSync(join(dir, `${m.tag}.tsx`), m.usage.react.replace(/export (default )?function (\w+)/, (_, d, name) => `export ${d ?? ""}function ${name}_${m.tag.replace(/-/g, "_")}`));
  writeFileSync(join(dir, "tsconfig.json"), JSON.stringify({ extends: "../../../tsconfig.json", compilerOptions: { noEmit: true, incremental: false }, include: ["./*.tsx", "../../../src/types/*.d.ts"] }));
  execFileSync(tsc, ["-p", join(dir, "tsconfig.json")], { stdio: "pipe", shell: process.platform === "win32" });
  const missing = meta.length - snippets.length;
  return `${snippets.length} snippets${missing ? `, ${missing} components without a snippet` : ""}`;
});

await step("registry lint with the stock create-next-app config", async () => {
  const eslint = join(ROOT, "node_modules/.bin", process.platform === "win32" ? "eslint.CMD" : "eslint");
  const args = ["--config", "scripts/lib/eslint.registry.mjs", "--max-warnings", "0", "--no-warn-ignored", "registry/components/lumesec", "registry/lib/lumesec"];
  execFileSync(eslint, args, { stdio: "pipe", shell: process.platform === "win32" });
  return "clean";
});

if (failed) {
  console.error(`\n${failed} check(s) failed`);
  process.exit(1);
}
console.log("\nall checks passed");
