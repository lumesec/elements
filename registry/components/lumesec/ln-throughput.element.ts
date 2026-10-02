/**
 * <ln-throughput> · Throughput
 * LumeSec Elements · Network · https://elements.lumesec.ai/components/network/throughput
 *
 * A framework-free custom element. Importing this module registers the tag.
 * The React wrapper is ./ln-throughput.tsx.
 */
import {
  LnBase,
  TAU,
  clamp,
  define,
  ease,
  fmtRate,
  hash,
  now,
  pixel,
  rand,
  reduced,
  rgba,
  type FxCanvas,
  type RGB,
} from "@/lib/lumesec/network";

/** One chart sample: download and upload in Mb/s. */
type Sample = [down: number, up: number];

/** A traffic pixel rising off the newest sample. */
interface RisingPixel {
  /** Spawn time in seconds. */
  t0: number;
  /** Horizontal drift over its life in CSS pixels. */
  dx: number;
}

/** Samples per range. */
const SAMPLE_COUNT = 60;

/** Room for the value labels left of the plot, in CSS pixels. */
const AXIS_LEFT = 40;

/** Room for the time labels below the plot, in CSS pixels. */
const AXIS_BOTTOM = 18;

/** Demo samples for a range in seconds (60, 3600 or 86400), around 420 Mb/s down and 64 Mb/s up. */
function generate(count: number, range: number): Sample[] {
  let down = 420;
  let up = 64;
  const samples: Sample[] = [];
  for (let k = 0; k < count; k++) {
    const x = k / (count - 1);
    // the 24 h range follows the working day: busy from 07:00 to 19:00, quiet at night
    const day = range === 86400 ? 0.3 + 0.7 * Math.max(0, Math.sin(((x * 24 - 7) / 12) * Math.PI)) : 1;
    down = down * 0.7 + 420 * day * 0.3 + (hash(k * 1.7 + range) - 0.5) * 120 * day;
    up = up * 0.7 + 64 * day * 0.3 + (hash(k * 2.3 + range) - 0.5) * 22 * day;
    samples.push([Math.max(5, down), Math.max(1, up)]);
  }
  return samples;
}

/** Value axis label: "0", "250M", "1G". */
const axisLabel = (mbps: number): string => (mbps === 0 ? "0" : mbps >= 1000 ? `${mbps / 1000}G` : `${mbps}M`);

/** Download and upload chart for the last minute, hour or day, with a live head on the newest sample and exact values on hover. */
class LnThroughput extends LnBase {
  /** Visible range in seconds: 60, 3600 or 86400. */
  private range = 60;
  /** Pointer position over the chart as a share of its width; -1 while the pointer is outside. */
  private hoverX = -1;
  private rising: RisingPixel[] = [];
  private data: Sample[] = [];
  /** When the reveal animation started, in seconds. */
  private introStart = 0;
  /** When the latest sample was appended, in seconds; 0 before the first. */
  private shiftedAt = 0;
  /** When the value labels were last refreshed, in seconds; 0 before the first frame. */
  private valuesAt = 0;

  constructor() {
    super(`
      .card { padding: 14px; display: grid; gap: 10px; }
      .hd { justify-content: space-between; flex-wrap: wrap; align-items: flex-start; }
      .vals { display: flex; gap: 18px; }
      .vals div { display: grid; gap: 1px; }
      .vals small { display: flex; align-items: center; gap: 6px; font-size: 11px; color: var(--_fg3); }
      .vals small i { width: 10px; height: 2px; background: var(--c); }
      .vals small i.dash { background: repeating-linear-gradient(90deg, var(--c) 0 3px, transparent 3px 5px); }
      .vals b { font-family: var(--_mono); font-size: 20px; font-weight: 500; letter-spacing: -.01em; font-variant-numeric: tabular-nums; }
      .ch { position: relative; height: 180px; cursor: crosshair; }
      .ch canvas.fx { position: absolute; inset: 0; width: 100%; height: 100%; }
      .tip { position: absolute; top: 0; transform: translateX(-50%); background: var(--_bg); border: 1px solid var(--_bd); border-radius: 7px; padding: 4px 8px; font-family: var(--_mono); font-size: 11px; white-space: nowrap; pointer-events: none; box-shadow: var(--_sh); font-variant-numeric: tabular-nums; }
      `, `<div class="card"><div class="hd"><div class="vals"><div><small><i style="--c:var(--_e4)"></i>Download</small><b class="d"></b></div><div><small><i class="dash" style="--c:var(--_fg3)"></i>Upload</small><b class="u"></b></div></div><div class="seg" role="group" aria-label="Range"><button type="button" data-r="60" aria-pressed="true">1 min</button><button type="button" data-r="3600" aria-pressed="false">1 h</button><button type="button" data-r="86400" aria-pressed="false">24 h</button></div></div>
        <div class="ch"><canvas class="fx" role="img" aria-label="WAN throughput chart"></canvas><div class="tip" hidden></div></div></div>`);
  }

