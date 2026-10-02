# Contributing to LumeSec Elements

Thank you for taking the time to contribute. This guide covers the setup, where things live, how to add or
change a component, and what a pull request needs before it is merged.

## Before you start

- **Bugs.** Check [KNOWN_ISSUES.md](KNOWN_ISSUES.md) and the open issues, then open a bug report. A fix for a
  listed known issue is welcome without further discussion.
- **New components and larger changes.** Open a feature request first, so we can agree on the scope and the
  collection before you write code.
- **Security issues.** Do not open an issue. Follow [SECURITY.md](SECURITY.md).
- Everyone taking part follows the [Code of Conduct](CODE_OF_CONDUCT.md).

## Set up

You need Node.js 22 or later (see `.nvmrc`) and pnpm 10. With Corepack, `corepack enable` selects the pnpm
version pinned in `package.json`.

```bash
git clone https://github.com/<your-account>/elements.git
cd elements
pnpm install            # also generates the MDX collections in .source
cp .env.example .env.local
pnpm dev                # http://localhost:3000
```

No database server is needed: without `DATABASE_URL` the site uses an embedded PGlite database in
`.data/pglite`. For local work, set `NEXT_PUBLIC_SITE_URL` and `BETTER_AUTH_URL` in `.env.local` to
`http://localhost:3000`. The README lists every variable.

Two pages are useful while you work on a component: `/components/{collection}/{slug}` (the docs page with the
preview and playground) and `/view/{tag}` (the component on its own).

## Project structure

Files you edit:

| Path | Contents |
| --- | --- |
| `registry/components/lumesec/{tag}.tsx` | Native React component (Interaction, Pixel UI) |
| `registry/components/lumesec/{tag}.element.ts` | Custom element (Pixel Lab, Pixel HD, Network, Service Map) |
| `registry/examples/{tag}-demo.tsx` | Live demo of a React component |
| `registry/lib/lumesec/` | Shared modules, the engines (`pixel.ts`, `network.ts`, `service.ts`) and the React bindings (`react.ts`) |
| `content/catalog.json` | One curated entry per component: title, description, collection, group, layout, demo markup |
| `content/meta/{tag}.json` | Verified API notes: props or attributes, events, keyboard, accessibility, motion, usage |
| `content/docs/*.mdx` | The guides |
| `src/` | The site |

Files that scripts write. Do not edit them by hand; change the input and run the script:

| Path | Written by |
| --- | --- |
| `src/generated/*` | `pnpm catalog` |
| `registry/components/lumesec/{tag}.tsx` of a custom element (the typed React wrapper) | `pnpm catalog` |
| `content/components/{collection}/{slug}.mdx` | `pnpm docs:generate` |
| `registry.json`, `.registry/r/`, `public/cdn/` | `pnpm registry:build` (also part of `pnpm build`) |
| `.source/` | `pnpm install` (fumadocs-mdx) |

## Add or change a component

Read the briefs first. They set the quality bar and the formats:

- [`scripts/briefs/conventions.md`](scripts/briefs/conventions.md): binding for every component. Strict
  TypeScript without escape hatches, readable code, SSR safety, accessibility, theme tokens, no new runtime
  dependencies.
- [`scripts/briefs/react-components.md`](scripts/briefs/react-components.md): native React components. API
  naming in the shadcn and Radix style, Tailwind-only styling, the demo file, and the notes format
  (`"kind": "react"`).
- [`scripts/briefs/typed-elements.md`](scripts/briefs/typed-elements.md): custom elements on their engine.
  Typed fields and attributes, event maps, `HTMLElementTagNameMap`.
- [`scripts/docs-brief.md`](scripts/docs-brief.md): the voice for every piece of text, and the notes format
  for custom elements.

The briefs were written for the conversion of the original lab components to TypeScript. Their rules, output
formats and checks apply to all new work; the steps that start from an `.element.js` source no longer apply.

