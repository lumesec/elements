/**
 * <ln-vpn> · VPN tunnels
 * LumeSec Elements · Network · https://elements.lumesec.ai/components/network/vpn
 *
 * A framework-free custom element. Importing this module registers the tag.
 * The React wrapper is ./ln-vpn.tsx.
 *
 * Demo data: The tunnels, their rates, latency and uptime are invented and simulated; nothing can be set. It
 * cannot show your own data yet; use it as a template and replace the invented data before it shows anything
 * real.
 */
import {
  LnBase,
  Stream,
  define,
  esc,
  fmtDur,
  fmtRate,
  now,
  reduced,
  rel,
  rgba,
  samplePath,
  strokePath,
  walk,
  type FxCanvas,
  type Palette,
} from "@/lib/lumesec/network";

/** Events fired by `<ln-vpn>`. */
export interface LnVpnEventMap {
  /**
   * Fires with `up: false` as soon as a tunnel is switched off, and with `up: true` when a tunnel switched on has
   * finished key negotiation (1.8 s).
   */
  tunnel: CustomEvent<{ site: string; up: boolean }>;
}

/** Download and upload rate in Mb/s. */
type Rates = [down: number, up: number];

/** A built-in site-to-site tunnel. */
interface TunnelSpec {
  /** Remote site. */
  site: string;
  /** Protocol and cipher. */
  cipher: string;
  /** Typical download rate in Mb/s. */
  down: number;
  /** Typical upload rate in Mb/s. */
  up: number;
  /** Latency to the remote site in ms. */
  ms: number;
  /** Switched on at start. */
  on: boolean;
}

/** Tunnel state: up, negotiating keys after being switched on, or down. */
type TunnelState = "up" | "connecting" | "down";

/** A tunnel row and its live state. */
interface Tunnel {
  site: string;
  cipher: string;
  /** Rates the live values drift around. */
  base: Rates;
  rates: Rates;
  ms: number;
  on: boolean;
  state: TunnelState;
  /** The switch button. */
  toggle: HTMLButtonElement;
  /** The status line under the row. */
  meta: HTMLElement;
  /** The gap between the two ends, where the tunnel is drawn. */
  line: HTMLElement;
  stream: Stream;
  /** Seconds the tunnel has been up. */
  since: number;
}

const TUNNELS: readonly TunnelSpec[] = [
  { site: "Frankfurt DC", cipher: "IPsec · AES-256-GCM", down: 35, up: 48, ms: 12.4, on: true },
  { site: "Munich Office", cipher: "WireGuard", down: 18, up: 9, ms: 6.2, on: true },
  { site: "Zurich · Partner", cipher: "IPsec · AES-256-GCM", down: 4, up: 2, ms: 9.8, on: false },
];

/** Site-to-site VPN tunnels with protocol, rates, latency and uptime; switching a tunnel off drains its traffic at once. */
class LnVpn extends LnBase {
  private tunnels: Tunnel[] = [];

  constructor() {
    super(`
      :host { container-type: inline-size; }
      .card { padding: 14px; display: grid; gap: 10px; }
      .rows { position: relative; display: grid; gap: 8px; }
      .rows canvas.fx { position: absolute; inset: 0; width: 100%; height: 100%; }
      .r { position: relative; display: grid; grid-template-columns: minmax(0, 1fr) minmax(40px, 1fr) minmax(0, 1fr) auto; gap: 10px; align-items: center; padding: 10px 12px; border: 1px solid var(--_bd); border-radius: 10px; }
      .e b { display: block; font-size: 12.5px; font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
      .e small { font-family: var(--_mono); font-size: 10.5px; color: var(--_fg3); white-space: nowrap; }
      .e.rgt { text-align: right; }
      .r .meta { grid-column: 1 / -1; display: flex; gap: 14px; flex-wrap: wrap; font-family: var(--_mono); font-size: 11px; color: var(--_fg3); font-variant-numeric: tabular-nums; }
      .r .meta b { color: var(--_fg2); font-weight: 500; }
      /* narrow: a shorter tunnel line leaves the site names room */
      @container (max-width: 440px) { .r { grid-template-columns: minmax(0, 1fr) 36px minmax(0, 1fr) auto; gap: 8px 6px; } }
      `, `<div class="card"><div class="hd"><div><span class="eb">VPN</span><div class="ti">Site-to-site tunnels</div></div></div><div class="rows"><canvas class="fx" aria-hidden="true"></canvas></div></div>`);
  }

