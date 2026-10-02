/**
 * <ln-wan> · WAN failover
 * LumeSec Elements · Network · https://elements.lumesec.ai/components/network/wan
 *
 * A framework-free custom element. Importing this module registers the tag.
 * The React wrapper is ./ln-wan.tsx.
 *
 * Demo data: The two uplinks, their rates, latency and the failover are invented and simulated; nothing can be
 * set. It cannot show your own data yet; use it as a template and replace the invented data before it shows
 * anything real.
 */
import {
  LnBase,
  Stream,
  define,
  fmtRate,
  icon,
  isoTime,
  reduced,
  rel,
  samplePath,
  statusColor,
  strokePath,
  walk,
  type FxCanvas,
  type Point,
} from "@/lib/lumesec/network";

/** One of the two uplinks. */
export type LnWanUplink = "wan1" | "wan2";

/** Events fired by `<ln-wan>`. */
export interface LnWanEventMap {
  /**
   * Traffic has moved: to `wan2` 2.4 s after an outage is simulated, back to `wan1` 1.8 s after Restore WAN 1 is
   * pressed.
   */
  failover: CustomEvent<{ active: LnWanUplink }>;
}

/** Download and upload rate in Mb/s. */
type Rates = [down: number, up: number];

/** Index of an uplink: 0 is WAN 1 (fibre), 1 is WAN 2 (LTE). */
type UplinkIndex = 0 | 1;

/** Two WAN uplinks and the failover between them: the active link carries traffic pixels, the standby waits on a dashed line. */
class LnWan extends LnBase {
  /** Whether each uplink answers. */
  private readonly answering: [boolean, boolean] = [true, true];
  /** The uplink that carries the traffic. */
  private active: UplinkIndex = 0;
  /** Current rates per uplink. */
  private rates: [Rates, Rates] = [
    [420, 64],
    [0, 0],
  ];
  private readonly streams: [Stream, Stream] = [new Stream(), new Stream()];
  /** Latency per uplink in ms. */
  private latency: [number, number] = [8.1, 31];

  constructor() {
    super(`
      .card { padding: 14px; display: grid; gap: 14px; }
      .hd { justify-content: space-between; flex-wrap: wrap; }
      .map { position: relative; display: grid; grid-template-columns: minmax(0, 1fr) minmax(60px, .8fr) auto; align-items: center; gap: 0; }
      .map canvas.fx { position: absolute; inset: 0; width: 100%; height: 100%; }
      .wans { display: grid; gap: 10px; position: relative; }
      .w { display: grid; grid-template-columns: 30px minmax(0, 1fr); gap: 4px 10px; align-items: center; padding: 9px 10px; border: 1px solid var(--_bd); border-radius: 10px; background: var(--_bg); transition: border-color .3s, opacity .3s; }
      .w .ibx { grid-row: span 2; width: 30px; height: 30px; border-radius: 8px; background: var(--_sunk); display: grid; place-items: center; color: var(--_fg2); }
      .w .ibx svg { width: 17px; height: 17px; }
      .w b { font-size: 12.5px; font-weight: 600; display: flex; gap: 6px; align-items: center; white-space: nowrap; }
      .w small { font-family: var(--_mono); font-size: 10.5px; color: var(--_fg3); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
      .w.down { border-color: color-mix(in srgb, var(--_bad) 50%, var(--_bd)); }
      .gw { position: relative; display: flex; align-items: center; gap: 8px; padding: 9px 10px; border: 1px solid var(--_bd); border-radius: 10px; background: var(--_bg); }
      .gw .ibx { width: 30px; height: 30px; border-radius: 8px; background: var(--_sunk); display: grid; place-items: center; color: var(--_fg2); }
      .gw .ibx svg { width: 17px; height: 17px; } .gw b { font-size: 12.5px; font-weight: 600; }
      .stats { display: grid; grid-template-columns: repeat(4, 1fr); gap: 8px; }
      .stats div { border: 1px solid var(--_bd); border-radius: 9px; padding: 7px 9px; min-width: 0; }
      .stats small { display: block; font-size: 10.5px; color: var(--_fg3); white-space: nowrap; }
      .stats b { font-family: var(--_mono); font-size: 13px; font-weight: 500; font-variant-numeric: tabular-nums; }
      .ev { font-size: 12px; color: var(--_fg3); min-height: 1.4em; }
      .ev b { color: var(--_fg); font-weight: 500; }
      @media (max-width: 480px) { .stats { grid-template-columns: 1fr 1fr; } .map { grid-template-columns: minmax(0, 1fr) 36px auto; } .gw b { display: none; } }
      `, `<div class="card"><div class="hd"><div><span class="eb">Internet</span><div class="ti">WAN failover</div></div><button class="btn" type="button" data-a="fail">Simulate outage on WAN 1</button></div>
        <div class="map"><canvas class="fx" aria-hidden="true"></canvas><div class="wans"><div class="w" data-k="0"><span class="ibx">${icon("globe")}</span><b>WAN 1 · Fibre <span class="pill st"></span></b><small>81.10.214.66 · 1 Gb/s</small></div><div class="w" data-k="1"><span class="ibx">${icon("phone")}</span><b>WAN 2 · LTE <span class="pill st"></span></b><small>100.64.12.9 · 300 Mb/s</small></div></div><span></span><div class="gw"><span class="ibx">${icon("gateway")}</span><b>Edge Gateway</b></div></div>
        <div class="stats"><div><small>Active</small><b class="a"></b></div><div><small>Latency</small><b class="l"></b></div><div><small>Loss</small><b class="p"></b></div><div><small>Throughput</small><b class="t"></b></div></div>
        <div class="ev" aria-live="polite">Failover is armed. WAN 2 takes over within 3 s if WAN 1 stops answering.</div></div>`);
  }

