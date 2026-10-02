/**
 * <ln-threats> · Intrusion prevention
 * LumeSec Elements · Network · https://elements.lumesec.ai/components/network/threats
 *
 * A framework-free custom element. Importing this module registers the tag.
 * The React wrapper is ./ln-threats.tsx.
 *
 * Demo data: The attack sources and detections are invented and simulated; nothing can be set. It cannot show
 * your own data yet; use it as a template and replace the invented data before it shows anything real.
 */
import {
  LnBase,
  Stream,
  define,
  esc,
  fmtInt,
  icon,
  isoTime,
  reduced,
  rel,
  rgba,
  samplePath,
  strokePath,
  type FxCanvas,
  type Point,
} from "@/lib/lumesec/network";

/** Prevention mode: log everything, block high-severity detections, or block all. */
export type ThreatMode = "detect" | "high" | "all";

/** Detail of the `mode` event. */
export interface ThreatModeDetail {
  mode: ThreatMode;
}

/** Events fired by `<ln-threats>`. */
export interface LnThreatsEventMap {
  /** Fires when the mode changes: Detect only, Block high or Block all. */
  mode: CustomEvent<ThreatModeDetail>;
}

interface ThreatSource {
  ip: string;
  /** Country code. */
  country: string;
  category: string;
  signature: string;
  severity: "med" | "high";
  /** Attempt rate; drives the traffic in its lane. */
  rate: number;
}

/** A row of the recent detections table. */
interface Detection {
  /** Index of the source. */
  source: number;
  /** Time as HH:MM:SS. */
  time: string;
}

const THR_SRC: readonly ThreatSource[] = [
  {
    ip: "185.220.101.4",
    country: "DE",
    category: "Port scan",
    signature: "Horizontal TCP scan",
    severity: "med",
    rate: 3.2,
  },
  {
    ip: "45.95.147.12",
    country: "NL",
    category: "Brute force",
    signature: "SSH login brute force",
    severity: "high",
    rate: 2,
  },
  {
    ip: "103.152.18.7",
    country: "SG",
    category: "Exploit",
    signature: "Edge VPN path traversal attempt",
    severity: "high",
    rate: 1.1,
  },
];

const THR_MODES: Record<ThreatMode, string> = { detect: "Detect only", high: "Block high", all: "Block all" };

const isMode = (value: string | undefined): value is ThreatMode =>
  value === "detect" || value === "high" || value === "all";

/**
 * Intrusion detections at the gateway by source; depending on the mode, attempts stop at the shield or are logged
 * and let through.
 */
class LnThreats extends LnBase {
  private mode: ThreatMode = "high";
  /** Attempts blocked in the last 24 h. */
  private blockedCount = 3412;
  /** Attempts logged and let through in the last 24 h. */
  private loggedCount = 865;
  /** One traffic lane per source, up to the shield. */
  private readonly streams = THR_SRC.map(() => new Stream());
  /** Traffic let through from the shield to the site. */
  private readonly passStream = new Stream();
  /** Opacity of the red flash around the shield when a blocked attempt arrives. */
  private dropFlash = 0;
  /** Recent detections, newest first; one per source. */
  private readonly detections: Detection[] = [];
  /** Detections per source. */
  private readonly counts = THR_SRC.map((source) => Math.round(source.rate * 40));

  constructor() {
    super(
      `
      :host { container-type: inline-size; }
      .card { padding: 14px; display: grid; gap: 14px; }
      .hd { justify-content: space-between; flex-wrap: wrap; }
      .map { position: relative; display: grid; grid-template-columns: minmax(0, 160px) minmax(40px, 1fr) auto minmax(30px, .6fr) auto; align-items: center; }
      .map canvas.fx { position: absolute; inset: 0; width: 100%; height: 100%; }
      .srcs { display: grid; gap: 8px; position: relative; }
      .s { padding: 7px 9px; border: 1px solid var(--_bd); border-radius: 9px; background: var(--_bg); display: grid; gap: 1px; }
      .s b { font-family: var(--_mono); font-size: 11.5px; font-weight: 500; font-variant-numeric: tabular-nums; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
      .s small { font-size: 11px; color: var(--_fg3); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
      .sh { position: relative; width: 44px; height: 44px; border-radius: 12px; border: 1px solid var(--_bd2); background: var(--_bg); display: grid; place-items: center; box-shadow: var(--_shm); }
      .sh svg { width: 22px; height: 22px; }
      .hq { position: relative; padding: 8px 10px; border: 1px solid var(--_bd); border-radius: 9px; background: var(--_bg); font-size: 12px; font-weight: 600; white-space: nowrap; }
      .hq small { display: block; font-family: var(--_mono); font-weight: 400; font-size: 10.5px; color: var(--_fg3); }
      .stats { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; }
      .stats div { border: 1px solid var(--_bd); border-radius: 9px; padding: 7px 9px; min-width: 0; }
      .stats small { display: block; font-size: 10.5px; color: var(--_fg3); white-space: nowrap; }
      .stats b { font-family: var(--_mono); font-size: 13px; font-weight: 500; font-variant-numeric: tabular-nums; }
      .tbl { display: grid; }
      .t { display: grid; grid-template-columns: 58px minmax(0, 1fr) 110px 70px 48px; gap: 10px; align-items: center; padding: 7px 0; border-top: 1px solid var(--_bd3); font-size: 12px; }
      .t time, .t .ip, .t .n { font-family: var(--_mono); font-size: 11px; color: var(--_fg3); font-variant-numeric: tabular-nums; }
      .t .n { text-align: right; color: var(--_fg2); }
      .t .sg { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      @container (max-width: 480px) { .map { grid-template-columns: minmax(0, 120px) minmax(24px, 1fr) auto 16px auto; } .hq small { display: none; } .t { grid-template-columns: minmax(0, 1fr) 66px 40px; } .t time, .t .ip { display: none; } }
      `,
      `<div class="card"><div class="hd"><div><span class="eb">Security</span><div class="ti">Intrusion prevention</div></div><div class="seg" role="group" aria-label="Mode">${Object.entries(THR_MODES).map(([mode, label]) => `<button type="button" data-m="${mode}" aria-pressed="${mode === "high"}">${label}</button>`).join("")}</div></div>
        <div class="map"><canvas class="fx" aria-hidden="true"></canvas><div class="srcs">${THR_SRC.map((source, index) => `<div class="s" data-k="${index}"><b>${source.ip}</b><small>${source.country} · ${source.category}</small></div>`).join("")}</div><span></span><span class="sh" title="Edge Gateway inspection">${icon("shield")}</span><span></span><span class="hq">Main site<small>10.0.0.0/16</small></span></div>
        <div class="stats"><div><small>Blocked · 24 h</small><b class="s0"></b></div><div><small>Logged · 24 h</small><b class="s1"></b></div><div><small>Signatures</small><b class="s2">48,210</b></div></div>
        <div class="tbl" aria-live="polite"></div></div>`,
    );
  }

