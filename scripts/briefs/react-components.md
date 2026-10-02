# Brief: port custom elements to native React components

Read `scripts/briefs/conventions.md` first. It is binding.

You port a set of LumeSec custom elements (Interaction or Pixel UI collection) to **native React 19 +
Tailwind CSS v4 components**, in the spirit of shadcn/ui: code a developer installs, reads and owns. The
result must look and behave exactly like the original (same pixels, timings, easing, sparks, keyboard,
ARIA, reduced motion), but be idiomatic React.

## Inputs (per tag)

- `registry/components/lumesec/<tag>.element.js`: the original custom element (shadow DOM CSS + template + class).
- Its engine: `registry/lib/lumesec/interaction.js` (Interaction) or `registry/lib/lumesec/pixel.js` or
  `pixel.ts` (Pixel UI; another agent is converting it to TypeScript right now, read whichever exists).
  The engine holds the shared tokens CSS (`.rollslot`, `.pbtn`, `.fxl`, `FIELD_CSS`, `ICON_CSS`...), the
  base classes, `rollText`, `pixelBurst`, `Sparks`, the pixel font and the theme palette.
- `content/meta/<tag>.json`: verified notes on the element's API and behaviour.
- The lab demo: the `stage` (HTML), `actions`, `tryText` and `layout` of the tag in
  `src/generated/elements.json`, plus its wiring in `src/components/preview/demo-setups.ts` (if any).
- `KNOWN_ISSUES.md` (fix listed bugs for your tags only).

## The React foundation (use it, do not duplicate it)

`registry/lib/lumesec/` already contains, fully typed:

| Module | Exports |
| --- | --- |
| `math` | `RGB`, `TAU`, `clamp`, `lerp`, `rand`, `smoothstep`, `easeOutCubic`, `hash`, `stringHash`, `mixRgb`, `rgba`, `hslToRgb`, `rgbToHex`, `luminance` |
| `color` | `parseColor`, `readColor`, `resolveColor`, `THEME_TOKENS`, `readPalette`, `usePalette`, `onThemeChange`, `Palette` (keys: `foreground`, `muted`, `background`, `card`, `track`, `border`, `destructive`, `accent`, `accentSoft`, `glint`, `shine`, `success`, `warning`, `info`, plus `dark: boolean`) |
| `motion` | `prefersReducedMotion`, `useReducedMotion`, `useInView`, `useAnimationLoop`, `useInterval`, `springStep`, `shake` |
| `canvas` | `sizeCanvas`, `useCanvas`, `CanvasSurface`, `snap`, `roundRectPath` |
| `pixel-canvas` | `usePixelCanvas(draw)` → `{ ref, redraw }`: the React equivalent of `PxBase` (DPR sizing, palette, rAF loop paused off screen, `frame.clear()`, `frame.dot()`) |
| `pixel-font` | `PIXEL_FONT`, `glyph`, `pixelTextWidth` (was `textW5`), `drawPixelText` (was `drawText5`), `pixelTextPoints` (was `textPts`), `bitmap`, `SMALL_CHECK` |
| `sparks` | `Sparks` (in-canvas), `burst`, `BurstLayer`, `useBurst` (was `pixelBurst` + `.fxl`) |
| `roll-text` | `RollText` component (was `rollText` + `.rollslot`; its `reserve` prop replaces `reserveWidth`), `ROLL_TIMING` |
| `use-controllable-state` | `useControllableState` |
| `fuzzy` | `fuzzyMatch` (was `fuzzy`), `FuzzyHighlight` (was `markUp`) |

Read each module before using it. If you need a helper that is genuinely shared by several of your
components, add it to one of these modules (keep their style, strict types, JSDoc) and say so in your
report. Do not create new lib files without a strong reason. Engine helpers that only one component uses
move into that component file.

