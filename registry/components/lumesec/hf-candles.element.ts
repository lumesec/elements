/**
 * <hf-candles> · Candlesticks
 * LumeSec Elements · Pixel HD · https://elements.lumesec.ai/components/pixel-hd/candles
 *
 * A framework-free custom element. Importing this module registers the tag.
 * The React wrapper is ./hf-candles.tsx.
 */
import { HF, bayer, clamp, define, mix, now, reduced, rollText, type RGB } from "@/lib/lumesec/pixel";

/** One period: open, high, low, close and volume. */
interface Candle {
  o: number;
  h: number;
  l: number;
  c: number;
  v: number;
}

/** Number of candles on the chart. */
const COUNT = 56;
/** Milliseconds between data updates; every eighth update opens a new candle. */
const TICK_MS = 700;
/** Height of the volume strip in px. */
const VOLUME_H = 34;

const WHITE: RGB = [255, 255, 255];

/** Park–Miller generator centred on 0: the same seed gives the same sequence in `(-0.5, 0.5)`. */
function seededOffset(seed: number): () => number {
  let s = seed;
  return () => {
    s = (s * 16807) % 2147483647;
    return s / 2147483647 - 0.5;
  };
}

/** Live candlestick chart with dithered bodies, wicks, volume and a last-price line. */
class HCandles extends HF {
  private readonly candles: Candle[] = [];
  /** Pointer x over the canvas, or -1 when the pointer is outside. */
  private hoverX = -1;
  /** Time the newest candle opened. */
  private openedAt = -9;
  private readonly rnd = seededOffset(11);
  /** Data updates so far. */
  private ticks = 0;
  private t0 = 0;
  private timer = 0;
  private lastPrice = "";
  private lastValue = 0;
  private readonly canvas = this.$("canvas");

  constructor() {
    super(
      `
      :host { display: block; }
      .hd { display: flex; align-items: baseline; gap: 10px; margin-bottom: 8px; flex-wrap: wrap; }
      .tk { font-family: var(--_mono); font-size: 12px; font-weight: 600; padding: 2px 7px; border-radius: 6px; background: var(--_raised); }
      .px2 { font-size: 24px; font-weight: 650; letter-spacing: -.02em; font-variant-numeric: tabular-nums; }
      .ch { font-size: 12px; font-weight: 600; color: var(--c); font-variant-numeric: tabular-nums; }
      .live { margin-left: auto; display: inline-flex; align-items: center; gap: 6px; font-size: 11.5px; color: var(--_muted); }
      .live i { width: 7px; height: 7px; border-radius: 50%; background: var(--_ok); animation: lp 1.6s infinite; }
      @keyframes lp { 50% { opacity: .3; } }
      .ohlc { font-family: var(--_mono); font-size: 11px; color: var(--_muted); min-height: 1.5em; margin-bottom: 4px; font-variant-numeric: tabular-nums; }
      .box { position: relative; }
      canvas.px { width: 100%; height: 200px; cursor: crosshair; }
      .tag { position: absolute; right: 0; transform: translateY(-50%); font-family: var(--_mono); font-size: 10.5px; font-weight: 600; padding: 1px 5px; border-radius: 4px; background: var(--c); color: var(--_on-accent); pointer-events: none; }
      @media (prefers-reduced-motion: reduce) { .live i { animation: none; } }
      `,
      `<div class="hd"><span class="tk"></span><span class="rollslot px2"></span><span class="ch"></span><span class="live"><i></i>Live</span></div><div class="ohlc" aria-live="off"></div><div class="box"><canvas class="px" role="img"></canvas><span class="tag"></span></div>`,
      2,
      0.74,
    );
    const canvas = this.canvas;
    canvas.addEventListener("pointermove", (e) => {
      const r = canvas.getBoundingClientRect();
      this.hoverX = e.clientX - r.left;
      this.readout();
      this.kick();
    });
    canvas.addEventListener("pointerleave", () => {
      this.hoverX = -1;
      this.readout();
      this.kick();
    });
  }

