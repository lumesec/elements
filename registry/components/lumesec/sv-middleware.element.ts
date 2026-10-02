/**
 * <sv-middleware> · Middleware chain
 * LumeSec Elements · Service Map · https://elements.lumesec.ai/components/service-map/middleware
 *
 * A framework-free custom element. Importing this module registers the tag.
 * The React wrapper is ./sv-middleware.tsx.
 *
 * Demo data: The route, the six middleware steps and their settings are hard-coded; nothing can be set (the
 * incoming rate comes from the slider). It cannot show your own data yet; use it as a template and replace the
 * invented data before it shows anything real.
 */
import {
  Base,
  Stream,
  define,
  esc,
  reduced,
  rel,
  rgba,
  samplePath,
  strokePath,
  type FxCanvas,
  type RGB,
  type RelativeBox,
  type SampledPath,
} from "@/lib/lumesec/service";

/** A step of the middleware chain. */
export type SvMiddlewareName = "TLS" | "IP allowlist" | "Rate limit" | "Auth" | "Headers" | "Compress";

/** Detail of `change`: a step was switched on or off. `sv-shell` queues these. */
export interface SvMiddlewareChangeDetail {
  action: "enable-middleware" | "disable-middleware";
  /** The step, for example `Rate limit`. */
  middleware: SvMiddlewareName;
}

/** Events fired by `<sv-middleware>`. */
export interface SvMiddlewareEventMap {
  /** A step was switched on or off. */
  change: CustomEvent<SvMiddlewareChangeDetail>;
}

interface Step {
  name: SvMiddlewareName;
  /** Tooltip with the step's settings. */
  detail: string;
}

const MIDDLEWARE: readonly Step[] = [
  { name: "TLS", detail: "Terminate TLS · *.lumesec.local" },
  { name: "IP allowlist", detail: "10.0.0.0/8, VPN" },
  { name: "Rate limit", detail: "200 req/s per client" },
  { name: "Auth", detail: "Service token or SSO" },
  { name: "Headers", detail: "HSTS, request ID" },
  { name: "Compress", detail: "gzip, br" },
];

/** Index of the rate limiter in the chain. */
const RATE_LIMITER = 2;

/** Requests per second the rate limiter lets through. */
const RATE_LIMIT = 200;

/** Link between neighbouring steps: straight within a row, from bottom to top where the chain wraps to a new row. */
function stepLink(a: RelativeBox, b: RelativeBox): SampledPath {
  const wraps = b.cy - a.cy > 4;
  if (wraps) {
    return samplePath(
      [
        [a.cx, a.b],
        [a.cx, a.b + 6],
        [b.cx, b.t - 6],
        [b.cx, b.t],
      ],
      16,
    );
  }
  return samplePath([[a.r, a.cy], [b.l, b.cy]], 2);
}

/** Strokes a rounded outline `pad` px outside a box. */
function strokeOutline(
  g: CanvasRenderingContext2D,
  color: RGB,
  box: RelativeBox,
  pad: number,
  radius: number,
  alpha: number,
): void {
  g.save();
  g.globalAlpha = alpha;
  g.strokeStyle = rgba(color);
  g.lineWidth = 1.5;
  g.beginPath();
  g.roundRect(box.x - pad, box.y - pad, box.w + pad * 2, box.h + pad * 2, radius);
  g.stroke();
  g.restore();
}

const STYLE = `
      :host { container-type: inline-size; }
      .card { padding: 14px; display: grid; gap: 12px; }
      .hd { justify-content: space-between; flex-wrap: wrap; }
      .chain { position: relative; display: grid; grid-template-columns: repeat(6, minmax(0, 1fr)); gap: 14px 22px; padding: 10px 0; }
      .chain canvas.fx { position: absolute; inset: 0; width: 100%; height: 100%; }
      .mw { position: relative; display: grid; gap: 6px; justify-items: center; padding: 8px 4px; border: 1px solid var(--_bd); border-radius: 9px; background: var(--_bg); font-size: 11.5px; text-align: center; transition: opacity .2s, border-color .2s; }
      .mw.off { opacity: .5; border-style: dashed; } .mw b { font-weight: 600; } .mw .sw { margin-top: 2px; }
      .mw.drop { border-color: color-mix(in srgb, var(--_bad) 60%, var(--_bd)); }
      .load { display: grid; grid-template-columns: auto 1fr 90px; gap: 10px; align-items: center; font-size: 12px; color: var(--_muted); } .load input { width: 100%; accent-color: var(--_fg); } .load .mono { text-align: right; color: var(--_fg); }
      .desc { font-size: 12px; color: var(--_muted); min-height: 1.4em; } .desc b { color: var(--_fg); font-weight: 600; }
      @container (max-width: 520px) { .chain { grid-template-columns: repeat(3, minmax(0, 1fr)); } }
      `;

const STEPS = MIDDLEWARE.map(({ name, detail }, k) => {
  const toggle =
    `<button class="sw" type="button" role="switch" aria-checked="true" data-k="${k}" aria-label="${name}"></button>`;
  return `<div class="mw" data-k="${k}" title="${esc(detail)}"><b>${name}</b>${toggle}</div>`;
}).join("");

