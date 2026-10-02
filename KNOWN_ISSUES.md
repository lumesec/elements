# Known issues in the component sources

Found while documenting every component against its source (2026-10-02), partly fixed in a hardening pass
the same day, and again during the TypeScript conversion (2026-10-02). The registry sources in
`registry/` are the source of truth: fix them there, then run `pnpm catalog`, `pnpm docs:generate --force`
and `pnpm verify`.

## Fixed after the external review (2026-10-03)

Data
- Components that display records are classified in `content/meta/{tag}.json` (`data.kind`): `input` takes
  your records through `data`, `demo` only shows invented data. Demo components carry a "Demo data" note on
  their page, a badge on their card, a line in their registry description, llms.txt, the React wrapper JSDoc and
  the element source header. See /docs/data.
- New data inputs (property + observed JSON attribute, shared helpers in `registry/lib/lumesec/data.ts`):
  `hf-area`, `hf-candles` (+ `push()`), `hf-leaderboard`, `px-uptime`, `sv-certs` (Renew only emits and
  shows a pending state with your data), `ln-firewall`, `ln-throughput` (+ `push()`), `ln-speedtest`
  (`measure` runs your own test; without it `run()` is a labelled simulation). With data nothing is simulated.
- Demo data no longer names real places (Tyrol, Austria); the demo site is "Main site".

Lint
- The registry passes the ESLint config of a stock create-next-app project with no warnings; `pnpm verify`
  checks it (`scripts/lib/eslint.registry.mjs`). The `/* global … */` comment in `pixel.ts` that ESLint read
  as a directive is reworded.

Accessibility and behaviour
- `sv-certs`, `sv-containers`, `sv-upstream`, `sv-exposure` and the other Service Map lists keep focus on the
  control after a re-render (`Base.keepFocus` in `service.ts`). `sv-certs` no longer re-enables Renew when it
  re-renders during a renewal.
- `hf-gantt` task bars are labelled from the start (task, dates, progress) and described by the drag hint.
- `px-search` options all carry `aria-selected`.
- `ui-dial` rounds its tick coordinates, so server and browser markup match (no hydration warning).
- Pixel engine elements resume their animation when a hidden tab becomes visible again (`hf-wheel` catches up).
- Registry items are served with an ETag and `no-cache` instead of a 60 s cache.

## Fixed in the readability and bug sweep (2026-10-02)

- Text is never drawn as pixels any more. Numerals, labels, digits, initials and headlines in `hf-stat`,
  `hf-pricing`, `hf-kbd`, `hf-countdown`, `hf-hero`, `hf-wheel`, `hf-number`, `hf-swipe`, `hf-marquee`,
  `hf-error`, `hf-sources`, `sv-overview`, `px-gauge`, `px-focus`, `px-clock`, `px-metronome`, `px-bell`,
  `px-keys`, `px-launch`, `px-splitflap`, `px-ticker`, `px-tuner`, `px-xp`, `px-avatar`, `px-ring`,
  `px-steps`, `px-nav` and `px-otp` are real text; the dot fields stay as the effect layer.
- Pointer and overlay positions are corrected inside CSS-zoomed containers (gallery cards) for most Pixel HD
  elements; gallery cards size, centre and fit their demos.
- `px-orb` canvas is `role="button"`; `px-minimap` hides its non-focusable scrollbar canvas and makes the code
  view keyboard-scrollable; `ln-port-panel` uses `role="group"` instead of a grid without rows.
- Layering bugs in `hf-sources`, `hf-approve`, `hf-split`; sideways roll layout in `hf-number`, `hf-swipe`,
  `hf-mention`, `hf-carousel`; `hf-diff` hunk buttons stay in view; narrow-width overflow fixed across
  Network, Service Map, Pixel Lab and Pixel HD; ResizeObserver loop errors in `ln-topology` and `sv-map`.
- React components: `ui-hold-button` ends a key hold on blur; `px-command` keeps focus in the dialog;
  `px-pagination` keeps focus on the pressed button; `px-date` PageUp/PageDown clamp to the month;
  `px-search` searches before Enter picks; `px-otp` accepts pasted codes with spaces.
- `px-signal` no longer opens with a fake outage; `ln-events` never repeats a message back to back.

## Fixed in the TypeScript conversion (2026-10-02)

Interaction and Pixel UI are native React components now, so every issue that came from custom-element
mechanics in those collections is gone: attributes read once on connect, native `input` events leaking
out of shadow roots (`px-tags`), form reset and disabled handling.

React components
- `ui-send-button`: `stop()` right after `complete()` no longer fires both; a controlled `running={false}`
  cancels the completion.
- `ui-dial` `label` and `px-date` `value` are live props.
- `px-select` and `px-choice` support `disabled`; `px-otp`, `px-slider`, `px-date` gained it too.
- `px-date` grid has `role="row"` elements.
- `px-command` takes its items as a prop and `px-search` its label and placeholder (no fixed demo data).
- `px-search` and `px-command` keep the spaces around highlighted letters.
- `px-tabs` measures its underline against the tab list, not the nearest positioned ancestor.
- `effort-slider`: the help button is disabled with the slider; rapid key presses add up from the latest level.

Custom elements
- `px-fader` reports the target level on a quick track click and exactly 0 dB on the double-click snap.
- `px-dissolve` no longer overrides `Element.remove()`; `hf-rings`, `hf-donut`, `hf-funnel` no longer
  shadow `HTMLElement.focus()`.
