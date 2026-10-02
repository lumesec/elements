import "server-only";

import { createHighlighter, type Highlighter } from "shiki";

import { lumesecDark, lumesecLight } from "@/lib/shiki-themes";

const g = globalThis as unknown as { __hl?: Promise<Highlighter> };

function highlighter() {
  g.__hl ??= createHighlighter({
    themes: [lumesecLight, lumesecDark],
    langs: ["tsx", "ts", "html", "bash", "css", "json", "js", "jsx", "vue", "svelte", "md"],
  });
  return g.__hl;
}

const cache = new Map<string, string>();

/** Dual-theme HTML (switches with [data-theme]) for a code string. */
export async function highlight(code: string, lang = "tsx", opts: { highlightLines?: number[] } = {}) {
  const key = `${lang}\u0000${opts.highlightLines?.join(",") ?? ""}\u0000${code}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const hl = await highlighter();
  const html = hl.codeToHtml(code, {
    lang,
    themes: { light: "lumesec-light", dark: "lumesec-dark" },
    defaultColor: false,
    transformers: opts.highlightLines?.length
      ? [
          {
            line(node, line) {
              if (opts.highlightLines!.includes(line)) this.addClassToHast(node, "highlighted");
            },
          },
        ]
      : [],
  });
  if (cache.size > 2000) cache.clear();
  cache.set(key, html);
  return html;
}
