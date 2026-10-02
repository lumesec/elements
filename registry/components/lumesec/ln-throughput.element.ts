/**
 * <ln-throughput> · Throughput
 * LumeSec Elements · Network · https://elements.lumesec.ai/components/network/throughput
 *
 * A framework-free custom element. Importing this module registers the tag.
 * The React wrapper is ./ln-throughput.tsx.
 *
 * Data: set `data` (property, or JSON in the attribute) to your samples, oldest first, and call `push()` for
 * each new one. Without it the chart shows invented demo traffic that random-walks every second.
 */
import { finite, isRecord, readJson, rows, toDate } from "@/lib/lumesec/data";
import {
  LnBase,
  TAU,
  clamp,
  define,
  ease,
  fmtRate,
  hash,
  isoTime,
  now,
  pixel,
  rand,
  reduced,
  rgba,
  spawnRate,
  type FxCanvas,
  type RGB,
} from "@/lib/lumesec/network";

/** One throughput sample for `data` and `push()`: download and upload in Mbit/s, and when it was taken. */
export type LnThroughputDatum = {
  /** Download rate in Mbit/s. */
  down: number;
  /** Upload rate in Mbit/s. */
  up: number;
  /** When the sample was taken: an ISO string, epoch ms or a `Date`. Labels the time axis and the tooltip. */
  time?: string | number | Date;
};

/** One chart sample: download and upload in Mb/s. */
type Sample = [down: number, up: number];

/** A parsed sample of your data: the rates and, when given, the time. */
interface TimedSample {
  s: Sample;
  t: Date | null;
}

/** Normalises one sample: a record with finite `down` and `up` (negative rates count as 0); otherwise null. */
const parseSample = (entry: unknown): TimedSample | null => {
  if (!isRecord(entry)) return null;
  const down = finite(entry.down, NaN);
  const up = finite(entry.up, NaN);
  if (!Number.isFinite(down) || !Number.isFinite(up)) return null;
  return { s: [Math.max(0, down), Math.max(0, up)], t: toDate(entry.time) };
};

/** Spawn rate of the rising pixels at the demo's typical 420 Mb/s; the live head matches the demo there. */
const DEMO_SPAWN = spawnRate(420);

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

/** Grid step in Mb/s for a peak value, so the value axis has two to six lines from 10 Mb/s to 10 Gb/s. */
const gridStep = (peak: number): number =>
  peak > 6000 ? 2000 : peak > 3000 ? 1000 : peak > 1500 ? 500 : peak > 600 ? 250 : peak > 300 ? 200 : peak > 150 ? 100 : peak > 60 ? 50 : peak > 30 ? 20 : peak > 12 ? 10 : 5;

/** A sample time on the axis, as precise as the data's span needs: "14:03:12", "14:03" or "Sep 3". */
const timeLabel = (date: Date, span: number): string =>
  span < 36e5 ? isoTime(date) : span < 1728e5 ? isoTime(date).slice(0, 5) : date.toLocaleDateString("en-US", { month: "short", day: "numeric" });

/** Download and upload chart for the last minute, hour or day, with a live head on the newest sample and exact values on hover. */
class LnThroughput extends LnBase {
  static observedAttributes = ["data"];

  /** Visible range in seconds: 60, 3600 or 86400. Demo only; your data shows all its samples. */
  private range = 60;
  /** Pointer position over the chart as a share of its width; -1 while the pointer is outside. */
  private hoverX = -1;
  private rising: RisingPixel[] = [];
  /** The samples on the chart, oldest first. */
  private samples: Sample[] = [];
  /** Times of `samples`, when your data has them; empty for the demo. */
  private times: (Date | null)[] = [];
  /** Your samples from `data` and `push()`; null shows the demo traffic. */
  private input: TimedSample[] | null = null;
  /** How many of your samples the chart keeps when `push()` appends one: the last `data` length, at least 60. */
  private keep = SAMPLE_COUNT;
  /** True while the chart shows your data. */
  private real = false;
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

  attributeChangedCallback(name: string): void {
    if (name === "data") this.load(rows(readJson(this), parseSample));
  }

  /**
   * Your samples, oldest first, including those added with `push()`; `null` while the chart shows demo
   * traffic. Setting it redraws the chart.
   */
  get data(): LnThroughputDatum[] | null {
    return this.input && this.input.map(({ s, t }) => (t ? { down: s[0], up: s[1], time: t.toISOString() } : { down: s[0], up: s[1] }));
  }

  set data(value: readonly LnThroughputDatum[] | null) {
    this.load(rows(value, parseSample));
  }

  /**
   * Appends one sample to your series, for live feeds, and drops the oldest once the chart holds as many
   * samples as the last `data` did (at least 60). Without `data` the first push replaces the demo traffic.
   * Invalid samples are ignored.
   */
  push(sample: LnThroughputDatum): void {
    const parsed = parseSample(sample);
    if (!parsed) return;
    if (!this.input) {
      this.input = [];
      this.keep = SAMPLE_COUNT;
      this.introStart = now();
    }
    this.input.push(parsed);
    const full = this.input.length > this.keep;
    if (full) this.input.shift();
    this.apply();
    // a full window slides like the live demo; a growing one just redraws
    this.shiftedAt = full ? now() : 0;
  }

  /** Show your samples, or the demo traffic for `null`. */
  private load(input: TimedSample[] | null): void {
    this.input = input;
    this.keep = Math.max(SAMPLE_COUNT, input?.length ?? 0);
    this.introStart = now();
    this.apply();
  }

