/**
 * <sv-service-card> · Service card
 * LumeSec Elements · Service Map · https://elements.lumesec.ai/components/service-map/service-card
 *
 * A framework-free custom element. Importing this module registers the tag.
 * The React wrapper is ./sv-service-card.tsx.
 *
 * Demo data: The service, ports and counts come from the demo inventory and the request rate and latency are
 * simulated; only `svc` (a demo service id) chooses which demo service is shown. It cannot show your own data
 * yet; use it as a template and replace the invented data before it shows anything real.
 */
import {
  Base,
  INFRA,
  define,
  exposure,
  exposureColor,
  fmtRps,
  hostOf,
  icon,
  rand,
  reduced,
  sparkPath,
  statusColor,
  svcOf,
  walk,
  type PortBinding,
  type Service,
} from "@/lib/lumesec/service";

/** Detail of `restart`. */
export interface SvServiceCardRestartDetail {
  /** Service id, for example `api-1`. */
  service: string;
}

/** Events fired by `<sv-service-card>`. */
export interface SvServiceCardEventMap {
  /** A restart finished, with the service id. */
  restart: CustomEvent<SvServiceCardRestartDetail>;
}

/** Service shown when `svc` is missing or unknown. */
const DEFAULT_SERVICE = "api-1";

/** Samples in the sparkline, one per second. */
const SAMPLES = 60;

/** Typical p95 latency in ms; the simulated latency walks around it. */
const LATENCY = 18;

/** Port and exposure tags of one listening port. */
const portTags = (p: PortBinding): string =>
  `<span class="port">${p.p}/tcp</span>` +
  `<span class="pill" style="--c:${exposureColor(p.bind)}">${exposure(p.bind)}${p.tls ? " · TLS" : ""}</span>`;

const STYLE = `
      .card { padding: 14px; display: grid; gap: 12px; }
      .hd .tx { flex: 1; min-width: 0; } .hd b { display: block; font-size: 14px; font-weight: 600; } .hd .sub { font-family: var(--_mono); font-size: 11.5px; }
      .ports { display: flex; gap: 6px; flex-wrap: wrap; align-items: center; }
      .big { display: flex; align-items: baseline; gap: 8px; } .big b { font-family: var(--_mono); font-size: 24px; font-weight: 500; letter-spacing: -.02em; font-variant-numeric: tabular-nums; } .big span { font-size: 12px; color: var(--_muted); }
      svg.spk { width: 100%; height: 48px; display: block; } .spk .l { fill: none; stroke: var(--_fg2); stroke-width: 1.5; } .spk .a { fill: color-mix(in srgb, var(--_fg2) 9%, transparent); } .spk .hd2 { fill: var(--_accent); }
      .kv { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; } .kv div { border: 1px solid var(--_bd); border-radius: 9px; padding: 6px 9px; } .kv small { display: block; font-size: 11px; color: var(--_muted); } .kv b { font-family: var(--_mono); font-size: 13px; font-weight: 500; font-variant-numeric: tabular-nums; }
      .ft { display: flex; gap: 8px; justify-content: flex-end; } .ft .btn[aria-disabled="true"] { opacity: .5; cursor: default; } .ft .btn[aria-disabled="true"]:active { transform: none; }
      `;

const TEMPLATE = `<div class="card"><div class="hd"><span class="ibx"></span><span class="tx"><b class="nm"></b><span class="sub hs"></span></span><span class="pill st"></span></div>
        <div class="ports"></div><div class="big"><b class="v"></b><span>requests in, last 60 s</span></div><svg class="spk" viewBox="0 0 300 48" preserveAspectRatio="none" aria-hidden="true"><path class="a"/><path class="l"/><circle class="hd2" r="2.5"/></svg>
        <div class="kv"><div><small>Consumers</small><b class="c1"></b></div><div><small>Depends on</small><b class="c2"></b></div><div><small>p95 latency</small><b class="c3"></b></div></div>
        <div class="ft"><button class="btn" type="button" data-a="restart">${icon("refresh")}Restart</button></div><span class="sr" aria-live="polite"></span></div>`;

/**
 * Card for one demo service with ports, exposure, a 60-second request-rate sparkline, consumer and dependency
 * counts, and a restart.
 */
