/**
 * <ln-egress> · AI egress
 * LumeSec Elements · Network · https://elements.lumesec.ai/components/network/egress
 *
 * A framework-free custom element. Importing this module registers the tag.
 * The React wrapper is ./ln-egress.tsx.
 *
 * Demo data: The model endpoints, their rates and the blocked-request counters are invented and simulated;
 * nothing can be set. It cannot show your own data yet; use it as a template and replace the invented data
 * before it shows anything real.
 */
import {
  LnBase,
  Stream,
  along,
  define,
  esc,
  fmtInt,
  fmtRate,
  icon,
  mix,
  rand,
  reduced,
  rel,
  rgba,
  samplePath,
  strokePath,
  walk,
  type FxCanvas,
  type Point,
  type SampledPath,
} from "@/lib/lumesec/network";

/** Detail of the `policy` event. */
export interface EgressPolicyDetail {
  /** True when EU-only routing is on. */
  euOnly: boolean;
}

/** Events fired by `<ln-egress>`. */
export interface LnEgressEventMap {
  /** Fires when EU-only routing is switched on or off. */
  policy: CustomEvent<EgressPolicyDetail>;
}

interface Endpoint {
  name: string;
  region: string;
  /** Outbound rate in Mb/s. */
  outbound: number;
  /** Inbound (response) rate in Mb/s. */
  inbound: number;
  /** Requests per minute. */
  requests: number;
  /** The endpoint keeps data in the EU. */
  inEu: boolean;
  /** An on-premises endpoint. */
  local?: boolean;
}

interface LiveEndpoint extends Endpoint {
  stream: Stream;
  /** Opacity of the red flash on the gate when a blocked request arrives. */
  drop: number;
}

const EPS: readonly Endpoint[] = [
  { name: "Anthropic API", region: "EU · Frankfurt", outbound: 6, inbound: 18, requests: 412, inEu: true },
  { name: "Azure OpenAI", region: "EU · Sweden Central", outbound: 3, inbound: 9, requests: 205, inEu: true },
  { name: "Vertex AI", region: "EU · europe-west4", outbound: 1.5, inbound: 4, requests: 96, inEu: true },
  {
    name: "GPU Server",
    region: "On-prem · 10.0.20.21",
    outbound: 12,
    inbound: 46,
    requests: 640,
    inEu: true,
    local: true,
  },
  { name: "Unlisted endpoint", region: "US · us-east-1", outbound: 0.9, inbound: 2, requests: 3, inEu: false },
];

/**
 * AI model traffic from AIOP to each endpoint; with EU-only routing on, requests to endpoints outside the EU stop
 * at the policy point.
 */
class LnEgress extends LnBase {
  private readonly endpoints: LiveEndpoint[] = EPS.map((endpoint) => ({ ...endpoint, stream: new Stream(), drop: 0 }));
  private euOnly = true;
  /** Requests blocked today. */
  private blocked = 1284;

