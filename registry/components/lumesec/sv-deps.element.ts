/**
 * <sv-deps> · Dependencies
 * LumeSec Elements · Service Map · https://elements.lumesec.ai/components/service-map/deps
 *
 * A framework-free custom element. Importing this module registers the tag.
 * The React wrapper is ./sv-deps.tsx.
 *
 * Demo data: Services and links are the demo inventory and the live rates are simulated; only `svc` (a demo
 * service id) chooses the centred service. It cannot show your own data yet; use it as a template and replace
 * the invented data before it shows anything real.
 */
import {
  Base,
  INFRA,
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
  type Edge,
  type FxCanvas,
  type Point,
} from "@/lib/lumesec/service";

/** Detail of `select`. */
export interface SvDepsSelectDetail {
  /** Id of the clicked service, now in the centre. */
  service: string;
}

/** Events fired by `<sv-deps>`. */
export interface SvDepsEventMap {
  /**
   * A consumer or dependency was clicked; that service moves to the centre. The Internet clients node is not in
   * the menu, so clicking it centres the first entry (Reverse proxy). Choosing from the menu does not fire it.
   */
  select: CustomEvent<SvDepsSelectDetail>;
}

/** Name of a demo host; empty for an unknown id. */
const hostName = (id: string): string => hostOf(id)?.name ?? "";

/** Key of a link in the rate and stream maps: `from>to`. */
const linkKey = (e: Edge): string => `${e[0]}>${e[1]}`;

/** S-curve from `a` to `z` that leaves and arrives horizontally. */
const sCurve = (a: Point, z: Point): ControlPoints => {
  const m = (z[0] - a[0]) * 0.55;
  return [a, [a[0] + m, a[1]], [z[0] - m, z[1]], z];
};

const STYLE = `
      :host { container-type: inline-size; }
      .card { padding: 14px; display: grid; gap: 12px; }
      .hd { justify-content: space-between; flex-wrap: wrap; }
      .hd select { height: 30px; border-radius: 8px; border: 1px solid var(--_bd); background: var(--_bg); color: var(--_fg); padding: 0 8px; font-size: 12.5px; }
      .map { position: relative; display: grid; grid-template-columns: minmax(0, 1.15fr) minmax(20px, 44px) minmax(0, 1fr) minmax(20px, 44px) minmax(0, 1.15fr); align-items: center; min-height: 160px; }
      .map canvas.fx { position: absolute; inset: 0; width: 100%; height: 100%; }
      .side { position: relative; display: grid; gap: 6px; }
      .n { display: flex; align-items: center; gap: 7px; padding: 6px 8px; border: 1px solid var(--_bd); border-radius: 8px; background: var(--_bg); font-size: 12px; text-align: left; width: 100%; min-width: 0; }
      .n:hover { border-color: var(--_bd2); } .n .ic { width: 14px; height: 14px; } .n .tx { min-width: 0; display: grid; line-height: 1.25; } .n .nm { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-weight: 500; } .n small { font-family: var(--_mono); font-size: 10.5px; color: var(--_muted); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
      .me { position: relative; padding: 10px; border: 1px solid var(--_fg); border-radius: 10px; background: var(--_bg); display: grid; gap: 4px; box-shadow: var(--_shm); }
      .me { min-width: 0; } .me b { font-size: 13px; display: flex; gap: 7px; align-items: center; min-width: 0; } .me b .t { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; } .me .sub { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; } .me .ic { width: 15px; height: 15px; } .me .sub { font-family: var(--_mono); font-size: 11px; }
      .cap { font-size: 11px; color: var(--_muted); text-align: center; } .empty { font-size: 11.5px; color: var(--_muted); text-align: center; padding: 8px; border: 1px dashed var(--_bd); border-radius: 8px; }
      .heads { display: grid; grid-template-columns: 1fr 54px 1fr 54px 1fr; font-size: 11px; color: var(--_muted); } .heads span:nth-child(3) { text-align: center; } .heads span:last-child { text-align: right; }
      /* narrow: no icons, and the host and rate line wraps instead of being cut */
      @container (max-width: 480px) { .heads { display: none; } .n .ic, .me .ic { display: none; } .map { grid-template-columns: minmax(0, 1fr) 14px minmax(0, 1fr) 14px minmax(0, 1fr); } .me { padding: 8px; } .n small, .me .sub { white-space: normal; } }
      `;

/** Every demo service except the Internet clients and the exporters. */
const MENU_OPTIONS = INFRA.svcs
  .filter((s) => s.host !== "inet" && s.type !== "exporter")
  .map((s) => `<option value="${s.id}">${esc(s.name)} · ${hostName(s.host)}</option>`)
  .join("");

const TEMPLATE = `<div class="card"><div class="hd"><div><span class="eb">Dependencies</span><div class="ti">Who talks to whom</div></div><select aria-label="Service">${MENU_OPTIONS}</select></div>
        <div class="heads" aria-hidden="true"><span>Consumed by</span><span></span><span>Service</span><span></span><span>Consumes</span></div>
        <div class="map"><canvas class="fx" aria-hidden="true"></canvas><div class="side a"></div><span></span><div class="me" role="group" tabindex="-1"></div><span></span><div class="side b"></div></div></div>`;

/**
 * One demo service in the centre with its consumers on the left and dependencies on the right. Moving pixels show
 * live requests.
 */
