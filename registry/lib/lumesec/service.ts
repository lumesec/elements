/**
 * LumeSec Elements · Service Map engine
 * https://elements.lumesec.ai
 *
 * Shared runtime for the Service Map components (`sv-*`): theme tokens, the custom-element base class,
 * the animation loop, drawing helpers and the shared demo infrastructure.
 * Importing this module has no side effects on the server.
 */

/** An RGB colour with 0–255 channels, as resolved from the theme. */
export type RGB = readonly [r: number, g: number, b: number];

/**
 * `HTMLElement` in the browser. On the server an empty class stands in, so element classes can still be
 * declared when a module is imported there; they are never constructed without a DOM.
 */
export const HTMLElementBase: typeof HTMLElement =
  typeof HTMLElement === "undefined" ? (class {} as unknown as typeof HTMLElement) : HTMLElement;

/* helpers */

/** The part of `MediaQueryList` the engine reads; a static stand-in is used on the server. */
export interface ReducedMotionQuery {
  readonly matches: boolean;
  addEventListener(type: "change", listener: () => void): void;
}

/** The `prefers-reduced-motion: reduce` media query (never matches on the server). */
export const RM: ReducedMotionQuery =
  typeof matchMedia === "undefined"
    ? { matches: false, addEventListener() {} }
    : matchMedia("(prefers-reduced-motion: reduce)");

/** True while the user prefers reduced motion. */
export const reduced = (): boolean => RM.matches;

/** A full turn in radians. */
export const TAU = Math.PI * 2;

/** Limits `v` to the range `a`..`b`. */
export const clamp = (v: number, a: number, b: number): number => Math.min(b, Math.max(a, v));

/** Linear interpolation from `a` to `b`. */
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;

/** A random number in `a`..`b`. */
export const rand = (a: number, b: number): number => a + Math.random() * (b - a);

/** Smoothstep of `x` between the edges `a` and `b`. */
export const smooth = (a: number, b: number, x: number): number => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

/** Cubic ease-out for a progress value; input is clamped to 0..1. */
export const ease3 = (u: number): number => 1 - Math.pow(1 - clamp(u, 0, 1), 3);

/** Deterministic pseudo-random 0..1 for an integer seed. */
export const hash = (n: number): number => {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
};

/** Interpolates two RGB colours. */
export const mix = (a: RGB, b: RGB, t: number): RGB => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
  a[2] + (b[2] - a[2]) * t,
];

/** CSS `rgba()` for an RGB colour (RGB arrays only). */
export const rgba = (c: RGB, a = 1): string => `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a})`;

const HTML_ESCAPES: Readonly<Record<string, string>> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
};