  constructor() {
    super(
      `
      :host { container-type: inline-size; }
      .card { padding: 14px; display: grid; gap: 14px; }
      .hd { justify-content: space-between; flex-wrap: wrap; }
      .pol { display: flex; align-items: center; gap: 8px; font-size: 12px; color: var(--_fg2); }
      .map { position: relative; display: grid; grid-template-columns: 150px minmax(50px, 1fr) minmax(0, 236px); align-items: center; }
      .map canvas.fx { position: absolute; inset: 0; width: 100%; height: 100%; }
      .src { position: relative; padding: 10px; border: 1px solid var(--_bd); border-radius: 10px; background: var(--_bg); display: grid; gap: 6px; }
      .src .ibx, .ep .ibx { width: 30px; height: 30px; border-radius: 8px; background: var(--_sunk); display: grid; place-items: center; color: var(--_fg2); }
      .src .ibx svg, .ep .ibx svg { width: 16px; height: 16px; }
      .src b { font-size: 12.5px; font-weight: 600; } .src small { font-size: 11px; color: var(--_fg3); }
      .eps { display: grid; gap: 8px; position: relative; }
      .ep { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 2px 8px; align-items: center; padding: 8px 10px; border: 1px solid var(--_bd); border-radius: 10px; background: var(--_bg); transition: opacity .3s, border-color .3s; }
      .ep b { font-size: 12.5px; font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
      .ep small { font-family: var(--_mono); font-size: 10.5px; color: var(--_fg3); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
      .ep .rt { font-family: var(--_mono); font-size: 11.5px; text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; }
      .ep.off { opacity: .55; }
      .ep.blk { border-style: dashed; }
      .stats { display: grid; grid-template-columns: repeat(4, 1fr); gap: 8px; }
      .stats div { border: 1px solid var(--_bd); border-radius: 9px; padding: 7px 9px; min-width: 0; }
      .stats small { display: block; font-size: 10.5px; color: var(--_fg3); white-space: nowrap; }
      .stats b { font-family: var(--_mono); font-size: 13px; font-weight: 500; font-variant-numeric: tabular-nums; }
      /* narrow: the region line wraps instead of being cut */
      @container (max-width: 470px) { .map { grid-template-columns: 76px minmax(16px, 1fr) minmax(0, 210px); } .src small, .src .ibx { display: none; } .ep small { white-space: normal; } .stats { grid-template-columns: 1fr 1fr; } }
      `,
      `<div class="card"><div class="hd"><div><span class="eb">AI egress</span><div class="ti">Model endpoints</div></div><label class="pol"><button class="sw" type="button" role="switch" aria-checked="true" data-a="eu" aria-label="EU-only routing"></button>EU-only routing</label></div>
        <div class="map"><canvas class="fx" aria-hidden="true"></canvas><div class="src"><span class="ibx">${icon("shield")}</span><b>AIOP egress</b><small>All model traffic leaves through this policy point</small></div><span></span>
        <div class="eps">${EPS.map((endpoint, index) => `<div class="ep" data-k="${index}"><b>${esc(endpoint.name)}</b><span class="rt"></span><small>${esc(endpoint.region)}</small><span class="pill st"></span></div>`).join("")}</div></div>
        <div class="stats"><div><small>Requests/min</small><b class="s0"></b></div><div><small>Response rate</small><b class="s1"></b></div><div><small>Blocked today</small><b class="s2"></b></div><div><small>EU residency</small><b class="s3"></b></div></div>
        <div class="sr" aria-live="polite"></div></div>`,
    );
  }

  protected override init(): void {
    const toggle = this.$<HTMLButtonElement>('[data-a="eu"]');
    toggle.addEventListener("click", () => {
      this.euOnly = !this.euOnly;
      toggle.setAttribute("aria-checked", String(this.euOnly));
      for (const endpoint of this.endpoints) endpoint.stream.ps = [];
      this.paint();
      this.$(".sr").textContent = this.euOnly
        ? "EU-only routing on. Requests to endpoints outside the EU are dropped."
        : "EU-only routing off. Requests may leave the EU.";
      this.emit<EgressPolicyDetail>("policy", { euOnly: this.euOnly });
    });

    this.paint();

    this.every(1000, () => {
      this.endpoints.forEach((endpoint, index) => {
        const base = EPS[index];
        endpoint.outbound = walk(endpoint.outbound, base.outbound, 0.15);
        endpoint.inbound = walk(endpoint.inbound, base.inbound, 0.15);
        endpoint.requests = Math.round(walk(endpoint.requests, base.requests, 0.1));
      });
      if (this.euOnly) this.blocked += Math.round(rand(0, 2.2));
      this.paint();
    });
  }

  private allowed(endpoint: Endpoint): boolean {
    return endpoint.inEu || !this.euOnly;
  }