class SvDeps extends Base {
  /** Id of the centred service. */
  private serviceId = "pgb";
  /** Traffic particles per link, keyed `from>to`. */
  private streams = new Map<string, Stream>();
  /** Demo rate in req/s per link; the live rate walks around it. */
  private base = new Map<string, number>();
  /** Live rate in req/s per link. */
  private rates = new Map<string, number>();

  constructor() {
    super(STYLE, TEMPLATE);
  }

  /**
   * Id of the service to centre, for example `pgb` or `api-1` (default `pgb`). Exporters and the Internet clients
   * are not in the menu; an id that is not in the menu falls back to the first entry (Reverse proxy on edge-01).
   * Read once on first connect.
   */
  get svc(): string {
    return this.getAttribute("svc") ?? "";
  }
  set svc(value: string) {
    this.setAttribute("svc", value);
  }

  protected override init(): void {
    const menu = this.$<HTMLSelectElement>("select");
    menu.value = this.getAttribute("svc") || "pgb";
    if (menu.selectedIndex < 0) menu.selectedIndex = 0;
    this.serviceId = menu.value;
    menu.addEventListener("change", () => {
      this.serviceId = menu.value;
      this.paint();
    });
    this.$(".map").addEventListener("click", (e) => {
      const node = e.target instanceof Element ? e.target.closest<HTMLButtonElement>(".n") : null;
      if (!node) return;
      const hadFocus = this.root.activeElement === node;
      menu.value = node.dataset.s ?? "";
      if (menu.selectedIndex < 0) menu.selectedIndex = 0;
      this.serviceId = menu.value;
      this.paint();
      // the clicked node is now the centre card; the side columns were rebuilt under the focus
      if (hadFocus) this.$(".me").focus();
      this.emit<SvDepsSelectDetail>("select", { service: this.serviceId });
    });
    this.paint();
    this.every(1000, () => this.updateRates());
  }

  /** Live demo data: walks every link rate around its demo value and refreshes the rate labels. */
  private updateRates(): void {
    this.rates = new Map([...this.rates].map(([k, v]): [string, number] => [k, walk(v, this.base.get(k) ?? 0, 0.12)]));
    for (const label of this.$$(".n small [data-k]")) {
      label.textContent = fmtRps(this.rates.get(label.dataset.k ?? "") || 0);
    }
  }

  /** Renders the centred service with its consumers and dependencies, and restarts the traffic. */
  private paint(): void {
    const s = svcOf(this.serviceId);
    if (!s) return;
    const ins = INFRA.edges.filter((e) => e[1] === s.id && e[3] !== "scrape");
    const outs = INFRA.edges.filter((e) => e[0] === s.id && e[3] !== "scrape");
    this.base = new Map();
    [...ins, ...outs].forEach((e) => this.base.set(linkKey(e), e[4]));
    this.rates = new Map(this.base);
    this.streams = new Map([...this.base.keys()].map((k): [string, Stream] => [k, new Stream()]));
    const node = (e: Edge, otherId: string): string => {
      const o = svcOf(otherId);
      if (!o) return "";
      const key = linkKey(e);
      return (
        `<button class="n" type="button" data-s="${o.id}" data-e="${key}"><span class="ic">${icon(o.type)}</span>` +
        `<span class="tx"><span class="nm">${esc(o.name)}</span><small>${esc(hostName(o.host))} · ` +
        `<span data-k="${key}">${fmtRps(e[4])}</span></small></span></button>`
      );
    };
    this.$(".side.a").innerHTML = ins.length
      ? ins.map((e) => node(e, e[0])).join("")
      : '<div class="empty">No consumers</div>';
    this.$(".side.b").innerHTML = outs.length
      ? outs.map((e) => node(e, e[1])).join("")
      : '<div class="empty">Consumes nothing</div>';
    const ports = s.ports.length ? ` · :${s.ports.map((p) => p.p).join(" :")}` : "";
    this.$(".me").setAttribute("aria-label", `Centred: ${s.name} on ${hostName(s.host)}${ports}`);
    this.$(".me").innerHTML =
      `<b><span class="ic">${icon(s.type)}</span><span class="t">${esc(s.name)}</span></b>` +
      `<span class="sub">${esc(hostName(s.host))}${ports}</span>`;
    this.kick();
  }

  protected override frame(_t: number, dt: number): boolean {
    const canvas = this.$<FxCanvas>("canvas.fx");
    const g = canvas._g;
    if (!g) return false;
    const palette = this.P;
    const me = rel(this.$(".me"), canvas);
    g.clearRect(0, 0, canvas._w ?? 0, canvas._h ?? 0);
    for (const node of this.$$(".n")) {
      const key = node.dataset.e ?? "";
      const r = rel(node, canvas);
      // consumers (left) link into the centre, dependencies (right) are linked from it
      const consumer = !!node.closest(".side.a");
      const a: Point = consumer ? [r.r, r.cy] : [me.r, me.cy];
      const z: Point = consumer ? [me.l, me.cy] : [r.l, r.cy];
      const path = samplePath(sCurve(a, z), 22);
      strokePath(g, path, palette.bd2, 1.4);
      const stream = this.streams.get(key);
      const v = this.rates.get(key) || 0;
      if (!stream) continue;
      stream.step(dt, path, flowOf(v), flowOf(v) * 0.8, 62);
      stream.draw(g, palette, path, this.dpr, 1, 2);
    }
    return !reduced();
  }
}

define("sv-deps", SvDeps);

declare global {
  interface HTMLElementTagNameMap {
    "sv-deps": SvDeps;
  }
}

export { SvDeps };
