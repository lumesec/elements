# Brief: convert a shared engine to strict TypeScript

Read `scripts/briefs/conventions.md` first.

You convert one engine file from `registry/lib/lumesec/<family>.js` (+ its `.d.ts`) to a single strictly
typed `registry/lib/lumesec/<family>.ts`. The engine is the runtime every custom element of that family
extends: tokens CSS, base classes, palette, animation loop, drawing helpers, demo data.

## Requirements

1. **Same export names.** Every name currently exported must still be exported (components will be ported
   mechanically against it). You may add exports: types and interfaces (`RGB`, `Palette`, `PaletteKey`,
   `EmitOptions`, data record types like `Device`, `Host`, `Service`...).
2. **Typed base classes.** For the base element classes:
   - typed lifecycle hooks as optional protected methods: `init?(): void`, `layout?(): void`,
     `resized?(): void`, `frame?(t: number, dt: number): boolean` (whatever the current names are).
   - `$<T extends Element = HTMLElement>(selector: string): T` returns the node non-null (components only
     query their own template); `$$<T extends Element = HTMLElement>(selector): T[]`.
   - `emit<D>(type: string, detail?: D, options?: EventInit)` dispatching `CustomEvent<D>`.
   - typed attribute helpers (`num(name, fallback): number`, etc.).
   - the palette getter returns a typed `Palette`.
   - declare every instance field with a type.
3. **Colour reading** must resolve any CSS colour, including `oklch()`, `color-mix()` and `var()` chains:
   resolve the custom property on the element with `getComputedStyle`, paint it into a 1×1 canvas and read
   the pixel with `getImageData`. Cache per colour string.
4. **Tokens chain to shadcn.** Rewrite the `TOKENS` CSS so every private `--_x` variable reads
   `var(--ui-x, var(<shadcn or lumesec token>, <fallback hex>))`, keeping the `--ui-*` overrides. Mapping:
   - surface/bg → `--card`; raised → `--muted`; page → `--background`; fg → `--foreground`;
     muted (muted text) → `--muted-foreground`; border → `--border`; border-strong → `--input`;
     track → `--muted`; danger/bad → `--destructive`; font → `--font-sans`; mono → `--font-mono`.
   - fg2 → `color-mix(in oklab, var(--foreground, <hex>) 30%, var(--muted-foreground, <hex>))` (58% in the dark block);
     faint → `color-mix(in oklab, var(--muted-foreground, <hex>) 68%, var(--background, <hex>))`;
     border-subtle → `color-mix(in oklab, var(--border, <hex>) 70%, var(--background, <hex>))` (73% in the dark block).
   - accent → `--lumesec`; accent-soft → `--lumesec-soft`; on-accent → `--lumesec-foreground`;
     shine → `--lumesec-shine`; glint → `--lumesec-glint`; ok → `--lumesec-success`;
     warn → `--lumesec-warning`; info → `--lumesec-info`; accent-text → `--lumesec`;
     accent-bg → `color-mix(in oklab, var(--lumesec, <hex>) 12%, transparent)`;
     accent-border → `color-mix(in oklab, var(--lumesec, <hex>) 40%, transparent)`.
   Keep the light block and the `@media (prefers-color-scheme: dark)` block with their own fallback hexes
   (from `scripts/briefs/conventions.md`). The theme watcher must also repaint on `class` and `data-theme`
   changes of `<html>` (shadcn `.dark`), as it does now.
5. **SSR-safe** at import (see conventions). Keep the `HTMLElementBase` guard.
6. Keep behaviour identical. Keep useful comments, add JSDoc to exports.

## Verify

- Type-check only your file with a temporary tsconfig in `.data/` that extends `../tsconfig.json`, sets
  `"include": ["../registry/lib/lumesec/<family>.ts"]`, `noEmit: true`, `incremental: false`, and passes
  `strict` (`npx tsc -p .data/tsconfig.<family>.json`). Zero errors.
- The existing `.element.js` components still import this engine (bundlers now resolve `<family>.ts`).
  Smoke-test them: `node .data/smoke.mjs` builds `.data/smoke/index.html` + `all.js` for ALL elements; serve
  `.data/smoke` with `python -m http.server <free port> --bind 127.0.0.1` (background), open it in the
  browser, scroll the page, and check `window.__errors` plus that every tag of your family is defined and
  renders. Stop your server and close your tab when done.
- Then delete `registry/lib/lumesec/<family>.js` and `registry/lib/lumesec/<family>.d.ts`.

Do not edit any other file. Report: the public types you added, anything you could not type without a
cast (should be none), and any behaviour question.
