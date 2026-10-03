# LumeSec Elements

[![License: MIT](https://img.shields.io/badge/license-MIT-6219f3)](LICENSE)
[![TypeScript: strict](https://img.shields.io/badge/TypeScript-strict-3178c6)](tsconfig.json)
[![shadcn registry](https://img.shields.io/badge/shadcn-registry-18181b)](https://elements.lumesec.ai/docs/installation)

181 interactive components from the LumeSec design lab, published as a shadcn registry: controls, meters,
charts, maps and globes, and dot-matrix displays. Every component is strict TypeScript, and the shadcn CLI
copies its source into your project, so you can read and change every line. This repository contains the
components, the scripts that build the registry, and the documentation site at elements.lumesec.ai, where
every component has a live preview, a playground, an API reference and accessibility notes.

[Site](https://elements.lumesec.ai) · [Documentation](https://elements.lumesec.ai/docs) ·
[Components](https://elements.lumesec.ai/components)

## Use the components

You need React 19 and TypeScript. The React components (Interaction, Pixel UI, Location) also need Tailwind CSS v4, as
set up by `shadcn init`. The custom elements (Pixel Lab, Pixel HD) style themselves
inside a shadow root and need no CSS framework.

```bash
# 1. Set up shadcn (skip this if the project already has a components.json)
npx shadcn@latest init

# 2. Register the @lumesec namespace
npx shadcn@latest registry add @lumesec=https://elements.lumesec.ai/r/{name}.json

# 3. Add a component
npx shadcn@latest add @lumesec/effort-slider
```

Step 2 adds the registry to `components.json`:

```json
{
  "registries": {
    "@lumesec": "https://elements.lumesec.ai/r/{name}.json"
  }
}
```

Install a whole collection with one command, by its name (`interaction`, `pixel-ui`, `pixel-lab`,
`pixel-hd`, `location`):

```bash
npx shadcn@latest add @lumesec/pixel-ui
```

Without the registry setup, install by URL:
`npx shadcn@latest add https://elements.lumesec.ai/r/effort-slider.json`. Every component depends on the
`lumesec-theme` item, so the first install also adds the `--lumesec` accent tokens to your global CSS. Run
`add` again to update a component; the CLI shows a diff for files you changed.

The custom elements also run without React. Load one module per component, or one per collection, from the
CDN:

```html
<script type="module" src="https://elements.lumesec.ai/cdn/hf-gauge.js"></script>

<hf-gauge value="72" label="Rate limit" zones="60,85"></hf-gauge>
```

More in the documentation: [Installation](https://elements.lumesec.ai/docs/installation),
[React](https://elements.lumesec.ai/docs/react), [Plain HTML](https://elements.lumesec.ai/docs/html),
[Theming](https://elements.lumesec.ai/docs/theming).

## What's inside

Two kinds of components in five collections:

| Kind | Collections | What ships |
| --- | --- | --- |
| Native React | Interaction (11), Pixel UI (30), Location (30) | `{tag}.tsx`: React 19 + Tailwind CSS v4 + `cn()`, plus shared `lib/lumesec` modules |
| Typed custom elements | Pixel Lab (50), Pixel HD (60) | `{tag}.element.ts` + a typed React wrapper `{tag}.tsx`, plus the family engine |

### Repository layout

```
registry/components/lumesec/      the components: {tag}.tsx (React) or {tag}.element.ts + generated {tag}.tsx wrapper
registry/lib/lumesec/             shared modules (math, color, motion, canvas, pixel-canvas, pixel-font, sparks,
                                  roll-text, use-controllable-state, fuzzy), the collection helpers (geo, geo-data,
                                  geo-world, geo-countries, image, image-scenes, tasks, home), the pixel engine
                                  and React bindings for custom elements (react.ts)
registry/examples/{tag}-demo.tsx  the live demo of each React component
content/catalog.json              curated entries: title, description, group, layout, lab demo markup
content/meta/{tag}.json           verified API notes (React: props, ref, tokens, playground; elements:
                                  attributes, events, methods, slots), keyboard, accessibility
content/components/               generated component pages, one MDX file per component
content/docs/                     the guides (installation, React, HTML, theming, accessibility, motion, ...)
scripts/catalog.mjs               sources + notes → src/generated/{elements,collections}.json, loaders.ts,
                                  demos.ts; regenerates the element wrappers (never a hand-written .tsx)
scripts/gen-docs.mjs              metadata + notes → content/components/{collection}/{slug}.mdx
scripts/build-registry.mjs        registry.json → `shadcn build` → .registry/r, plus public/cdn/*.js
scripts/verify.mjs                quality gates (see below)
scripts/briefs/                   conventions for writing components (read conventions.md first)
src/app/(site)/                   landing, gallery, collections, docs, component pages, account, admin
src/app/r/[name]                  registry items (counted, pro-ready)
src/app/og, md, llms*.txt         OG images, Markdown twins, LLM indexes
src/db/, drizzle/                 Drizzle schema and migrations
```

### Registry layout

Installing `@lumesec/ui-dial` (React) writes the component and the shared modules it imports:

```
lib/lumesec/math.ts, color.ts, motion.ts, canvas.ts, sparks.tsx, roll-text.tsx, …   installed once
components/lumesec/ui-dial.tsx
```

Installing `@lumesec/hf-gauge` (custom element) writes:

```
lib/lumesec/pixel.ts                    engine for Pixel Lab and Pixel HD
lib/lumesec/react.ts                    React 19 bindings for custom elements
components/lumesec/hf-gauge.element.ts  the element (registers <hf-gauge>, typed in HTMLElementTagNameMap)
components/lumesec/hf-gauge.tsx         typed React wrapper (props from the notes, ref typed as the class)
```

Every component also depends on `lumesec-theme` (the `--lumesec` accent tokens) and React components on
shadcn's `utils`. Files carry alias-relative targets (`@lib/…`, `@components/…`) so the CLI keeps the
`lumesec/` folders inside the project's own alias roots on every OS.

The React bindings pass attributes upper-cased: React 19 assigns props to same-named element properties,
which throws on getter-only properties such as `name` on form-associated elements. HTML lowercases
attribute names, so the DOM ends up with the expected attributes.

### Theming

Components read the shadcn theme tokens (`--background`, `--card`, `--foreground`, `--muted`,
`--muted-foreground`, `--border`, `--input`, `--destructive`, fonts) plus `--lumesec*` accent tokens.
Custom elements chain `var(--ui-x, var(<shadcn token>, <fallback>))`, so `--ui-*` still overrides them.
Canvas code resolves colours through a 1×1 canvas, so `oklch()` and `color-mix()` work. See
[Theming](https://elements.lumesec.ai/docs/theming).

### Scripts

| Command | What it does |
| --- | --- |
| `pnpm dev` | Next.js dev server (Turbopack) at http://localhost:3000 |
| `pnpm catalog` | Registry sources and notes → `src/generated/*`; regenerates the custom-element React wrappers |
| `pnpm docs:generate` | Writes `content/components/**.mdx` for components without a page (`--force` rewrites generated pages) |
| `pnpm verify` | Quality gates (see below) |
| `pnpm registry:build` | `registry.json`, `shadcn build` into `.registry/r`, and the CDN modules in `public/cdn` |
| `pnpm build` | `catalog`, `registry:build`, then `next build` |
| `pnpm start` | Serves the production build |
| `pnpm check-types` | MDX collections, `next typegen`, then `tsc --noEmit` |
| `pnpm db:generate` | Writes a Drizzle migration to `drizzle/` from `src/db/schema.ts` |

## Develop locally

You need Node.js 22 or later (see `.nvmrc`) and pnpm 10. With Corepack, `corepack enable` selects the pnpm
version pinned in `package.json`.

```bash
git clone https://github.com/lumesec/elements.git
cd elements
pnpm install            # also generates the MDX collections in .source
cp .env.example .env.local
pnpm dev                # http://localhost:3000
```

No database server is needed. Without `DATABASE_URL`, accounts and statistics use an embedded PGlite database
in `.data/pglite`. The migrations in `drizzle/` run on first database access, for PGlite and Postgres alike.

`.env.example` lists every variable. For local work:

| Variable | Locally |
| --- | --- |
| `NEXT_PUBLIC_SITE_URL` | `http://localhost:3000`. Used for canonical URLs, OG images, the sitemap and registry URLs. |
| `DATABASE_URL` | Empty, so PGlite is used. |
| `BETTER_AUTH_SECRET` | Optional in development, where a fixed development secret is used. Required in production: `openssl rand -base64 32`. |
| `BETTER_AUTH_URL` | `http://localhost:3000` |
| `ADMIN_EMAILS` | Your email, if you want to open `/admin` after you sign up. |
| `GITHUB_*`, `GOOGLE_*` | Optional. A provider appears on the sign-in page when its ID and secret are set. |

The registry route `/r/{name}.json` serves the output of `pnpm registry:build` from `.registry/r`, so run that
once before you try an install against the local site. The build scripts read `NEXT_PUBLIC_SITE_URL` from the
shell environment, not from `.env.local`.

### Accounts and statistics

- Events are cookieless and anonymous (type, path, referring host, country from the edge, device class).
  Do Not Track and Global Privacy Control turn them off. See `/privacy`.
- Registry downloads are counted in `src/app/r/[name]/route.ts`; the client (`shadcn`, `node`, browser)
  is derived from the user agent, which is not stored.
- better-auth with magic links only: registration asks for name, optional company and email and sends an
  activation link; signing in sends a one-time link (15 minutes). Mail goes through Resend when
  `RESEND_API_KEY` and `EMAIL_FROM` are set; in development each email is written to `.data/outbox/`.
  `ADMIN_EMAILS` decides who becomes admin at registration.
- Pro readiness: registry items carry `meta.tier`; the `/r` route answers 401 for pro items without a key.

### Deployment

The `Dockerfile` builds a Next.js standalone server; `docker-compose.yml` runs it, for example with Coolify's
Docker Compose build pack, and publishes it on host port 7011 (`HOST_PORT`) for a reverse proxy such as Caddy:

```
elements.lumesec.ai {
	encode zstd gzip
	reverse_proxy <coolify-host>:7011
}
```

- Only the proxy may reach the published port: Docker bypasses ufw, so bind it to the proxy-facing address
  (`BIND_ADDRESS`) or filter it in the `DOCKER-USER` chain. Otherwise clients can skip the proxy and forge
  `X-Forwarded-For`.

- `NEXT_PUBLIC_SITE_URL` is compiled into the bundles and the registry, so it is a build argument as well as a
  runtime variable.
- Set `DATABASE_URL` (Postgres, `?sslmode=require` across hosts), `BETTER_AUTH_SECRET`
  (`openssl rand -base64 32`), `BETTER_AUTH_URL`, `ADMIN_EMAILS`, `RESEND_API_KEY` and `EMAIL_FROM`. Production
  refuses to start without a database and refuses to send sign-in links without Resend.
- Create the database as UTF8 from `template0`, owned by the application role, which needs `CREATE` on
  schema `public`. Migrations in `drizzle/` run on the first database access; the container healthcheck
  (`/api/health`) makes that happen right after start.
- Rate limits use the client address from `X-Forwarded-For`, skipping proxies in private ranges. Every proxy
  in front of the app must pass the header on (Caddy does by default; Traefik needs
  `forwardedHeaders.trustedIPs`); list proxies outside the private ranges in `TRUSTED_PROXIES`.

## Quality gates

`pnpm verify` runs after `pnpm catalog` and checks that:

1. the registry sources contain no type escape hatches (`any`, `as any`, `@ts-ignore`, `@ts-nocheck`,
   `@ts-expect-error`);
2. every custom element module imports on the server without touching the DOM;
3. every React demo renders on the server;
4. the site, registry included, type-checks under `strict`;
5. every React usage snippet shown in the docs type-checks.

CI (`.github/workflows/ci.yml`) runs `pnpm catalog`, `pnpm verify` and `pnpm build` on every push and pull
request to `main`. None of them needs a database server or network access beyond the package registry.

Component findings that are not fixed yet are listed in [KNOWN_ISSUES.md](KNOWN_ISSUES.md).

## Contributing

Bug reports, accessibility fixes, documentation corrections and new components are welcome. Read
[CONTRIBUTING.md](CONTRIBUTING.md) for the setup, the conventions and the pull request checklist, and open an
issue before you start on a new component. Everyone taking part follows the
[Code of Conduct](CODE_OF_CONDUCT.md).

## Security

Do not report vulnerabilities in public issues. Email security@lumesec.ai and see [SECURITY.md](SECURITY.md)
for what to include and what to expect.

## License

The components, engines, React bindings, scripts and site code are released under the [MIT license](LICENSE),
copyright 2026 LumeSec Technologies GmbH.

The LumeSec name and logo are not covered by the license. Do not use them in a way that suggests LumeSec
endorses your project or product. If you deploy your own copy of the site, replace the name, logo and company
details (`src/config/site.ts`, the imprint and privacy pages).

The Geist font files in `src/assets/fonts/`, used for the Open Graph images, are licensed under the SIL Open
Font License 1.1.

The land mask, coastlines and country outlines in `registry/lib/lumesec/geo-world.ts` and `geo-countries.ts` are
derived from [Natural Earth](https://www.naturalearthdata.com) (public domain) through world-atlas; the country
codes, names and regions come from the world-countries dataset.