  private get ticker(): string {
    return this.getAttribute("ticker") || "GPU·H";
  }

  protected override init(): void {
    this.$(".tk").textContent = this.ticker;
    // a seeded random walk
    let price = 2.4;
    for (let k = 0; k < COUNT; k++) {
      const o = price;
      const c = Math.max(0.5, o * (1 + this.rnd() * 0.05 + 0.002));
      this.candles.push({
        o,
        c,
        h: Math.max(o, c) * (1 + Math.abs(this.rnd()) * 0.025),
        l: Math.min(o, c) * (1 - Math.abs(this.rnd()) * 0.025),
        v: 0.3 + Math.abs(this.rnd()) * 1.4,
      });
      price = c;
    }
    this.ticks = 0;
    this.readout();
    this.t0 = now();
    this.canvas.setAttribute("aria-label", `${this.ticker} price, last ${this.candles.length} periods`);
    this.timer = window.setInterval(() => this.tick(), TICK_MS);
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    clearInterval(this.timer);
    this.timer = 0;
  }

  override connectedCallback(): void {
    super.connectedCallback();
    // re-inserted: restart the updates stopped on disconnect
    if (this._inited && !this.timer) this.timer = window.setInterval(() => this.tick(), TICK_MS);
  }

  /** Move the last close; every eighth update opens a new candle. Paused off screen. */
  private tick(): void {
    if (!this._vis) return;
    const c = this.candles[this.candles.length - 1];
    c.c = Math.max(0.5, c.c * (1 + this.rnd() * 0.012));
    c.h = Math.max(c.h, c.c);
    c.l = Math.min(c.l, c.c);
    c.v += Math.abs(this.rnd()) * 0.1;
    if (++this.ticks % 8 === 0) {
      this.candles.shift();
      this.candles.push({ o: c.c, c: c.c, h: c.c, l: c.c, v: 0.2 });
      this.openedAt = now();
    }
    this.readout();
    this.kick();
  }

  /** Update the price, the change and the OHLC line of the hovered (or newest) candle. */
  private readout(): void {
    const cs = this.candles;
    const n = cs.length;
    const last = cs[n - 1];
    const first = cs[0];
    const change = ((last.c - first.o) / first.o) * 100;
    const price = `$${last.c.toFixed(3)}`;
    if (price !== this.lastPrice) {
      rollText(this.$(".px2"), price, last.c >= this.lastValue ? 1 : -1, !!this.lastPrice);
      this.lastPrice = price;
      this.lastValue = last.c;
    }
    const changeEl = this.$(".ch");
    changeEl.textContent = `${change >= 0 ? "+" : "−"}${Math.abs(change).toFixed(2)}%`;
    changeEl.style.setProperty("--c", `var(--_${change >= 0 ? "ok" : "danger"})`);
    const k = this.hoverX >= 0 && this.w ? clamp(Math.floor((this.hoverX / this.w) * n), 0, n - 1) : n - 1;
    const c = cs[k];
    const when = this.hoverX >= 0 ? `${n - 1 - k}h ago` : "Now";
    this.$(".ohlc").textContent =
      `${when} · O ${c.o.toFixed(3)} H ${c.h.toFixed(3)} L ${c.l.toFixed(3)} C ${c.c.toFixed(3)}`;
  }