class SvServiceCard extends Base {
  /** The service shown; set on first connect. */
  private service: Service | null = null;
  /** Base request rate in req/s: the sum of the inbound demo edges, or 5. */
  private baseRate = 0;
  /** Request rates of the last 60 s, oldest first. */
  private rates: number[] = [];
  /** Simulated p95 latency in ms. */
  private latency = LATENCY;
  /** A restart is running. */
  private restarting = false;

  constructor() {
    super(STYLE, TEMPLATE);
  }

  /**
   * Service id from the demo inventory, for example `api-1`, `pg`, `redis` or `infer`. Unknown ids fall back
   * to `api-1`. Read once on first connect.
   */
  get svc(): string {
    return this.getAttribute("svc") ?? "";
  }
  set svc(value: string) {
    this.setAttribute("svc", value);
  }

  protected override init(): void {
    const s = svcOf(this.getAttribute("svc") || DEFAULT_SERVICE) || svcOf(DEFAULT_SERVICE);
    if (!s) return;
    this.service = s;
    const host = hostOf(s.host);
    this.$(".ibx").innerHTML = icon(s.type);
    this.$(".nm").textContent = s.name;
    this.$(".hs").textContent = `${host?.name ?? ""} · ${host?.ip ?? ""} · ${s.ver || ""}`;
    this.$(".ports").innerHTML = s.ports.map(portTags).join("");
    const inbound = INFRA.edges.filter(([, to]) => to === s.id);
    const outbound = INFRA.edges.filter(([from]) => from === s.id);
    // a service without inbound edges idles around 5 req/s
    this.baseRate = inbound.reduce((sum, [, , , , rps]) => sum + rps, 0) || 5;
    this.rates = Array.from({ length: SAMPLES }, () => this.baseRate * rand(0.85, 1.15));
    this.$(".c1").textContent = String(inbound.length);
    this.$(".c2").textContent = String(outbound.length);
    this.$('[data-a="restart"]').addEventListener("click", () => this.restart());
    this.paint();
    this.every(1000, () => this.updateRates());
  }

  /** Live demo data: a new rate sample (0 while restarting) and a new latency, every second. */
  private updateRates(): void {
    this.rates.shift();
    this.rates.push(this.restarting ? 0 : walk(this.rates.at(-1) || this.baseRate, this.baseRate, 0.1));
    this.latency = walk(this.latency, LATENCY, 0.1);
    this.paint();
  }

  private paint(): void {
    const status = this.$(".st");
    status.style.setProperty("--c", statusColor(this.restarting ? "off" : "ok"));
    status.textContent = this.restarting ? "Restarting" : "Running";
    const current = this.rates.at(-1) ?? 0;
    this.$(".v").textContent = this.restarting ? "—" : fmtRps(current);
    this.$(".c3").textContent = this.restarting ? "—" : `${Math.round(this.latency)} ms`;
    // 20 % headroom above the highest sample
    const max = Math.max(...this.rates) * 1.2 || 1;
    const d = sparkPath(this.rates, 300, 48, max, 2);
    this.$<SVGPathElement>(".spk .l").setAttribute("d", d);
    this.$<SVGPathElement>(".spk .a").setAttribute("d", `${d} L300,48 L0,48 Z`);
    const head = this.$<SVGCircleElement>(".spk .hd2");
    head.setAttribute("cx", "300");
    head.setAttribute("cy", String(48 - 2 - (current / max) * 44));
  }

  /**
   * Simulates a restart: the status shows Restarting and the rate drops to zero for 2.2 s, then `restart` fires.
   * Does nothing while a restart runs. The button is `aria-disabled` meanwhile, not `disabled`, so it keeps the focus.
   */
  restart(): void {
    const service = this.service;
    if (!service || this.restarting) return;
    const button = this.$<HTMLButtonElement>('[data-a="restart"]');
    button.setAttribute("aria-disabled", "true");
    this.restarting = true;
    this.paint();
    this.$(".sr").textContent = `Restarting ${service.name}`;
    setTimeout(
      () => {
        this.restarting = false;
        button.removeAttribute("aria-disabled");
        this.paint();
        this.$(".sr").textContent = `${service.name} is running`;
        this.emit<SvServiceCardRestartDetail>("restart", { service: service.id });
      },
      reduced() ? 50 : 2200,
    );
  }
}

define("sv-service-card", SvServiceCard);

declare global {
  interface HTMLElementTagNameMap {
    "sv-service-card": SvServiceCard;
  }
}

export { SvServiceCard };
