# Brief: document LumeSec Elements components

You are documenting interactive web components for LumeSec Elements, a shadcn-compatible component
registry. Each component is a framework-free custom element (shadow DOM) with a typed React wrapper.
Your output feeds the public documentation pages, so accuracy matters more than volume.

## Inputs (read, never edit)

- `src/generated/elements.json` — one entry per tag: `title`, `description` (from the lab gallery),
  `tryText`, `stage` (demo markup), `attributes` (detected, with a guessed `type`), `events` (with
  detected `detail` keys), `methods`, `properties`, `formAssociated`, `collection`, `group`.
- `registry/components/lumesec/elements/<tag>.ts` — the element source. This is the truth.
- `registry/lib/lumesec/<family>.ts` — the shared engine (Base class, helpers) when you need it.

## Output

Write exactly one file per tag: `content/meta/<tag>.json` (UTF-8, 2-space indent) with this shape:

```json
{
  "summary": "One sentence, at most 150 characters, that says what the component is and its one notable behaviour. Used as the SEO meta description.",
  "attributes": [
    { "name": "value", "type": "number", "default": "0", "description": "Current level, 0 to 100. Animates to the new value when it changes." }
  ],
  "events": [
    { "name": "change", "detail": "{ value: number }", "description": "Fires when the user commits a new value." }
  ],
  "methods": [
    { "signature": "run(fn: () => Promise<unknown>)", "description": "Shows the loading state while the promise runs, then success or error." }
  ],
  "properties": [
    { "name": "value", "type": "string", "readonly": false, "description": "Current value, mirrors the attribute." }
  ],
  "keyboard": [
    { "keys": "ArrowLeft / ArrowRight", "action": "Move one step." }
  ],
  "accessibility": [
    "Short factual statements: roles, aria attributes, live regions, labels, focus handling."
  ],
  "motion": "One sentence: what changes when prefers-reduced-motion is on.",
  "form": "Only for form-associated controls: the submitted name/value and validation behaviour. Omit otherwise.",
  "slots": [
    { "name": "hint", "description": "Secondary text under the label." }
  ],
  "notes": ["Optional: anything a developer must know (demo data, required sizes, container queries). Omit if nothing."]
}
```

Rules for the content:

1. **Read the source for every tag.** Confirm each attribute: how it is read (`getAttribute`, `num`,
   `hasAttribute`), its default (the fallback in code), its range or allowed values (e.g. a list of
   options, `low | medium | high`), and whether it is observed (re-renders on change). Drop detected
   attributes that are not real inputs (internal state reflected onto the host, `data-*`). Add real
   attributes the detector missed. Booleans are presence attributes: say so.
2. **Events**: use the real `detail` shape from the `emit(...)` calls. Events bubble and are composed, except where a component passes its own options (for example `hf-pin` `error`).
3. **Methods and properties**: only the public API a developer would call (things like `run`, `finish`,
   `show`, `add`, `compact`, `restart`, getters/setters such as `value`). Skip internals (`init`,
   `frame`, `layout`, `paint`, `draw`, anything starting with `_`).
4. **Keyboard**: list what the code actually handles in `keydown` listeners. Empty array if none.
5. **Accessibility**: roles, `aria-*`, `aria-live`, labels, focus management, form association. Facts only.
6. **Motion**: read how `reduced()` / `prefers-reduced-motion` changes behaviour.
7. Many components ship with built-in demo data (for example network devices, services, hosts). Say that
   in `notes` and name the attribute that selects the record when there is one (e.g. `device="aiop1"`).
8. Keep `default` as the literal default value as a string (`"0"`, `"medium"`, `"false"`), or omit it
   when there is none.

## Voice (binding)

- Evidence over assertion, brevity over emphasis, quiet over loud.
- Plain, precise English. Present tense. No marketing.
- Forbidden: magic, revolutionary, game-changer, next-gen, cutting-edge, seamless, robust, intuitive,
  powerful, stunning, beautiful, effortless, delightful, AI-powered, supercharge, transform, unlock.
- No exclamation marks. No emoji.
- Mono-style identifiers in backticks are fine inside descriptions (`value`, `aria-valuenow`).

## Process

1. For each tag in your list: read its entry in `src/generated/elements.json`, read its element source,
   then write `content/meta/<tag>.json`.
2. Validate each file is valid JSON (for example with `node -e "JSON.parse(require('fs').readFileSync('content/meta/<tag>.json','utf8'))"`).
3. Do not modify any other file. Do not run the dev server or builds.
4. Finish with a short report: the tags written, and any component whose source looked broken or
   whose API was ambiguous (one line each).