  protected override init(): void {
    this.data = generate(SAMPLE_COUNT, 60);
    const rangeButtons = this.$$<HTMLButtonElement>(".seg button");
    for (const button of rangeButtons) {
      button.addEventListener("click", () => {
        this.range = Number(button.dataset.r);
        for (const other of rangeButtons) other.setAttribute("aria-pressed", String(other === button));
        this.data = generate(SAMPLE_COUNT, this.range);
        this.introStart = now();
        this.kick();
      });
    }
    const chart = this.$(".ch");
    chart.addEventListener("pointermove", (event) => {
      const box = chart.getBoundingClientRect();
      this.hoverX = (event.clientX - box.left) / box.width;
      this.kick();
    });
    chart.addEventListener("pointerleave", () => {
      this.hoverX = -1;
      this.$(".tip").hidden = true;
      this.kick();
    });
    // only the 1 min range is live; the 1 h and 24 h ranges are static
    this.every(1000, () => {
      if (this.range !== 60) return;
      const last = this.data[this.data.length - 1];
      this.data.shift();
      this.data.push([
        Math.max(5, last[0] * 0.7 + 420 * 0.3 + rand(-60, 60)),
        Math.max(1, last[1] * 0.7 + 64 * 0.3 + rand(-11, 11)),
      ]);
      this.shiftedAt = now();
      this.kick();
    });
    this.introStart = now();
    this.showValues();
  }

  private showValues(): void {
    const last = this.data[this.data.length - 1];
    this.$(".d").textContent = fmtRate(last[0]);
    this.$(".u").textContent = fmtRate(last[1]);
  }

  /** Hover label for the sample `k` positions from the start: how long ago it was taken. */
  private ago(k: number): string {
    const n = this.data.length;
    const seconds = (this.range / n) * (n - 1 - k);
    if (!seconds) return "now";
    if (this.range === 60) return `−${Math.round(seconds)} s`;
    if (this.range === 3600) return `−${Math.round(seconds / 60)} min`;
    return `−${(seconds / 3600).toFixed(1)} h`;
  }

