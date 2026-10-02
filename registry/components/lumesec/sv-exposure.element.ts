/**
 * <sv-exposure> · Reachable from the Internet
 * LumeSec Elements · Service Map · https://elements.lumesec.ai/components/service-map/exposure
 *
 * A framework-free custom element. Importing this module registers the tag.
 * The React wrapper is ./sv-exposure.tsx.
 *
 * Demo data: The five endpoints, their reasons and their traffic are hard-coded; nothing can be set. It cannot
 * show your own data yet; use it as a template and replace the invented data before it shows anything real.
 */
import {
  Base,
  Stream,
  define,
  esc,
  icon,
  reduced,
  rel,
  rgba,
  samplePath,
  strokePath,
  type ControlPoints,
  type FxCanvas,
  type Point,
  type RGB,
  type RelativeBox,
} from "@/lib/lumesec/service";

/** Detail of `change`: an endpoint was opened or blocked at the edge firewall. `sv-shell` queues these. */
export interface SvExposureChangeDetail {
  action: "open-port" | "close-port";
  /** Host id, for example `edge-01`. */
  host: string;
  port: number;
}

/** Events fired by `<sv-exposure>`. */
export interface SvExposureEventMap {
  /** An endpoint was opened or blocked, with its host id and port. */
  change: CustomEvent<SvExposureChangeDetail>;
}

/** A port the edge firewall decides on. */
interface Endpoint {
  /** Host id. */
  host: string;
  port: number;
  /** What listens on the port. */
  service: string;
  /** Reachable from the Internet. */
  open: boolean;
  /** Why the port is open or blocked. */
  reason: string;
}

/** An endpoint with its traffic and the phase of its blocked-attempt flash. */
interface LiveEndpoint extends Endpoint {
  stream: Stream;
  /** Flash phase 0..1; the firewall flashes during the first quarter. */
  flash: number;
}

const EXPOSED: readonly Endpoint[] = [
  { host: "edge-01", port: 443, service: "Reverse proxy", open: true, reason: "HTTPS · all public routes" },
  { host: "edge-01", port: 80, service: "Reverse proxy", open: true, reason: "Redirects to HTTPS" },
  { host: "cache-01", port: 6379, service: "Redis", open: false, reason: "Listens on 0.0.0.0 · blocked at the edge" },
  {
    host: "app-01",
    port: 5005,
    service: "java debug agent",
    open: false,
    reason: "Unexpected port · blocked at the edge",
  },
  { host: "edge-01", port: 22, service: "SSH", open: false, reason: "Admin VPN only" },
];

/** HTTPS and HTTP are served by the reverse proxy; any other open port is directly exposed. */
const isProxyPort = (port: number): boolean => port === 443 || port === 80;

/** Demo traffic through an open port in Mb/s: toward the host and back to the Internet. */
const trafficOf = (port: number): [down: number, up: number] => {
  if (port === 443) return [120, 80];
  if (port === 80) return [6, 2];
  return [3, 2];
};

/** S-curve from `a` to `z` that leaves and arrives horizontally. */
const sCurve = (a: Point, z: Point): ControlPoints => {
  const m = (z[0] - a[0]) * 0.55;
  return [a, [a[0] + m, a[1]], [z[0] - m, z[1]], z];
};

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

function pillColor(open: boolean, risk: boolean): string {
  if (risk) return "var(--_bad)";
  return open ? "var(--_ok)" : "var(--_muted)";
}

function pillLabel(open: boolean, risk: boolean): string {
  if (!open) return "Blocked";
  return risk ? "Exposed" : "Open";
}

function endpointButton(x: Endpoint, k: number): string {
  const risk = x.open && !isProxyPort(x.port);
  const state = x.open ? "open to the Internet" : "blocked";
  const note = risk ? "Directly reachable, bypasses the reverse proxy" : x.reason;
  const label = `${x.host} port ${x.port}, ${state}. Toggle.`;
  return (
    `<button class="ep${risk ? " risk" : ""}" type="button" data-k="${k}" aria-pressed="${x.open}" aria-label="${label}">` +
    `<b>${x.host}:${x.port}</b>` +
    `<span class="pill" style="--c:${pillColor(x.open, risk)}">${pillLabel(x.open, risk)}</span>` +
    `<small>${esc(x.service)} · ${esc(note)}</small></button>`
  );
}

function summary(open: number, risky: number): string {
  if (!risky) return `<b>${open} ports</b> reachable from the Internet, all on the reverse proxy.`;
  const plural = risky > 1;
  const pronoun = plural ? "them" : "it";
  return (
    `<b>${risky} port${plural ? "s" : ""} exposed directly.</b> ` +
    `Close ${pronoun} or put ${pronoun} behind the reverse proxy.`
  );
}

