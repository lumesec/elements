/**
 * <sv-upstream> · Upstream pool
 * LumeSec Elements · Service Map · https://elements.lumesec.ai/components/service-map/upstream
 *
 * A framework-free custom element. Importing this module registers the tag.
 * The React wrapper is ./sv-upstream.tsx.
 *
 * Demo data: The route, its backends and weights are hard-coded and open connections are simulated; nothing
 * can be set. It cannot show your own data yet; use it as a template and replace the invented data before it
 * shows anything real.
 */
import {
  Base,
  Stream,
  define,
  esc,
  flowOf,
  fmtRps,
  hostOf,
  icon,
  reduced,
  rel,
  samplePath,
  strokePath,
  svcOf,
  walk,
  type ControlPoints,
  type FxCanvas,
  type Point,
} from "@/lib/lumesec/service";

/** Balancing method of the pool. It changes only the explanation; shares follow the weights. */
export type SvUpstreamMethod = "Round robin" | "Least connections" | "IP hash";

/** Id of a backend in the pool. */
export type SvUpstreamBackend = "api-1" | "api-2" | "api-3";

/**
 * Detail of `change`: the balancing method changed, a weight slider was released, or a backend was drained or
 * enabled. `sv-shell` queues these.
 */
export type SvUpstreamChangeDetail =
  | { action: "lb-method"; method: SvUpstreamMethod }
  | { action: "weight"; backend: SvUpstreamBackend; weight: number }
  | { action: "enable-backend" | "drain-backend"; backend: SvUpstreamBackend };

/** Events fired by `<sv-upstream>`. */
export interface SvUpstreamEventMap {
  /**
   * The method changed (`Round robin`, `Least connections` or `IP hash`), a weight slider was released, or a
   * backend was drained or enabled.
   */
  change: CustomEvent<SvUpstreamChangeDetail>;
}

/** A backend of the pool. */
interface Backend {
  id: SvUpstreamBackend;
  /** Weight 0..100. */
  weight: number;
  /** Takes new requests; a disabled backend drains. */
  enabled: boolean;
  /** Open connections. */
  connections: number;
  /** Name and host label of a backend that is not deployed (and not in `INFRA`) yet; raising its weight enables it. */
  planned?: { name: string; host: string };
}

const METHODS: readonly SvUpstreamMethod[] = ["Round robin", "Least connections", "IP hash"];

const DEFAULT_METHOD: SvUpstreamMethod = "Least connections";

const METHOD_NOTES: Readonly<Record<SvUpstreamMethod, string>> = {
  "Round robin": "requests rotate in weight order",
  "Least connections": "new requests go to the backend with fewest open connections",
  "IP hash": "a client always lands on the same backend",
};

const BACKENDS: readonly Backend[] = [
  { id: "api-1", weight: 50, enabled: true, connections: 212 },
  { id: "api-2", weight: 50, enabled: true, connections: 205 },
  { id: "api-3", weight: 0, enabled: false, connections: 0, planned: { name: "AIOP API", host: "app-03 · planned" } },
];

/** Name and host name of a backend, from `INFRA` or its planned placeholder. */
function backendNames(b: Backend): { name: string; host: string } {
  if (b.planned) return b.planned;
  const s = svcOf(b.id);
  const h = s ? hostOf(s.host) : undefined;
  return { name: s?.name ?? "", host: h?.name ?? "" };
}

/** `Name (host)`, as used in labels and messages. */
function backendLabel(b: Backend): string {
  const { name, host } = backendNames(b);
  return `${name} (${host})`;
}

function backendRow(b: Backend, k: number): string {
  const { name, host } = backendNames(b);
  const address = b.planned ? b.planned.host : `${host}:8080`;
  const label = esc(backendLabel(b));
  return (
    `<div class="be${b.enabled ? "" : " off"}" data-k="${k}">` +
    `<span><b>${esc(name)}</b> <span class="mono">${esc(address)}</span></span>` +
    `<button class="sw" type="button" role="switch" aria-checked="${b.enabled}" data-k="${k}" ` +
    `aria-label="${b.enabled ? "Drain" : "Enable"} ${label}"></button>` +
    `<label>Weight<input type="range" min="0" max="100" step="5" value="${b.weight}" data-k="${k}" ` +
    `aria-label="Weight for ${label}"><span class="mono wv">${b.weight}</span></label>` +
    `<span class="share"></span></div>`
  );
}