  private paint(): void {
    let requests = 0;
    let inbound = 0;
    let inEu = 0;
    this.endpoints.forEach((endpoint, index) => {
      const card = this.$(`.ep[data-k="${index}"]`);
      const status = this.$(`.ep[data-k="${index}"] .st`);
      const ok = this.allowed(endpoint);
      card.classList.toggle("blk", !ok);
      this.$(`.ep[data-k="${index}"] .rt`).textContent = ok
        ? fmtRate(endpoint.outbound + endpoint.inbound)
        : `${endpoint.requests} tries/min`;
      let label = "Outside EU";
      let color = "var(--_warn)";
      if (!ok) {
        label = "Blocked";
        color = "var(--_bad)";
      } else if (endpoint.inEu) {
        label = endpoint.local ? "Local" : "EU";
        color = "var(--_ok)";
      }
      status.textContent = label;
      status.style.setProperty("--c", color);
      if (ok) {
        requests += endpoint.requests;
        inbound += endpoint.inbound;
        if (endpoint.inEu) inEu += endpoint.outbound + endpoint.inbound;
      }
    });
    const total = this.endpoints
      .filter((endpoint) => this.allowed(endpoint))
      .reduce((sum, endpoint) => sum + endpoint.outbound + endpoint.inbound, 0);
    this.$(".s0").textContent = fmtInt(requests);
    this.$(".s1").textContent = fmtRate(inbound);
    this.$(".s2").textContent = fmtInt(this.blocked);
    this.$(".s3").textContent = `${((inEu / total) * 100).toFixed(1)}%`;
  }

  protected override frame(_t: number, dt: number): boolean {
    const canvas = this.$<FxCanvas>("canvas.fx");
    const g = canvas._g;
    if (!g) return false;
    const palette = this.P;
    const source = rel(this.$(".src"), canvas);
    g.clearRect(0, 0, canvas._w ?? 0, canvas._h ?? 0);
    this.endpoints.forEach((endpoint, index) => {
      const target = rel(this.$(`.ep[data-k="${index}"]`), canvas);
      const p0: Point = [source.r, source.cy];
      const p3: Point = [target.l, target.cy];
      const bend = (p3[0] - p0[0]) * 0.55;
      const full = samplePath([p0, [p0[0] + bend, p0[1]], [p3[0] - bend, p3[1]], p3], 28);
      if (this.allowed(endpoint)) {
        strokePath(g, full, palette.bd2, 1.5);
        endpoint.stream.step(dt, full, endpoint.outbound, endpoint.inbound, 64, 0.8);
        endpoint.stream.draw(g, palette, full, this.dpr, 1, 2);
        return;
      }
      strokePath(g, full, palette.bd2, 1.5, [3, 4]);
      // blocked requests travel to a gate at 55 % of the link and stop there
      const cut = full.len * 0.55;
      const [gateX, gateY] = along(full, cut);
      const toGate: SampledPath = {
        len: cut,
        pts: [...full.pts.filter((sample) => sample[2] < cut), [gateX, gateY, cut]],
      };
      if (endpoint.stream.ps.some((particle) => particle.d >= cut - particle.v * dt)) endpoint.drop = 1;
      endpoint.stream.step(dt, toGate, Math.max(endpoint.outbound, 1.2), 0, 64, 1);
      endpoint.stream.draw(g, palette, toGate, this.dpr, 1, 0);
      endpoint.drop = Math.max(0, endpoint.drop - dt * 2);
      g.save();
      g.fillStyle = rgba(palette.bg);
      g.strokeStyle = rgba(mix(palette.bd2, palette.bad, 0.4 + endpoint.drop * 0.6));
      g.lineWidth = 1.5;
      g.beginPath();
      g.roundRect(gateX - 7, gateY - 7, 14, 14, 4);
      g.fill();
      g.stroke();
      g.strokeStyle = rgba(palette.bad);
      g.beginPath();
      g.moveTo(gateX - 3, gateY - 3);
      g.lineTo(gateX + 3, gateY + 3);
      g.moveTo(gateX + 3, gateY - 3);
      g.lineTo(gateX - 3, gateY + 3);
      g.stroke();
      g.restore();
    });
    return !reduced();
  }
}

define("ln-egress", LnEgress);

declare global {
  interface HTMLElementTagNameMap {
    "ln-egress": LnEgress;
  }
}

export { LnEgress };
