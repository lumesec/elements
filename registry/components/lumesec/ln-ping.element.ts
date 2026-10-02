/**
 * <ln-ping> · Ping monitor
 * LumeSec Elements · Network · https://elements.lumesec.ai/components/network/ping
 *
 * A framework-free custom element. Importing this module registers the tag.
 * The React wrapper is ./ln-ping.tsx.
 *
 * Demo data: The targets and every probe result are simulated; nothing can be set. It cannot show your own
 * data yet; use it as a template and replace the invented data before it shows anything real.
 */
import {
  LnBase,
  define,
  hash,
  lerp,
  mix,
  now,
  pixel,
  rand,
  reduced,
  rel,
  rgba,
  type FxCanvas,
} from "@/lib/lumesec/network";

/** Built-in probe targets and their typical round-trip time in ms. */
const TARGETS: Record<string, number> = { "Frankfurt DC": 12.4, "1.1.1.1": 9.1, "AIOP API · Frankfurt": 6.2 };

/** Probes kept for the chart and the statistics. */
const PROBE_COUNT = 60;

/** A probe travelling along the lane. */
interface ProbeFlight {
  /** Send time in seconds. */
  t0: number;
  /** Round-trip time in ms; null when lost. */
  rtt: number | null;
  lost: boolean;
}

const isAnswered = (rtt: number | null): rtt is number => rtt != null;

/**
 * Continuous latency probes to a chosen target with a 60-probe chart, average, p95, jitter and loss; lost probes
 * show as red marks.
 */
class LnPing extends LnBase {
  private targetName = "Frankfurt DC";
  /** Round-trip times of the last probes in ms, oldest first; null for a lost probe. */
  private probes: Array<number | null> = [];
  /** Probes in flight on the lane. */
  private flights: ProbeFlight[] = [];

  constructor() {
    super(`
      .card { padding: 14px; display: grid; gap: 12px; }
      .hd { justify-content: space-between; flex-wrap: wrap; }
      select { height: 30px; border: 1px solid var(--_bd); border-radius: 8px; background: var(--_bg); padding: 0 8px; font-size: 12.5px; }
      .lane { position: relative; height: 30px; }
      .lane canvas.fx, .ch canvas.fx { position: absolute; inset: 0; width: 100%; height: 100%; }
      .lane span { position: absolute; top: 50%; transform: translateY(-50%); font-size: 11px; color: var(--_fg3); background: var(--_bg); padding: 0 4px; }
      .lane .a { left: 0; } .lane .b { right: 0; }
      .ch { position: relative; height: 92px; }
      .stats { display: grid; grid-template-columns: repeat(4, 1fr); gap: 8px; }
      .stats div { min-width: 0; } .stats small { display: block; font-size: 10.5px; color: var(--_fg3); }
      .stats b { font-family: var(--_mono); font-size: 14px; font-weight: 500; font-variant-numeric: tabular-nums; }
      .stats .bad { color: var(--_bad); }
      `, `<div class="card"><div class="hd"><div><span class="eb">Latency</span><div class="ti">Ping monitor</div></div><select aria-label="Target">${Object.keys(TARGETS).map((name) => `<option>${name}</option>`).join("")}</select></div>
        <div class="lane"><canvas class="fx" aria-hidden="true"></canvas><span class="a">Edge Gateway</span><span class="b tg">Frankfurt DC</span></div>
        <div class="ch"><canvas class="fx" role="img" aria-label="Round-trip times for the last 60 probes"></canvas></div>
        <div class="stats" aria-live="off"><div><small>Average</small><b class="s0"></b></div><div><small>p95</small><b class="s1"></b></div><div><small>Jitter</small><b class="s2"></b></div><div><small>Loss</small><b class="s3"></b></div></div></div>`);
  }

  protected override init(): void {
    this.seed();
    const select = this.$<HTMLSelectElement>("select");
    select.addEventListener("change", () => {
      this.targetName = select.value;
      this.$(".tg").textContent = this.targetName;
      this.seed();
      this.kick();
    });
    this.every(600, () => this.probe());
  }

  /** Typical round-trip time of the current target in ms. */
  private baseline(): number {
    return TARGETS[this.targetName];
  }

  /** Fill the chart with a deterministic history for the current target, with the odd lost probe. */
  private seed(): void {
    const base = this.baseline();
    this.probes = Array.from({ length: PROBE_COUNT }, (_, k) =>
      hash(k * 3.3 + base) < 0.03 ? null : base + (hash(k + base) - 0.3) * base * 0.25,
    );
    this.showStats();
  }