/** Escapes a value for use in HTML text and attribute values. */
export const esc = (value: unknown): string => String(value).replace(/[&<>"']/g, (c) => HTML_ESCAPES[c] ?? c);

/** Integer with thousands separators (`1,820`). */
export const fmtInt = (n: number): string => Math.round(n).toLocaleString("en-US");

/** A rate in Mb/s as `kb/s`, `Mb/s` or `Gb/s`. */
export const fmtRate = (m: number): string => {
  if (m >= 1000) return `${(m / 1000).toFixed(2)} Gb/s`;
  if (m >= 1) return `${m >= 100 ? Math.round(m) : m.toFixed(m >= 10 ? 0 : 1)} Mb/s`;
  return `${Math.round(m * 1000)} kb/s`;
};

/** Local time as `HH:MM:SS`. */
export const isoTime = (d: Date = new Date()): string => d.toTimeString().slice(0, 8);

/* tokens */

/**
 * Shadow-root base styles. Every private `--_x` variable reads the public `--ui-*` override first, then the
 * shadcn theme or LumeSec accent token, then a hard fallback, so the components follow the page theme.
 */
export const TOKENS = `
  :host {
    --_bg: var(--ui-surface, var(--card, #ffffff));
    --_raised: var(--ui-raised, var(--muted, #f4f4f5));
    --_fg: var(--ui-fg, var(--foreground, #09090b));
    --_fg2: var(--ui-fg2, color-mix(in oklab, var(--foreground, #09090b) 30%, var(--muted-foreground, #71717b)));
    --_muted: var(--ui-muted, var(--muted-foreground, #71717b));
    --_faint: var(--ui-faint, color-mix(in oklab, var(--muted-foreground, #71717b) 68%, var(--background, #fafafa)));
    --_bd: var(--ui-border, var(--border, #e4e4e7));
    --_bd2: var(--ui-border-strong, var(--input, #d4d4d8));
    --_track: var(--ui-track, var(--muted, #f4f4f5));
    --_accent: var(--ui-accent, var(--lumesec, #6219f3));
    --_accent2: var(--ui-accent-soft, var(--lumesec-soft, #a685ff));
    --_shine: var(--ui-shine, var(--lumesec-shine, #3f12b0));
    --_ok: var(--ui-ok, var(--lumesec-success, #00a14b));
    --_bad: var(--ui-danger, var(--destructive, #e5484d));
    --_warn: var(--ui-warn, var(--lumesec-warning, #d97706));
    --_info: var(--ui-info, var(--lumesec-info, #1e40af));
    --_sans: var(--ui-font, var(--font-sans, 'Geist', system-ui, sans-serif));
    --_mono: var(--ui-mono, var(--font-mono, 'Geist Mono', ui-monospace, monospace));
    --_page: var(--ui-page, var(--background, #fafafa));
    --_fgb: var(--ui-brand, var(--lumesec, #6219f3));
    --_sh: var(--shadow-sm, 0 1px 2px 0 rgba(23,23,23,.05), 0 0 0 1px rgba(23,23,23,.04)); --_shm: var(--shadow-md, 0 4px 12px -2px rgba(23,23,23,.08), 0 0 0 1px rgba(23,23,23,.04));
    --_ease: var(--ease-out, cubic-bezier(.2,.6,.2,1));
    display: block; font-family: var(--_sans); color: var(--_fg); font-size: 13px; line-height: 1.4; -webkit-tap-highlight-color: transparent;
  }
  @media (prefers-color-scheme: dark) { :host {
    --_bg: var(--ui-surface, var(--card, #18181b));
    --_raised: var(--ui-raised, var(--muted, #27272a));
    --_fg: var(--ui-fg, var(--foreground, #fafafa));
    --_fg2: var(--ui-fg2, color-mix(in oklab, var(--foreground, #fafafa) 58%, var(--muted-foreground, #9f9fa9)));
    --_muted: var(--ui-muted, var(--muted-foreground, #9f9fa9));
    --_faint: var(--ui-faint, color-mix(in oklab, var(--muted-foreground, #9f9fa9) 68%, var(--background, #09090b)));
    --_bd: var(--ui-border, var(--border, #27272a));
    --_bd2: var(--ui-border-strong, var(--input, #3f3f46));
    --_track: var(--ui-track, var(--muted, #09090b));
    --_accent: var(--ui-accent, var(--lumesec, #8654fb));
    --_shine: var(--ui-shine, var(--lumesec-shine, #ffffff));
    --_ok: var(--ui-ok, var(--lumesec-success, #00c758));
    --_warn: var(--ui-warn, var(--lumesec-warning, #eeb154));
    --_info: var(--ui-info, var(--lumesec-info, #4ab8e8));
    --_page: var(--ui-page, var(--background, #09090b));
    --_fgb: var(--ui-brand, var(--lumesec, #8654fb));
  } }
  * { box-sizing: border-box; }
  [hidden] { display: none !important; }
  button, input, select { font: inherit; color: inherit; }
  button { cursor: pointer; }
  :focus { outline: none; }
  :focus-visible { outline: none; box-shadow: 0 0 0 3px color-mix(in srgb, var(--_accent) 28%, transparent); }
  .mono { font-family: var(--_mono); } .tn, .mono { font-variant-numeric: tabular-nums; }
  .eb { font-family: var(--_mono); font-size: 10.5px; letter-spacing: .14em; text-transform: uppercase; color: var(--_muted); }
  .card { background: var(--_bg); border: 1px solid var(--_bd); border-radius: 12px; }
  .btn { display: inline-flex; align-items: center; gap: 6px; height: 30px; padding: 0 11px; border-radius: 8px; border: 1px solid var(--_bd); background: var(--_bg); font-size: 12.5px; font-weight: 500; white-space: nowrap; transition: transform .12s, background-color .15s; }
  .btn:hover { background: var(--_raised); } .btn:active { transform: scale(.97); } .btn:disabled { opacity: .5; }
  .btn.pri { background: var(--_fg); color: var(--_bg); border-color: var(--_fg); }
  canvas.fx { display: block; pointer-events: none; }
  .fxl { position: absolute; inset: -40px; pointer-events: none; z-index: 5; }
  .sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }
  .rollslot { display: inline-grid; perspective: 180px; padding-block: 5px; margin-block: -5px;
    -webkit-mask-image: linear-gradient(transparent, #000 5px, #000 calc(100% - 5px), transparent); mask-image: linear-gradient(transparent, #000 5px, #000 calc(100% - 5px), transparent); }
  .roll { grid-area: 1 / 1; white-space: nowrap; transform-origin: 50% 50% -10px; backface-visibility: hidden; }
  .hd { display: flex; align-items: center; gap: 10px; } .ti { font-size: 14px; font-weight: 600; letter-spacing: -.01em; } .sub { font-size: 12px; color: var(--_muted); }
  .btn svg { width: 14px; height: 14px; flex: none; }
  .btn[aria-pressed="true"] { background: var(--_fg); color: var(--_bg); border-color: var(--_fg); }
  .btn.dng { color: var(--_bad); }
  .dot { display: inline-block; width: 8px; height: 8px; border-radius: 50%; background: var(--c, var(--_ok)); flex: none; }
  .pill { display: inline-flex; align-items: center; gap: 5px; height: 20px; padding: 0 7px; border-radius: 99px; font-size: 11px; font-weight: 500; background: color-mix(in srgb, var(--c, var(--_muted)) 12%, transparent); color: var(--c, var(--_fg2)); white-space: nowrap; }
  .port { display: inline-flex; align-items: center; height: 20px; padding: 0 6px; border-radius: 6px; border: 1px solid var(--_bd); background: var(--_raised); font-family: var(--_mono); font-size: 11px; color: var(--_fg2); white-space: nowrap; font-variant-numeric: tabular-nums; }
  .ic { width: 16px; height: 16px; flex: none; color: var(--_fg2); display: inline-grid; } .ic svg { width: 100%; height: 100%; display: block; }
  .ibx { width: 30px; height: 30px; border-radius: 8px; background: var(--_raised); display: grid; place-items: center; color: var(--_fg2); flex: none; } .ibx svg { width: 16px; height: 16px; }
  .seg { display: inline-flex; gap: 2px; padding: 2px; border-radius: 8px; background: var(--_raised); border: 1px solid var(--_bd); }
  .seg button { border: 0; background: none; height: 24px; padding: 0 9px; border-radius: 6px; font-size: 11.5px; font-weight: 500; color: var(--_muted); white-space: nowrap; }
  .seg button[aria-pressed="true"] { background: var(--_bg); color: var(--_fg); box-shadow: 0 1px 2px rgba(0,0,0,.12); }
  .sw { position: relative; width: 30px; height: 18px; border-radius: 9px; border: 0; padding: 0; background: var(--_bd2); transition: background-color .2s; flex: none; }
  .sw::after { content: ''; position: absolute; top: 2px; left: 2px; width: 14px; height: 14px; border-radius: 50%; background: var(--_bg); box-shadow: 0 1px 2px rgba(0,0,0,.3); transition: transform .2s var(--_ease); }
  .sw[aria-checked="true"] { background: var(--_fg); } .sw[aria-checked="true"]::after { transform: translateX(12px); }
  .bar { position: relative; height: 6px; border-radius: 3px; background: var(--_raised); overflow: hidden; }
  .bar i { position: absolute; inset: 0 auto 0 0; border-radius: 3px; background: var(--c, var(--_fg2)); transition: width .5s var(--_ease); }
  .fld { display: grid; gap: 4px; font-size: 11.5px; color: var(--_muted); min-width: 0; }
  .fld input, .fld select { height: 30px; border-radius: 7px; border: 1px solid var(--_bd); background: var(--_bg); color: var(--_fg); padding: 0 8px; font-size: 12.5px; min-width: 0; width: 100%; }
  .fld input.mono { font-family: var(--_mono); font-size: 12px; }
  .fld input:focus-visible, .fld select:focus-visible { border-color: var(--_bd2); }
  .fld input[aria-invalid="true"] { border-color: var(--_bad); box-shadow: 0 0 0 3px color-mix(in srgb, var(--_bad) 14%, transparent); }
  .err { font-size: 12px; color: var(--_bad); min-height: 1.4em; } .err button { font: inherit; color: var(--_fg); background: none; border: 0; text-decoration: underline; padding: 0; margin-left: 4px; }
  @media (prefers-reduced-motion: reduce) { * { transition-duration: 0s !important; animation: none !important; } }
  `;

/* palette + theme watcher */

/** The 2D context of a canvas the engine created or sized; fails loudly if the browser cannot provide one. */
function context2d(canvas: HTMLCanvasElement, settings?: CanvasRenderingContext2DSettings): CanvasRenderingContext2D {
  const g = canvas.getContext("2d", settings);
  if (!g) throw new Error("LumeSec: a 2D canvas context is not available");
  return g;
}

function createProbe(): CanvasRenderingContext2D | null {
  const canvas = document.createElement("canvas");
  canvas.width = 1;
  canvas.height = 1;
  return canvas.getContext("2d", { willReadFrequently: true });
}

/** 1×1 canvas that turns any CSS colour into RGB (null on the server). */
export const _probe: CanvasRenderingContext2D | null = typeof document === "undefined" ? null : createProbe();

type RGBA = readonly [r: number, g: number, b: number, a: number];

const colorCache = new Map<string, RGBA>();

/**
 * Paints a CSS colour into the probe and reads the pixel back, so every syntax the browser understands works:
 * hex, `rgb()`, `oklch()`, `color-mix()`. An invalid colour reads as black, as the probe is filled black first.
 */
function probeColor(css: string): RGBA {
  const cached = colorCache.get(css);
  if (cached) return cached;
  if (!_probe) return [128, 128, 128, 255];
  _probe.clearRect(0, 0, 1, 1);
  _probe.fillStyle = "#000";
  _probe.fillStyle = css;
  _probe.fillRect(0, 0, 1, 1);
  const [r, g, b, a] = _probe.getImageData(0, 0, 1, 1).data;
  const color: RGBA = [r, g, b, a];
  if (colorCache.size > 256) colorCache.clear();
  colorCache.set(css, color);
  return color;
}

/** Reads a colour custom property from computed style; `var()` chains are already resolved there. */
function readVar(style: CSSStyleDeclaration, name: string): RGB {
  const [r, g, b, a] = probeColor(style.getPropertyValue(name).trim() || "#888");
  if (a === 255) return [r, g, b];
  // Translucent theme colours (shadcn's dark `--border` and `--input`) are drawn as opaque canvas strokes,
  // so they are composited over the card surface they sit on.
  const [sr, sg, sb] = probeColor(style.getPropertyValue("--_bg").trim() || "#888");
  const k = a / 255;
  return [Math.round(r * k + sr * (1 - k)), Math.round(g * k + sg * (1 - k)), Math.round(b * k + sb * (1 - k))];
}

/** Resolves a colour custom property (for example `--_accent`) on an element to RGB. */
export function rgbOf(el: Element, name: string): RGB {
  return readVar(getComputedStyle(el), name);
}

/** Palette keys; each reads the `--_<key>` token. */
export const PAL = [
  "bg",
  "raised",
  "fg",
  "fg2",
  "muted",
  "faint",
  "bd",
  "bd2",
  "track",
  "accent",
  "accent2",
  "shine",
  "ok",
  "bad",
  "warn",
  "info",
] as const;

/** A colour token the palette resolves. */
export type PaletteKey = (typeof PAL)[number];

/** Theme colours resolved for canvas drawing, plus the traffic colours derived from them. */
export interface Palette extends Record<PaletteKey, RGB> {
  /** True when the foreground is light, i.e. a dark theme. */
  dark: boolean;
  /** Traffic toward the target. */
  down: RGB;
  /** Traffic back to the source. */
  up: RGB;
  /** Glow around traffic pixels. */
  halo: RGB;
}

const WHITE: RGB = [255, 255, 255];

function readPalette(el: Element): Palette {
  const style = getComputedStyle(el);
  const read = (key: PaletteKey): RGB => readVar(style, `--_${key}`);
  const colors: Record<PaletteKey, RGB> = {
    bg: read("bg"),
    raised: read("raised"),
    fg: read("fg"),
    fg2: read("fg2"),
    muted: read("muted"),
    faint: read("faint"),
    bd: read("bd"),
    bd2: read("bd2"),
    track: read("track"),
    accent: read("accent"),
    accent2: read("accent2"),
    shine: read("shine"),
    ok: read("ok"),
    bad: read("bad"),
    warn: read("warn"),
    info: read("info"),
  };
  const dark = colors.fg[0] + colors.fg[1] + colors.fg[2] > 384;
  return {
    ...colors,
    dark,
    down: dark ? mix(colors.accent2, WHITE, 0.08) : colors.accent,
    up: dark ? mix(mix(colors.accent2, colors.info, 0.35), WHITE, 0.22) : mix(colors.accent, colors.info, 0.45),
    halo: dark ? colors.accent : colors.accent2,
  };
}

/** Connected elements; their palettes are dropped and redrawn when the theme changes. */
export const LIVE = new Set<Base>();

/** Drops every cached palette and redraws all connected elements. */
export const repaint = (): void => {
  LIVE.forEach((el) => {
    el.pal = null;
    el.kick();
  });
};

if (typeof window !== "undefined") {
  matchMedia("(prefers-color-scheme: dark)").addEventListener?.("change", repaint);
  // shadcn toggles `.dark` on <html>; other setups use data-theme or inline style variables
  new MutationObserver(repaint).observe(document.documentElement, {
    attributes: true,
    attributeFilter: ["data-theme", "class", "style"],
  });
}

/* base class */

/** A `canvas.fx` after `sizeCanvases()`: DPR-sized backing store, a context pre-scaled to CSS px, CSS sizes. */
export interface FxCanvas extends HTMLCanvasElement {
  /** 2D context scaled to CSS pixels; unset until the canvas has a size. */
  _g?: CanvasRenderingContext2D;
  /** CSS width at the last resize. */
  _w?: number;
  /** CSS height at the last resize. */
  _h?: number;
}

interface Timer {
  ms: number;
  fn: () => void;
}

/** Selectors that find a focused control again after its list was re-rendered; see `Base.keepFocus`. */
function focusKey(el: HTMLElement): { exact: string; row: string | null } | null {
  const data = [...el.attributes].filter((a) => a.name.startsWith("data-"));
  if (!data.length) return null;
  const cls = el.classList[0] ? `.${CSS.escape(el.classList[0])}` : "";
  const exact = el.localName + cls + data.map((a) => `[${a.name}="${CSS.escape(a.value)}"]`).join("");
  const k = el.closest<HTMLElement>("[data-k]")?.dataset.k;
  return { exact, row: k === undefined ? null : `[data-k="${CSS.escape(k)}"]:not(button, input, select)` };
}

/**
 * Base class of every Service Map element: shadow root with the tokens, palette, canvas sizing, a render loop
 * that sleeps while nothing moves or the element is off screen, and live-data timers.
 *
 * Subclasses must not use instance names that shadow HTMLElement: id, dir, title, hidden, focus, root, role,
 * slot, part, lang, children, style, animate, remove, translate, draggable, scroll, normalize, prefix,
 * contains, click, blur. (`root` is the shadow root set here; do not reassign it.)
 */
export class Base extends HTMLElementBase {
  /** The open shadow root holding the tokens, the component style and its template. */
  readonly root: ShadowRoot;
  /** Cached palette; `null` until read and after a theme change. */
  pal: Palette | null = null;
  /** Device pixel ratio of the canvas backing stores, capped at 3. */
  dpr = 1;

  #raf = 0;
  #visible = true;
  #last = 0;
  #inited = false;
  #resizeObserver: ResizeObserver | null = null;
  #intersectionObserver: IntersectionObserver | null = null;
  /** Every timer registered with `every()`, kept to re-arm them on reconnect. */
  #timers: Timer[] = [];
  /** Interval ids currently running. */
  #intervals: number[] = [];

  /** Runs once, on the first connect, after the shadow DOM exists. */
  protected init?(): void;
  /** Runs when the element resizes, after the canvases are sized. */
  protected layout?(): void;
  /** Runs after `sizeCanvases()`. */
  protected resized?(): void;
  /** Draws one frame (`t` in seconds, `dt` capped at 50 ms). Return true to request another frame. */
  protected frame?(t: number, dt: number): boolean;

  /** @param style component CSS, appended after `TOKENS`. @param html the shadow template. */
  constructor(style: string, html: string) {
    super();
    this.root = this.attachShadow({ mode: "open" });
    this.root.innerHTML = `<style>${TOKENS}${style}</style>${html}`;
  }

  /** First match in the shadow root. Components only query their own template, so the node exists. */
  $<T extends Element = HTMLElement>(selector: string): T {
    return this.root.querySelector<T>(selector)!;
  }

  /** All matches in the shadow root. */
  $$<T extends Element = HTMLElement>(selector: string): T[] {
    return [...this.root.querySelectorAll<T>(selector)];
  }

  /** Dispatches a bubbling, composed `CustomEvent`; `detail` defaults to `{}`. */
  emit<D = Record<string, never>>(type: string, detail?: D, options?: EventInit): boolean {
    const event = new CustomEvent(type, {
      bubbles: true,
      composed: true,
      ...options,
      detail: detail === undefined ? {} : detail,
    });
    return this.dispatchEvent(event);
  }

  /** Numeric attribute, or `fallback` when it is missing or not a finite number. */
  num(name: string, fallback: number): number {
    const value = parseFloat(this.getAttribute(name) ?? "");
    return Number.isFinite(value) ? value : fallback;
  }

  /**
   * Runs `render`, which rebuilds part of the shadow DOM, and puts focus back on the control that had it: the
   * new element with the same tag, class and `data-*` attributes. When that control is gone (Renew after a
   * renewal), focus moves to the first control left in the same row (same `data-k`).
   */
  keepFocus(render: () => void): void {
    const active = this.root.activeElement;
    const key = active instanceof HTMLElement ? focusKey(active) : null;
    render();
    if (!key || this.root.activeElement === active) return;
    const next =
      this.root.querySelector<HTMLElement>(key.exact) ??
      (key.row ? this.root.querySelector<HTMLElement>(`${key.row} :is(button, input, select, [tabindex])`) : null);
    next?.focus();
  }

  /** The resolved theme palette, read on first use and again after a theme change. */
  get P(): Palette {
    this.pal ??= readPalette(this);
    return this.pal;
  }

  connectedCallback(): void {
    LIVE.add(this);
    this.#resizeObserver ??= new ResizeObserver(() => {
      this.sizeCanvases();
      this.layout?.();
      this.kick();
    });
    this.#intersectionObserver ??= new IntersectionObserver((entries) => {
      this.#visible = entries[entries.length - 1].isIntersecting;
      if (this.#visible) this.kick();
    });
    this.#resizeObserver.observe(this);
    this.#intersectionObserver.observe(this);
    if (!this.#inited) {
      this.#inited = true;
      this.init?.();
    } else if (!this.#intervals.length) {
      // re-inserted: restart the timers that disconnectedCallback stopped
      this.#timers.forEach(({ ms, fn }) => this.#arm(ms, fn));
    }
    this.sizeCanvases();
    this.kick();
  }

  disconnectedCallback(): void {
    LIVE.delete(this);
    this.#resizeObserver?.disconnect();
    this.#intersectionObserver?.disconnect();
    cancelAnimationFrame(this.#raf);
    this.#raf = 0;
    this.stopTimers();
  }

  /** Gives every `canvas.fx` a DPR-sized backing store; `_g` is pre-scaled to CSS px, `_w`/`_h` are CSS sizes. */
  sizeCanvases(): void {
    const dpr = Math.min(devicePixelRatio || 1, 3);
    this.dpr = dpr;
    for (const cv of this.$$<FxCanvas>("canvas.fx")) {
      const w = cv.clientWidth;
      const h = cv.clientHeight;
      if (!w || !h) continue;
      const width = Math.round(w * dpr);
      const height = Math.round(h * dpr);
      if (cv.width !== width || cv.height !== height) {
        cv.width = width;
        cv.height = height;
      }
      const g = context2d(cv);
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
      cv._w = w;
      cv._h = h;
      cv._g = g;
    }
    this.resized?.();
  }

  /** Schedules a frame unless one is pending or the element is disconnected or off screen. */
  kick(): void {
    if (!this.#raf && this.isConnected && this.#visible) {
      this.#last = performance.now();
      this.#raf = requestAnimationFrame(this.#tick);
    }
  }

  readonly #tick = (t: number): void => {
    this.#raf = 0;
    const dt = Math.min(0.05, Math.max(0, (t - this.#last) / 1000));
    this.#last = t;
    if (this.frame?.(t / 1000, dt)) this.kick();
  };

  /** Live-data timer that pauses while off screen; re-armed when the element is connected again. */
  every(ms: number, fn: () => void): number {
    this.#timers.push({ ms, fn });
    return this.#arm(ms, fn);
  }

  #arm(ms: number, fn: () => void): number {
    const id = window.setInterval(() => {
      if (this.#visible && this.isConnected) fn();
    }, ms);
    this.#intervals.push(id);
    return id;
  }

  /** Stops the running timers (they are re-armed on the next connect). */
  stopTimers(): void {
    this.#intervals.forEach((id) => window.clearInterval(id));
    this.#intervals = [];
  }
}

/** Registers a tag once, so several modules (or two copies of one) can share a page. Safe on the server. */
export const define = (name: string, ctor: CustomElementConstructor): void => {
  if (typeof customElements !== "undefined" && !customElements.get(name)) customElements.define(name, ctor);
};

/* picker-wheel text roll */

/** Timing of the text roll. */
export const ROLL = { duration: 380, easing: "cubic-bezier(.3,1.3,.5,1)" } satisfies KeyframeAnimationOptions;

/**
 * Rolls `text` into a `.rollslot` like a picker wheel: the old text turns away, the new one turns in.
 * `dir` < 0 rolls downward. Without animation (or under reduced motion) the text is swapped.
 */
export function rollText(slot: Element, text: string, dir = 1, animate = true): void {
  const current = slot.lastElementChild;
  if (current && current.textContent === text) return;
  const next = document.createElement("span");
  next.className = "roll";
  next.textContent = text;
  slot.appendChild(next);
  if (!current) return;
  if (!animate || reduced() || typeof next.animate !== "function") {
    for (const child of [...slot.children]) if (child !== next) child.remove();
    return;
  }
  while (slot.children.length > 3) slot.firstElementChild?.remove();
  const d = dir < 0 ? -1 : 1;
  const out = current.animate(
    [
      { opacity: 1, transform: "rotateX(0deg)" },
      { opacity: 0.35, offset: 0.45 },
      { opacity: 0, transform: `rotateX(${d * 88}deg)` },
    ],
    { ...ROLL, fill: "forwards" },
  );
  const removeCurrent = (): void => current.remove();
  out.onfinish = removeCurrent;
  out.oncancel = removeCurrent;
  next.animate(
    [
      { opacity: 0, transform: `rotateX(${-d * 88}deg)` },
      { opacity: 1, offset: 0.55 },
      { opacity: 1, transform: "rotateX(0deg)" },
    ],
    ROLL,
  );
}

/* sparks + burst that can fly past the component edge */

/** A `[min, max]` range. */
export type Range = readonly [min: number, max: number];

/** Options for `Sparks.add`. */
export interface SparkOptions {
  /** Speed range in px/s. */
  speed?: Range;
  /** Lifetime range in seconds. */
  life?: Range;
  /** Mean direction in radians. */
  angle?: number;
  /** Angular spread around `angle`. */
  spread?: number;
  /** `[small, large]` square sizes; about 30 % are large. */
  size?: Range;
  /** Downward acceleration in px/s². */
  gravity?: number;
  /** Exponential velocity damping per second. */
  drag?: number;
  /** Random offset of the start position in px. */
  jitter?: number;
}

/** One spark particle. */
export interface Spark {
  x: number;
  y: number;
  vx: number;
  vy: number;
  age: number;
  max: number;
  sz: number;
  c: RGB;
  g: number;
  d: number;
}

/** Pixel sparks drawn on a canvas the caller clears each frame. */
export class Sparks {
  /** Live sparks. */
  list: Spark[] = [];

  /** Emits `n` sparks at `(x, y)`, cycling through `cols`. Does nothing under reduced motion. */
  add(x: number, y: number, n: number, cols: readonly RGB[], o: SparkOptions = {}): void {
    if (reduced()) return;
    const {
      speed = [40, 170],
      life = [0.3, 0.75],
      angle = 0,
      spread = TAU,
      size = [1.5, 2.5],
      gravity = 0,
      drag = 4,
      jitter = 2,
    } = o;
    for (let i = 0; i < n; i++) {
      const a = angle + (Math.random() - 0.5) * spread;
      const s = rand(speed[0], speed[1]);
      this.list.push({
        x: x + rand(-jitter, jitter),
        y: y + rand(-jitter, jitter),
        vx: Math.cos(a) * s,
        vy: Math.sin(a) * s,
        age: 0,
        max: rand(life[0], life[1]),
        sz: Math.random() < 0.3 ? size[1] : size[0],
        c: cols[i % cols.length],
        g: gravity,
        d: drag,
      });
    }
  }

  /** Advances and draws the sparks. Returns true while any are alive. */
  step(g: CanvasRenderingContext2D, dt: number): boolean {
    for (const p of this.list) {
      p.age += dt;
      const k = Math.exp(-dt * p.d);
      p.vx *= k;
      p.vy = p.vy * k + p.g * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (p.age < p.max) {
        g.globalAlpha = Math.pow(1 - p.age / p.max, 1.3);
        g.fillStyle = rgba(p.c);
        g.fillRect(Math.round(p.x * 2) / 2, Math.round(p.y * 2) / 2, p.sz, p.sz);
      }
    }
    g.globalAlpha = 1;
    this.list = this.list.filter((p) => p.age < p.max);
    return this.list.length > 0;
  }
}

/** Options for `pixelBurst`: spark options plus how many and which colour tokens. */
export interface BurstOptions extends SparkOptions {
  /** Number of sparks (default 24). */
  count?: number;
  /** Colour custom properties (default `--_accent`, `--_shine`). */
  colors?: readonly string[];
}

/** Where a burst starts: the centre of an element, or a point in layer coordinates. */
export type BurstOrigin = Element | { x: number; y: number };

/** One-shot burst on a throwaway canvas inside an absolutely positioned `.fxl` layer (inset: -40px). */
export function pixelBurst(
  host: Element,
  layer: Element | null | undefined,
  origin: BurstOrigin,
  o: BurstOptions = {},
): void {
  if (reduced() || !layer?.isConnected) return;
  const lr = layer.getBoundingClientRect();
  if (!lr.width) return;
  let x: number;
  let y: number;
  if (origin instanceof Element) {
    const r = origin.getBoundingClientRect();
    x = r.left + r.width / 2 - lr.left;
    y = r.top + r.height / 2 - lr.top;
  } else {
    ({ x, y } = origin);
  }
  const dpr = Math.min(devicePixelRatio || 1, 3);
  const cv = document.createElement("canvas");
  cv.width = Math.round(lr.width * dpr);
  cv.height = Math.round(lr.height * dpr);
  cv.style.cssText = "position:absolute;inset:0;width:100%;height:100%;pointer-events:none";
  layer.appendChild(cv);
  const g = context2d(cv);
  g.scale(dpr, dpr);
  const sparks = new Sparks();
  const colors = (o.colors || ["--_accent", "--_shine"]).map((c) => rgbOf(host, c));
  sparks.add(x, y, o.count || 24, colors, { speed: [50, 210], life: [0.35, 0.85], jitter: 4, ...o });
  let last = performance.now();
  const step = (now: number): void => {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    g.clearRect(0, 0, lr.width, lr.height);
    if (sparks.step(g, dt)) requestAnimationFrame(step);
    else cv.remove();
  };
  requestAnimationFrame(step);
}

/* HD dot field (fine dot grid + bloom) */

/** 4×4 Bayer matrix as thresholds in 0..1. */
export const BAYER: readonly number[] = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map((v) => (v + 0.5) / 16);

/** Ordered-dither threshold 0..1 for cell `(i, j)`. */
export const bayer = (i: number, j: number): number => BAYER[(j & 3) * 4 + (i & 3)];

/** Deterministic pseudo-random 0..1 for a 2D lattice point. */
export const h2 = (a: number, b: number): number => {
  const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453;
  return s - Math.floor(s);
};

/** Smooth 2D value noise in 0..1. */
export function vnoise(x: number, y: number): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const xf = x - xi;
  const yf = y - yi;
  const u = xf * xf * (3 - 2 * xf);
  const v = yf * yf * (3 - 2 * yf);
  return lerp(lerp(h2(xi, yi), h2(xi + 1, yi), u), lerp(h2(xi, yi + 1), h2(xi + 1, yi + 1), u), v);
}

/** One cell per pixel; the whole layer is scaled up to the dot pitch when drawn. */
interface CellLayer {
  canvas: HTMLCanvasElement;
  g: CanvasRenderingContext2D;
  image: ImageData;
  data: Uint8ClampedArray;
}

function createCellLayer(cols: number, rows: number): CellLayer {
  const canvas = document.createElement("canvas");
  canvas.width = cols;
  canvas.height = rows;
  const g = context2d(canvas);
  const image = g.createImageData(cols, rows);
  return { canvas, g, image, data: image.data };
}

/** A fine dot grid: light cells with `put`, then `draw` masks them to dots and adds a bloom pass. */
export class Field {
  /** Columns of cells. */
  cols = 0;
  /** Rows of cells. */
  rows = 0;
  /** Cell pitch in CSS px, snapped to whole device pixels. */
  pitch = 0;
  /** Device pixel ratio at the last resize. */
  dpr = 1;

  readonly #wantedPitch: number;
  readonly #dotFraction: number;
  #dots: CellLayer | null = null;
  #glow: CellLayer | null = null;
  #mask: HTMLCanvasElement | null = null;
  #pattern: CanvasPattern | null = null;
  #patternFor: CanvasRenderingContext2D | null = null;

  /** @param pitch wanted dot pitch in CSS px. @param dot dot size as a fraction of the pitch. */
  constructor(pitch = 2.5, dot = 0.66) {
    this.#wantedPitch = pitch;
    this.#dotFraction = dot;
  }

  /** Rebuilds the cell buffers for a `w`×`h` CSS px area. */
  resize(w: number, h: number): void {
    const dpr = Math.min(devicePixelRatio || 1, 3);
    let mp = Math.max(2, Math.round(this.#wantedPitch * dpr));
    if (dpr < 1.5) mp = Math.max(3, mp); // 1px dots read grey on low-DPR screens: 2px dots on a 3px pitch
    this.dpr = dpr;
    this.pitch = mp / dpr;
    this.cols = Math.max(1, Math.ceil(w / this.pitch));
    this.rows = Math.max(1, Math.ceil(h / this.pitch));
    this.#dots = createCellLayer(this.cols, this.rows);
    this.#glow = createCellLayer(this.cols, this.rows);
    const mask = document.createElement("canvas");
    mask.width = mp;
    mask.height = mp;
    const mg = context2d(mask);
    const ds = dpr < 1.5 ? mp - 1 : Math.max(1, Math.round(mp * this.#dotFraction));
    const o = Math.floor((mp - ds) / 2);
    mg.fillStyle = "#000";
    mg.fillRect(o, o, ds, ds);
    this.#mask = mask;
    this.#pattern = null;
    this.#patternFor = null;
  }

  /** Turns every cell off. */
  clear(): void {
    this.#dots?.data.fill(0);
    this.#glow?.data.fill(0);
  }

  /** Light a cell (brighter write wins). glow 0..1 feeds the bloom pass. */
  put(i: number, j: number, c: RGB, a: number, glow = 0): void {
    if (i < 0 || j < 0 || i >= this.cols || j >= this.rows || a <= 0.004) return;
    if (!this.#dots || !this.#glow) return;
    const k = (j * this.cols + i) * 4;
    const d = this.#dots.data;
    const alpha = Math.min(255, a * 255);
    if (alpha >= d[k + 3]) {
      d[k] = c[0];
      d[k + 1] = c[1];
      d[k + 2] = c[2];
      d[k + 3] = alpha;
    }
    if (glow > 0) {
      const gd = this.#glow.data;
      const glowAlpha = Math.min(255, glow * 255);
      if (glowAlpha > gd[k + 3]) {
        gd[k] = c[0];
        gd[k + 1] = c[1];
        gd[k + 2] = c[2];
        gd[k + 3] = glowAlpha;
      }
    }
  }

  /** Lights the cell under CSS px `(x, y)`. */
  plot(x: number, y: number, c: RGB, a: number, glow = 0): void {
    this.put(Math.floor(x / this.pitch), Math.floor(y / this.pitch), c, a, glow);
  }

  /** Draws the dots, then the blurred glow (additive in dark themes). */
  draw(g: CanvasRenderingContext2D, dark: boolean, bloom = 0.9, blur = 6): void {
    const dots = this.#dots;
    const glow = this.#glow;
    const mask = this.#mask;
    if (!this.cols || !dots || !glow || !mask) return;
    dots.g.putImageData(dots.image, 0, 0);
    const W = this.cols * this.pitch;
    const H = this.rows * this.pitch;
    g.save();
    g.imageSmoothingEnabled = false;
    g.drawImage(dots.canvas, 0, 0, W, H);
    if (this.#patternFor !== g) {
      this.#pattern = g.createPattern(mask, "repeat");
      this.#patternFor = g;
      try {
        this.#pattern?.setTransform(new DOMMatrix([1 / this.dpr, 0, 0, 1 / this.dpr, 0, 0]));
      } catch {
        // older engines cannot transform patterns; the mask then draws at device scale
      }
    }
    g.globalCompositeOperation = "destination-in";
    if (this.#pattern) g.fillStyle = this.#pattern;
    g.fillRect(0, 0, W, H);
    g.restore();
    if (bloom > 0) {
      glow.g.putImageData(glow.image, 0, 0);
      g.save();
      g.imageSmoothingEnabled = true;
      g.globalCompositeOperation = dark ? "lighter" : "source-over";
      g.globalAlpha = dark ? bloom * 0.6 : bloom * 0.4;
      if ("filter" in g) g.filter = `blur(${blur}px)`;
      g.drawImage(glow.canvas, 0, 0, W, H);
      g.restore();
    }
  }
}

/** Text rasterised at one canvas px per cell. */
export interface RasterText {
  /** Alpha per cell, row-major. */
  a: Uint8Array;
  /** Width in cells. */
  w: number;
  /** Height in cells. */
  h: number;
  /** Measured text width in cells. */
  width: number;
}

/** Cache of `rasterText` results. */
export const _rt = new Map<string, RasterText>();

/** Rasterise text at one canvas px per cell → { a: alpha per cell, w, h, width }. Use for big display numbers only. */
export function rasterText(
  text: string,
  font: string,
  w: number,
  h: number,
  align: CanvasTextAlign = "left",
  x = 0,
  y = 0,
): RasterText {
  const key = `${text}|${font}|${w}|${h}|${align}|${x}|${y}`;
  const cached = _rt.get(key);
  if (cached) return cached;
  const c = document.createElement("canvas");
  c.width = Math.max(1, w);
  c.height = Math.max(1, h);
  const g = context2d(c, { willReadFrequently: true });
  g.font = font;
  g.textBaseline = "top";
  g.textAlign = align;
  g.fillStyle = "#fff";
  g.fillText(text, x, y);
  const d = g.getImageData(0, 0, c.width, c.height).data;
  const a = new Uint8Array(c.width * c.height);
  for (let k = 0; k < a.length; k++) a[k] = d[k * 4 + 3];
  const out: RasterText = { a, w: c.width, h: c.height, width: g.measureText(text).width };
  if (_rt.size > 400) _rt.clear();
  _rt.set(key, out);
  return out;
}

/* traffic pixels (crisp UI + particles on links) */

/** Cache of halo sprites per colour. */
export const _halo = new Map<string, HTMLCanvasElement>();

/** 32×32 radial glow sprite for a colour. */
export function haloSprite(c: RGB): HTMLCanvasElement {
  const key = c.join(",");
  const cached = _halo.get(key);
  if (cached) return cached;
  const cv = document.createElement("canvas");
  cv.width = 32;
  cv.height = 32;
  const g = context2d(cv);
  const gradient = g.createRadialGradient(16, 16, 0, 16, 16, 16);
  gradient.addColorStop(0, rgba(c, 0.9));
  gradient.addColorStop(0.35, rgba(c, 0.35));
  gradient.addColorStop(1, rgba(c, 0));
  g.fillStyle = gradient;
  g.fillRect(0, 0, 32, 32);
  _halo.set(key, cv);
  return cv;
}

/** One traffic pixel: device-pixel-snapped square, one-square tail along (tx,ty), faint halo (additive in dark). */
export function pixel(
  g: CanvasRenderingContext2D,
  P: Palette,
  x: number,
  y: number,
  c: RGB,
  a = 1,
  size = 2.5,
  tx = 0,
  ty = 0,
  dpr = 2,
): void {
  const snap = (v: number): number => Math.round(v * dpr) / dpr;
  g.save();
  g.globalCompositeOperation = P.dark ? "lighter" : "source-over";
  g.globalAlpha = a * (P.dark ? 0.32 : 0.16);
  const hs = size * 2.8;
  g.drawImage(haloSprite(P.halo), x - hs, y - hs, hs * 2, hs * 2);
  g.globalCompositeOperation = "source-over";
  g.globalAlpha = a * 0.35;
  g.fillStyle = rgba(c);
  const s2 = size * 0.8;
  g.fillRect(snap(x - tx * size * 1.4 - s2 / 2), snap(y - ty * size * 1.4 - s2 / 2), s2, s2);
  g.globalAlpha = a;
  g.fillStyle = rgba(P.dark ? mix(c, WHITE, 0.3) : c);
  g.fillRect(snap(x - size / 2), snap(y - size / 2), size, size);
  g.restore();
}

/** particles/s for a rate in Mb/s — logarithmic so 10 Mb/s and 1 Gb/s both read, capped so it never gets busy. */
export const spawnRate = (mbps: number): number => (mbps <= 0.05 ? 0 : clamp(0.6 + Math.log10(mbps + 1) * 2.3, 0, 10));

/** A 2D point in CSS px. */
export type Point = readonly [x: number, y: number];

/** A line (2 points) or a cubic Bézier (start, two controls, end). */
export type ControlPoints = readonly [Point, Point] | readonly [Point, Point, Point, Point];

/** A sampled path point with the cumulative length up to it. */
export type PathPoint = readonly [x: number, y: number, len: number];

/** A path sampled with cumulative length. */
export interface SampledPath {
  pts: readonly PathPoint[];
  len: number;
}

/** Point at `u` (0..1) on a line or cubic Bézier. */
export function bezier(p: ControlPoints, u: number): Point {
  if (p.length === 2) return [lerp(p[0][0], p[1][0], u), lerp(p[0][1], p[1][1], u)];
  const [a, b, c, d] = p;
  const v = 1 - u;
  return [
    v * v * v * a[0] + 3 * v * v * u * b[0] + 3 * v * u * u * c[0] + u * u * u * d[0],
    v * v * v * a[1] + 3 * v * v * u * b[1] + 3 * v * u * u * c[1] + u * u * u * d[1],
  ];
}

/** Line (2 pts) or cubic (4 pts) sampled with cumulative length: { pts: [[x,y,len]], len }. */
export function samplePath(pts: ControlPoints, n = 40): SampledPath {
  const out: PathPoint[] = [];
  let len = 0;
  for (let k = 0; k <= n; k++) {
    const p = bezier(pts, k / n);
    if (k) len += Math.hypot(p[0] - out[k - 1][0], p[1] - out[k - 1][1]);
    out.push([p[0], p[1], len]);
  }
  return { pts: out, len };
}

/** Position and unit tangent on a path. */
export type PathPosition = readonly [x: number, y: number, tx: number, ty: number];

/** Position + unit tangent at distance d along a sampled path. */
export function along(path: SampledPath, d: number): PathPosition {
  const pts = path.pts;
  if (d <= 0) return [pts[0][0], pts[0][1], 0, 1];
  if (d >= path.len) {
    const a = pts[pts.length - 2];
    const b = pts[pts.length - 1];
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    return [b[0], b[1], (b[0] - a[0]) / l, (b[1] - a[1]) / l];
  }
  let lo = 0;
  let hi = pts.length - 1;
  while (hi - lo > 1) {
    const m = (lo + hi) >> 1;
    if (pts[m][2] < d) lo = m;
    else hi = m;
  }
  const a = pts[lo];
  const b = pts[hi];
  const f = (d - a[2]) / (b[2] - a[2] || 1);
  const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
  return [lerp(a[0], b[0], f), lerp(a[1], b[1], f), (b[0] - a[0]) / l, (b[1] - a[1]) / l];
}

/** Path cut at distance `cut` — for blocked traffic that stops at a gate. */
export const cutPath = (path: SampledPath, cut: number): SampledPath => {
  const e = along(path, cut);
  return { len: cut, pts: [...path.pts.filter((q) => q[2] < cut), [e[0], e[1], cut]] };
};

/** Direction of a stream particle: 0 travels start → end (down), 1 end → start (up). */
export type StreamLane = 0 | 1;

/** One particle of a `Stream`. */
export interface StreamParticle {
  /** Distance along the path. */
  d: number;
  /** Direction. */
  k: StreamLane;
  /** Speed in px/s. */
  v: number;
  /** Square size in px. */
  s: number;
}

const LANES: readonly StreamLane[] = [0, 1];

/** Two-way particle stream on one path: `down` travels start→end, `up` end→start, in lanes either side of the line. */
export class Stream {
  /** Particles in flight. */
  ps: StreamParticle[] = [];
  /** Spawn accumulators for the down and up lanes. */
  acc: [down: number, up: number] = [Math.random(), Math.random()];

  /** Spawns particles for the `down`/`up` rates (Mb/s, see `spawnRate`) and moves them. Clears under reduced motion. */
  step(
    dt: number,
    path: SampledPath | null | undefined,
    down: number,
    up: number,
    speed = 70,
    mult = 1,
  ): void {
    if (!path || reduced()) {
      this.ps = [];
      return;
    }
    for (const k of LANES) {
      const rate = k ? up : down;
      this.acc[k] += spawnRate(rate) * mult * dt;
      while (this.acc[k] >= 1) {
        this.acc[k] -= 1;
        this.ps.push({ d: k ? path.len : 0, k, v: speed * rand(0.85, 1.15), s: rate > 400 ? 3 : rate > 40 ? 2.5 : 2 });
      }
    }
    for (const p of this.ps) p.d += (p.k ? -1 : 1) * p.v * dt;
    this.ps = this.ps.filter((p) => p.d >= -2 && p.d <= path.len + 2);
  }

  /** true when a particle is about to reach the end this frame (use for a "blocked" flash at a gate). */
  arriving(path: SampledPath, dt: number): boolean {
    return this.ps.some((p) => !p.k && p.d >= path.len - p.v * dt);
  }

  /** Draws the particles, offset `lane` px either side of the line and faded near the ends. */
  draw(
    g: CanvasRenderingContext2D,
    P: Palette,
    path: SampledPath | null | undefined,
    dpr: number,
    a = 1,
    lane = 2.2,
  ): void {
    if (!path) return;
    for (const p of this.ps) {
      const [x, y, tx, ty] = along(path, p.d);
      const side = p.k ? -lane : lane;
      const fade = clamp(Math.min(p.d, path.len - p.d) / 10, 0, 1);
      const color = p.k ? P.up : P.down;
      pixel(g, P, x - ty * side, y + tx * side, color, a * (0.35 + 0.65 * fade), p.s, p.k ? -tx : tx, p.k ? -ty : ty, dpr);
    }
  }
}

/** Strokes a sampled path with round caps; `dash` sets a line dash. */
export function strokePath(
  g: CanvasRenderingContext2D,
  path: SampledPath,
  c: RGB,
  w = 1.5,
  dash: readonly number[] = [],
): void {
  g.save();
  g.setLineDash(dash);
  g.strokeStyle = rgba(c);
  g.lineWidth = w;
  g.lineCap = "round";
  g.beginPath();
  path.pts.forEach((p, k) => (k ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])));
  g.stroke();
  g.restore();
}

/** An element box relative to a canvas: position, size, edges and centre. */
export interface RelativeBox {
  x: number;
  y: number;
  w: number;
  h: number;
  /** Left edge. */
  l: number;
  /** Right edge. */
  r: number;
  /** Top edge. */
  t: number;
  /** Bottom edge. */
  b: number;
  /** Horizontal centre. */
  cx: number;
  /** Vertical centre. */
  cy: number;
}

/** Box of an element relative to a canvas (both inside the same shadow root). */
export const rel = (el: Element, cv: Element): RelativeBox => {
  const a = el.getBoundingClientRect();
  const b = cv.getBoundingClientRect();
  const x = a.left - b.left;
  const y = a.top - b.top;
  return { x, y, w: a.width, h: a.height, l: x, r: a.right - b.left, t: y, b: a.bottom - b.top, cx: x + a.width / 2, cy: y + a.height / 2 };
};

/** Random walk toward a base value, for demo data. */
export const walk = (v: number, base: number, vol = 0.18): number =>
  Math.max(0, v * Math.exp(rand(-vol, vol)) * 0.7 + base * 0.3);

/* kit helpers */

/** A request rate as `req/s` or `k req/s`. */
export const fmtRps = (r: number): string => {
  if (r >= 1000) return `${(r / 1000).toFixed(r >= 10000 ? 0 : 1)}k req/s`;
  if (r >= 10) return `${Math.round(r)} req/s`;
  return `${r.toFixed(1)} req/s`;
};

/** A duration in seconds as `3d 4h`, `4h 12m` or `12m`. */
export const fmtDur = (s: number): string => {
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  if (d) return `${d}d ${h}h`;
  if (h) return `${h}h ${m}m`;
  return `${m}m`;
};

/** request rate → particle rate for Stream (logarithmic inside spawnRate) */
export const flowOf = (rps: number): number => rps / 18;

/** Run state of a service or host. */
export type ServiceStatus = "ok" | "warn" | "down" | "off" | "planned" | "deploying";

const STATUS_COLORS: Readonly<Record<ServiceStatus, string>> = {
  ok: "var(--_ok)",
  warn: "var(--_warn)",
  down: "var(--_bad)",
  off: "var(--_faint)",
  planned: "var(--_accent)",
  deploying: "var(--_accent)",
};

const STATUS_LABELS: Readonly<Record<ServiceStatus, string>> = {
  ok: "Running",
  warn: "Degraded",
  down: "Down",
  off: "Stopped",
  planned: "Planned",
  deploying: "Deploying",
};

const isServiceStatus = (s: string): s is ServiceStatus => Object.hasOwn(STATUS_COLORS, s);

/** CSS colour for a status; unknown values are faint. */
export const statusColor = (s: string): string => (isServiceStatus(s) ? STATUS_COLORS[s] : "var(--_faint)");

/** Label for a status; unknown values are returned as they are. */
export const statusLabel = (s: string): string => (isServiceStatus(s) ? STATUS_LABELS[s] : s);

/** SVG path data for a sparkline of `vals` in a `w`×`h` box; `max` defaults to the largest value (at least 1). */
export function sparkPath(vals: readonly number[], w: number, h: number, max?: number, pad = 1): string {
  const m = max || Math.max(...vals, 1);
  const n = vals.length;
  return vals
    .map((v, k) => `${k ? "L" : "M"}${((k / (n - 1)) * w).toFixed(1)},${(h - pad - (v / m) * (h - pad * 2)).toFixed(1)}`)
    .join(" ");
}

/* icons (24px grid, 1.6 stroke) */

/** Wraps path data in the icon SVG (24px grid, 1.6 stroke, `currentColor`). */
export const SVG = (d: string): string =>
  `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>`;

/** Icon SVG markup by name. */
export const ICON = {
  internet: SVG("M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z M3.6 9h16.8 M3.6 15h16.8 M12 3c2.5 2.5 3.6 5.5 3.6 9s-1.1 6.5-3.6 9c-2.5-2.5-3.6-5.5-3.6-9S9.5 5.5 12 3z"),
  physical: SVG("M4 4h16v7H4z M4 13h16v7H4z M8 7.5h.01 M8 16.5h.01 M12 7.5h5 M12 16.5h5"),
  vm: SVG("M12 3l8 4.5v9L12 21l-8-4.5v-9z M12 12l8-4.5 M12 12v9 M12 12L4 7.5"),
  container: SVG("M3 8l9-4 9 4v8l-9 4-9-4z M3 8l9 4 9-4 M12 12v8 M7.5 6l9 4"),
  proxy: SVG("M3 12h6 M9 12l4-6h8 M9 12l4 6h8 M17 3l4 3-4 3 M17 15l4 3-4 3"),
  api: SVG("M8 7l-5 5 5 5 M16 7l5 5-5 5 M14 4l-4 16"),
  web: SVG("M3 5h18v14H3z M3 9h18 M6 7h.01 M8.5 7h.01"),
  db: SVG("M12 4c4.4 0 8 1.3 8 3s-3.6 3-8 3-8-1.3-8-3 3.6-3 8-3z M4 7v10c0 1.7 3.6 3 8 3s8-1.3 8-3V7 M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3"),
  pool: SVG("M4 6h16 M4 12h16 M4 18h16 M8 4v4 M16 10v4 M10 16v4"),
  cache: SVG("M13 3L5 13.5h6L10 21l8-10.5h-6z"),
  store: SVG("M4 7l8-4 8 4-8 4z M4 12l8 4 8-4 M4 17l8 4 8-4"),
  auth: SVG("M15 7a4 4 0 1 1-3.6 5.8L4 20v-3h3v-3h3l1.2-1.2 M16 7h.01"),
  infer: SVG("M12 3l2.2 5.2L20 9l-4.3 3.8L17 18.5 12 15.6 7 18.5l1.3-5.7L4 9l5.8-.8z"),
  worker: SVG("M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8z M12 2v3 M12 19v3 M4.2 4.2l2.1 2.1 M17.7 17.7l2.1 2.1 M2 12h3 M19 12h3 M4.2 19.8l2.1-2.1 M17.7 6.3l2.1-2.1"),
  metrics: SVG("M3 20h18 M6 16v-4 M10 16V8 M14 16v-6 M18 16V5"),
  logs: SVG("M5 4h14v16H5z M8 8h8 M8 12h8 M8 16h5"),
  exporter: SVG("M12 3v12 M7 10l5 5 5-5 M5 20h14"),
  clients: SVG("M8 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6z M2.5 19a5.5 5.5 0 0 1 11 0 M16 11a3 3 0 1 0 0-6 M21.5 19a5.5 5.5 0 0 0-5-5.5"),
  route: SVG("M5 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4z M19 9a2 2 0 1 0 0-4 2 2 0 0 0 0 4z M5 15V9a4 4 0 0 1 4-4h8 M19 9v6a4 4 0 0 1-4 4H7"),
  cert: SVG("M7 11V8a5 5 0 0 1 10 0v3 M5 11h14v9.5H5z M12 15v2"),
  shield: SVG("M12 3l7 3v6c0 4.5-3 7.5-7 9-4-1.5-7-4.5-7-9V6z M9 12l2 2 4-4"),
  port: SVG("M5 6h14v12H5z M8 14v-4h8v4 M10 10V8h4v2"),
  plus: SVG("M12 5v14 M5 12h14"),
  minus: SVG("M5 12h14"),
  fit: SVG("M4 9V4h5 M20 9V4h-5 M4 15v5h5 M20 15v5h-5"),
  close: SVG("M6 6l12 12 M18 6L6 18"),
  check: SVG("M5 12.5l4.5 4.5L19 7.5"),
  search: SVG("M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14z M20 20l-4-4"),
  trash: SVG("M4 7h16 M10 11v6 M14 11v6 M6 7l1 13h10l1-13 M9 7V4h6v3"),
  play: SVG("M7 5l12 7-12 7z"),
  refresh: SVG("M20 12a8 8 0 1 1-2.4-5.7 M20 4v5h-5"),
  copy: SVG("M9 9h11v11H9z M5 15H4V4h11v1"),
  map: SVG("M9 4L3 6v14l6-2 6 2 6-2V4l-6 2z M9 4v14 M15 6v14"),
  home: SVG("M4 11l8-7 8 7 M6 9.5V20h12V9.5"),
  layers: SVG("M12 3l9 5-9 5-9-5z M3 13l9 5 9-5"),
  gear: SVG("M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"),
  menu: SVG("M4 7h16 M4 12h16 M4 17h16"),
  arrow: SVG("M5 12h14 M13 6l6 6-6 6"),
  chev: SVG("M6 9l6 6 6-6"),
  grip: SVG("M9 6h.01 M15 6h.01 M9 12h.01 M15 12h.01 M9 18h.01 M15 18h.01"),
  bolt: SVG("M13 3L5 13.5h6L10 21l8-10.5h-6z"),
  warn: SVG("M12 4l9 16H3z M12 10v4 M12 17h.01"),
  lock: SVG("M7 11V8a5 5 0 0 1 10 0v3 M5 11h14v9.5H5z"),
} as const satisfies Record<string, string>;

/** A name in `ICON`. */
export type IconName = keyof typeof ICON;

const isIconName = (k: string): k is IconName => Object.hasOwn(ICON, k);

/** Icon SVG markup for a name; unknown names get the `api` icon. */
export const icon = (k: string): string => (isIconName(k) ? ICON[k] : ICON.api);

/* shared demo infrastructure: Main site · Production
   hosts carry services; services listen on ports; edges say who consumes whom
   (route = via the reverse proxy, dep = direct, scrape = monitoring). */

/** What a host is. `external` is the Internet. */
export type HostKind = "external" | "vm" | "physical" | "container";

/** A machine on the map, with its position in map coordinates. */
export interface Host {
  id: string;
  name: string;
  kind: HostKind;
  ip: string;
  os: string;
  /** Hypervisor or container host it runs on. */
  on?: string;
  /** CPU load in percent. */
  cpu?: number;
  /** Memory use in percent. */
  mem?: number;
  x: number;
  y: number;
}

/** What a service does; also its icon name. */
export type ServiceType =
  | "clients"
  | "proxy"
  | "exporter"
  | "api"
  | "web"
  | "worker"
  | "auth"
  | "metrics"
  | "logs"
  | "pool"
  | "db"
  | "cache"
  | "infer"
  | "store";

/** A port a service listens on. */
export interface PortBinding {
  /** Port number. */
  p: number;
  tls?: boolean;
  /** Bind address: `0.0.0.0` is public, `127.0.0.1` local only, anything else internal. */
  bind: string;
}

/** A service running on a host. */
export interface Service {
  id: string;
  /** Host id. */
  host: string;
  name: string;
  type: ServiceType;
  /** Version string. */
  ver?: string;
  ports: PortBinding[];
}

/** How one service reaches another. */
export type EdgeKind = "route" | "dep" | "scrape";

/** [from svc, to svc, to port, kind, base req/s] */
export type Edge = [from: string, to: string, port: number, kind: EdgeKind, rps: number];

/** A reverse proxy route. */
export interface Route {
  id: string;
  /** Domain. */
  host: string;
  path: string;
  /** Upstream service ids. */
  to: string[];
  /** Load-balancing method. */
  lb: string;
  /** Middleware chain. */
  mw: string[];
}

/** The shared demo infrastructure. */
export interface Infra {
  env: string;
  hosts: Host[];
  svcs: Service[];
  edges: Edge[];
  routes: Route[];
}

/** Shared demo infrastructure: Main site · Production. */
export const INFRA: Infra = {
  env: "Production",
  hosts: [
    { id: "inet", name: "Internet", kind: "external", ip: "any", os: "Public clients", x: 0, y: 214 },
    { id: "edge-01", name: "edge-01", kind: "vm", ip: "10.0.10.5", os: "Ubuntu 24.04 · 4 vCPU · 8 GB", on: "hv-01", cpu: 18, mem: 31, x: 230, y: 168 },
    { id: "app-01", name: "app-01", kind: "vm", ip: "10.0.20.21", os: "Ubuntu 24.04 · 8 vCPU · 32 GB", on: "hv-01", cpu: 46, mem: 58, x: 530, y: 20 },
    { id: "app-02", name: "app-02", kind: "vm", ip: "10.0.20.22", os: "Ubuntu 24.04 · 8 vCPU · 32 GB", on: "hv-02", cpu: 41, mem: 52, x: 530, y: 196 },
    { id: "auth-01", name: "auth-01", kind: "vm", ip: "10.0.20.30", os: "Debian 12 · 2 vCPU · 4 GB", on: "hv-02", cpu: 12, mem: 38, x: 530, y: 372 },
    { id: "mon-01", name: "mon-01", kind: "vm", ip: "10.0.40.5", os: "Ubuntu 24.04 · 4 vCPU · 16 GB", on: "hv-01", cpu: 22, mem: 61, x: 230, y: 420 },
    { id: "db-01", name: "db-01", kind: "physical", ip: "10.0.30.10", os: "Rocky 9 · 32 cores · 256 GB", cpu: 37, mem: 72, x: 840, y: 0 },
    { id: "cache-01", name: "cache-01", kind: "container", ip: "10.0.30.20", os: "Container host · 4 vCPU", on: "hv-02", cpu: 9, mem: 44, x: 840, y: 176 },
    { id: "gpu-01", name: "gpu-01", kind: "physical", ip: "10.0.20.40", os: "4 × L40S · 64 cores · 512 GB", cpu: 63, mem: 49, x: 840, y: 296 },
    { id: "store-01", name: "store-01", kind: "physical", ip: "10.0.30.30", os: "NAS · 96 TB", cpu: 8, mem: 21, x: 840, y: 444 },
  ],
  svcs: [
    { id: "clients", host: "inet", name: "Clients", type: "clients", ports: [] },
    { id: "proxy", host: "edge-01", name: "Reverse proxy", type: "proxy", ver: "nginx 1.27", ports: [{ p: 443, tls: true, bind: "0.0.0.0" }, { p: 80, bind: "0.0.0.0" }] },
    { id: "nx-edge", host: "edge-01", name: "Node exporter", type: "exporter", ver: "1.8", ports: [{ p: 9100, bind: "10.0.10.5" }] },
    { id: "api-1", host: "app-01", name: "AIOP API", type: "api", ver: "3.4.2", ports: [{ p: 8080, bind: "10.0.20.21" }] },
    { id: "admin", host: "app-01", name: "Admin UI", type: "web", ver: "3.4.2", ports: [{ p: 3000, bind: "10.0.20.21" }] },
    { id: "nx-app1", host: "app-01", name: "Node exporter", type: "exporter", ver: "1.8", ports: [{ p: 9100, bind: "10.0.20.21" }] },
    { id: "api-2", host: "app-02", name: "AIOP API", type: "api", ver: "3.4.2", ports: [{ p: 8080, bind: "10.0.20.22" }] },
    { id: "worker", host: "app-02", name: "Job worker", type: "worker", ver: "3.4.2", ports: [{ p: 8090, bind: "127.0.0.1" }] },
    { id: "nx-app2", host: "app-02", name: "Node exporter", type: "exporter", ver: "1.8", ports: [{ p: 9100, bind: "10.0.20.22" }] },
    { id: "idp", host: "auth-01", name: "Identity", type: "auth", ver: "Keycloak 25", ports: [{ p: 8443, tls: true, bind: "10.0.20.30" }] },
    { id: "ldap", host: "auth-01", name: "Directory", type: "auth", ver: "OpenLDAP 2.6", ports: [{ p: 636, tls: true, bind: "10.0.20.30" }] },
    { id: "prom", host: "mon-01", name: "Prometheus", type: "metrics", ver: "2.54", ports: [{ p: 9090, bind: "10.0.40.5" }] },
    { id: "grafana", host: "mon-01", name: "Grafana", type: "metrics", ver: "11.2", ports: [{ p: 3001, bind: "10.0.40.5" }] },
    { id: "loki", host: "mon-01", name: "Loki", type: "logs", ver: "3.1", ports: [{ p: 3100, bind: "10.0.40.5" }] },
    { id: "pgb", host: "db-01", name: "PgBouncer", type: "pool", ver: "1.23", ports: [{ p: 6432, bind: "10.0.30.10" }] },
    { id: "pg", host: "db-01", name: "PostgreSQL", type: "db", ver: "16.4", ports: [{ p: 5432, bind: "127.0.0.1" }] },
    { id: "nx-db", host: "db-01", name: "Node exporter", type: "exporter", ver: "1.8", ports: [{ p: 9100, bind: "10.0.30.10" }] },
    { id: "redis", host: "cache-01", name: "Redis", type: "cache", ver: "7.4", ports: [{ p: 6379, bind: "10.0.30.20" }] },
    { id: "infer", host: "gpu-01", name: "Inference", type: "infer", ver: "vLLM 0.6", ports: [{ p: 8000, bind: "10.0.20.40" }, { p: 8001, bind: "10.0.20.40" }] },
    { id: "s3", host: "store-01", name: "Object store", type: "store", ver: "MinIO 2024", ports: [{ p: 9000, bind: "10.0.30.30" }, { p: 9001, bind: "10.0.30.30" }] },
  ],
  // [from svc, to svc, to port, kind, base req/s]
  edges: [
    ["clients", "proxy", 443, "route", 1820],
    ["proxy", "api-1", 8080, "route", 860],
    ["proxy", "api-2", 8080, "route", 840],
    ["proxy", "admin", 3000, "route", 38],
    ["proxy", "idp", 8443, "route", 120],
    ["proxy", "grafana", 3001, "route", 14],
    ["proxy", "s3", 9000, "route", 58],
    ["api-1", "pgb", 6432, "dep", 610],
    ["api-2", "pgb", 6432, "dep", 590],
    ["worker", "pgb", 6432, "dep", 90],
    ["pgb", "pg", 5432, "dep", 1150],
    ["api-1", "redis", 6379, "dep", 1400],
    ["api-2", "redis", 6379, "dep", 1360],
    ["api-1", "idp", 8443, "dep", 60],
    ["api-2", "idp", 8443, "dep", 55],
    ["idp", "ldap", 636, "dep", 22],
    ["api-1", "infer", 8000, "dep", 70],
    ["api-2", "infer", 8000, "dep", 66],
    ["worker", "s3", 9000, "dep", 32],
    ["admin", "api-1", 8080, "dep", 20],
    ["prom", "nx-edge", 9100, "scrape", 1],
    ["prom", "nx-app1", 9100, "scrape", 1],
    ["prom", "nx-app2", 9100, "scrape", 1],
    ["prom", "nx-db", 9100, "scrape", 1],
    ["grafana", "prom", 9090, "dep", 6],
    ["grafana", "loki", 3100, "dep", 3],
  ],
  // reverse proxy routes: [host, path, upstream services, middleware]
  routes: [
    { id: "r1", host: "api.lumesec.local", path: "/", to: ["api-1", "api-2"], lb: "Least connections", mw: ["TLS", "Rate limit 200/s", "Headers"] },
    { id: "r2", host: "admin.lumesec.local", path: "/", to: ["admin"], lb: "Single", mw: ["TLS", "SSO required", "IP allowlist"] },
    { id: "r3", host: "id.lumesec.local", path: "/", to: ["idp"], lb: "Single", mw: ["TLS", "Headers"] },
    { id: "r4", host: "grafana.lumesec.local", path: "/", to: ["grafana"], lb: "Single", mw: ["TLS", "SSO required", "IP allowlist"] },
    { id: "r5", host: "s3.lumesec.local", path: "/", to: ["s3"], lb: "Single", mw: ["TLS", "Body limit 5 GB"] },
    { id: "r6", host: "api.lumesec.local", path: "/v1/infer", to: ["api-1", "api-2"], lb: "Round robin", mw: ["TLS", "Rate limit 20/s", "Timeout 120 s"] },
  ],
};

/** A starting point offered when adding a service. */
export interface ServiceTemplate {
  /** Default name. */
  n: string;
  type: ServiceType;
  /** Default port. */
  p: number;
}

/** Service templates offered when adding a service. */
export const SVC_TEMPLATES: readonly ServiceTemplate[] = [
  { n: "PostgreSQL", type: "db", p: 5432 },
  { n: "Redis", type: "cache", p: 6379 },
  { n: "HTTP API", type: "api", p: 8080 },
  { n: "Web app", type: "web", p: 3000 },
  { n: "Node exporter", type: "exporter", p: 9100 },
  { n: "Object store", type: "store", p: 9000 },
  { n: "Reverse proxy", type: "proxy", p: 443 },
  { n: "Custom service", type: "api", p: 8000 },
];

/** Well-known port numbers and what usually listens on them. */
export const WELL_KNOWN: Readonly<Record<number, string>> = {
  22: "SSH",
  25: "SMTP",
  53: "DNS",
  80: "HTTP",
  123: "NTP",
  389: "LDAP",
  443: "HTTPS",
  636: "LDAPS",
  3000: "Web dev",
  3306: "MySQL",
  5432: "PostgreSQL",
  5672: "AMQP",
  6379: "Redis",
  6443: "Kubernetes API",
  8080: "HTTP alt",
  8443: "HTTPS alt",
  9000: "S3 / MinIO",
  9090: "Prometheus",
  9100: "Node exporter",
  9200: "Elasticsearch",
  27017: "MongoDB",
};

/** Host by id. */
export const hostOf = (id: string): Host | undefined => INFRA.hosts.find((h) => h.id === id);

/** Service by id. */
export const svcOf = (id: string): Service | undefined => INFRA.svcs.find((s) => s.id === id);

/** `Service · host` label. */
export const svcLabel = (s: Pick<Service, "name" | "host">): string => `${s.name} · ${hostOf(s.host)?.name || ""}`;

/** occupied ports on a host → Map(port → service) */
export const usedPorts = (hostId: string, svcs: readonly Service[] = INFRA.svcs): Map<number, Service> => {
  const used = new Map<number, Service>();
  svcs.filter((s) => s.host === hostId).forEach((s) => s.ports.forEach((q) => used.set(q.p, s)));
  return used;
};

/** First free port on a host at or above `from`. */
export const nextFree = (hostId: string, from: number, svcs?: readonly Service[]): number => {
  const used = usedPorts(hostId, svcs);
  let p = from;
  while (used.has(p) && p < 65535) p++;
  return p;
};

/** Who can reach a bind address. */
export type Exposure = "Public" | "Local only" | "Internal";

/** Exposure of a bind address. */
export const exposure = (bind: string): Exposure =>
  bind === "0.0.0.0" ? "Public" : bind === "127.0.0.1" ? "Local only" : "Internal";

/** CSS colour for the exposure of a bind address. */
export const exposureColor = (bind: string): string =>
  bind === "0.0.0.0" ? "var(--_warn)" : bind === "127.0.0.1" ? "var(--_muted)" : "var(--_ok)";