Old palette key → new: `accent`→`accent`, `shine`→`shine` (Pixel UI) or `glint` (Interaction, where
`--_shine` was `--ui-glint`), `fg`→`foreground`, `muted`→`muted`, `track`→`track`, `danger`→`destructive`,
`ok`→`success`, `warn`→`warning`, `surface`→`card`, `raised`→`track`, `border`→`border`.

`burst` defaults match Interaction. Pixel UI's `pixelBurst` defaults were
`{ count: 24, speed: [50, 210], life: [0.35, 0.85], colors: ["--lumesec", "--lumesec-shine"] }`: pass
those explicitly where the original relied on the defaults.

## Output 1: the component, `registry/components/lumesec/<tag>.tsx`

Replace the generated wrapper with the native component. Keep the exported component name the wrapper
has today (`UiToggle`, `PxCheckbox`, `EffortSlider`...) so imports stay stable.

- `"use client";` first line. Then imports, then types, then the component(s), then small helpers.
- Export the component and its props interface `<Name>Props`; export any public types (option shapes,
  handle types, tone unions). Named exports only.
- Function components; React 19 `ref` as a regular prop (no `forwardRef`). Root element gets
  `data-slot="<kebab-name>"`, merges `className` with `cn()`, and spreads the remaining props
  (`...props`) of its native element type: `interface Props extends Omit<React.ComponentProps<"button">, "onChange" | ...>`.
- **API in React idiom, shadcn/Radix naming**:
  - controlled + uncontrolled state with `useControllableState`: `value`/`defaultValue`/`onValueChange`,
    `checked`/`defaultChecked`/`onCheckedChange`, `open`/`defaultOpen`/`onOpenChange`, `page`/`defaultPage`/`onPageChange`...
  - other events become typed callbacks with plain arguments, not `CustomEvent` (`onSend()`, `onCopy(text)`,
    `onConfirm()`, `onComplete(code)`...). Keep the semantics the notes describe (what fires when).
  - attributes become typed props (numbers are numbers, enums are string-literal unions, presence
    attributes are booleans). Keep the original defaults.
  - default slot → `children`; named slots → `React.ReactNode` props (`hint`, `icon`, `description`...);
    data that was parsed from child markup or JSON attributes (options, tabs, items, steps) → typed array props.
  - methods: prefer declarative props. Where an imperative action is natural (show a toast, finish
    thinking, focus, open), the component accepts `ref?: React.Ref<<Name>Handle>` and exposes a typed handle
    with `useImperativeHandle` (document it), instead of a DOM ref. Otherwise `ref` is the root DOM element.
  - forms: a component that was form-associated submits with forms: use a native `<input>` where the
    original had one (with `name`, `required`, `disabled`...), else render
    `<input type="hidden" name={name} value={...} />` when `name` is set. Support `disabled` everywhere it
    existed.
  - ids for label/description wiring come from `React.useId()`.
- **Styling**: Tailwind utility classes only (no CSS files, no `<style>`, no CSS modules). Port the shadow CSS
  rule by rule; arbitrary values are fine (`h-[42px]`, `rounded-[10px]`, `shadow-[0_14px_34px_-20px_rgb(0_0_0/0.4)]`).
  Colours from tokens only:

  | Original | Tailwind |
  | --- | --- |
  | `--_surface` | `bg-card` (text: `text-card-foreground` where it matters) |
  | `--_raised`, `--_track` | `bg-muted` |
  | `--_border` | `border-border` |
  | `--_fg` | `text-foreground` |
  | `--_muted` | `text-muted-foreground` |
  | `--_accent` | `lumesec` (`bg-lumesec`, `text-lumesec`, `border-lumesec`, `outline-lumesec`) |
  | `--_on-accent` | `lumesec-foreground` |
  | `--_shine` | `lumesec-glint` (Interaction) / `lumesec-shine` (Pixel UI) |
  | `--_danger` | `destructive` |
  | `--_ok` / `--_warn` | `lumesec-success` / `lumesec-warning` |
  | `--_mono` | `font-mono` |

  `color-mix(in srgb, var(--_accent) 14%, transparent)` → `lumesec/14`. A mix with another colour
  stays an arbitrary value: `border-[color-mix(in_srgb,var(--lumesec)_65%,var(--border))]`.
  Focus: `outline: 2px solid var(--_accent); outline-offset: 2px` on `:focus-visible` →
  `outline-none focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-lumesec` (Tailwind v4: `outline-none` sets the outline style variable to none, so `outline-solid` is required).
  `:host([disabled])` → `disabled` / `data-[disabled]` / `aria-disabled` variants on the root.
  State styling via `data-state="open|closed|checked|unchecked|..."` + `data-[state=...]:` variants, like shadcn.
  No `dark:` variants: dark mode comes from the tokens.
  Animations: CSS transitions via classes, `element.animate()` (WAAPI) in handlers/effects for one-shot
  keyframes, Tailwind's built-in `animate-spin`/`animate-pulse`/`animate-ping`, or WAAPI with
  `iterations: Infinity` for loops. Respect reduced motion exactly where the original did
  (`prefersReducedMotion()` in handlers, `useReducedMotion()` in render, `motion-reduce:` variants).