- `px-agents` shows the "Verifying" step before "Done".
- `hf-approve` disables Always allow from the start of the scan for risk 4–5. `hf-dialog` panel transition
  respects reduced motion. `hf-wheel` fires `change` once. `hf-reveal` `copy` carries `{ ok }`. `hf-run`
  elapsed time comes from the clock.
- `hf-status`: an empty `incidents` list no longer marks today degraded; the right edge no longer indexes
  past the last day.
- Native `input` events no longer leave `hf-range`, `hf-number`, `hf-mention`, `sv-port-picker`,
  `px-keys`, `px-tokenize`. `px-metronome` no longer replaces `HTMLElement.click()`.
- `ln-firmware` second rollout, `ln-ip-pool` no-match announcement, `ln-floorplan` Radio switch focus,
  `ln-port-panel` focus and selection after a power cycle, `sv-map` inspector focus.
- `sv-service-form` rejects ports such as `80abc` and clears the Name field's `aria-invalid`; `sv-blast`
  sorts hop tiers numerically.
- `hf-kbd` no longer reads `navigator.platform` on the server.

## Fixed in the hardening pass (2026-10-02)

- Form association detection, nested element imports (`hf-pricing`, `hf-hero` → `hf-button`), duplicate
  theme listeners in the pixel engine, multi-line text in React snippets.
- Attributes read in the constructor are read on connect; `ui-send-button` external `state`; `ui-dial`
  observed attributes; `ui-segmented` `label`; `px-button` initial `disabled` and `loading`; `hf-wheel`
  reports a new `value` immediately; `px-tags` `remove()`; `hf-pin` `error` does not bubble.
- `disabled` blocks keyboard changes; collapsed content leaves the tab order (`px-accordion`, `hf-banner`);
  `hf-switch` and `hf-reveal` labels; focus restored after re-renders in several Network elements.
- Reduced motion in `ui-toast-stack`, `px-sketch`, `px-tokenize`, `px-tags`, `hf-run`, `hf-stream`,
  `ln-ping`; the network engine disables CSS animations; `hf-dialog` backdrop; data keeps updating in
  `hf-candles` and `hf-leaderboard`.
- Network and Service Map engines restart their timers when an element is re-inserted; a long list of
  `change`, form-reset and default-value fixes across the collections.

## Open

Data
- Most components classified `demo` have no data input yet (see /docs/data for the list). Candidates in order:
  `hf-status`, `ln-ping`, `px-signal`, `sv-health`, `hf-matrix`, `ln-device-list`, `ln-client-list`, `ln-events`,
  `sv-overview`, `px-gauge`. The Network and Service Map elements share one demo inventory each (`NET`, `INFRA`);
  an inventory input on the engine would serve most of them at once.


Custom elements, API
- Most `ln-*`, `sv-*` and Pixel Lab attributes are read once on connect; changing the prop later has no
  effect (the docs say "read once" where this applies).
- Native `input` events still cross the shadow boundary in `sv-host-list`, `sv-port-map`, `sv-host-form`
  and the `sv-map` inspector form.
- A disabled `<fieldset>` (`formDisabledCallback`) is not handled by the form-associated elements.
- `ln-vlans` `change` detail differs between create/update and delete; `ln-events` detail includes the
  internal `ic` and `fresh` keys.

Accessibility
- `role="grid"` without row elements: `ln-segments`.
- `ln-top-apps` rows replace the button role with `listitem`.
- `ui-toast-stack` and `px-toaster` put each toast's `role="status"` inside an `aria-live` region (may be
  announced twice); dismissing a toast or `px-alert` with the keyboard drops focus to the page.
- `px-textarea`'s counter is a live region that announces every keystroke. `px-tooltip` does not flip at the
  screen edge on phones. `px-button`'s success state is white on green (below 4.5:1).
- `px-fader` and `px-jog` focus on pointer down, so a focus ring can show after mouse use.
- Live regions refresh every 1–1.4 s: topology inspector, `ln-segments`, `ln-top-apps`, `ln-threats`,
  `ln-sites`, `ln-rack`.

Behaviour
- `hf-countdown` `done` depends on the render loop, which pauses off screen. `px-toaster` timers live in its
  canvas loop, so toasts do not expire off screen.
- Most Pixel HD elements outside the gallery set still assume no CSS zoom when mapping positions.
- Spark layers in `sparks.tsx`, `effort-slider` and `px-tags` draw past the component; apps without
  `overflow-x: clip` on the page can scroll sideways on phones while sparks fly.
- `hf-terminal`: after a typed command, focus does not return to the prompt in current Chrome.
- `sv-changes` `apply()` has no busy guard when called from code; `sv-trace` leaves the replay cursor
  visible when the trace changes mid-replay; `sv-routes` has no `pointercancel` handler.
- With reduced motion, `hf-swipe` `confirm()` can leave the handle at the start when the first frame's
  delta is 0.
- Copy that disagrees with the code: `hf-scatter` (300 vs 270 runs), `ln-device-card` (60 s vs 48
  samples), `hf-knob` (drag up/down vs pointer angle).

Theme
- React components map the old dark `--ui-track` (`#09090b`) to `bg-muted`, so tracks are lighter than
  the old dark wells on shadcn themes; custom elements keep the `--ui-track` override.