  /** True when the current mode blocks attempts from this source. */
  private blocks(source: ThreatSource): boolean {
    return this.mode === "all" || (this.mode === "high" && source.severity === "high");
  }

  protected override init(): void {
    this.$(".seg").addEventListener("click", (event) => {
      const button = event.target instanceof Element ? event.target.closest<HTMLButtonElement>("button") : null;
      if (!button || !isMode(button.dataset.m)) return;
      this.mode = button.dataset.m;
      for (const other of this.$$(".seg button")) other.setAttribute("aria-pressed", String(other === button));
      for (const stream of this.streams) stream.ps = [];
      this.paint();
      this.emit<ThreatModeDetail>("mode", { mode: this.mode });
    });

    for (let k = 0; k < 4; k++) this.hit(true);
    this.paint();

    this.every(1100, () => {
      this.hit(false);
      this.paint();
    });
  }

  /** Record a detection from a random source; `silent` backfills the table at one-minute intervals. */
  private hit(silent: boolean): void {
    const index = (Math.random() * THR_SRC.length) | 0;
    this.counts[index]++;
    if (this.blocks(THR_SRC[index])) this.blockedCount += 1;
    else this.loggedCount += 1;
    const previous = this.detections.findIndex((detection) => detection.source === index);
    if (previous >= 0) this.detections.splice(previous, 1);
    const ago = silent ? 60000 * (4 - this.detections.length) : 0;
    this.detections.unshift({ source: index, time: isoTime(new Date(Date.now() - ago)) });
  }

  private paint(): void {
    this.$(".s0").textContent = fmtInt(this.blockedCount);
    this.$(".s1").textContent = fmtInt(this.loggedCount);
    this.$(".tbl").innerHTML = this.detections
      .slice(0, 3)
      .map((detection) => {
        const source = THR_SRC[detection.source];
        const blocked = this.blocks(source);
        const pill = `<span class="pill" style="--c:${blocked ? "var(--_bad)" : "var(--_warn)"}">${blocked ? "Blocked" : "Logged"}</span>`;
        return `<div class="t"><time>${detection.time}</time><span class="sg">${esc(source.signature)}</span><span class="ip">${source.ip}</span>${pill}<span class="n">${fmtInt(this.counts[detection.source])}×</span></div>`;
      })
      .join("");
  }

  protected override frame(_t: number, dt: number): boolean {
    const canvas = this.$<FxCanvas>("canvas.fx");
    const g = canvas._g;
    if (!g) return false;
    const palette = this.P;
    const shield = rel(this.$(".sh"), canvas);
    const site = rel(this.$(".hq"), canvas);
    g.clearRect(0, 0, canvas._w ?? 0, canvas._h ?? 0);
    let passing = 0;
    THR_SRC.forEach((source, index) => {
      const box = rel(this.$(`.s[data-k="${index}"]`), canvas);
      const p0: Point = [box.r, box.cy];
      const p3: Point = [shield.l - 3, shield.cy];
      const bend = (p3[0] - p0[0]) * 0.55;
      const path = samplePath([p0, [p0[0] + bend, p0[1]], [p3[0] - bend, p3[1]], p3], 24);
      const blocked = this.blocks(source);
      const stream = this.streams[index];
      strokePath(g, path, palette.bd2, 1.5, [3, 4]);
      if (blocked && stream.ps.some((particle) => particle.d >= path.len - particle.v * dt)) this.dropFlash = 1;
      if (!blocked) passing += source.rate;
      stream.step(dt, path, source.rate, 0, 58);
      stream.draw(g, palette, path, this.dpr, 1, 0);
    });
    const inner = samplePath([[shield.r + 3, shield.cy], [site.l, site.cy]], 2);
    strokePath(g, inner, palette.bd2, 1.5);
    this.passStream.step(dt, inner, passing, 0, 58);
    this.passStream.draw(g, palette, inner, this.dpr, 1, 0);
    this.dropFlash = Math.max(0, this.dropFlash - dt * 2.4);
    if (this.dropFlash > 0) {
      g.save();
      g.globalAlpha = this.dropFlash * 0.85;
      g.strokeStyle = rgba(palette.bad);
      g.lineWidth = 1.5;
      g.beginPath();
      g.roundRect(shield.x - 4, shield.y - 4, shield.w + 8, shield.h + 8, 15);
      g.stroke();
      g.restore();
    }
    return !reduced();
  }
}

define("ln-threats", LnThreats);

declare global {
  interface HTMLElementTagNameMap {
    "ln-threats": LnThreats;
  }
}

export { LnThreats };