- **Canvas**: draw with `usePixelCanvas` (Pixel UI) or `useCanvas` + `usePalette` + `useAnimationLoop`
  (Interaction), porting the drawing code 1:1 with the renamed palette keys. Mutable animation state
  (springs, particles, progress) lives in refs, not React state. Call `redraw()`/`kick()` from an
  effect when inputs change. Canvases are `aria-hidden` and get explicit size classes.
- **Light DOM now.** Page CSS can reach the markup: set explicit font sizes, line heights, `font-[inherit]`
  on buttons/inputs, `box-border` is Tailwind's default. Put `type="button"` on every non-submit button.
- **SSR**: the component renders its full markup on the server. Never read `window`/`document` during
  render; only in effects and handlers. No hydration mismatches (no `Math.random()`/`Date.now()` in render;
  derive random demo data in effects or from `useId`-seeded hashes).
- **React correctness**: no state updates in render except the documented derived-state pattern; every
  effect cleans up (observers, timers, rAF, listeners); callbacks read the latest props through refs where an
  effect must not re-subscribe; keys on lists; no index keys for reorderable lists. Must pass the React
  Compiler/strict-mode mental model: effects may run twice in development.
- **Comments**: JSDoc on the component (one-paragraph description, an `@example`), on every prop, on exported
  types and handle methods. Keep the original "why" comments. No banners.

## Output 2: the demo, `registry/examples/<tag>-demo.tsx`

`export default function <Name>Demo()`. It reproduces the lab demo (the `stage` markup) exactly: same
instances, same props, same wrapper look, plus the `demo-setups.ts` wiring (timers, scripted sequences,
form echo) and the preview `actions` as small buttons inside the demo
(`h-[30px] rounded-lg border border-border bg-card px-[11px] text-[12.5px] font-medium hover:border-[color-mix(in_srgb,var(--lumesec)_50%,var(--border))]`).
It imports only from `@/components/lumesec/...`, `@/lib/lumesec/...` and `@/lib/utils`.

The demo's root sizes itself: the stage centres it and no longer forces a width. Use
`w-full max-w-[380px]` for a bare control, `w-full max-w-[400px]` for a panel, `max-w-[660px]` for
`.wide` (see `.stage` rules in `src/app/globals.css` for the lab classes `panel`, `stack`, `row`, `col`,
`ctl`, `composer`, `snippet`, `out`, `cnt`, `metrics` and port the ones the stage uses to Tailwind:
for example `.panel` is `rounded-[14px] border border-border bg-card px-5 py-[18px] shadow-[0_14px_34px_-20px_rgb(0_0_0/0.4)]`).
Do not use those lab class names in the demo.

## Output 3: the API notes, `content/meta/<tag>.json`

Rewrite it for the React API (the docs page is generated from it). Shape:

```json
{
  "kind": "react",
  "summary": "One sentence (keep the current one unless the API changed it).",
  "props": [
    { "name": "checked", "type": "boolean", "default": "-", "description": "Controlled state. Use with `onCheckedChange`." },
    { "name": "defaultChecked", "type": "boolean", "default": "false", "description": "Initial state when uncontrolled." },
    { "name": "onCheckedChange", "type": "(checked: boolean) => void", "default": "-", "description": "Called when the user toggles the switch." }
  ],
  "extends": "button",
  "ref": { "type": "HTMLButtonElement", "methods": [] },
  "subcomponents": [],
  "keyboard": [{ "keys": "Space / Enter", "action": "Toggle." }],
  "accessibility": ["..."],
  "motion": "What changes with reduced motion.",
  "form": "How it takes part in forms, or omit.",
  "notes": ["..."],
  "tokens": ["--lumesec", "--lumesec-glint", "--muted", "--foreground"],
  "usage": "import { UiToggle } from \"@/components/lumesec/ui-toggle\";\n\nexport function Example() {\n  return <UiToggle defaultChecked>Extended thinking</UiToggle>;\n}\n",
  "playground": {
    "props": { "children": "Extended thinking" },
    "controls": [{ "name": "defaultChecked", "kind": "boolean", "options": null, "default": "false" }]
  }
}
```

- `props`: every prop you declared (not the inherited native ones), in a sensible order (state, content,
  appearance, callbacks). `type` is the TypeScript type as written. `default` is the default or `-`.
- `extends`: the native element whose props are also accepted (`"div"`, `"button"`...), or `null`.
- `ref.type`: the DOM element type, or the handle type name; `ref.methods`: handle methods
  (`{ "signature": "show(toast?: ToastInput): void", "description": "..." }`).
- `subcomponents`: only if you export more than one component (`{ "name", "description" }`).
- `tokens`: every theme CSS variable the component reads (classes and canvas palette).
- `usage`: a complete module that type-checks under strict TS: imports, then an exported function
  component using it the most common way.
- `playground.props`: base props (JSON values) so the component renders sensibly; `playground.controls`:
  props a reader would want to tweak live (`kind`: `boolean`, `enum` with `options`, `number`, `string`).
  Prefer the uncontrolled `default*` props for state.
- Keep accessibility/keyboard/motion/notes accurate for the port. Voice rules: `scripts/docs-brief.md`.

## Process (per tag)

1. Read the element, its engine helpers, notes, stage and demo wiring.
2. Write the component, the demo and the meta.
3. `pnpm catalog` (registers the demo with the site; safe to run concurrently).
4. Type-check: a temporary `.data/tsconfig.<your-id>.json` extending `../tsconfig.json` with
   `"compilerOptions": { "noEmit": true, "incremental": false, "noUnusedLocals": true, "noUnusedParameters": true }`
   and `"include"` listing your components, demos, `../registry/lib/lumesec/*.ts*` and `../src/lib/utils.ts`.
   Zero errors. Also type-check each `usage` snippet (write it to `.data/usage-<tag>.tsx` and include it).
5. Check visually and interactively. The dev server runs at `http://localhost:3000`. Open
   `http://localhost:3000/view/<tag>` and the component page in your own in-app browser tab. Check light
   and dark, hover, click, keyboard (Tab, arrows, Enter, Space, Escape) and the animation, and read the
   console for errors and React warnings. (The 2026-10-02 port compared each component side by side with
   its original custom element; the originals are gone now.)
6. `pnpm docs:generate` writes the page for a new tag; `pnpm verify` runs the quality gates.

Do not edit files outside your tags, `registry/lib/lumesec/` (shared helpers, see above) and `.data/`.
Do not edit `src/`, `scripts/` or the generated files by hand. Do not run `pnpm build` or `registry:build` while other work is in progress.

## Report

Per tag: the public API (props, handle), anything that differs from the original and why, KNOWN_ISSUES
fixed, helpers you added to the shared lib. Keep it short.