To add a component:

1. Add an entry to `content/catalog.json`. Copy an entry of the same collection and change every field;
   `added` orders the "newest" sort.
2. Write the source:
   - React: `registry/components/lumesec/{tag}.tsx` and its demo `registry/examples/{tag}-demo.tsx`.
   - Custom element: `registry/components/lumesec/{tag}.element.ts` on its family's engine. `pnpm catalog`
     generates the React wrapper.
3. Write `content/meta/{tag}.json`. Every statement in it must match the source.
4. Run the scripts:

   ```bash
   pnpm catalog         # registers the component, regenerates src/generated/* and the element wrappers
   pnpm docs:generate   # writes the docs page for the new component
   pnpm verify          # quality gates
   ```

5. Check the component in the browser: light and dark theme, a 375 px wide viewport, hover, pointer and
   keyboard (Tab, arrows, Enter, Space, Escape), reduced motion, and the console (no errors, no React
   warnings).

To change a component, edit its source, update `content/meta/{tag}.json` when the API or the behaviour
changes, then run `pnpm catalog`, `pnpm docs:generate --force` and `pnpm verify`. If the change fixes an entry
in `KNOWN_ISSUES.md`, remove the entry or move it to the fixed section.

### How the notes and docs are generated

- `pnpm catalog` reads `content/catalog.json`, the notes in `content/meta/` and the sources. It analyses the
  custom element classes with the TypeScript compiler (observed attributes, members, events), merges them with
  the notes, and writes `src/generated/elements.json`, `collections.json`, the preview loaders and demos, and
  the typed React wrapper of each custom element.
- `pnpm docs:generate` writes `content/components/{collection}/{slug}.mdx` from `src/generated/elements.json`
  and the notes. Without flags it only writes pages that do not exist yet; `--force` rewrites every generated
  page, and only pages whose inputs changed end up different. A page with `generated: false` in its
  frontmatter is never overwritten, so set that flag if you edit a page by hand.
- `pnpm registry:build` writes `registry.json` from the generated metadata and the imports of each file, runs
  `shadcn build`, and bundles the CDN modules. Run it when you add or remove a component or change what a file
  imports, and commit the updated `registry.json`.

## Quality gates

`pnpm verify` must pass before a pull request is merged. It checks that the registry contains no type escape
hatches, that every custom element imports on the server, that every React demo renders on the server, that
the site type-checks under `strict`, and that every usage snippet in the docs type-checks. CI runs
`pnpm catalog`, `pnpm verify` and `pnpm build` on every pull request.

## Commit messages

- Write the subject in the imperative mood, at most 72 characters, without a trailing period:
  `Fix focus loss in sv-exposure after a row click`, not `Fixed focus bug.`
- Start with the tag when the change concerns one component: `px-tabs: Measure the underline against the
  tab list`.
- Use the body, wrapped at 72 characters, to explain why. Reference the issue: `Fixes #123`.
- Keep one logical change per commit, and commit generated files together with the change that produced them.

## Pull requests

Keep a pull request to one topic. The template asks for:

- a summary of what changes and why, with the issue it closes;
- screenshots or a short recording for visual changes, in light and dark theme;
- this checklist:
  - [ ] `pnpm verify` passes.
  - [ ] `pnpm catalog` ran after changes to a component, a demo, `content/catalog.json` or `content/meta/`,
        and the generated files are committed.
  - [ ] A new component has its docs page (`pnpm docs:generate`).
  - [ ] The notes in `content/meta/{tag}.json` match the code.
  - [ ] Checked in light and dark theme, at 375 px width, with the keyboard and with reduced motion.
  - [ ] No new runtime dependencies.
  - [ ] Text follows `scripts/docs-brief.md`: plain, precise, no marketing words, no exclamation marks, no emoji.

By contributing, you agree that your contribution is licensed under the [MIT license](LICENSE) of this
repository.