  /** Send one probe: about 6% of probes spike well above the baseline and 2% are lost. */
  private probe(): void {
    const base = this.baseline();
    const spike = Math.random() < 0.06;
    const lost = Math.random() < 0.02;
    const rtt = lost ? null : base * (1 + (Math.random() - 0.3) * 0.25) + (spike ? base * rand(1, 2.5) : 0);
    this.flights.push({ t0: now(), rtt, lost });
    this.probes.shift();
    this.probes.push(rtt);
    this.showStats();
    this.kick();
  }

  private showStats(): void {
    const answered = this.probes.filter(isAnswered);
    const sorted = [...answered].sort((a, b) => a - b);
    const average = answered.reduce((sum, rtt) => sum + rtt, 0) / (answered.length || 1);
    // jitter: the mean difference between consecutive answered probes
    const jitter =
      answered.slice(1).reduce((sum, rtt, k) => sum + Math.abs(rtt - answered[k]), 0) / Math.max(1, answered.length - 1);
    const loss = ((this.probes.length - answered.length) / this.probes.length) * 100;
    this.$(".s0").textContent = `${average.toFixed(1)} ms`;
    this.$(".s1").textContent = `${(sorted[Math.floor(sorted.length * 0.95)] || 0).toFixed(1)} ms`;
    this.$(".s2").textContent = `${jitter.toFixed(1)} ms`;
    const lossValue = this.$(".s3");
    lossValue.textContent = `${loss.toFixed(1)}%`;
    lossValue.classList.toggle("bad", loss > 2);
  }

  protected override frame(): boolean {
    const palette = this.P;
    const [lane, chart] = this.$$<FxCanvas>("canvas.fx");
    const laneCtx = lane._g;
    const chartCtx = chart._g;
    if (!laneCtx || !chartCtx) return false;

    const from = rel(this.$(".lane .a"), lane);
    const to = rel(this.$(".lane .b"), lane);
    const y = (lane._h ?? 0) / 2;
    const x0 = from.r + 6;
    const x1 = to.l - 6;
    laneCtx.clearRect(0, 0, lane._w ?? 0, lane._h ?? 0);
    laneCtx.strokeStyle = rgba(palette.bd2);
    laneCtx.lineWidth = 1.5;
    laneCtx.beginPath();
    laneCtx.moveTo(x0, y);
    laneCtx.lineTo(x1, y);
    laneCtx.stroke();
    this.flights = reduced() ? [] : this.flights.filter((flight) => now() - flight.t0 < 1.1);
    for (const flight of this.flights) {
      const u = (now() - flight.t0) / 1.1;
      // a lost probe vanishes just before it reaches the target
      if (flight.lost && u > 0.45) continue;
      // out on the lower lane, back on the upper one
      const back = u > 0.5;
      const progress = back ? 2 - u * 2 : u * 2;
      const x = lerp(x0, x1, progress);
      const color = back ? palette.upc : palette.down;
      pixel(laneCtx, palette, x, y + (back ? -2.5 : 2.5), color, 1, 2.6, back ? -1 : 1, 0, this.dpr);
    }

    const width = chart._w ?? 0;
    const height = chart._h ?? 0;
    const base = this.baseline();
    const n = this.probes.length;
    const max = Math.max(base * 2.6, ...this.probes.filter(isAnswered)) * 1.1;
    const barWidth = width / n;
    chartCtx.clearRect(0, 0, width, height);
    // dashed baseline at the target's typical round-trip time
    chartCtx.strokeStyle = rgba(palette.bd);
    chartCtx.setLineDash([2, 3]);
    const baseY = height - (base / max) * height;
    chartCtx.beginPath();
    chartCtx.moveTo(0, Math.round(baseY) + 0.5);
    chartCtx.lineTo(width, Math.round(baseY) + 0.5);
    chartCtx.stroke();
    chartCtx.setLineDash([]);
    this.probes.forEach((rtt, k) => {
      const x = Math.round(k * barWidth) + 1;
      const w = Math.max(1, Math.round(barWidth) - 2);
      if (rtt == null) {
        chartCtx.fillStyle = rgba(palette.bad);
        chartCtx.fillRect(x, height - 10, w, 10);
        return;
      }
      const barHeight = Math.max(2, (rtt / max) * height);
      const slow = rtt > base * 1.6;
      chartCtx.fillStyle = rgba(slow ? palette.warn : mix(palette.fg3, palette.bg, 0.45));
      chartCtx.fillRect(x, Math.round(height - barHeight), w, Math.round(barHeight));
    });
    return !reduced() || this.flights.length > 0;
  }
}

define("ln-ping", LnPing);

declare global {
  interface HTMLElementTagNameMap {
    "ln-ping": LnPing;
  }
}

export { LnPing };