  protected override frame(t: number): boolean {
    const canvas = this.$<FxCanvas>("canvas.fx");
    const ctx = canvas._g;
    if (!ctx) return false;
    const palette = this.P;
    const width = canvas._w ?? 0;
    const height = canvas._h ?? 0;
    const left = AXIS_LEFT;
    const n = this.data.length;
    const peak = Math.max(...this.data.map((sample) => sample[0])) * 1.1;
    const step = peak > 1500 ? 500 : peak > 600 ? 250 : peak > 300 ? 200 : 100;
    const max = Math.ceil(peak / step) * step;
    // the series eases into place over the second after each new sample
    const shift = this.range === 60 && this.shiftedAt && !reduced() ? clamp(t - this.shiftedAt, 0, 1) : 1;
    const xOf = (k: number): number => left + ((k - (1 - ease(shift))) / (n - 1)) * (width - left - 6);
    const yOf = (value: number): number => 6 + (1 - value / max) * (height - AXIS_BOTTOM - 10);
    const intro = reduced() ? 1 : ease((t - this.introStart) / 0.6);

    ctx.clearRect(0, 0, width, height);
    // axis labels: the page's mono font on the DPR-scaled context, so they stay crisp
    ctx.font = `11px ${getComputedStyle(this).getPropertyValue("--_mono").trim() || "monospace"}`;
    ctx.textBaseline = "middle";
    ctx.fillStyle = rgba(palette.fg3);
    for (let value = 0; value <= max; value += step) {
      const y = yOf(value);
      ctx.strokeStyle = rgba(palette.bd, 1);
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(left, Math.round(y) + 0.5);
      ctx.lineTo(width, Math.round(y) + 0.5);
      ctx.stroke();
      ctx.textAlign = "right";
      ctx.fillText(axisLabel(value), left - 6, y);
    }
    ctx.textBaseline = "alphabetic";
    const timeLabels =
      this.range === 60
        ? ["−60 s", "−30 s", "now"]
        : this.range === 3600
          ? ["−60 min", "−30 min", "now"]
          : ["−24 h", "−12 h", "now"];
    [0, 0.5, 1].forEach((u, k) => {
      ctx.textAlign = k === 0 ? "left" : k === 2 ? "right" : "center";
      ctx.fillText(timeLabels[k], left + u * (width - left - 6), height - 3);
    });

    // the reveal wipes the series in from the left
    ctx.save();
    ctx.beginPath();
    ctx.rect(left, 0, (width - left) * intro, height);
    ctx.clip();
    const traceSeries = (index: 0 | 1): void => {
      this.data.forEach((sample, k) => {
        const x = xOf(k);
        const y = yOf(sample[index] * intro);
        if (k) ctx.lineTo(x, y);
        else ctx.moveTo(x, y);
      });
    };
    const drawSeries = (index: 0 | 1, dash: number[], color: RGB, fill: boolean): void => {
      ctx.beginPath();
      traceSeries(index);
      if (fill) {
        ctx.save();
        ctx.lineTo(xOf(n - 1), yOf(0));
        ctx.lineTo(xOf(0), yOf(0));
        ctx.closePath();
        const gradient = ctx.createLinearGradient(0, 0, 0, height);
        gradient.addColorStop(0, rgba(color, palette.dark ? 0.22 : 0.14));
        gradient.addColorStop(1, rgba(color, 0));
        ctx.fillStyle = gradient;
        ctx.fill();
        ctx.restore();
        // the fill closed the path; trace the line again for the stroke
        ctx.beginPath();
        traceSeries(index);
      }
      ctx.setLineDash(dash);
      ctx.strokeStyle = rgba(color);
      ctx.lineWidth = 1.6;
      ctx.lineJoin = "round";
      ctx.stroke();
      ctx.setLineDash([]);
    };
    drawSeries(0, [], palette.e4, true);
    drawSeries(1, [3, 3], palette.fg3, false);
    ctx.restore();

    // live head: a few traffic pixels rising off the newest download sample
    const headX = xOf(n - 1);
    const headY = yOf(this.data[n - 1][0]);
    if (!reduced()) {
      this.rising = this.rising.filter((p) => t - p.t0 < 1.2);
      if (Math.random() < 0.25) this.rising.push({ t0: t, dx: rand(-14, 0) });
      for (const p of this.rising) {
        const age = (t - p.t0) / 1.2;
        pixel(ctx, palette, headX + p.dx * age, headY - age * 26, palette.down, 1 - age, 2.2, 0, 1, this.dpr);
      }
    }
    ctx.fillStyle = rgba(palette.e4);
    ctx.beginPath();
    ctx.arc(headX, headY, 3, 0, TAU);
    ctx.fill();

    if (this.hoverX >= 0) {
      const k = clamp(Math.round(((this.hoverX * width - left) / (width - left - 6)) * (n - 1)), 0, n - 1);
      const x = xOf(k);
      ctx.strokeStyle = rgba(palette.fg3);
      ctx.setLineDash([2, 3]);
      ctx.beginPath();
      ctx.moveTo(x, 4);
      ctx.lineTo(x, height - AXIS_BOTTOM);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = rgba(palette.bg);
      ctx.strokeStyle = rgba(palette.e4);
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(x, yOf(this.data[k][0]), 3.5, 0, TAU);
      ctx.fill();
      ctx.stroke();
      const tip = this.$(".tip");
      tip.hidden = false;
      tip.style.left = `${clamp(x, 70, width - 70)}px`;
      tip.textContent = `${this.ago(k)} · ↓ ${fmtRate(this.data[k][0])} ↑ ${fmtRate(this.data[k][1])}`;
    }
    // the numbers above the chart refresh twice a second, not every frame
    if (!this.valuesAt || t - this.valuesAt > 0.5) {
      this.valuesAt = t;
      this.showValues();
    }
    return !reduced() || intro < 1;
  }
}

define("ln-throughput", LnThroughput);

declare global {
  interface HTMLElementTagNameMap {
    "ln-throughput": LnThroughput;
  }
}

export { LnThroughput };