  protected override init(): void {
    this.$('[data-a="fail"]').addEventListener("click", () => this.toggle());
    this.paint();
    this.every(1000, () => {
      this.rates = [this.nextRates(0), this.nextRates(1)];
      this.latency = [walk(this.latency[0], 8.1, 0.08), walk(this.latency[1], 31, 0.12)];
      this.paint();
    });
  }

  /** Only the active uplink carries traffic; it restarts from a small rate after being idle. */
  private nextRates(k: UplinkIndex): Rates {
    if (k !== this.active || !this.answering[k]) return [0, 0];
    const [down, up] = this.rates[k];
    return [walk(down || 50, k ? 180 : 420), walk(up || 10, k ? 40 : 64)];
  }

  /** Simulates an outage on WAN 1, or restores it. */
  private toggle(): void {
    const button = this.$<HTMLButtonElement>('[data-a="fail"]');
    const events = this.$(".ev");
    button.disabled = true;
    if (this.answering[0]) {
      this.answering[0] = false;
      this.rates[0] = [0, 0];
      this.paint();
      events.innerHTML = `<b>WAN 1 stopped answering</b> · checking…`;
      setTimeout(
        () => {
          this.active = 1;
          this.rates[1] = [160, 32];
          this.paint();
          events.innerHTML = `<b>Failed over to WAN 2</b> in 2.4 s · ${isoTime()}`;
          button.textContent = "Restore WAN 1";
          button.disabled = false;
          this.emit<{ active: LnWanUplink }>("failover", { active: "wan2" });
        },
        reduced() ? 50 : 2400,
      );
    } else {
      this.answering[0] = true;
      this.paint();
      events.innerHTML = "<b>WAN 1 is back</b> · moving traffic back after 30 s of stable checks";
      setTimeout(
        () => {
          this.active = 0;
          this.rates[0] = [380, 60];
          this.rates[1] = [0, 0];
          this.paint();
          events.innerHTML = `<b>Back on WAN 1</b> · ${isoTime()}`;
          button.textContent = "Simulate outage on WAN 1";
          button.disabled = false;
          this.emit<{ active: LnWanUplink }>("failover", { active: "wan1" });
        },
        reduced() ? 50 : 1800,
      );
    }
  }

  private paint(): void {
    const pills = this.$$(".w .st");
    this.$$(".w").forEach((row, k) => {
      const answering = this.answering[k];
      const state = !answering ? "offline" : k === this.active ? "ok" : "standby";
      const pill = pills[k];
      pill.style.setProperty("--c", statusColor(state));
      pill.textContent = !answering ? "Down" : k === this.active ? "Active" : "Standby";
      row.classList.toggle("down", !answering);
    });
    const k = this.active;
    this.$(".a").textContent = k ? "WAN 2" : "WAN 1";
    this.$(".l").textContent = `${this.latency[k].toFixed(1)} ms`;
    this.$(".p").textContent = this.answering[0] || k ? "0.0%" : "100%";
    this.$(".t").textContent = fmtRate(this.rates[k][0] + this.rates[k][1]);
    // reduced motion stops the loop; this draws the links once after each change
    this.kick();
  }

  protected override frame(_t: number, dt: number): boolean {
    const canvas = this.$<FxCanvas>("canvas.fx");
    const ctx = canvas._g;
    if (!ctx) return false;
    const palette = this.P;
    const gateway = rel(this.$(".gw"), canvas);
    ctx.clearRect(0, 0, canvas._w ?? 0, canvas._h ?? 0);
    this.$$(".w").forEach((row, k) => {
      const box = rel(row, canvas);
      const start: Point = [box.r, box.cy];
      const end: Point = [gateway.l, gateway.cy];
      const bend = (end[0] - start[0]) * 0.5;
      const path = samplePath([start, [start[0] + bend, start[1]], [end[0] - bend, end[1]], end], 24);
      const answering = this.answering[k];
      // a dead uplink is dotted red, the standby dashed, the active one solid
      const dash = !answering ? [2, 4] : k === this.active ? [] : [5, 4];
      strokePath(ctx, path, answering ? palette.bd2 : palette.bad, 1.5, dash);
      this.streams[k].step(dt, path, this.rates[k][0], this.rates[k][1], 60);
      this.streams[k].draw(ctx, palette, path, this.dpr, 1, 2.2);
    });
    return !reduced();
  }
}

define("ln-wan", LnWan);

declare global {
  interface HTMLElementTagNameMap {
    "ln-wan": LnWan;
  }
}

export { LnWan };