  protected override init(): void {
    const rows = this.$(".rows");
    this.tunnels = TUNNELS.map((spec, k) => {
      const row = document.createElement("div");
      row.className = "r";
      row.innerHTML = `<div class="e"><b>Main site</b><small>10.0.0.0/16</small></div><span class="ln"></span><div class="e rgt"><b>${esc(spec.site)}</b><small>10.${8 + k}.0.0/16</small></div><button class="sw" type="button" role="switch" aria-checked="${spec.on}" aria-label="Tunnel to ${esc(spec.site)}"></button><div class="meta"></div>`;
      rows.append(row);
      const tunnel: Tunnel = {
        site: spec.site,
        cipher: spec.cipher,
        base: [spec.down, spec.up],
        rates: spec.on ? [spec.down, spec.up] : [0, 0],
        ms: spec.ms,
        on: spec.on,
        state: spec.on ? "up" : "down",
        toggle: row.querySelector<HTMLButtonElement>(".sw")!,
        meta: row.querySelector<HTMLElement>(".meta")!,
        line: row.querySelector<HTMLElement>(".ln")!,
        stream: new Stream(),
        // demo uptimes of 6 d 4 h and 4 d 4 h for the tunnels that start up
        since: spec.on ? 86400 * (6 - k * 2) + 3600 * 4 : 0,
      };
      tunnel.toggle.addEventListener("click", () => this.flip(tunnel));
      return tunnel;
    });
    this.paint();
    this.every(1000, () => {
      for (const tunnel of this.tunnels) {
        if (tunnel.state !== "up") continue;
        tunnel.rates = [walk(tunnel.rates[0], tunnel.base[0], 0.3), walk(tunnel.rates[1], tunnel.base[1], 0.3)];
        tunnel.since += 1;
      }
      this.paint();
    });
  }

  /** Switch a tunnel off at once, or on after key negotiation. */
  private flip(tunnel: Tunnel): void {
    tunnel.on = !tunnel.on;
    tunnel.toggle.setAttribute("aria-checked", String(tunnel.on));
    if (tunnel.on) {
      tunnel.state = "connecting";
      this.paint();
      setTimeout(
        () => {
          // switched off again while negotiating
          if (!tunnel.on) return;
          tunnel.state = "up";
          tunnel.since = 0;
          tunnel.rates = [...tunnel.base];
          this.paint();
          this.emit<{ site: string; up: boolean }>("tunnel", { site: tunnel.site, up: true });
        },
        reduced() ? 50 : 1800,
      );
    } else {
      tunnel.state = "down";
      tunnel.rates = [0, 0];
      this.paint();
      this.emit<{ site: string; up: boolean }>("tunnel", { site: tunnel.site, up: false });
    }
  }

  private metaMarkup(tunnel: Tunnel): string {
    const { state, rates } = tunnel;
    const color = state === "up" ? "var(--_ok)" : state === "connecting" ? "var(--_warn)" : "var(--_fg4)";
    const label = state === "up" ? "Up" : state === "connecting" ? "Negotiating keys…" : "Down";
    const live =
      state === "up"
        ? `<span>↓ <b>${fmtRate(rates[0])}</b></span><span>↑ <b>${fmtRate(rates[1])}</b></span><span><b>${tunnel.ms.toFixed(1)}</b> ms</span><span>up <b>${fmtDur(tunnel.since)}</b></span>`
        : "";
    return `<span class="pill" style="--c:${color}">${label}</span><span>${esc(tunnel.cipher)}</span>${live}`;
  }

  private paint(): void {
    for (const tunnel of this.tunnels) tunnel.meta.innerHTML = this.metaMarkup(tunnel);
    // reduced motion stops the loop; this draws the tunnels once after each change
    this.kick();
  }

  /** A padlock in the middle of the tunnel, on a patch of the card colour. */
  private drawLock(ctx: CanvasRenderingContext2D, palette: Palette, x: number, y: number, up: boolean): void {
    ctx.fillStyle = rgba(palette.bg);
    ctx.fillRect(x - 7, y - 7, 14, 14);
    ctx.strokeStyle = rgba(up ? palette.fg2 : palette.fg4);
    ctx.lineWidth = 1.3;
    ctx.strokeRect(x - 4.5, y - 1, 9, 6.5);
    ctx.beginPath();
    ctx.arc(x, y - 1, 3, Math.PI, 0);
    ctx.stroke();
  }

  protected override frame(_t: number, dt: number): boolean {
    const canvas = this.$<FxCanvas>("canvas.fx");
    const ctx = canvas._g;
    if (!ctx) return false;
    const palette = this.P;
    ctx.clearRect(0, 0, canvas._w ?? 0, canvas._h ?? 0);
    for (const tunnel of this.tunnels) {
      const line = rel(tunnel.line, canvas);
      const y = line.cy;
      if (tunnel.state === "connecting") {
        // marching dots while keys are negotiated
        ctx.strokeStyle = rgba(palette.warn);
        ctx.lineWidth = 1.5;
        ctx.setLineDash([2, 4]);
        ctx.lineDashOffset = -now() * 20;
        ctx.beginPath();
        ctx.moveTo(line.l, y);
        ctx.lineTo(line.r, y);
        ctx.stroke();
        ctx.setLineDash([]);
        continue;
      }
      const up = tunnel.state === "up";
      const path = samplePath([[line.l, y], [line.r, y]], 2);
      strokePath(ctx, path, up ? palette.bd2 : palette.bd, 1.5, up ? [] : [2, 4]);
      this.drawLock(ctx, palette, line.cx, y, up);
      tunnel.stream.step(dt, path, tunnel.rates[0], tunnel.rates[1], 50);
      tunnel.stream.draw(ctx, palette, path, this.dpr, 1, 2.2);
    }
    return !reduced();
  }
}

define("ln-vpn", LnVpn);

declare global {
  interface HTMLElementTagNameMap {
    "ln-vpn": LnVpn;
  }
}

export { LnVpn };