/** The weight slider an event came from, if any. */
const weightSlider = (e: Event): HTMLInputElement | null =>
  e.target instanceof Element ? e.target.closest<HTMLInputElement>('input[type="range"]') : null;

/** S-curve from `a` to `z` that leaves and arrives horizontally. */
const sCurve = (a: Point, z: Point): ControlPoints => {
  const m = (z[0] - a[0]) * 0.55;
  return [a, [a[0] + m, a[1]], [z[0] - m, z[1]], z];
};

const STYLE = `
      :host { container-type: inline-size; }
      .card { padding: 14px; display: grid; gap: 12px; }
      .hd { justify-content: space-between; flex-wrap: wrap; }
      .map { position: relative; display: grid; grid-template-columns: auto minmax(40px, 1fr) minmax(0, 250px); align-items: center; }
      .map canvas.fx { position: absolute; inset: 0; width: 100%; height: 100%; }
      .px { position: relative; display: flex; gap: 7px; align-items: center; padding: 8px 10px; border: 1px solid var(--_bd); border-radius: 9px; background: var(--_bg); font-size: 12px; font-weight: 600; } .px .ic { width: 14px; height: 14px; }
      .bes { display: grid; gap: 8px; position: relative; }
      .be { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 4px 8px; padding: 8px 10px; border: 1px solid var(--_bd); border-radius: 9px; background: var(--_bg); font-size: 12px; transition: opacity .3s; }
      .be.off { opacity: .55; } .be b { font-weight: 600; } .be .mono { font-size: 11px; color: var(--_muted); }
      .be label { grid-column: 1 / -1; display: grid; grid-template-columns: 46px 1fr 26px; gap: 6px; align-items: center; font-size: 11px; color: var(--_muted); }
      .be input[type="range"] { width: 100%; accent-color: var(--_fg); margin: 0; }
      .be .share { grid-column: 1 / -1; font-family: var(--_mono); font-size: 11px; color: var(--_fg2); font-variant-numeric: tabular-nums; }
      @container (max-width: 460px) { .map { grid-template-columns: auto 30px minmax(0, 1fr); } .px span.t { display: none; } }
      `;

const METHOD_BUTTONS = METHODS.map(
  (m) => `<button type="button" aria-pressed="${m === DEFAULT_METHOD}">${m}</button>`,
).join("");

const TEMPLATE = `<div class="card"><div class="hd"><div><span class="eb">Reverse proxy</span><div class="ti">Upstream · api.lumesec.local</div></div><div class="seg" role="group" aria-label="Balancing method">${METHOD_BUTTONS}</div></div>
        <div class="map"><canvas class="fx" aria-hidden="true"></canvas><span class="px"><span class="ic">${icon("proxy")}</span><span class="t">edge-01</span></span><span></span><div class="bes"></div></div><span class="sub msg" aria-live="polite"></span></div>`;

/**
 * Backends behind the demo api.lumesec.local route with weights, open connections and balancing method. Draining
 * lets connections finish.
 */
class SvUpstream extends Base {
  private readonly backends: Backend[] = BACKENDS.map((b) => ({ ...b }));
  /** Requests per second the route receives, shared by the enabled backends. */
  private readonly total = 1700;
  private method: SvUpstreamMethod = DEFAULT_METHOD;
  /** Traffic particles per backend. */
  private readonly streams: Stream[] = this.backends.map(() => new Stream());

  constructor() {
    super(STYLE, TEMPLATE);
  }

  /** Traffic share 0..1 per backend: enabled backends with a weight split the traffic by weight. */
  private shares(): number[] {
    const takesTraffic = (b: Backend): boolean => b.enabled && b.weight > 0;
    const totalWeight = this.backends.filter(takesTraffic).reduce((sum, b) => sum + b.weight, 0) || 1;
    return this.backends.map((b) => (takesTraffic(b) ? b.weight / totalWeight : 0));
  }

