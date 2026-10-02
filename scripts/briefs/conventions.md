# LumeSec Elements: TypeScript conventions (read first)

The registry is being converted to real, high-quality TypeScript, in the spirit of shadcn/ui: code a
developer installs, reads and owns. Two kinds of components:

- **Native React** (Interaction, Pixel UI): React 19 function components in `.tsx`, Tailwind CSS v4 + `cn()`.
- **Typed custom elements** (Pixel Lab, Pixel HD, Network, Service Map): a strictly typed custom element in
  `<tag>.element.ts` plus a generated typed React wrapper in `<tag>.tsx` (the coordinator generates wrappers).

## Quality bar (both kinds)

1. **Strict TypeScript, no escape hatches.** Must pass `tsc --strict` (React 19 types, DOM lib). No
   `@ts-nocheck`, no `@ts-ignore`, no `@ts-expect-error`, no `as any`, no explicit `any` (use `unknown`
   and narrow, or a precise type). Non-null assertions `!` only for DOM nodes the component itself rendered.
2. **Readable.** Prettier-style formatting (2 spaces, double quotes, semicolons, trailing commas, ~120 cols),
   one statement per line, descriptive names (rename cryptic locals like `g`, `P`, `cv` where it helps;
   short names are fine for math: `x`, `y`, `t`, `dt`, `i`). Small named helpers over clever one-liners.
3. **Comments explain why, not what.** A short JSDoc on every exported symbol and public prop/method. Keep
   the original design intent comments (they are valuable). No banner/decorative comments.
4. **Behaviour and visuals are ported 1:1.** Same layout, colours, timings, easing, pixel effects, keyboard
   handling, ARIA, reduced motion. Do not redesign. Fix an obvious bug only if it is in `KNOWN_ISSUES.md`.
5. **No new runtime dependencies.** React + `@/lib/utils` (`cn`) + the files in `@/lib/lumesec/` only.
6. **SSR-safe.** Importing a module on the server must not touch `window`, `document`, `matchMedia`,
   `customElements` or canvas. Browser work happens in effects, constructors of upgraded elements, or guarded.
7. **Accessible.** Keyboard support, roles, `aria-*`, labels, focus-visible, `prefers-reduced-motion`.
8. **Voice** for any text you write in docs/meta: see `scripts/docs-brief.md` (no marketing words, no
   exclamation marks, no emoji).

## Imports and paths

- Registry sources live in `registry/components/lumesec/` and `registry/lib/lumesec/`.
- Import them with the aliases `@/components/lumesec/...` and `@/lib/lumesec/...` (never relative paths);
  `cn` comes from `@/lib/utils`. These aliases work in this repo and are rewritten by the shadcn CLI.

## Theming (both kinds)

Components follow the user's **shadcn theme** plus a small set of **LumeSec accent tokens** installed by the
`lumesec-theme` registry item:

| CSS variable | Tailwind colour | Meaning | Light | Dark |
| --- | --- | --- | --- | --- |
| `--lumesec` | `lumesec` | the one accent (Electric) | `#6219f3` | `#8654fb` |
| `--lumesec-foreground` | `lumesec-foreground` | text on the accent | `#fafafa` | `#fafafa` |
| `--lumesec-soft` | `lumesec-soft` | secondary accent shade, traffic | `#a685ff` | `#a685ff` |
| `--lumesec-shine` | `lumesec-shine` | highlight on dot fields | `#3f12b0` | `#ffffff` |
| `--lumesec-glint` | `lumesec-glint` | sparks on Interaction controls | `#c9bdff` | `#ffffff` |
| `--lumesec-success` | `lumesec-success` | success | `#00a14b` | `#00c758` |
| `--lumesec-warning` | `lumesec-warning` | warning | `#d97706` | `#eeb154` |
| `--lumesec-info` | `lumesec-info` | information, upstream traffic | `#1e40af` | `#4ab8e8` |

Everything else uses standard shadcn tokens: `background`, `foreground`, `card`, `card-foreground`,
`popover`, `popover-foreground`, `primary`, `primary-foreground`, `secondary`, `muted`, `muted-foreground`,
`accent` (subtle hover fill, NOT the brand accent), `accent-foreground`, `destructive`, `border`, `input`, `ring`.
Fonts: `font-sans`, `font-mono`. Dark mode comes from the theme (`.dark` class or `data-theme`), never from
hard-coded colours. Hex values appear only as fallbacks.

Canvas code reads colours from CSS variables with `readColor` / `usePalette` (native React) or the engine's
palette (custom elements); both resolve any CSS colour format (including `oklch()`) to RGB.