  /** Read the chart samples from your data or the demo after a change, and refresh the values above the chart. */
  private apply(): void {
    this.shiftedAt = 0;
    if (this.input) {
      this.samples = this.input.map((p) => p.s);
      this.times = this.input.map((p) => p.t);
    } else if (this.real || !this.samples.length) {
      // back from your data to the demo
      this.samples = generate(SAMPLE_COUNT, this.range);
      this.times = [];
    }
    this.real = this.input !== null;
    // your data has its own span; the range control only switches the demo
    this.$(".seg").hidden = this.real;
    this.showValues();
    this.kick();
  }

  protected override init(): void {
    if (!this.real && !this.samples.length) this.samples = generate(SAMPLE_COUNT, 60);
    const rangeButtons = this.$$<HTMLButtonElement>(".seg button");
    for (const button of rangeButtons) {
      button.addEventListener("click", () => {
        this.range = Number(button.dataset.r);
        for (const other of rangeButtons) other.setAttribute("aria-pressed", String(other === button));
        if (this.input) return;
        this.samples = generate(SAMPLE_COUNT, this.range);
        this.shiftedAt = 0;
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
    // demo only: the 1 min range is live; the 1 h and 24 h ranges are static
    this.every(1000, () => {
      if (this.input || this.range !== 60) return;
      const last = this.samples[this.samples.length - 1];
      this.samples.shift();
      this.samples.push([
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
    const last = this.samples[this.samples.length - 1];
    this.$(".d").textContent = last ? fmtRate(last[0]) : "–";
    this.$(".u").textContent = last ? fmtRate(last[1]) : "–";
  }

  /** Time axis labels at the start, middle and end: the sample times of your data, or how far back the demo range reaches. */
  private axisTimes(): [string, string, string] {
    if (this.real) {
      const n = this.times.length;
      const first = this.times[0];
      const middle = this.times[Math.round((n - 1) / 2)];
      const last = this.times[n - 1];
      if (n < 2 || !first || !middle || !last) return [n ? `${n} sample${n === 1 ? "" : "s"}` : "", "", n ? "latest" : ""];
      const span = Math.abs(last.getTime() - first.getTime());
      return [timeLabel(first, span), timeLabel(middle, span), timeLabel(last, span)];
    }
    if (this.range === 60) return ["−60 s", "−30 s", "now"];
    if (this.range === 3600) return ["−60 min", "−30 min", "now"];
    return ["−24 h", "−12 h", "now"];
  }

  /**
   * Hover label for the sample `k` positions from the start: its time in your data (or how many samples back it
   * is when the data has no times), or how long ago it was taken in the demo.
   */
  private ago(k: number): string {
    const n = this.samples.length;
    if (this.real) {
      const date = this.times[k];
      const first = this.times[0];
      const last = this.times[n - 1];
      if (date) return timeLabel(date, first && last ? Math.abs(last.getTime() - first.getTime()) : 0);
      return k === n - 1 ? "latest" : `−${n - 1 - k} samples`;
    }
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
    // a single sample is drawn as a flat line
    const series = this.samples.length === 1 ? [this.samples[0], this.samples[0]] : this.samples;
    const n = series.length;
    const peak = Math.max(1, ...series.map((sample) => Math.max(sample[0], sample[1]))) * 1.1;
    const step = gridStep(peak);
    const max = Math.ceil(peak / step) * step;
    // the series eases into place over the second after each new sample
    const shift = this.shiftedAt && !reduced() ? clamp(t - this.shiftedAt, 0, 1) : 1;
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
    const timeLabels = this.axisTimes();
    [0, 0.5, 1].forEach((u, k) => {
      ctx.textAlign = k === 0 ? "left" : k === 2 ? "right" : "center";
      ctx.fillText(timeLabels[k], left + u * (width - left - 6), height - 3);
    });
    if (!n) {
      // your data is empty: the grid and an honest note, no series
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("No data", left + (width - left) / 2, (height - AXIS_BOTTOM) / 2);
      this.$(".tip").hidden = true;
      this.showValues();
      return false;
    }

    // the reveal wipes the series in from the left
    ctx.save();
    ctx.beginPath();
    ctx.rect(left, 0, (width - left) * intro, height);
    ctx.clip();
    const traceSeries = (index: 0 | 1): void => {
      series.forEach((sample, k) => {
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

    // live head: traffic pixels rising off the newest download sample, denser at higher rates (none at 0)
    const headX = xOf(n - 1);
    const headY = yOf(series[n - 1][0]);
    if (!reduced()) {
      this.rising = this.rising.filter((p) => t - p.t0 < 1.2);
      if (Math.random() < (0.25 * spawnRate(series[n - 1][0])) / DEMO_SPAWN) this.rising.push({ t0: t, dx: rand(-14, 0) });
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
      ctx.arc(x, yOf(series[k][0]), 3.5, 0, TAU);
      ctx.fill();
      ctx.stroke();
      const tip = this.$(".tip");
      tip.hidden = false;
      tip.style.left = `${clamp(x, 70, width - 70)}px`;
      const sample = Math.min(k, this.samples.length - 1);
      tip.textContent = `${this.ago(sample)} · ↓ ${fmtRate(series[k][0])} ↑ ${fmtRate(series[k][1])}`;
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