const TEMPLATE = `<div class="card"><div class="hd"><div><span class="eb">Reverse proxy</span><div class="ti">Middleware · api.lumesec.local</div></div><span class="sub">Requests pass left to right</span></div>
        <div class="chain"><canvas class="fx" aria-hidden="true"></canvas>${STEPS}</div>
        <div class="load"><span>Incoming</span><input type="range" min="20" max="600" step="10" value="160" aria-label="Incoming requests per second"><span class="mono lv"></span></div><div class="desc" aria-live="polite"></div></div>`;

/**
 * Middleware chain of one demo proxy route with switchable steps. Above 200 req/s the rate limiter answers the
 * excess with 429.
 */
class SvMiddleware extends Base {
  /** Which steps are switched on. */
  private readonly enabled: boolean[] = MIDDLEWARE.map(() => true);
  /** Incoming requests per second. */
  private incoming = 160;
  /** Traffic particles per link between neighbouring steps. */
  private readonly streams: Stream[] = MIDDLEWARE.slice(1).map(() => new Stream());
  /** Phase 0..1 of the pulsing outline on an overloaded rate limiter. */
  private flash = 0;

  constructor() {
    super(STYLE, TEMPLATE);
  }

  protected override init(): void {
    this.$(".chain").addEventListener("click", (e) => {
      const toggle = e.target instanceof Element ? e.target.closest<HTMLButtonElement>(".sw") : null;
      if (!toggle) return;
      const k = Number(toggle.dataset.k);
      if (k === 0) {
        this.$(".desc").innerHTML = "<b>TLS</b> cannot be switched off on a public route.";
        return;
      }
      this.enabled[k] = !this.enabled[k];
      this.paint();
      this.emit<SvMiddlewareChangeDetail>("change", {
        action: this.enabled[k] ? "enable-middleware" : "disable-middleware",
        middleware: MIDDLEWARE[k].name,
      });
    });
    const slider = this.$<HTMLInputElement>(".load input");
    slider.addEventListener("input", () => {
      this.incoming = Number(slider.value);
      this.paint();
    });
    this.paint();
  }

  /** True while the rate limiter is on and answers part of the traffic with 429. */
  private overloaded(): boolean {
    return this.enabled[RATE_LIMITER] && this.incoming > RATE_LIMIT;
  }

  private paint(): void {
    this.$$(".mw").forEach((step, k) => {
      step.classList.toggle("off", !this.enabled[k]);
      this.$(`.sw[data-k="${k}"]`).setAttribute("aria-checked", String(this.enabled[k]));
      step.classList.toggle("drop", k === RATE_LIMITER && this.overloaded());
    });
    this.$(".lv").textContent = `${this.incoming} req/s`;
    this.$(".desc").innerHTML = this.outcome();
    this.kick();
  }

  /** The sentence under the chain: what the rate limiter does with the incoming traffic. */
  private outcome(): string {
    const passed = this.enabled[RATE_LIMITER] ? Math.min(this.incoming, RATE_LIMIT) : this.incoming;
    if (this.overloaded()) {
      return `<b>Rate limit</b> answers ${this.incoming - RATE_LIMIT} req/s with 429 · ${passed} req/s reach the API`;
    }
    if (!this.enabled[RATE_LIMITER]) return `<b>No rate limit:</b> all ${this.incoming} req/s reach the API`;
    return `All ${this.incoming} req/s pass the chain`;
  }

  protected override frame(_t: number, dt: number): boolean {
    const canvas = this.$<FxCanvas>("canvas.fx");
    const g = canvas._g;
    if (!g) return false;
    const palette = this.P;
    const steps = this.$$(".mw");
    g.clearRect(0, 0, canvas._w ?? 0, canvas._h ?? 0);
    const busy = !reduced();
    for (let k = 0; k < steps.length - 1; k++) {
      const path = stepLink(rel(steps[k], canvas), rel(steps[k + 1], canvas));
      strokePath(g, path, palette.bd2, 1.4);
      // from the rate limiter on, at most the limit passes
      const limited = k >= RATE_LIMITER && this.enabled[RATE_LIMITER];
      const rate = limited ? Math.min(this.incoming, RATE_LIMIT) : this.incoming;
      this.streams[k].step(dt, path, rate / 6, 0, 46);
      this.streams[k].draw(g, palette, path, this.dpr, 1, 0);
    }
    if (this.overloaded()) {
      // dropped requests flash on the rate limiter
      const limiter = rel(steps[RATE_LIMITER], canvas);
      this.flash = (this.flash + dt * 2.4) % 1;
      strokeOutline(g, palette.bad, limiter, 2, 11, 0.5 * (1 - this.flash));
    }
    return busy;
  }
}

define("sv-middleware", SvMiddleware);

declare global {
  interface HTMLElementTagNameMap {
    "sv-middleware": SvMiddleware;
  }
}

export { SvMiddleware };