  protected override render(t: number): boolean {
    const P = this.P;
    const F = this.F;
    const R0 = reduced();
    const pp = F.pitch;
    const W = this.w;
    const H = this.h;
    const cs = this.candles;
    const n = cs.length;
    const chartH = H - VOLUME_H - 6;
    const hi = Math.max(...cs.map((c) => c.h));
    const lo = Math.min(...cs.map((c) => c.l));
    const pad = (hi - lo) * 0.08;
    const yv = (v: number): number => ((hi + pad - v) / (hi - lo + 2 * pad)) * chartH;
    const vmax = Math.max(...cs.map((c) => c.v));
    const bw = W / n;
    const intro = R0 ? 9 : (t - this.t0) * 1.6;
    const hk = this.hoverX >= 0 ? clamp(Math.floor((this.hoverX / W) * n), 0, n - 1) : -1;
    F.clear();
    // four dotted grid lines
    for (let j = 0; j < F.rows; j++) {
      const [, y] = F.xy(0, j);
      if (y < chartH && Math.round(y / pp) % Math.round(chartH / 4 / pp) === 0) {
        for (let i = 0; i < F.cols; i += 3) F.put(i, j, P.muted, 0.22);
      }
    }
    cs.forEach((c, k) => {
      if (k / n > intro) return;
      const up = c.c >= c.o;
      const col = up ? P.ok : P.danger;
      const x0 = k * bw + bw * 0.18;
      const x1 = (k + 1) * bw - bw * 0.18;
      const xm = (k + 0.5) * bw;
      const yo = yv(c.o);
      const yc = yv(c.c);
      const yh = yv(c.h);
      const yl = yv(c.l);
      const isHovered = k === hk;
      const isLast = k === n - 1;
      const flash = isLast && !R0 ? clamp(1 - (t - this.openedAt) / 0.6, 0, 1) : 0;
      const dim = hk >= 0 && !isHovered ? 0.6 : 1;
      // wick
      for (let j = Math.floor(yh / pp); j <= yl / pp; j++) {
        F.put(Math.round(xm / pp - 0.5), j, col, 0.9 * dim, isHovered ? 0.4 : 0);
      }
      // body: solid when up, dithered when down
      const top = Math.min(yo, yc);
      const bottom = Math.max(yo, yc, top + 1.5);
      const right = Math.max(x0 / pp + 1, x1 / pp);
      for (let j = Math.floor(top / pp); j <= bottom / pp; j++) {
        for (let i = Math.floor(x0 / pp); i < right; i++) {
          const edge = j === Math.floor(top / pp) || j >= Math.floor(bottom / pp);
          if (!edge && !up && bayer(i, j) > 0.55) continue;
          const color = mix(col, WHITE, (isHovered ? 0.3 : 0) + flash * 0.5);
          F.put(i, j, color, dim, (isHovered ? 0.4 : 0.06) + flash * 0.6 + (isLast ? 0.2 : 0));
        }
      }
      // volume
      const vy = H - (c.v / vmax) * VOLUME_H;
      for (let j = Math.floor(vy / pp); j < H / pp; j++) {
        for (let i = Math.floor(x0 / pp); i < right; i++) {
          if (bayer(i, j) < 0.5) F.put(i, j, col, 0.45 * dim);
        }
      }
    });
    // last-price line
    const last = cs[n - 1];
    const ly = yv(last.c);
    const lastUp = last.c >= last.o;
    for (let i = 0; i < F.cols; i++) {
      if (i % 2 === 0) F.put(i, Math.round(ly / pp - 0.5), lastUp ? P.ok : P.danger, 0.7, 0.3);
    }
    const tag = this.$(".tag");
    tag.textContent = last.c.toFixed(3);
    tag.style.top = `${ly}px`;
    tag.style.setProperty("--c", `var(--_${lastUp ? "ok" : "danger"})`);
    // hover cursor
    if (hk >= 0) {
      for (let j = 0; j < F.rows; j++) {
        if (j % 2) F.put(Math.round(((hk + 0.5) * bw) / pp - 0.5), j, P.fg, 0.45);
      }
    }
    this.flush(0.8, 4);
    // live data: redraw every frame unless motion is reduced
    return !R0;
  }
}

define("hf-candles", HCandles);

export { HCandles };

declare global {
  interface HTMLElementTagNameMap {
    "hf-candles": HCandles;
  }
}