  protected override init(): void {
    const pool = this.$(".bes");
    this.$(".seg").addEventListener("click", (e) => {
      const button = e.target instanceof Element ? e.target.closest<HTMLButtonElement>("button") : null;
      if (!button) return;
      const method = METHODS.find((m) => m === button.textContent);
      if (!method) return;
      this.method = method;
      this.$$(".seg button").forEach((x) => x.setAttribute("aria-pressed", String(x === button)));
      this.$(".msg").textContent = `${this.method}: ${METHOD_NOTES[this.method]}.`;
      this.emit<SvUpstreamChangeDetail>("change", { action: "lb-method", method: this.method });
    });
    pool.addEventListener("input", (e) => {
      const slider = weightSlider(e);
      if (!slider) return;
      const b = this.backends[Number(slider.dataset.k)];
      b.weight = Number(slider.value);
      if (b.planned && b.weight > 0) b.enabled = true;
      this.paintShare();
    });
    // the native change event fires when a slider is released
    pool.addEventListener("change", (e) => {
      const slider = weightSlider(e);
      if (!slider) return;
      this.emit<SvUpstreamChangeDetail>("change", {
        action: "weight",
        backend: this.backends[Number(slider.dataset.k)].id,
        weight: Number(slider.value),
      });
    });
    pool.addEventListener("click", (e) => {
      const toggle = e.target instanceof Element ? e.target.closest<HTMLButtonElement>(".sw") : null;
      if (!toggle) return;
      const b = this.backends[Number(toggle.dataset.k)];
      b.enabled = !b.enabled;
      this.keepFocus(() => this.paint());
      this.$(".msg").textContent = b.enabled
        ? `${backendLabel(b)} takes traffic again.`
        : `Draining ${backendLabel(b)}: open connections finish, no new requests.`;
      this.emit<SvUpstreamChangeDetail>("change", {
        action: b.enabled ? "enable-backend" : "drain-backend",
        backend: b.id,
      });
    });
    this.paint();
    this.every(1000, () => this.updateConnections());
  }

  /** Live demo data: open connections follow the traffic share; a drained backend loses about half each second. */
  private updateConnections(): void {
    const shares = this.shares();
    this.backends.forEach((b, k) => {
      b.connections = b.enabled
        ? Math.round(walk(b.connections || 40, 420 * shares[k], 0.1))
        : Math.max(0, Math.round(b.connections * 0.55));
    });
    this.paintShare();
  }

  private paint(): void {
    this.$(".bes").innerHTML = this.backends.map((b, k) => backendRow(b, k)).join("");
    this.paintShare();
  }

  /** Updates switch, weight and share of every row in place. */
  private paintShare(): void {
    const shares = this.shares();
    this.$$(".be").forEach((row, k) => {
      const b = this.backends[k];
      const toggle = this.$(`.be[data-k="${k}"] .sw`);
      row.classList.toggle("off", !b.enabled);
      toggle.setAttribute("aria-checked", String(b.enabled));
      toggle.setAttribute("aria-label", `${b.enabled ? "Drain" : "Enable"} ${backendLabel(b)}`);
      this.$(`.be[data-k="${k}"] .wv`).textContent = String(b.weight);
      this.$(`.be[data-k="${k}"] .share`).textContent = this.shareText(b, shares[k]);
    });
  }

  private shareText(b: Backend, share: number): string {
    if (b.enabled) return `${Math.round(share * 100)}% · ${fmtRps(this.total * share)} · ${b.connections} open`;
    return b.connections ? `draining · ${b.connections} open` : "no traffic";
  }

  protected override frame(_t: number, dt: number): boolean {
    const canvas = this.$<FxCanvas>("canvas.fx");
    const g = canvas._g;
    if (!g) return false;
    const palette = this.P;
    const proxy = rel(this.$(".px"), canvas);
    const shares = this.shares();
    g.clearRect(0, 0, canvas._w ?? 0, canvas._h ?? 0);
    this.$$(".be").forEach((row, k) => {
      const box = rel(row, canvas);
      const path = samplePath(sCurve([proxy.r, proxy.cy], [box.l, box.cy]), 24);
      // a backend without traffic gets a dashed link
      strokePath(g, path, palette.bd2, 1.4, this.backends[k].enabled && shares[k] > 0 ? [] : [3, 4]);
      const rate = this.total * shares[k];
      this.streams[k].step(dt, path, flowOf(rate), flowOf(rate) * 0.8, 66);
      this.streams[k].draw(g, palette, path, this.dpr, 1, 2);
    });
    return !reduced();
  }
}

define("sv-upstream", SvUpstream);

declare global {
  interface HTMLElementTagNameMap {
    "sv-upstream": SvUpstream;
  }
}

export { SvUpstream };