const STYLE = `
      :host { container-type: inline-size; }
      .card { padding: 14px; display: grid; gap: 12px; }
      .map { position: relative; display: grid; grid-template-columns: auto minmax(30px, 1fr) auto minmax(30px, .8fr) minmax(0, 260px); align-items: center; }
      .map canvas.fx { position: absolute; inset: 0; width: 100%; height: 100%; }
      .inet, .fw { position: relative; display: grid; justify-items: center; gap: 4px; padding: 8px 10px; border: 1px solid var(--_bd); border-radius: 10px; background: var(--_bg); font-size: 11.5px; font-weight: 600; }
      .inet { border-style: dashed; } .inet .ic, .fw .ic { width: 18px; height: 18px; }
      .eps { position: relative; display: grid; gap: 6px; }
      .ep { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 2px 8px; align-items: center; padding: 6px 9px; border: 1px solid var(--_bd); border-radius: 8px; background: var(--_bg); font-size: 12px; text-align: left; width: 100%; }
      .ep b { font-family: var(--_mono); font-size: 11.5px; font-weight: 500; } .ep small { grid-column: 1 / -1; font-size: 11px; color: var(--_muted); text-wrap: pretty; }
      .ep.risk { border-color: color-mix(in srgb, var(--_bad) 60%, var(--_bd)); }
      .sum { font-size: 12.5px; } .sum b { font-weight: 600; }
      @container (max-width: 480px) { .map { grid-template-columns: auto 20px auto 20px minmax(0, 1fr); } .inet span.t, .fw span.t { display: none; } }
      `;

const TEMPLATE = `<div class="card"><div><span class="eb">Exposure</span><div class="ti">Reachable from the Internet</div></div>
        <div class="map"><canvas class="fx" aria-hidden="true"></canvas><span class="inet"><span class="ic">${icon("internet")}</span><span class="t">Internet</span></span><span></span><span class="fw"><span class="ic">${icon("shield")}</span><span class="t">Edge firewall</span></span><span></span><div class="eps"></div></div>
        <div class="sum" aria-live="polite"></div></div>`;

/**
 * What the edge firewall lets through from the Internet. Endpoints toggle open or blocked; open ports outside the
 * reverse proxy are flagged.
 */
class SvExposure extends Base {
  /** The element's own copy of the demo endpoints. */
  private readonly endpoints: LiveEndpoint[] = EXPOSED.map((x) => ({ ...x, stream: new Stream(), flash: 0 }));
  /** Requests from the Internet arriving at the firewall. */
  private readonly inboundStream = new Stream();

  constructor() {
    super(STYLE, TEMPLATE);
  }

  protected override init(): void {
    this.$(".eps").addEventListener("click", (e) => {
      const button = e.target instanceof Element ? e.target.closest<HTMLButtonElement>(".ep") : null;
      if (!button) return;
      const x = this.endpoints[Number(button.dataset.k)];
      // HTTPS carries every public route and cannot be blocked
      if (x.port === 443) return;
      x.open = !x.open;
      x.stream.ps = [];
      this.keepFocus(() => this.paint());
      this.emit<SvExposureChangeDetail>("change", {
        action: x.open ? "open-port" : "close-port",
        host: x.host,
        port: x.port,
      });
    });
    this.paint();
  }

  private paint(): void {
    this.$(".eps").innerHTML = this.endpoints.map((x, k) => endpointButton(x, k)).join("");
    const open = this.endpoints.filter((x) => x.open);
    const risky = open.filter((x) => !isProxyPort(x.port));
    this.$(".sum").innerHTML = summary(open.length, risky.length);
    this.kick();
  }

  protected override frame(_t: number, dt: number): boolean {
    const canvas = this.$<FxCanvas>("canvas.fx");
    const g = canvas._g;
    if (!g) return false;
    const palette = this.P;
    const inet = rel(this.$(".inet"), canvas);
    const firewall = rel(this.$(".fw"), canvas);
    g.clearRect(0, 0, canvas._w ?? 0, canvas._h ?? 0);
    strokePath(g, samplePath([[inet.r, inet.cy], [firewall.l, firewall.cy]], 2), palette.bd2, 1.5);
    const inboundPath = samplePath([[inet.r, inet.cy], [firewall.l - 3, firewall.cy]], 2);
    this.inboundStream.step(dt, inboundPath, 60, 0, 70);
    this.inboundStream.draw(g, palette, inboundPath, this.dpr, 1, 0);
    this.$$(".ep").forEach((el, k) => {
      const x = this.endpoints[k];
      const box = rel(el, canvas);
      const path = samplePath(sCurve([firewall.r, firewall.cy], [box.l, box.cy]), 22);
      strokePath(g, path, x.open ? palette.bd2 : palette.bd, 1.3, x.open ? [] : [2, 4]);
      if (x.open) {
        const [down, up] = trafficOf(x.port);
        x.stream.step(dt, path, down, up, 66);
        x.stream.draw(g, palette, path, this.dpr, 1, 2);
      } else if (x.port !== 22 && !reduced()) {
        // blocked attempts flash on the firewall, each port at its own pace; SSH (admin VPN only) stays quiet
        x.flash = (x.flash + dt * (0.6 + k * 0.17)) % 1;
        if (x.flash < 0.25) strokeOutline(g, palette.bad, firewall, 3, 12, 0.6 * (1 - x.flash / 0.25));
      }
    });
    return !reduced();
  }
}

define("sv-exposure", SvExposure);

declare global {
  interface HTMLElementTagNameMap {
    "sv-exposure": SvExposure;
  }
}

export { SvExposure };
