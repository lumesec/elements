/**
 * <ln-path> · Path
 * LumeSec Elements · Network · https://elements.lumesec.ai/components/network/path
 *
 * A framework-free custom element. Importing this module registers the tag.
 * The React wrapper is ./ln-path.tsx.
 *
 * Demo data: The hops and their latencies are invented and the trace is simulated; nothing can be set. It
 * cannot show your own data yet; use it as a template and replace the invented data before it shows anything
 * real.
 */
import {
  LnBase,
  TAU,
  clamp,
  define,
  ease,
  esc,
  icon,
  lerp,
  now,
  pixel,
  reduced,
  rel,
  rgba,
  type FxCanvas,
} from "@/lib/lumesec/network";

/** Events fired by `<ln-path>`. */
export interface LnPathEventMap {
  /** A trace finished. `hops` is the number of hops (6 in the demo). */
  trace: CustomEvent<{ hops: number }>;
}

/** One router on the path. */
interface Hop {
  name: string;
  ip: string;
  /** Typical round-trip time to this hop in ms. */
  ms: number;
}

const HOPS: readonly Hop[] = [
  { name: "Edge Gateway", ip: "10.0.0.1", ms: 0.4 },
  { name: "ISP edge", ip: "81.10.214.1", ms: 3.1 },
  { name: "Regional IX", ip: "193.203.0.42", ms: 6.8 },
  { name: "DE-CIX Frankfurt", ip: "80.81.192.17", ms: 11.6 },
  { name: "DC edge · Frankfurt", ip: "185.12.64.1", ms: 12.1 },
  { name: "AIOP Node · fra-01", ip: "10.8.0.11", ms: 12.6 },
];

/** Latency that fills a hop's bar, in ms. */
const BAR_SCALE_MS = 14;

/** The probe marker travelling between two hops. */
interface HopMarker {
  /** Index of the hop it leaves; -1 for the start above the first hop. */
  from: number;
  /** Index of the hop it travels to. */
  to: number;
  /** Start time in seconds. */
  t0: number;
  /** Travel time in seconds. */
  duration: number;
}

/**
 * Traceroute from the site to a destination, hop by hop, with the latency added at each hop; it traces on load
 * and again on request.
 */
class LnPath extends LnBase {
  /** Hops answered so far in the current trace. */
  private reached = 0;
  private marker: HopMarker | null = null;

  constructor() {
    super(`
      :host { container-type: inline-size; }
      .card { padding: 14px; display: grid; gap: 10px; }
      .hd { justify-content: space-between; }
      .list { position: relative; }
      .list canvas.fx { position: absolute; left: 0; top: 0; width: 28px; height: 100%; }
      ol { list-style: none; margin: 0; padding: 0 0 0 34px; display: grid; }
      li { display: grid; grid-template-columns: minmax(0, 1fr) 90px 56px; gap: 10px; align-items: center; height: 40px; border-bottom: 1px solid var(--_bd3); opacity: .35; transition: opacity .3s; }
      li:last-child { border-bottom: 0; }
      li.on { opacity: 1; }
      li b { display: block; font-size: 12.5px; font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
      li small { font-family: var(--_mono); font-size: 10.5px; color: var(--_fg3); }
      li .ms { text-align: right; font-family: var(--_mono); font-size: 12px; font-variant-numeric: tabular-nums; }
      li .bar { height: 4px; }
      li .bar i { background: var(--_fg3); }
      /* narrow: shorter bars leave the hop names room */
      @container (max-width: 440px) { li { grid-template-columns: minmax(0, 1fr) 44px 52px; } }
      `, `<div class="card"><div class="hd"><div><span class="eb">Path</span><div class="ti">Main site → Frankfurt DC</div></div><button class="btn" type="button">${icon("refresh")}Trace again</button></div>
        <div class="list"><canvas class="fx" aria-hidden="true"></canvas><ol aria-live="polite">${HOPS.map((hop, k) => `<li><span><b>${k + 1} · ${esc(hop.name)}</b><small>${hop.ip}</small></span><span class="bar"><i style="width:0"></i></span><span class="ms">—</span></li>`).join("")}</ol></div></div>`);
  }

  protected override init(): void {
    this.$(".btn").addEventListener("click", () => this.trace());
    setTimeout(() => this.trace(), 600);
  }

  /**
   * Runs a trace and returns a promise that resolves when it finishes. Same as Trace again. Calling it during a
   * trace starts a second, overlapping trace.
   */
  async trace(): Promise<void> {
    const button = this.$<HTMLButtonElement>(".btn");
    button.disabled = true;
    const items = this.$$("li");
    const latencies = this.$$("li .ms");
    const bars = this.$$("li .bar i");
    items.forEach((item, k) => {
      item.classList.remove("on");
      latencies[k].textContent = "—";
      bars[k].style.width = "0";
    });
    this.reached = 0;
    for (let k = 0; k < HOPS.length; k++) {
      this.marker = { from: k - 1, to: k, t0: now(), duration: reduced() ? 0.01 : 0.35 };
      this.kick();
      await new Promise<void>((resolve) => {
        setTimeout(resolve, reduced() ? 20 : 380);
      });
      const ms = HOPS[k].ms * (0.92 + Math.random() * 0.16);
      this.reached = k + 1;
      items[k].classList.add("on");
      latencies[k].textContent = `${ms.toFixed(1)} ms`;
      bars[k].style.width = `${(ms / BAR_SCALE_MS) * 100}%`;
    }
    this.marker = null;
    button.disabled = false;
    this.emit<{ hops: number }>("trace", { hops: HOPS.length });
  }

  protected override frame(): boolean {
    const canvas = this.$<FxCanvas>("canvas.fx");
    const ctx = canvas._g;
    if (!ctx) return false;
    const palette = this.P;
    const ys = this.$$("li").map((item) => rel(item, canvas).cy);
    const x = 13;
    ctx.clearRect(0, 0, canvas._w ?? 0, canvas._h ?? 0);
    ctx.strokeStyle = rgba(palette.bd2);
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(x, ys[0]);
    ctx.lineTo(x, ys[ys.length - 1]);
    ctx.stroke();
    ys.forEach((y, k) => {
      const reached = k < this.reached;
      ctx.fillStyle = rgba(reached ? palette.fg : palette.bg);
      ctx.strokeStyle = rgba(reached ? palette.fg : palette.bd2);
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(x, y, 4.5, 0, TAU);
      ctx.fill();
      ctx.stroke();
    });
    const marker = this.marker;
    if (marker) {
      const u = clamp((now() - marker.t0) / marker.duration, 0, 1);
      const fromY = marker.from < 0 ? ys[0] - 20 : ys[marker.from];
      const y = lerp(fromY, ys[marker.to], ease(u));
      pixel(ctx, palette, x, y, palette.down, 1, 3, 0, 1, this.dpr);
      pixel(ctx, palette, x, y - 7, palette.down, 0.5, 2.2, 0, 1, this.dpr);
    }
    return marker !== null;
  }
}

define("ln-path", LnPath);

declare global {
  interface HTMLElementTagNameMap {
    "ln-path": LnPath;
  }
}

export { LnPath };
