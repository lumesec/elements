# Brief: readable text everywhere, and a bug sweep

Read `scripts/briefs/conventions.md` first; it stays binding (strict TypeScript, no escape hatches,
SSR-safe, accessible, voice rules). For custom elements also follow `scripts/briefs/typed-elements.md`,
for React components `scripts/briefs/react-components.md`.

## 1. Text is never drawn as pixels

The owner decided: **every piece of text a person is meant to read is set in a regular font**, never
rasterised into dots or drawn with the 5x7 pixel font. That includes big display numerals, counters,
digits in wheels and steppers, labels on sliders, headlines, initials, percentages, keyboard keys, clock
faces, tickers, split-flap characters and status words.

How to convert:

- Render the text as real DOM text (preferred) or, inside a canvas that must stay, with `fillText` in the
  page font. Use the inherited sans font (`--_font` / `font-sans`) for words and the mono font
  (`--_mono` / `font-mono`) with `font-variant-numeric: tabular-nums` for numbers, codes and times.
- Keep the component's idea and motion: if digits rolled or morphed, roll them as text (the roll pattern in
  the engines / `RollText`), and keep the dot field, dither, bloom, sparks and traffic around the text as
  the visual layer. A big numeral can sit on top of the dot field; the field can react to it (glow, wash,
  progress) without forming the glyphs.
- Size and weight should read like a designed UI: display numerals ~40–56px, `font-weight: 600`,
  `letter-spacing: -0.02em`, `line-height: 1`; labels 12–14px.
- Masks are not text: a hidden secret may stay a pixel scramble while hidden, but its revealed value must be
  real mono text. Transitional effects (text materialising from or dissolving into pixels) may keep pixels
  during the transition, as long as the resting state is real text.
- Accessibility: the text that is now visible must be the accessible value; remove `aria-hidden` canvases'
  duplicate labels where the text is now in the DOM, and keep live regions working.
- Remove helpers that become unused (`rasterText`, pixel-font imports) from your components only; do not
  delete engine exports (another agent may still use them).

## 2. Bug sweep

Check every component in your list, fix what is broken, and keep the fix minimal and in the component's
own files:

- **Gallery card** (`http://localhost:3000/components` and `/components/<collection>`): the demo must fit
  its card. No horizontal overflow or text cut at the sides (for example a hero headline running out of
  the card); vertical cropping is acceptable only where the bottom fade hides non-essential content. If a
  demo needs a different stage size, adjust the demo (React: `registry/examples/<tag>-demo.tsx`; custom
  elements: the `stage` markup in `content/catalog.json`), or its `layout` in `content/catalog.json`
  (`center` | `fill` | `wide`).
- **Component page** (`/components/<collection>/<slug>`) and `/view/<tag>`: light and dark theme (toggle in
  the header), desktop and a 375px wide viewport (`resize_window` preset mobile, reset it afterwards).
- Interaction: hover, click, drag, keyboard (Tab, arrows, Enter, Space, Escape), reduced motion where it
  matters.
- Console: no errors, no React warnings (`read_console_messages`).
- Look for: overlapping or clipped text, misaligned or jumping layout, wrong colours in one theme,
  elements outside their bounds, broken focus rings, stale state after interaction, animation glitches.

## Docs and notes

When behaviour or visuals change, update the component's `content/meta/<tag>.json` (descriptions,
accessibility, motion, notes) and its entry in `content/catalog.json` (`description` paragraphs that mention
dots, rasterised numerals or pixel text), so the docs stay true. Edit only your own entries; other agents
edit the same files, so use small exact edits (Edit tool) and re-read if an edit fails. Voice rules:
`scripts/docs-brief.md`.

## Process

- The dev server runs at `http://localhost:3000` (do not start or stop it). Use your own in-app browser
  tab (`tabs_create`), close it at the end.
- After editing notes or catalog entries, run `pnpm catalog` (safe to run concurrently). Do not run
  `pnpm build`, `registry:build` or `docs:generate`.
- Type-check your files with a temporary `.data/tsconfig.<your-id>.json` (see the other briefs) and delete
  it at the end. Zero errors.
- Do not commit.

## Report

Short, per tag: what was pixel text and what it is now; bugs found and fixed; anything left open.
