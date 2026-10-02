# Brief: convert custom elements to strict TypeScript

Read `scripts/briefs/conventions.md` first. It is binding.

The Pixel Lab, Pixel HD, Network and Service Map collections stay framework-free custom elements (they
are canvas-heavy and work in any stack), but every module becomes strictly typed, readable TypeScript.
Their shared engines are already converted: `registry/lib/lumesec/pixel.ts` (Pixel Lab, Pixel HD),
`network.ts` (Network), `service.ts` (Service Map). Read your engine first: its typed base classes
(`Base`, `PxBase`, `HF`, ...), `$<T>()`, `emit<D>()`, `num()`, the `Palette` type, data types and helpers.

## Per tag

Input: `registry/components/lumesec/<tag>.element.js` (+ `<tag>.element.d.ts`), the verified notes in
`content/meta/<tag>.json`, the lab demo (`stage` in `src/generated/elements.json`, wiring in
`src/components/preview/demo-setups.ts`), `KNOWN_ISSUES.md`.

Output: `registry/components/lumesec/<tag>.element.ts`:

1. Same behaviour, same pixels, same timings. Same exported class name (`export { Orb };` stays) and the
   same `define("<tag>", Class)` call. Keep the file header comment (update "framework-free custom
   element" wording only if needed).
2. Fully typed:
   - every field declared with its type (`private`/`protected` modifiers; `readonly` where it never
     changes). No `#private` fields.
   - attribute-backed properties as typed getters/setters; string attributes with a closed set of values
     get a string-literal union type exported from the module (`export type OrbState = "idle" | ...`).
   - public methods with typed parameters and return types; JSDoc on each public member (take the
     wording from the notes).
   - events: `this.emit<{ state: OrbState }>("change", { state })`. Export an event map interface
     `export interface <Class>EventMap { change: CustomEvent<{ state: OrbState }> }` when the element
     fires events.
   - query nodes with the engine's typed `$<HTMLButtonElement>(".btn")`.
   - demo data as typed constants (`interface`/`type` for records).
   - `static observedAttributes` as a `readonly` tuple or `static get observedAttributes()` typed.
3. Register the tag type for consumers:
   ```ts
   declare global {
     interface HTMLElementTagNameMap {
       "px-orb": Orb;
     }
   }
   ```
4. Readability (conventions §2): rename cryptic locals where it helps (`g` → `context` is optional in hot
   drawing code; `P` → `palette` or keep `P` if the engine uses it consistently, but be consistent within
   the file), split long one-liners into statements, small named helpers for repeated maths. Keep the
   original design-intent comments.
5. No `any`, no `@ts-*` comments, no non-null `!` except on nodes from the element's own template
   (prefer the engine's `$()` which is typed non-null).
6. Fix a bug only if it is listed for your tag in `KNOWN_ISSUES.md`.

Do not touch the React wrapper `<tag>.tsx` (the coordinator regenerates wrappers from the class types),
the engines (report missing engine types instead of working around them; tiny additive fixes to the
engine are acceptable only if blocking, and must be reported), or anything in `src/` or `scripts/`.

## Verify

- Type-check your files with a temporary `.data/tsconfig.<your-id>.json` extending `../tsconfig.json`,
  `"compilerOptions": { "noEmit": true, "incremental": false, "noUnusedLocals": true, "noUnusedParameters": true }`,
  `"include"` your `.element.ts` files. Zero errors.
- Visual + runtime check. The dev server runs at `http://localhost:3000` (do not start or stop it). Its
  previews import `@/components/lumesec/<tag>.element`, which resolves to your `.ts` file once the `.js` is
  gone. Delete `<tag>.element.js` and `<tag>.element.d.ts` once a file type-checks, then open the
  collection page `http://localhost:3000/components/<collection>` (every card is live) and each
  component page `http://localhost:3000/components/<collection>/<slug>` you changed in your own browser
  tab (`tabs_create`, close it at the end). Scroll so every card mounts, interact with the components
  (hover, click, drag, keyboard), toggle the theme, and read the console (`read_console_messages`,
  errors only). Compare with your memory of the original behaviour from the source; nothing may change.
  `node .data/smoke.mjs` builds `.data/smoke/index.html` with every remaining element if you need an
  isolated page (serve it with `python -m http.server <free port> --bind 127.0.0.1` in the background and
  stop it afterwards).

## Report

Short: per tag anything you could not type cleanly, engine gaps you hit, behaviour questions, bugs fixed.
