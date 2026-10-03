"use client";

/**
 * LumeSec Elements: shared helpers and small controls for the Smart Home components.
 *
 * Light colour (kelvin, mireds, HSV, OKLab, light on light themes) and ordered dither; dot lattices and batched
 * dot painting; glow sprites and theme-aware light compositing; path sampling for particles on wires, cables,
 * strips, pipes and energy edges, with static chevrons for reduced motion; motor travel for covers and doors;
 * unit, time and countdown formatting; a client-only clock; seeded randomness, value and curl noise; polygon
 * helpers; a pointer drag hook; and the controls every card repeats (RollDigits, StatusChip, BatteryChip,
 * HomeSwitch, HomeSegmented, HomeSlider, HomeStepper, HomeIcon).
 *
 * Conventions:
 * - Canvas coordinates are CSS pixels with y down (`useCanvas` pre-scales the context by the device pixel ratio).
 * - Angles are radians in path and motion helpers; degrees for hue, `angleFromPointer` and component props.
 * - Temperatures in props are Celsius, power is watts, energy is kWh, durations are seconds unless a name says ms.
 * - Formatting defaults to the `en-US` locale so server and client agree; times that depend on the viewer's time
 *   zone render only after `useMounted()` is true.
 * - Importing this module touches no window, document or canvas. Hot paths take `out` parameters and do not
 *   allocate.
 */
import * as React from "react";

import type { CanvasSurface } from "@/lib/lumesec/canvas";
import { clamp, lerp, TAU, type RGB } from "@/lib/lumesec/math";
import { prefersReducedMotion, springStep, useAnimationLoop, useReducedMotion } from "@/lib/lumesec/motion";
import { ROLL_TIMING } from "@/lib/lumesec/roll-text";
import { useControllableState } from "@/lib/lumesec/use-controllable-state";
import { cn } from "@/lib/utils";

/* Types and class names ------------------------------------------------------------------------------- */

/** A point in CSS pixels or plan units. */
export type Point = { x: number; y: number };

/** Display unit for temperatures. Values in props are always Celsius. */
export type TemperatureUnit = "C" | "F";

/** Unit chosen by `powerUnitFor`. */
export type PowerUnit = "W" | "kW" | "MW";

/** Unit chosen by `formatEnergy`. */
export type EnergyUnit = "Wh" | "kWh" | "MWh";

/** Tone of a `StatusChip`, mapped to one theme token each. */
export type StatusTone = "neutral" | "accent" | "success" | "warning" | "info" | "destructive";

/** The card classes every component root uses. Merge with `cn(HOME_CARD, "...", className)`. */
export const HOME_CARD = "rounded-2xl border border-border bg-card text-card-foreground shadow-[0_14px_34px_-20px_rgb(0_0_0/0.4)]";

/** The collection's keyboard focus ring: a 2px `--lumesec` outline, 2px off the element, on `:focus-visible` only. */
export const HOME_FOCUS_RING =
  "outline-none focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-lumesec";

/**
 * A small secondary button: 32px tall, hairline border that mixes toward `--lumesec` on hover, focus ring,
 * 50 % opacity when disabled. Child SVGs are sized to 14px. Put `type="button"` on it.
 */
export const HOME_BUTTON =
  "inline-flex h-8 shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-border bg-card px-3 font-[inherit] text-[12.5px] leading-none font-medium whitespace-nowrap text-foreground transition-[border-color,background-color,color,opacity] duration-150 outline-none select-none hover:border-[color-mix(in_srgb,var(--lumesec)_50%,var(--border))] focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-lumesec disabled:pointer-events-none disabled:opacity-50 [&_svg]:size-3.5 [&_svg]:shrink-0";

/** The primary action of a card: `HOME_BUTTON` filled with `--lumesec`. Use it on its own, not merged with `HOME_BUTTON`. */
export const HOME_BUTTON_PRIMARY =
  "inline-flex h-8 shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-lumesec bg-lumesec px-3 font-[inherit] text-[12.5px] leading-none font-medium whitespace-nowrap text-lumesec-foreground transition-[border-color,background-color,color,opacity] duration-150 outline-none select-none hover:border-[color-mix(in_srgb,var(--lumesec)_86%,var(--foreground))] hover:bg-[color-mix(in_srgb,var(--lumesec)_86%,var(--foreground))] focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-2 focus-visible:outline-lumesec disabled:pointer-events-none disabled:opacity-50 [&_svg]:size-3.5 [&_svg]:shrink-0";

/** How far effects canvases reach past their component on every side, in CSS pixels. */
export const FX_BLEED = 40;

/**
 * Classes for an effects canvas that reaches `FX_BLEED` px past its `relative` parent on every side. A canvas
 * needs the explicit size: `-inset-10` alone leaves it at its 300x150 default. Add `aria-hidden="true"` and a
 * z-index; drawing coordinates are offset by `FX_BLEED`.
 */
export const HOME_FX_CANVAS = "pointer-events-none absolute -top-10 -left-10 block h-[calc(100%+80px)] w-[calc(100%+80px)]";

/* Colour ---------------------------------------------------------------------------------------------- */

/**
 * Approximate sRGB colour of a black-body light source (Tanner Helland's fit), clamped to 1000-40000 K. Channels
 * are 0-255 floats. UI ranges stay within 1500-6500 K, clear of the kink near 6600 K. Writes into `out` when given.
 */
export function kelvinToRgb(kelvin: number, out: RGB = [0, 0, 0]): RGB {
  const t = clamp(Number.isFinite(kelvin) ? kelvin : 6500, 1000, 40000) / 100;
  const red = t <= 66 ? 255 : 329.698727446 * Math.pow(t - 60, -0.1332047592);
  const green = t <= 66 ? 99.4708025861 * Math.log(t) - 161.1195681661 : 288.1221695283 * Math.pow(t - 60, -0.0755148492);
  const blue = t >= 66 ? 255 : t <= 19 ? 0 : 138.5177312231 * Math.log(t - 10) - 305.0447927307;
  out[0] = clamp(red, 0, 255);
  out[1] = clamp(green, 0, 255);
  out[2] = clamp(blue, 0, 255);
  return out;
}

/** Micro reciprocal degrees, 1e6 / K. Colour-temperature scales are linear in mireds. */
export function kelvinToMired(kelvin: number): number {
  return 1e6 / Math.max(1, kelvin);
}

/** Inverse of `kelvinToMired`. */
export function miredToKelvin(mired: number): number {
  return 1e6 / Math.max(1, mired);
}

/** English name of a white: Candle, Warm white, Soft white, Neutral white, Cool white or Daylight. */
export function whiteName(kelvin: number): string {
  if (kelvin < 2400) return "Candle";
  if (kelvin < 3000) return "Warm white";
  if (kelvin < 3600) return "Soft white";
  if (kelvin < 4600) return "Neutral white";
  if (kelvin < 5600) return "Cool white";
  return "Daylight";
}

/** HSV to RGB. Hue in degrees (wraps), saturation and value 0-1; channels 0-255. Writes into `out` when given. */
export function hsvToRgb(hue: number, saturation: number, value: number, out: RGB = [0, 0, 0]): RGB {
  const h = ((((hue % 360) + 360) % 360) / 60) || 0;
  const v = clamp(value, 0, 1) * 255;
  const chroma = v * clamp(saturation, 0, 1);
  const x = chroma * (1 - Math.abs((h % 2) - 1));
  const m = v - chroma;
  const sector = Math.floor(h) % 6;
  const r = sector === 0 || sector === 5 ? chroma : sector === 1 || sector === 4 ? x : 0;
  const g = sector === 1 || sector === 2 ? chroma : sector === 0 || sector === 3 ? x : 0;
  const b = sector === 3 || sector === 4 ? chroma : sector === 2 || sector === 5 ? x : 0;
  out[0] = r + m;
  out[1] = g + m;
  out[2] = b + m;
  return out;
}

/** RGB to HSV: hue 0-360 (0 for greys), saturation and value 0-1. */
export function rgbToHsv(color: RGB): { hue: number; saturation: number; value: number } {
  const r = clamp(color[0], 0, 255) / 255;
  const g = clamp(color[1], 0, 255) / 255;
  const b = clamp(color[2], 0, 255) / 255;
  const max = Math.max(r, g, b);
  const delta = max - Math.min(r, g, b);
  let hue = 0;
  if (delta > 1e-9) {
    if (max === r) hue = ((g - b) / delta) % 6;
    else if (max === g) hue = (b - r) / delta + 2;
    else hue = (r - g) / delta + 4;
    hue *= 60;
    if (hue < 0) hue += 360;
  }
  return { hue, saturation: max > 0 ? delta / max : 0, value: max };
}

const HEX_COLOR = /^#?([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i;

/**
 * Parses `#rgb`, `#rgba`, `#rrggbb` and `#rrggbbaa` (alpha ignored, `#` optional) for colour props; returns a copy
 * of `fallback` (mid grey) for anything else.
 */
export function hexToRgb(hex: string, fallback: RGB = [128, 128, 128]): RGB {
  const match = HEX_COLOR.exec(hex.trim());
  if (!match) return [fallback[0], fallback[1], fallback[2]];
  const digits = match[1];
  if (digits.length <= 4) {
    return [parseInt(digits[0] + digits[0], 16), parseInt(digits[1] + digits[1], 16), parseInt(digits[2] + digits[2], 16)];
  }
  return [parseInt(digits.slice(0, 2), 16), parseInt(digits.slice(2, 4), 16), parseInt(digits.slice(4, 6), 16)];
}

const toLinear = (channel: number) => {
  const c = clamp(channel, 0, 255) / 255;
  return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
};

const fromLinear = (value: number) => clamp((value <= 0.0031308 ? 12.92 * value : 1.055 * Math.pow(value, 1 / 2.4) - 0.055) * 255, 0, 255);

// scratch buffers: the OKLab helpers run per dot and must not allocate
const LAB_FROM = new Float64Array(3);
const LAB_TO = new Float64Array(3);

/** sRGB (0-255) to OKLab (Ottosson), written into `out` as [L, a, b]. */
function rgbToOklab(color: RGB, out: Float64Array) {
  const r = toLinear(color[0]);
  const g = toLinear(color[1]);
  const b = toLinear(color[2]);
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  out[0] = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s;
  out[1] = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
  out[2] = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
}

const LINEAR = new Float64Array(3);

/** OKLab to linear sRGB in `LINEAR`; returns whether every channel is inside [0, 1]. */
function oklabToLinear(lightness: number, a: number, b: number): boolean {
  const l = Math.pow(lightness + 0.3963377774 * a + 0.2158037573 * b, 3);
  const m = Math.pow(lightness - 0.1055613458 * a - 0.0638541728 * b, 3);
  const s = Math.pow(lightness - 0.0894841775 * a - 1.291485548 * b, 3);
  LINEAR[0] = 4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s;
  LINEAR[1] = -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s;
  LINEAR[2] = -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s;
  const margin = 1e-4;
  return LINEAR[0] >= -margin && LINEAR[0] <= 1 + margin && LINEAR[1] >= -margin && LINEAR[1] <= 1 + margin && LINEAR[2] >= -margin && LINEAR[2] <= 1 + margin;
}

/**
 * OKLab to sRGB (0-255). Colours outside the sRGB gamut lose chroma at constant lightness and hue until they fit,
 * so a saturated warm white stays amber instead of clipping to red.
 */
function oklabToRgb(lightness: number, a: number, b: number, out: RGB): RGB {
  const L = clamp(lightness, 0, 1);
  if (!oklabToLinear(L, a, b)) {
    let low = 0;
    let high = 1;
    for (let i = 0; i < 12; i++) {
      const middle = (low + high) / 2;
      if (oklabToLinear(L, a * middle, b * middle)) low = middle;
      else high = middle;
    }
    oklabToLinear(L, a * low, b * low);
  }
  out[0] = fromLinear(LINEAR[0]);
  out[1] = fromLinear(LINEAR[1]);
  out[2] = fromLinear(LINEAR[2]);
  return out;
}

/**
 * Perceptual mix of two colours in OKLab, for black-body tracks and cold-to-warm scales. `t` 0 gives `from`, 1
 * gives `to`. Writes into `out` when given (it may be `from` or `to`).
 */
export function mixOklab(from: RGB, to: RGB, t: number, out: RGB = [0, 0, 0]): RGB {
  rgbToOklab(from, LAB_FROM);
  rgbToOklab(to, LAB_TO);
  return oklabToRgb(lerp(LAB_FROM[0], LAB_TO[0], t), lerp(LAB_FROM[1], LAB_TO[1], t), lerp(LAB_FROM[2], LAB_TO[2], t), out);
}

/**
 * How a light colour is painted. On dark themes it returns `color` unchanged (copied into `out` when given). On
 * light themes it raises the OKLab chroma 1.7 times and moves the lightness `amount` (default 0.35) toward the
 * foreground, so warm, neutral and cool whites stay visible and distinct on a white card. It is the only rule for
 * drawing light on a light theme.
 */
export function lightInk(color: RGB, palette: { dark: boolean; foreground: RGB }, amount = 0.35, out?: RGB): RGB {
  if (palette.dark) {
    if (!out) return color;
    out[0] = color[0];
    out[1] = color[1];
    out[2] = color[2];
    return out;
  }
  rgbToOklab(palette.foreground, LAB_TO);
  const foregroundLightness = LAB_TO[0];
  rgbToOklab(color, LAB_FROM);
  return oklabToRgb(lerp(LAB_FROM[0], foregroundLightness, amount), LAB_FROM[1] * 1.7, LAB_FROM[2] * 1.7, out ?? [0, 0, 0]);
}

const BAYER_4X4 = Float32Array.from([0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5], (m) => (m + 0.5) / 16);

/**
 * 4x4 ordered-dither threshold of a lattice cell, in (0, 1). A dot shows where its threshold is below the local
 * density, so densities fill in a stable, even order. Negative indices work.
 */
export function bayer(column: number, row: number): number {
  return BAYER_4X4[((row & 3) << 2) | (column & 3)];
}

/* Lattices and drawing -------------------------------------------------------------------------------- */

/**
 * A dot lattice with per-dot statics in typed arrays (index `i` from 0 to `count - 1`): position in CSS px, its
 * cell, a stable random `seed` (0-1), `jitter` (0-1) for uneven fronts, `phase` (0-TAU) for twinkle and the
 * `bayer` dither threshold.
 */
export interface Lattice {
  /** Number of dots. */
  count: number;
  /** Distance between neighbouring dots in px. */
  pitch: number;
  /** Columns of the full grid before masking. */
  columns: number;
  /** Rows of the full grid before masking. */
  rows: number;
  /** Width of the box the lattice was built for. */
  width: number;
  /** Height of the box the lattice was built for. */
  height: number;
  x: Float32Array;
  y: Float32Array;
  column: Uint16Array;
  row: Uint16Array;
  seed: Float32Array;
  jitter: Float32Array;
  phase: Float32Array;
  bayer: Float32Array;
}

/** Options of `createLattice`. */
export interface LatticeOptions {
  /** Distance between dots in px. Default 4. */
  pitch?: number;
  /** Margin from the box edge in px. Default 2. */
  inset?: number;
  /** Hexagonal rows: odd rows shift by half a pitch and rows are `pitch * 0.866` apart. */
  hex?: boolean;
  /** Seed for the per-dot randoms. Default 0. */
  seed?: number;
  /** Keeps only the dots for which it returns true (a room, a disc, a zone). */
  mask?: (x: number, y: number) => boolean;
}

/** Integer hash of a lattice cell to [0, 1). Better spread than a sine hash, and it does not repeat. */
function hash2(x: number, y: number, seed: number): number {
  let h = Math.imul(x | 0, 0x27d4eb2d) ^ Math.imul(y | 0, 0x165667b1) ^ Math.imul(seed | 0, 0x9e3779b1);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

/**
 * Builds a square or hex lattice centred in a `width` x `height` box, once per resize. Per-dot randoms are stable
 * for a given seed, so the same box always gets the same pattern on server and client.
 */
export function createLattice(width: number, height: number, options: LatticeOptions = {}): Lattice {
  const pitch = Math.max(0.5, finiteOr(options.pitch, 4));
  const inset = finiteOr(options.inset, 2);
  const hex = options.hex ?? false;
  const seed = Math.round(finiteOr(options.seed, 0) * 1000);
  const mask = options.mask;
  const rowStep = hex ? pitch * 0.8660254 : pitch;
  const innerWidth = width - inset * 2;
  const innerHeight = height - inset * 2;
  const rows = innerHeight >= 0 && innerWidth >= 0 ? Math.floor(innerHeight / rowStep + 1e-6) + 1 : 0;
  const shift = hex && rows > 1 ? pitch / 2 : 0;
  const columns = rows > 0 && innerWidth - shift >= 0 ? Math.floor((innerWidth - shift) / pitch + 1e-6) + 1 : 0;
  const left = (width - (Math.max(0, columns - 1) * pitch + shift)) / 2;
  const top = (height - Math.max(0, rows - 1) * rowStep) / 2;

  const capacity = columns * rows;
  const x = new Float32Array(capacity);
  const y = new Float32Array(capacity);
  const column = new Uint16Array(capacity);
  const row = new Uint16Array(capacity);
  const seeds = new Float32Array(capacity);
  const jitter = new Float32Array(capacity);
  const phase = new Float32Array(capacity);
  const thresholds = new Float32Array(capacity);
  let count = 0;
  for (let r = 0; r < rows; r++) {
    const dy = top + r * rowStep;
    const offset = r & 1 ? shift : 0;
    for (let c = 0; c < columns; c++) {
      const dx = left + offset + c * pitch;
      if (mask && !mask(dx, dy)) continue;
      x[count] = dx;
      y[count] = dy;
      column[count] = c;
      row[count] = r;
      seeds[count] = hash2(c, r, seed + 1);
      jitter[count] = hash2(c, r, seed + 2);
      phase[count] = hash2(c, r, seed + 3) * TAU;
      thresholds[count] = bayer(c, r);
      count++;
    }
  }
  const trim = <T extends Float32Array | Uint16Array>(array: T): T => (count === capacity ? array : (array.slice(0, count) as T));
  return {
    count,
    pitch,
    columns,
    rows,
    width,
    height,
    x: trim(x),
    y: trim(y),
    column: trim(column),
    row: trim(row),
    seed: trim(seeds),
    jitter: trim(jitter),
    phase: trim(phase),
    bayer: trim(thresholds),
  };
}

interface DotBucket {
  /** `rgb(...)` of the quantised colour, built once per bucket. */
  style: string;
  alpha: number;
  /** x, y and size per dot, reused between frames. */
  data: Float32Array;
  length: number;
}

const QUANT_5 = 31 / 255;

/**
 * Collects square dots for a frame and draws them grouped by quantised colour (5 bits per channel) and alpha (16
 * levels), with one `fillStyle` and `globalAlpha` per group. Buffers are reused between frames, so a few thousand
 * dots per frame cause no garbage. Use it for any canvas with more than a few hundred dots.
 *
 * @example
 * const batch = new DotBatch(); // once, in a ref
 * for (let i = 0; i < lattice.count; i++) batch.add(lattice.x[i], lattice.y[i], 2, color, alpha);
 * batch.flush(context); // draws and empties the batch
 */
export class DotBatch {
  private buckets = new Map<number, DotBucket>();
  private active: DotBucket[] = [];
  private total = 0;

  /** Dots added since the last `flush` or `clear`. */
  get count(): number {
    return this.total;
  }

  /**
   * Adds a square dot centred on `(x, y)` with side `size` px. `color` is 0-255 RGB; `alpha` is 0-1, and dots
   * below 1/30 are skipped.
   */
  add(x: number, y: number, size: number, color: RGB, alpha: number): void {
    const level = alpha >= 1 ? 15 : alpha > 0 ? (alpha * 15 + 0.5) | 0 : 0;
    if (level <= 0) return;
    const r = color[0] <= 0 ? 0 : color[0] >= 255 ? 31 : (color[0] * QUANT_5 + 0.5) | 0;
    const g = color[1] <= 0 ? 0 : color[1] >= 255 ? 31 : (color[1] * QUANT_5 + 0.5) | 0;
    const b = color[2] <= 0 ? 0 : color[2] >= 255 ? 31 : (color[2] * QUANT_5 + 0.5) | 0;
    const key = (((((r << 5) | g) << 5) | b) << 4) | level;
    let bucket = this.buckets.get(key);
    if (!bucket) {
      const expand = (v: number) => Math.round((v * 255) / 31);
      bucket = { style: `rgb(${expand(r)},${expand(g)},${expand(b)})`, alpha: level / 15, data: new Float32Array(96), length: 0 };
      this.buckets.set(key, bucket);
    }
    if (bucket.length === 0) this.active.push(bucket);
    const at = bucket.length * 3;
    if (at + 3 > bucket.data.length) {
      const grown = new Float32Array(bucket.data.length * 2);
      grown.set(bucket.data);
      bucket.data = grown;
    }
    bucket.data[at] = x - size / 2;
    bucket.data[at + 1] = y - size / 2;
    bucket.data[at + 2] = size;
    bucket.length++;
    this.total++;
  }

  /** Draws every collected dot, resets `globalAlpha` to 1 and empties the batch. */
  flush(context: CanvasRenderingContext2D): void {
    for (const bucket of this.active) {
      context.globalAlpha = bucket.alpha;
      context.fillStyle = bucket.style;
      const data = bucket.data;
      for (let i = 0, end = bucket.length * 3; i < end; i += 3) context.fillRect(data[i], data[i + 1], data[i + 2], data[i + 2]);
    }
    context.globalAlpha = 1;
    this.clear();
  }

  /** Discards the collected dots without drawing them. */
  clear(): void {
    for (const bucket of this.active) bucket.length = 0;
    this.active.length = 0;
    this.total = 0;
    // a long run through many colours would otherwise keep every bucket alive
    if (this.buckets.size > 2048) this.buckets.clear();
  }
}

const glowCache = new Map<number, HTMLCanvasElement>();
const GLOW_CACHE_SIZE = 96;

/**
 * A cached radial glow canvas for a colour and radius (CSS px), drawn at 2x. Draw it centred:
 * `context.drawImage(sprite, x - radius, y - radius, radius * 2, radius * 2)`, or use `drawGlow`. Cached by colour
 * quantised to 4 bits per channel and the rounded radius (at most 256), up to 96 entries. Returns null on the
 * server.
 */
export function glowSprite(color: RGB, radius: number): HTMLCanvasElement | null {
  if (typeof document === "undefined") return null;
  const r = clamp(Math.round(finiteOr(radius, 1)), 1, 256);
  const quantise = (v: number) => Math.round(clamp(v, 0, 255) / 17);
  const red = quantise(color[0]);
  const green = quantise(color[1]);
  const blue = quantise(color[2]);
  const key = ((((red << 4) | green) << 4) | blue) * 1000 + r;
  const hit = glowCache.get(key);
  if (hit) return hit;
  const size = r * 4;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const context = canvas.getContext("2d");
  if (!context) return null;
  const rgb = `${red * 17},${green * 17},${blue * 17}`;
  const gradient = context.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  gradient.addColorStop(0, `rgba(${rgb},1)`);
  gradient.addColorStop(0.25, `rgba(${rgb},0.45)`);
  gradient.addColorStop(0.6, `rgba(${rgb},0.12)`);
  gradient.addColorStop(1, `rgba(${rgb},0)`);
  context.fillStyle = gradient;
  context.fillRect(0, 0, size, size);
  if (glowCache.size >= GLOW_CACHE_SIZE) {
    const oldest = glowCache.keys().next();
    if (!oldest.done) glowCache.delete(oldest.value);
  }
  glowCache.set(key, canvas);
  return canvas;
}

/** Draws `glowSprite(color, radius)` centred on `(x, y)` at `alpha`, restoring the previous `globalAlpha`. */
export function drawGlow(context: CanvasRenderingContext2D, color: RGB, x: number, y: number, radius: number, alpha = 1): void {
  if (alpha <= 0) return;
  const sprite = glowSprite(color, radius);
  if (!sprite) return;
  const previous = context.globalAlpha;
  context.globalAlpha = clamp(alpha, 0, 1);
  context.drawImage(sprite, x - radius, y - radius, radius * 2, radius * 2);
  context.globalAlpha = previous;
}

/**
 * Runs `draw` with additive compositing (`lighter`) on dark themes and `source-over` on light themes, then restores
 * `source-over` even if `draw` throws. Additive light disappears on a white card, so light themes use `lightInk`.
 */
export function withLight(context: CanvasRenderingContext2D, dark: boolean, draw: () => void): void {
  context.globalCompositeOperation = dark ? "lighter" : "source-over";
  try {
    draw();
  } finally {
    context.globalCompositeOperation = "source-over";
  }
}

/**
 * An offscreen canvas for a static layer (a sky, a disc, a floor plan), sized `width` x `height` CSS px at `dpr`
 * and pre-scaled, so it draws in CSS px like `useCanvas`. Pass the previous layer to reuse its canvas on resize; the
 * layer comes back cleared. Blit it with `context.drawImage(layer.canvas, 0, 0, layer.width, layer.height)`. Call it
 * from effects or draw code only; it returns null on the server or for an empty box.
 */
export function createLayer(width: number, height: number, dpr = 1, previous?: CanvasSurface | null): CanvasSurface | null {
  if (typeof document === "undefined" || !(width > 0) || !(height > 0)) return null;
  const canvas = previous?.canvas ?? document.createElement("canvas");
  const pixelWidth = Math.max(1, Math.round(width * dpr));
  const pixelHeight = Math.max(1, Math.round(height * dpr));
  if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
    canvas.width = pixelWidth;
    canvas.height = pixelHeight;
  }
  const context = previous?.context ?? canvas.getContext("2d");
  if (!context) return null;
  context.setTransform(dpr, 0, 0, dpr, 0, 0);
  context.clearRect(0, 0, width, height);
  return { canvas, context, width, height, dpr };
}

/** Options of `drawChevrons`. */
export interface ChevronOptions {
  /** Dot colour, 0-255 RGB. */
  color: RGB;
  /** Default 0.7. */
  alpha?: number;
  /** Distance between chevrons along the path in px. Default 16. */
  spacing?: number;
  /** Arm length in px. Default 3. */
  size?: number;
  /** 1 points along the path's own direction, -1 against it. Default 1. */
  direction?: 1 | -1;
  /** Start of the stretch to cover, in px along the path. Default 0. */
  from?: number;
  /** End of the stretch to cover, in px along the path. Default the path length. */
  to?: number;
}

const CHEVRON_POINT: PathPoint = { x: 0, y: 0, angle: 0 };
const CHEVRON_ARM = (140 * Math.PI) / 180;

/**
 * Draws small dotted chevrons (1.5px dots, two arms at ±140° from the travel direction) every `spacing` px along a
 * sampled path, pointing in the direction of flow. Every component that moves particles along a path uses this as
 * its reduced-motion picture. Resets `globalAlpha` to 1.
 */
export function drawChevrons(context: CanvasRenderingContext2D, path: PathSampler, options: ChevronOptions): void {
  const { color, alpha = 0.7, spacing = 16, size = 3, direction = 1 } = options;
  const from = clamp(finiteOr(options.from, 0), 0, path.length);
  const to = clamp(finiteOr(options.to, path.length), from, path.length);
  if (!(spacing > 0) || to - from < spacing / 2 || alpha <= 0) return;
  const dot = 1.5;
  const half = dot / 2;
  const reach = Math.max(dot, size);
  // centre each chevron on its sample: shift the tip forward by half the arm's along-path extent
  const lead = (reach * Math.cos(Math.PI - CHEVRON_ARM)) / 2;
  context.globalAlpha = clamp(alpha, 0, 1);
  context.fillStyle = `rgb(${color[0] | 0},${color[1] | 0},${color[2] | 0})`;
  for (let distance = from + spacing / 2; distance <= to; distance += spacing) {
    path.at(distance, CHEVRON_POINT);
    const heading = CHEVRON_POINT.angle + (direction < 0 ? Math.PI : 0);
    const tipX = CHEVRON_POINT.x + Math.cos(heading) * lead;
    const tipY = CHEVRON_POINT.y + Math.sin(heading) * lead;
    context.fillRect(tipX - half, tipY - half, dot, dot);
    const upper = heading + CHEVRON_ARM;
    const lower = heading - CHEVRON_ARM;
    for (let s = dot; s <= reach + 0.01; s += dot) {
      context.fillRect(tipX + Math.cos(upper) * s - half, tipY + Math.sin(upper) * s - half, dot, dot);
      context.fillRect(tipX + Math.cos(lower) * s - half, tipY + Math.sin(lower) * s - half, dot, dot);
    }
  }
  context.globalAlpha = 1;
}

/* Motion and paths ------------------------------------------------------------------------------------ */

/**
 * Frame-rate independent exponential easing toward `target`: after one `halfLife` half the distance remains.
 * `delta` and `halfLife` share a unit (seconds in loops). For smoothing 1 Hz readings between samples.
 */
export function approach(current: number, target: number, delta: number, halfLife: number): number {
  if (!(halfLife > 0)) return target;
  return target + (current - target) * Math.pow(2, -delta / halfLife);
}

/** Signed angular difference in radians, wrapped into (-π, π], so springs on angles take the short way round. */
export function shortestArc(from: number, to: number): number {
  let difference = (to - from) % TAU;
  if (difference > Math.PI) difference -= TAU;
  else if (difference <= -Math.PI) difference += TAU;
  return difference;
}

/**
 * Pointer angle around the centre of `rect` in degrees: 0 at the top, clockwise positive, in (-180, 180] (the
 * `ui-dial` convention).
 */
export function angleFromPointer(rect: Pick<DOMRect, "left" | "top" | "width" | "height">, clientX: number, clientY: number): number {
  const dx = clientX - (rect.left + rect.width / 2);
  const dy = clientY - (rect.top + rect.height / 2);
  const degrees = (Math.atan2(dx, -dy) * 180) / Math.PI;
  return degrees <= -180 ? 180 : degrees;
}

/** Flattens a cubic Bézier into `segments + 1` points (default 24), for building sampled paths. */
export function cubicPoints(p0: Point, p1: Point, p2: Point, p3: Point, segments = 24): Point[] {
  const count = Math.max(1, Math.round(segments));
  const points: Point[] = [];
  for (let i = 0; i <= count; i++) {
    const t = i / count;
    const u = 1 - t;
    const a = u * u * u;
    const b = 3 * u * u * t;
    const c = 3 * u * t * t;
    const d = t * t * t;
    points.push({ x: a * p0.x + b * p1.x + c * p2.x + d * p3.x, y: a * p0.y + b * p1.y + c * p2.y + d * p3.y });
  }
  return points;
}

/** A position on a sampled path with the direction of travel in radians (0 is right, positive is down). */
export interface PathPoint {
  x: number;
  y: number;
  angle: number;
}

/** Arc-length parametrised path built by `createPathSampler`. */
export interface PathSampler {
  /** Total length in px (or plan units). */
  readonly length: number;
  /** Whether the path wraps from its last point back to its first. */
  readonly closed: boolean;
  /**
   * The point `distance` along the path: clamped on open paths, wrapped on closed ones. Writes into `out` (pass a
   * reused object in hot loops) and returns it.
   */
  at(distance: number, out?: PathPoint): PathPoint;
}

/**
 * Builds a sampler over a polyline with a cumulative-length table and a binary search per lookup. Wires, cables,
 * strips, pipes, energy edges, tethers and outlines use it. The points are copied, so later changes to the array
 * do not affect the sampler. Build it once per resize, not per frame.
 */
export function createPathSampler(points: readonly Point[], closed = false): PathSampler {
  const count = points.length;
  const xs = new Float64Array(count);
  const ys = new Float64Array(count);
  for (let i = 0; i < count; i++) {
    xs[i] = points[i].x;
    ys[i] = points[i].y;
  }
  const segments = count < 2 ? 0 : closed ? count : count - 1;
  const cumulative = new Float64Array(segments + 1);
  const angles = new Float64Array(Math.max(1, segments));
  let firstAngle = Number.NaN;
  for (let i = 0; i < segments; i++) {
    const next = (i + 1) % count;
    const dx = xs[next] - xs[i];
    const dy = ys[next] - ys[i];
    const length = Math.hypot(dx, dy);
    cumulative[i + 1] = cumulative[i] + length;
    angles[i] = length > 1e-9 ? Math.atan2(dy, dx) : Number.NaN;
    if (Number.isNaN(firstAngle) && length > 1e-9) firstAngle = angles[i];
  }
  // zero-length segments keep the heading of the segment before them
  let heading = Number.isNaN(firstAngle) ? 0 : firstAngle;
  for (let i = 0; i < segments; i++) {
    if (Number.isNaN(angles[i])) angles[i] = heading;
    else heading = angles[i];
  }
  const total = cumulative[segments];

  return {
    length: total,
    closed,
    at(distance: number, out: PathPoint = { x: 0, y: 0, angle: 0 }): PathPoint {
      if (segments === 0 || !(total > 0)) {
        out.x = count ? xs[0] : 0;
        out.y = count ? ys[0] : 0;
        out.angle = segments ? angles[0] : 0;
        return out;
      }
      let d = Number.isFinite(distance) ? distance : 0;
      d = closed ? ((d % total) + total) % total : clamp(d, 0, total);
      let low = 0;
      let high = segments - 1;
      while (low < high) {
        const middle = (low + high + 1) >> 1;
        if (cumulative[middle] <= d) low = middle;
        else high = middle - 1;
      }
      const span = cumulative[low + 1] - cumulative[low];
      const t = span > 0 ? (d - cumulative[low]) / span : 0;
      const next = (low + 1) % count;
      out.x = xs[low] + (xs[next] - xs[low]) * t;
      out.y = ys[low] + (ys[next] - ys[low]) * t;
      out.angle = angles[low];
      return out;
    },
  };
}

/**
 * Particle speed (px/s, log of power) and spacing (px, falls with the square root of power) for current drawn as
 * dots: 25 px/s at 10 W, 76 px/s at 1 kW, 106 px/s at 10 kW. Below 10 W (in either direction) speed is 0 and
 * spacing Infinity. Writes into `out` when given.
 */
export function powerFlow(watts: number, out: { speed: number; spacing: number } = { speed: 0, spacing: 0 }): { speed: number; spacing: number } {
  const power = Math.abs(finiteOr(watts, 0));
  if (power < 10) {
    out.speed = 0;
    out.spacing = Number.POSITIVE_INFINITY;
    return out;
  }
  out.speed = 16 + 30 * Math.log10(1 + power / 10);
  out.spacing = clamp(64 / Math.sqrt(1 + power / 50), 7, 64);
  return out;
}

/**
 * Advances a motor-driven position (covers, doors, slats) toward `target` at device speed: full speed is
 * `range / travelSeconds`, reached over a 0.25 s ramp, and it brakes on `v <= sqrt(2 a d)` so it stops on the
 * target; within `range * 0.0005` it snaps. A new target in the other direction slows, stops and reverses. Mutates
 * `state`; returns whether it is still moving. `range` defaults to 100 (percent).
 */
export function travelStep(state: { position: number; velocity: number }, target: number, delta: number, travelSeconds: number, range = 100): boolean {
  const speed = Math.abs(range) / Math.max(0.05, finiteOr(travelSeconds, 10));
  const acceleration = speed / 0.25;
  const snap = Math.abs(range) * 0.0005;
  const remaining = target - state.position;
  if (Math.abs(remaining) <= snap) {
    state.position = target;
    state.velocity = 0;
    return false;
  }
  const direction = remaining > 0 ? 1 : -1;
  const desired = direction * Math.min(speed, Math.sqrt(2 * acceleration * Math.abs(remaining)));
  if (state.velocity * direction > Math.abs(desired)) {
    state.velocity = desired;
  } else {
    const limit = acceleration * delta;
    state.velocity += clamp(desired - state.velocity, -limit, limit);
  }
  state.position += state.velocity * delta;
  if ((target - state.position) * direction <= snap) {
    state.position = target;
    state.velocity = 0;
    return false;
  }
  return true;
}

/* Geometry -------------------------------------------------------------------------------------------- */

/** Even-odd hit test, for masking lattices to rooms, zones and beds. */
export function pointInPolygon(x: number, y: number, polygon: readonly Point[]): boolean {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const a = polygon[i];
    const b = polygon[j];
    if (a.y > y !== b.y > y && x < ((b.x - a.x) * (y - a.y)) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}

/**
 * Shortest distance from a point to the edges of a polygon or, with `closed` false, a polyline. 0 on an edge,
 * positive inside and outside (combine with `pointInPolygon` for a signed distance). Infinity for no points.
 */
export function distanceToPolygon(x: number, y: number, polygon: readonly Point[], closed = true): number {
  const count = polygon.length;
  if (count === 0) return Number.POSITIVE_INFINITY;
  if (count === 1) return Math.hypot(x - polygon[0].x, y - polygon[0].y);
  let best = Number.POSITIVE_INFINITY;
  const segments = closed ? count : count - 1;
  for (let i = 0; i < segments; i++) {
    const a = polygon[i];
    const b = polygon[(i + 1) % count];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const lengthSquared = dx * dx + dy * dy;
    const t = lengthSquared > 0 ? clamp(((x - a.x) * dx + (y - a.y) * dy) / lengthSquared, 0, 1) : 0;
    const distance = Math.hypot(x - (a.x + dx * t), y - (a.y + dy * t));
    if (distance < best) best = distance;
  }
  return best;
}

/** Area centroid of a simple polygon (the vertex mean when the area is 0), for room and zone labels. */
export function polygonCentroid(polygon: readonly Point[]): Point {
  const count = polygon.length;
  if (count === 0) return { x: 0, y: 0 };
  let area = 0;
  let cx = 0;
  let cy = 0;
  for (let i = 0; i < count; i++) {
    const a = polygon[i];
    const b = polygon[(i + 1) % count];
    const cross = a.x * b.y - b.x * a.y;
    area += cross;
    cx += (a.x + b.x) * cross;
    cy += (a.y + b.y) * cross;
  }
  if (Math.abs(area) < 1e-9) {
    let sx = 0;
    let sy = 0;
    for (const p of polygon) {
      sx += p.x;
      sy += p.y;
    }
    return { x: sx / count, y: sy / count };
  }
  return { x: cx / (3 * area), y: cy / (3 * area) };
}

/* Randomness and noise -------------------------------------------------------------------------------- */

/**
 * Deterministic PRNG (mulberry32) returning values in [0, 1), for procedural demo data that must match between
 * server and client. Integer seeds give the standard sequence; fractional seeds are scaled first.
 */
export function seededRandom(seed: number): () => number {
  let state = (Number.isInteger(seed) ? seed : Math.round(finiteOr(seed, 0) * 65536)) >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Smooth 2D value noise in [0, 1]: one random value per integer lattice point, blended with smoothstep. Scale the
 * inputs to set the feature size (0.01-0.1 for px). Cheap enough for several thousand calls per frame. `seed` is an
 * integer.
 */
export function valueNoise(x: number, y: number, seed = 0): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const u = fx * fx * (3 - 2 * fx);
  const v = fy * fy * (3 - 2 * fy);
  const a = hash2(ix, iy, seed);
  const b = hash2(ix + 1, iy, seed);
  const c = hash2(ix, iy + 1, seed);
  const d = hash2(ix + 1, iy + 1, seed);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

/**
 * Divergence-free flow from the curl of value noise, `(dn/dy, -dn/dx)`, roughly in [-1, 1] (mean magnitude about
 * 0.4). The gradient is analytic, averaged over two lattices offset by half a cell, so the field has no grid lines
 * and particles neither clump nor thin out. Writes into `out` and returns it. Smoke and air particles use it:
 * `v += curl * strength` with inputs scaled like `valueNoise` (0.012 per px for room-sized swirls).
 */
export function curlNoise(x: number, y: number, seed: number, out: Point): Point {
  let gradientX = 0;
  let gradientY = 0;
  for (let k = 0; k < 2; k++) {
    const px = x + k * 0.5;
    const py = y + k * 0.5;
    const ix = Math.floor(px);
    const iy = Math.floor(py);
    const fx = px - ix;
    const fy = py - iy;
    const u = fx * fx * (3 - 2 * fx);
    const v = fy * fy * (3 - 2 * fy);
    const a = hash2(ix, iy, seed + k);
    const b = hash2(ix + 1, iy, seed + k);
    const c = hash2(ix, iy + 1, seed + k);
    const d = hash2(ix + 1, iy + 1, seed + k);
    const twist = a - b - c + d;
    gradientX += 6 * fx * (1 - fx) * (b - a + twist * v);
    gradientY += 6 * fy * (1 - fy) * (c - a + twist * u);
  }
  out.x = gradientY / 2;
  out.y = -gradientX / 2;
  return out;
}

/* Numbers, units and time ----------------------------------------------------------------------------- */

/**
 * Guards numeric props: `null`, `undefined`, NaN and infinities become `fallback`, then the result is clamped to the
 * optional bounds.
 */
export function finiteOr(value: number | null | undefined, fallback: number, min?: number, max?: number): number {
  let result = typeof value === "number" && Number.isFinite(value) ? value : fallback;
  if (min !== undefined && result < min) result = min;
  if (max !== undefined && result > max) result = max;
  return result;
}

/** Decimal places of a step such as 0.25 or 1e-3, for clean rounding. */
function decimalsOf(value: number): number {
  const text = String(value);
  const exponent = text.indexOf("e-");
  if (exponent >= 0) return Number(text.slice(exponent + 2)) + Math.max(0, text.slice(0, exponent).split(".")[1]?.length ?? 0);
  const dot = text.indexOf(".");
  return dot < 0 ? 0 : text.length - dot - 1;
}

/**
 * Rounds `value` to the nearest multiple of `step` counted from `origin`, without floating-point dust
 * (`snapToStep(0.1 + 0.2, 0.1)` is 0.3). A step of 0 or less returns the value unchanged.
 */
export function snapToStep(value: number, step: number, origin = 0): number {
  if (!(step > 0) || !Number.isFinite(value)) return value;
  const snapped = origin + Math.round((value - origin) / step) * step;
  return Number(snapped.toFixed(Math.min(12, decimalsOf(step) + decimalsOf(origin))));
}

const numberFormats = new Map<string, Intl.NumberFormat>();

/** A cached Intl formatter; an unknown locale falls back to en-US instead of throwing. */
function cachedNumberFormat(locale: string, key: string, options: Intl.NumberFormatOptions): Intl.NumberFormat {
  const cacheKey = `${locale}|${key}`;
  let format = numberFormats.get(cacheKey);
  if (!format) {
    try {
      format = new Intl.NumberFormat(locale, options);
    } catch {
      format = new Intl.NumberFormat("en-US", options);
    }
    if (numberFormats.size > 128) numberFormats.clear();
    numberFormats.set(cacheKey, format);
  }
  return format;
}

/** Rounds half away from zero and removes negative zero, so `-0.04` with one digit reads `0.0`, not `-0.0`. */
function roundTo(value: number, digits: number): number {
  const factor = Math.pow(10, digits);
  const rounded = (Math.sign(value) * Math.round(Math.abs(value) * factor)) / factor;
  return rounded === 0 ? 0 : rounded;
}

/**
 * Fixed-digit number formatting with grouping (`1,180`, `21.4`) and a cached `Intl.NumberFormat`; the locale
 * defaults to `en-US` so server and client agree. NaN formats as `–`.
 */
export function formatNumber(value: number, digits: number, locale = "en-US"): string {
  if (Number.isNaN(value)) return "–";
  const places = clamp(Math.round(finiteOr(digits, 0)), 0, 20);
  const format = cachedNumberFormat(locale, `n${places}`, { minimumFractionDigits: places, maximumFractionDigits: places });
  return format.format(Number.isFinite(value) ? roundTo(value, places) : value);
}

/**
 * Picks W, kW or MW for a power in watts, with hysteresis: up at 1000 W, back down below 950 W (and 1 MW / 0.95 MW),
 * so a reading around 1 kW does not flicker between units. Keep the previous unit in a ref and pass it back.
 */
export function powerUnitFor(watts: number, previous?: PowerUnit): PowerUnit {
  const power = Math.abs(finiteOr(watts, 0));
  if (power >= 1e6 || (previous === "MW" && power >= 0.95e6)) return "MW";
  if (power >= 1000 || ((previous === "kW" || previous === "MW") && power >= 950)) return "kW";
  return "W";
}

/**
 * Formats power with a sensible number of digits per unit: W 0 (1 below 10 W); kW 2 below 10, 1 below 100, else 0;
 * MW 2. Pass the unit from `powerUnitFor` to keep hysteresis, and `digits` to override. Negative values keep their
 * sign.
 */
export function formatPower(watts: number, options: { locale?: string; unit?: PowerUnit; digits?: number } = {}): { value: string; unit: PowerUnit } {
  const power = finiteOr(watts, 0);
  const unit = options.unit ?? powerUnitFor(power);
  const scaled = unit === "MW" ? power / 1e6 : unit === "kW" ? power / 1000 : power;
  const size = Math.abs(scaled);
  const digits =
    options.digits ?? (unit === "W" ? (size > 0 && size < 10 ? 1 : 0) : unit === "kW" ? (size < 10 ? 2 : size < 100 ? 1 : 0) : 2);
  return { value: formatNumber(scaled, digits, options.locale), unit };
}

/** Formats energy given in kWh: Wh below 1 kWh (0 digits), kWh (2 digits below 10, 1 below 100, else 0), MWh from 1000 kWh (2 digits). */
export function formatEnergy(kilowattHours: number, locale = "en-US"): { value: string; unit: EnergyUnit } {
  const energy = finiteOr(kilowattHours, 0);
  const size = Math.abs(energy);
  if (size < 1) return { value: formatNumber(energy * 1000, 0, locale), unit: "Wh" };
  if (size < 1000) return { value: formatNumber(energy, size < 10 ? 2 : size < 100 ? 1 : 0, locale), unit: "kWh" };
  return { value: formatNumber(energy / 1000, 2, locale), unit: "MWh" };
}

/**
 * Currency formatting with a cached formatter (`€0.38` for EUR in en-US). Below 0.1 it shows three decimals so
 * prices per kWh read; `digits` overrides. An unknown currency code formats as `0.38 XYZ`.
 */
export function formatCost(amount: number, currency: string, locale = "en-US", digits?: number): string {
  const value = finiteOr(amount, 0);
  const size = Math.abs(value);
  const places = digits ?? (size > 0 && size < 0.1 ? 3 : 2);
  try {
    const format = cachedNumberFormat(locale, `c${currency}|${places}`, {
      style: "currency",
      currency,
      minimumFractionDigits: places,
      maximumFractionDigits: places,
    });
    return format.format(roundTo(value, places));
  } catch {
    return `${formatNumber(value, places, locale)} ${currency}`;
  }
}

/** Converts a Celsius value to the display unit. */
export function toDisplayTemperature(celsius: number, unit: TemperatureUnit): number {
  return unit === "F" ? (celsius * 9) / 5 + 32 : celsius;
}

/** Converts a display value back to Celsius. */
export function fromDisplayTemperature(value: number, unit: TemperatureUnit): number {
  return unit === "F" ? ((value - 32) * 5) / 9 : value;
}

/** `°C` or `°F`. */
export function temperatureSymbol(unit: TemperatureUnit): string {
  return unit === "F" ? "°F" : "°C";
}

/** The number only (default one decimal) in the display unit, ready for `RollDigits`; set the symbol separately. */
export function formatTemperature(celsius: number, unit: TemperatureUnit, options: { locale?: string; digits?: number } = {}): string {
  return formatNumber(toDisplayTemperature(celsius, unit), options.digits ?? 1, options.locale);
}

/**
 * Short durations: `45 s`, `12 min`, `1 h 20 min`, `2 h`, `3 d 4 h`. Rounds up: to whole seconds below a minute,
 * whole minutes below a day, whole hours from a day. Negative and non-finite values read `0 s`.
 */
export function formatDuration(seconds: number): string {
  const total = Math.max(0, finiteOr(seconds, 0));
  const wholeSeconds = Math.ceil(total - 1e-6);
  if (wholeSeconds < 60) return `${wholeSeconds} s`;
  const minutes = Math.ceil(total / 60 - 1e-6);
  if (minutes < 60) return `${minutes} min`;
  if (minutes < 1440) {
    const hours = Math.floor(minutes / 60);
    const rest = minutes % 60;
    return rest ? `${hours} h ${rest} min` : `${hours} h`;
  }
  const hours = Math.ceil(total / 3600 - 1e-6);
  const days = Math.floor(hours / 24);
  const rest = hours % 24;
  return rest ? `${days} d ${rest} h` : `${days} d`;
}

const pad2 = (value: number) => (value < 10 ? `0${value}` : String(value));

/**
 * Clock-style countdowns, rounded up to whole seconds: `0:24`, `12:05`, `1:02:05`. Boost, auto-lock, exit delay,
 * silence, scan and watering timers use it. Negative values read `0:00`.
 */
export function formatCountdown(seconds: number): string {
  const total = Math.max(0, Math.ceil(finiteOr(seconds, 0) - 1e-6));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const rest = total % 60;
  return hours ? `${hours}:${pad2(minutes)}:${pad2(rest)}` : `${minutes}:${pad2(rest)}`;
}

/**
 * `06:30`, or `6:30 AM` with `hour12`, from minutes after midnight (wraps; fractions are dropped). No Intl, so it is
 * identical on server and client.
 */
export function formatTimeOfDay(minutes: number, hour12 = false): string {
  const total = (((Math.floor(finiteOr(minutes, 0)) % 1440) + 1440) % 1440) | 0;
  const hours = Math.floor(total / 60);
  const rest = total % 60;
  if (!hour12) return `${pad2(hours)}:${pad2(rest)}`;
  return `${hours % 12 || 12}:${pad2(rest)} ${hours < 12 ? "AM" : "PM"}`;
}

/** Minutes after local midnight of a date, with seconds as a fraction (`14:30:30` gives 870.5). Client only: it depends on the time zone. */
export function minutesOfDay(date: Date): number {
  return date.getHours() * 60 + date.getMinutes() + date.getSeconds() / 60;
}

const toEpoch = (time: Date | number) => (typeof time === "number" ? time : time.getTime());

/**
 * English relative times with locale numbers: `now` within 10 s, then `12 s ago`, `12 min ago`, `2 h ago`,
 * `3 d ago`, and `in 5 min` for the future. Call it only after mount (`useMounted`, `useNow`).
 */
export function formatRelativeTime(then: Date | number, now: Date | number, locale = "en-US"): string {
  const difference = (toEpoch(now) - toEpoch(then)) / 1000;
  if (!Number.isFinite(difference)) return "";
  const size = Math.abs(difference);
  if (size < 10) return "now";
  let amount = size / 86400;
  let unit = "d";
  if (size < 60) {
    amount = size;
    unit = "s";
  } else if (size < 3600) {
    amount = size / 60;
    unit = "min";
  } else if (size < 86400) {
    amount = size / 3600;
    unit = "h";
  }
  const text = `${formatNumber(Math.floor(amount), 0, locale)} ${unit}`;
  return difference > 0 ? `${text} ago` : `in ${text}`;
}

const dateFormats = new Map<string, Intl.DateTimeFormat>();

/** `Sep 12` in the viewer's time zone, with a cached formatter. Call it only after mount. */
export function formatShortDate(date: Date | number, locale = "en-US"): string {
  let format = dateFormats.get(locale);
  if (!format) {
    try {
      format = new Intl.DateTimeFormat(locale, { month: "short", day: "numeric" });
    } catch {
      format = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric" });
    }
    dateFormats.set(locale, format);
  }
  return format.format(toEpoch(date));
}

/* Hooks ----------------------------------------------------------------------------------------------- */

interface Clock {
  date: Date;
  listeners: Set<() => void>;
  timeout: number;
  interval: number;
}

const clocks = new Map<number, Clock>();

function clockFor(interval: number): Clock {
  let clock = clocks.get(interval);
  if (!clock) {
    clock = { date: new Date(), listeners: new Set(), timeout: 0, interval: 0 };
    clocks.set(interval, clock);
  }
  return clock;
}

/** One shared timer per interval, aligned to multiples of it (whole seconds, whole half minutes), so readouts tick together. */
function subscribeClock(interval: number, listener: () => void) {
  const clock = clockFor(interval);
  if (clock.listeners.size === 0) {
    clock.date = new Date();
    const tick = () => {
      clock.date = new Date();
      clock.listeners.forEach((notify) => notify());
    };
    clock.timeout = window.setTimeout(
      () => {
        tick();
        clock.interval = window.setInterval(tick, interval);
      },
      interval - (Date.now() % interval),
    );
  }
  clock.listeners.add(listener);
  return () => {
    clock.listeners.delete(listener);
    if (clock.listeners.size === 0) {
      window.clearTimeout(clock.timeout);
      window.clearInterval(clock.interval);
    }
  };
}

const noSubscription = () => () => {};
const serverNull = () => null;
const serverFalse = () => false;
const clientTrue = () => true;

/**
 * The current time for schedules, tariffs and countdowns. Returns `override` when given; otherwise `null` on the
 * server and during hydration, then a Date refreshed every `intervalMs` (default 30000, minimum 1000). Components
 * with the same interval share one timer, aligned to multiples of the interval.
 */
export function useNow(intervalMs = 30000, override?: Date): Date | null {
  const interval = Math.max(1000, Math.round(finiteOr(intervalMs, 30000)));
  const frozen = override !== undefined;
  const subscribe = React.useCallback((listener: () => void) => (frozen ? () => {} : subscribeClock(interval, listener)), [interval, frozen]);
  const getSnapshot = React.useCallback(() => {
    if (frozen) return null;
    const clock = clockFor(interval);
    // an idle clock may be stale; refresh it before the first subscriber reads it
    if (clock.listeners.size === 0 && Date.now() - clock.date.getTime() >= interval) clock.date = new Date();
    return clock.date;
  }, [interval, frozen]);
  const now = React.useSyncExternalStore(subscribe, getSnapshot, serverNull);
  return override ?? now;
}

/**
 * False on the server and during hydration, true afterwards. Gates anything that depends on the clock, the time
 * zone or the viewport.
 */
export function useMounted(): boolean {
  return React.useSyncExternalStore(noSubscription, clientTrue, serverFalse);
}

/**
 * A pointer gesture in the element's own coordinates (CSS px from its top-left corner), measured from the box at
 * press time, with the offset from the press point and the time since it in ms. Each callback gets a fresh object.
 */
export interface DragState {
  /** Current pointer x relative to the element's box at press time. */
  x: number;
  y: number;
  /** Press point. */
  startX: number;
  startY: number;
  /** `x - startX` and `y - startY`. */
  dx: number;
  dy: number;
  /** The element's size at press time. */
  width: number;
  height: number;
  /** Milliseconds since the press. */
  elapsed: number;
  /** `mouse`, `touch` or `pen`. */
  pointerType: string;
}

/** Options of `useDragGesture`. Callbacks always see the latest props. */
export interface DragGestureOptions {
  /** Ignores new presses while true. */
  disabled?: boolean;
  /** Maximum movement in px for a release to count as a tap. Default 6. */
  tapSlop?: number;
  /** Maximum press duration in ms for a tap. Default 250. */
  tapMs?: number;
  /**
   * Called on press. Return `false` to decline it (no capture, no further callbacks), for example for presses
   * outside a ring. Call `event.preventDefault()` here to keep focus and text selection where they are.
   */
  onStart?: (drag: DragState, event: React.PointerEvent<HTMLElement>) => boolean | void;
  /** Called for every pointer move while the gesture is active. */
  onMove?: (drag: DragState, event: React.PointerEvent<HTMLElement>) => void;
  /** Called once when the gesture ends: on release, on pointer cancel, on lost capture or on Escape (`cancelled`). */
  onEnd?: (drag: DragState, result: { tap: boolean; cancelled: boolean }) => void;
}

interface DragSession {
  pointerId: number;
  element: HTMLElement;
  left: number;
  top: number;
  width: number;
  height: number;
  startX: number;
  startY: number;
  startTime: number;
  pointerType: string;
  last: DragState;
  onKey: (event: KeyboardEvent) => void;
}

function dragStateOf(session: DragSession, clientX: number, clientY: number): DragState {
  const x = clientX - session.left;
  const y = clientY - session.top;
  return {
    x,
    y,
    startX: session.startX,
    startY: session.startY,
    dx: x - session.startX,
    dy: y - session.startY,
    width: session.width,
    height: session.height,
    elapsed: performance.now() - session.startTime,
    pointerType: session.pointerType,
  };
}

/**
 * Pointer handlers to spread on an element: primary button only, pointer capture, tap detection, and Escape cancels
 * an active drag (the key is consumed). Every draggable control in the collection uses it. Give the element
 * `touch-action: none` (`touch-none`), or `pan-y` for horizontal drags inside a scrolling page, so touch drags are
 * not taken over by scrolling.
 *
 * @example
 * const gesture = useDragGesture({ onMove: (drag) => setLevel(1 - drag.y / drag.height) });
 * return <div className="touch-none" {...gesture} />;
 */
export function useDragGesture(
  options: DragGestureOptions,
): Pick<React.DOMAttributes<HTMLElement>, "onPointerDown" | "onPointerMove" | "onPointerUp" | "onPointerCancel" | "onLostPointerCapture"> {
  const latest = React.useRef(options);
  const session = React.useRef<DragSession | null>(null);
  React.useEffect(() => {
    latest.current = options;
  });

  const finish = React.useCallback((cancelled: boolean, clientX?: number, clientY?: number) => {
    const active = session.current;
    if (!active) return;
    session.current = null;
    window.removeEventListener("keydown", active.onKey, true);
    try {
      if (active.element.hasPointerCapture(active.pointerId)) active.element.releasePointerCapture(active.pointerId);
    } catch {
      // the pointer is already gone
    }
    const drag = clientX === undefined || clientY === undefined ? { ...active.last, elapsed: performance.now() - active.startTime } : dragStateOf(active, clientX, clientY);
    const { tapSlop = 6, tapMs = 250, onEnd } = latest.current;
    const tap = !cancelled && Math.hypot(drag.dx, drag.dy) <= tapSlop && drag.elapsed <= tapMs;
    onEnd?.(drag, { tap, cancelled });
  }, []);

  // a component that unmounts mid-drag must not leave its Escape listener behind
  React.useEffect(
    () => () => {
      const active = session.current;
      if (active) window.removeEventListener("keydown", active.onKey, true);
      session.current = null;
    },
    [],
  );

  const onPointerDown = React.useCallback(
    (event: React.PointerEvent<HTMLElement>) => {
      const current = latest.current;
      if (current.disabled || session.current || event.button !== 0 || !event.isPrimary) return;
      const element = event.currentTarget;
      const rect = element.getBoundingClientRect();
      const x = event.clientX - rect.left;
      const y = event.clientY - rect.top;
      const drag: DragState = { x, y, startX: x, startY: y, dx: 0, dy: 0, width: rect.width, height: rect.height, elapsed: 0, pointerType: event.pointerType };
      if (current.onStart?.(drag, event) === false) return;
      const onKey = (keyEvent: KeyboardEvent) => {
        if (keyEvent.key !== "Escape") return;
        keyEvent.preventDefault();
        keyEvent.stopPropagation();
        finish(true);
      };
      session.current = {
        pointerId: event.pointerId,
        element,
        left: rect.left,
        top: rect.top,
        width: rect.width,
        height: rect.height,
        startX: x,
        startY: y,
        startTime: performance.now(),
        pointerType: event.pointerType,
        last: drag,
        onKey,
      };
      try {
        element.setPointerCapture(event.pointerId);
      } catch {
        // capture can fail for a pointer that is already up; the gesture still works without it
      }
      window.addEventListener("keydown", onKey, true);
    },
    [finish],
  );

  const onPointerMove = React.useCallback((event: React.PointerEvent<HTMLElement>) => {
    const active = session.current;
    if (!active || event.pointerId !== active.pointerId) return;
    const drag = dragStateOf(active, event.clientX, event.clientY);
    active.last = drag;
    latest.current.onMove?.(drag, event);
  }, []);

  const onPointerUp = React.useCallback(
    (event: React.PointerEvent<HTMLElement>) => {
      const active = session.current;
      if (active && event.pointerId === active.pointerId) finish(false, event.clientX, event.clientY);
    },
    [finish],
  );

  const onPointerCancel = React.useCallback(
    (event: React.PointerEvent<HTMLElement>) => {
      const active = session.current;
      if (active && event.pointerId === active.pointerId) finish(true);
    },
    [finish],
  );

  return React.useMemo(
    () => ({ onPointerDown, onPointerMove, onPointerUp, onPointerCancel, onLostPointerCapture: onPointerCancel }),
    [onPointerDown, onPointerMove, onPointerUp, onPointerCancel],
  );
}

/* RollDigits ------------------------------------------------------------------------------------------ */

/** Props of `RollDigits`. */
export interface RollDigitsProps extends Omit<React.ComponentProps<"span">, "children"> {
  /** The formatted value, such as `1,180`, `21.4` or `0:24`. Units and symbols usually sit outside it. */
  value: string;
  /** Forces the roll direction: 1 rolls up (new digits come from below), -1 rolls down. Default: from the numeric change. */
  direction?: 1 | -1;
  /** Set to false to swap digits without animating (also the case with reduced motion). */
  animate?: boolean;
  /** Delay between rolling columns in ms, starting from the right. Default 24. */
  stagger?: number;
}

interface DigitSlot {
  /** Stable React key and animation id. */
  id: number;
  /** Column counted from the right, so units keep their column as a number grows. */
  position: number;
  char: string;
  /** The outgoing glyph while a change animates. */
  previous: string | null;
  /** Serial of the change still to animate, 0 for none. */
  change: number;
  direction: 1 | -1;
  delay: number;
  phase: "live" | "enter" | "exit";
}

interface DigitState {
  value: string;
  slots: DigitSlot[];
  serial: number;
  nextId: number;
}

/** Masks the top and bottom 4px of each column so rolling glyphs fade at the edges instead of clipping. */
const DIGIT_MASK: React.CSSProperties = {
  maskImage: "linear-gradient(to bottom, transparent 0, #000 4px, #000 calc(100% - 4px), transparent 100%)",
  WebkitMaskImage: "linear-gradient(to bottom, transparent 0, #000 4px, #000 calc(100% - 4px), transparent 100%)",
};

const isDigit = (char: string | null) => char !== null && char >= "0" && char <= "9";

/** The number in a formatted value (digits, a leading minus and the decimal point only); NaN when there is none. */
function parseDisplayNumber(text: string): number {
  let digits = "";
  for (const char of text) {
    if ((char >= "0" && char <= "9") || char === ".") digits += char;
    else if ((char === "-" || char === "−") && digits === "") digits = "-";
  }
  return Number.parseFloat(digits);
}

function rollDirection(from: string, to: string): 1 | -1 {
  const before = parseDisplayNumber(from);
  const after = parseDisplayNumber(to);
  return Number.isFinite(before) && Number.isFinite(after) && after < before ? -1 : 1;
}

function initialDigits(value: string): DigitState {
  const chars = Array.from(value);
  return {
    value,
    serial: 0,
    nextId: chars.length,
    slots: chars.map((char, i) => ({ id: i, position: chars.length - 1 - i, char, previous: null, change: 0, direction: 1, delay: 0, phase: "live" })),
  };
}

function nextDigits(state: DigitState, value: string, forced: 1 | -1 | undefined, instant: boolean, stagger: number): DigitState {
  const chars = Array.from(value);
  const direction = forced ?? rollDirection(state.value, value);
  const serial = state.serial + 1;
  let nextId = state.nextId;
  const live = new Map<number, DigitSlot>();
  const exiting: DigitSlot[] = [];
  for (const slot of state.slots) {
    if (slot.phase === "exit") {
      if (!instant) exiting.push(slot);
    } else live.set(slot.position, slot);
  }
  for (const slot of live.values()) {
    if (slot.position >= chars.length && !instant) exiting.push({ ...slot, previous: null, change: serial, delay: 0, phase: "exit" });
  }
  // walk from the right so the stagger starts at the last column
  const fresh: DigitSlot[] = [];
  let rank = 0;
  for (let position = 0; position < chars.length; position++) {
    const char = chars[chars.length - 1 - position];
    const old = live.get(position);
    if (old && old.char === char) {
      fresh.push(old);
    } else if (old) {
      fresh.push(
        instant
          ? { ...old, char, previous: null, change: 0, phase: "live" }
          : { ...old, char, previous: old.char, change: serial, direction, delay: rank++ * stagger, phase: "live" },
      );
    } else {
      fresh.push(
        instant
          ? { id: nextId++, position, char, previous: null, change: 0, direction, delay: 0, phase: "live" }
          : { id: nextId++, position, char, previous: null, change: serial, direction, delay: rank++ * stagger, phase: "enter" },
      );
    }
  }
  exiting.sort((a, b) => b.position - a.position);
  return { value, serial, nextId, slots: [...exiting, ...fresh.reverse()] };
}

/** Drops a finished slot animation from the state: removes exited columns, clears outgoing glyphs. */
function settleDigit(state: DigitState, id: number, change: number): DigitState {
  const slot = state.slots.find((item) => item.id === id);
  if (!slot || slot.change !== change) return state;
  if (slot.phase === "exit") return { ...state, slots: state.slots.filter((item) => item.id !== id) };
  return { ...state, slots: state.slots.map((item) => (item.id === id ? { ...item, previous: null, change: 0, phase: "live" } : item)) };
}

const WIDTH_TIMING = { duration: 250, easing: "cubic-bezier(.2,.8,.2,1)" } as const;
const FADE_TIMING = { duration: 120, easing: "ease-out" } as const;

/** Starts the WAAPI animations for one column. Resolves `done` when they finish (not when a newer change cancels them). */
function playDigit(element: HTMLElement, slot: DigitSlot, done: () => void) {
  const incoming = element.querySelector<HTMLElement>("[data-roll=in]");
  const outgoing = element.querySelector<HTMLElement>("[data-roll=out]");
  for (const node of [element, incoming, outgoing]) node?.getAnimations?.().forEach((animation) => animation.cancel());
  const animations: Animation[] = [];
  const delay = slot.delay;

  if (slot.phase === "exit") {
    const width = element.getBoundingClientRect().width;
    animations.push(element.animate([{ width: `${width}px`, opacity: 1 }, { width: "0px", opacity: 0 }], { ...WIDTH_TIMING, fill: "forwards" }));
  } else {
    if (slot.phase === "enter") {
      const width = element.getBoundingClientRect().width;
      animations.push(element.animate([{ width: "0px" }, { width: `${width}px` }], { ...WIDTH_TIMING, delay, fill: "backwards" }));
    }
    const roll = isDigit(slot.char) && (slot.previous === null || isDigit(slot.previous));
    const sign = slot.direction;
    if (incoming) {
      animations.push(
        roll
          ? incoming.animate(
              [
                { transform: `translateY(${sign * 100}%)`, opacity: 0 },
                { opacity: 1, offset: 0.55 },
                { transform: "translateY(0)", opacity: 1 },
              ],
              { ...ROLL_TIMING, delay, fill: "backwards" },
            )
          : incoming.animate([{ opacity: 0 }, { opacity: 1 }], { ...FADE_TIMING, delay, fill: "backwards" }),
      );
    }
    if (outgoing) {
      animations.push(
        roll
          ? outgoing.animate(
              [
                { transform: "translateY(0)", opacity: 1 },
                { opacity: 0.3, offset: 0.45 },
                { transform: `translateY(${-sign * 100}%)`, opacity: 0 },
              ],
              { ...ROLL_TIMING, delay, fill: "both" },
            )
          : outgoing.animate([{ opacity: 1 }, { opacity: 0 }], { ...FADE_TIMING, delay, fill: "both" }),
      );
    }
  }
  if (animations.length === 0) {
    queueMicrotask(done);
    return;
  }
  // a newer change cancels these animations and rejects `finished`; that change settles the column instead
  Promise.all(animations.map((animation) => animation.finished)).then(done, () => {});
}

/**
 * A per-digit odometer for readouts. Each changed digit rolls in the direction of the numeric change, starting from
 * the right with a small stagger, in tabular figures; other characters cross-fade, and columns added or removed on
 * the left grow or shrink. Screen readers get the full value once. With reduced motion or `animate={false}` digits
 * swap instantly. The server renders the plain characters.
 *
 * Animate user-driven changes always and live readings at most once per second.
 *
 * @example
 * <span className="text-[44px] leading-none font-semibold tracking-[-0.02em]">
 *   <RollDigits value={formatTemperature(temperature, unit)} />
 * </span>
 */
export function RollDigits({ value, direction, animate = true, stagger = 24, className, ...props }: RollDigitsProps) {
  const reducedMotion = useReducedMotion();
  const instant = !animate || reducedMotion;
  const [state, setState] = React.useState(() => initialDigits(value));
  // Derive the columns during render, so the new value is in the first paint after the change.
  if (state.value !== value) setState(nextDigits(state, value, direction, instant, Math.max(0, finiteOr(stagger, 24))));

  const nodes = React.useRef(new Map<number, HTMLSpanElement>());
  const played = React.useRef(new Map<number, number>());

  React.useLayoutEffect(() => {
    const seen = played.current;
    const ids = new Set<number>();
    for (const slot of state.slots) {
      ids.add(slot.id);
      if (!slot.change || seen.get(slot.id) === slot.change) continue;
      seen.set(slot.id, slot.change);
      const { id, change } = slot;
      const done = () => setState((current) => settleDigit(current, id, change));
      const element = nodes.current.get(id);
      if (!element || typeof element.animate !== "function") queueMicrotask(done);
      else playDigit(element, slot, done);
    }
    for (const id of seen.keys()) if (!ids.has(id)) seen.delete(id);
  }, [state.slots]);

  return (
    <span data-slot="roll-digits" className={cn("inline-flex tabular-nums", className)} {...props}>
      <span className="sr-only">{value}</span>
      {state.slots.map((slot) => (
        <span
          key={slot.id}
          ref={(node) => {
            if (node) nodes.current.set(slot.id, node);
            else nodes.current.delete(slot.id);
          }}
          aria-hidden="true"
          className="relative -my-1 block overflow-hidden py-1 whitespace-pre"
          style={DIGIT_MASK}
        >
          <span data-roll="in" className="block">
            {slot.char}
          </span>
          {slot.previous !== null ? (
            <span data-roll="out" className="absolute top-1 left-0 block">
              {slot.previous}
            </span>
          ) : null}
        </span>
      ))}
    </span>
  );
}

/* StatusChip and BatteryChip -------------------------------------------------------------------------- */

/** Props of `StatusChip`. */
export interface StatusChipProps extends React.ComponentProps<"span"> {
  /** Colour of border, fill and text, all mixed from one token. Default `neutral`. */
  tone?: StatusTone;
  /** Shows a 6px status dot in the tone's full colour before the text. */
  dot?: boolean;
}

const CHIP_TONES: Record<StatusTone, string> = {
  neutral:
    "border-[color-mix(in_srgb,var(--muted-foreground)_40%,var(--border))] bg-[color-mix(in_srgb,var(--muted-foreground)_10%,transparent)] text-[color-mix(in_srgb,var(--muted-foreground)_78%,var(--foreground))]",
  accent:
    "border-[color-mix(in_srgb,var(--lumesec)_40%,var(--border))] bg-[color-mix(in_srgb,var(--lumesec)_10%,transparent)] text-[color-mix(in_srgb,var(--lumesec)_78%,var(--foreground))]",
  success:
    "border-[color-mix(in_srgb,var(--lumesec-success)_40%,var(--border))] bg-[color-mix(in_srgb,var(--lumesec-success)_10%,transparent)] text-[color-mix(in_srgb,var(--lumesec-success)_78%,var(--foreground))]",
  warning:
    "border-[color-mix(in_srgb,var(--lumesec-warning)_40%,var(--border))] bg-[color-mix(in_srgb,var(--lumesec-warning)_10%,transparent)] text-[color-mix(in_srgb,var(--lumesec-warning)_78%,var(--foreground))]",
  info: "border-[color-mix(in_srgb,var(--lumesec-info)_40%,var(--border))] bg-[color-mix(in_srgb,var(--lumesec-info)_10%,transparent)] text-[color-mix(in_srgb,var(--lumesec-info)_78%,var(--foreground))]",
  destructive:
    "border-[color-mix(in_srgb,var(--destructive)_40%,var(--border))] bg-[color-mix(in_srgb,var(--destructive)_10%,transparent)] text-[color-mix(in_srgb,var(--destructive)_78%,var(--foreground))]",
};

const CHIP_DOTS: Record<StatusTone, string> = {
  neutral: "bg-muted-foreground",
  accent: "bg-lumesec",
  success: "bg-lumesec-success",
  warning: "bg-lumesec-warning",
  info: "bg-lumesec-info",
  destructive: "bg-destructive",
};

/**
 * The collection's status chip: a 22px pill with border, fill and text mixed from one theme token. Text uses
 * tabular figures, so countdowns inside it do not jitter. Give live states `role="status"` or `role="alert"` at
 * the call site where the brief asks for it.
 *
 * @example
 * <StatusChip tone="warning" dot>Door open</StatusChip>
 */
export function StatusChip({ tone = "neutral", dot = false, className, children, ...props }: StatusChipProps) {
  return (
    <span
      data-slot="status-chip"
      data-tone={tone}
      className={cn(
        "inline-flex h-[22px] max-w-full shrink-0 items-center gap-1 rounded-full border px-2 text-[11.5px] leading-none font-medium whitespace-nowrap tabular-nums",
        CHIP_TONES[tone],
        className,
      )}
      {...props}
    >
      {dot ? <span aria-hidden="true" className={cn("size-1.5 shrink-0 rounded-full", CHIP_DOTS[tone])} /> : null}
      {children}
    </span>
  );
}

/** Props of `BatteryChip`. */
export interface BatteryChipProps extends Omit<React.ComponentProps<"span">, "children"> {
  /** Battery level in percent, 0-100. */
  level: number;
  /** Locale for the number. Default `en-US`. */
  locale?: string;
}

/**
 * A neutral chip with a 14x8 battery glyph filled to `level` and the percentage (`68 %`). It turns warning below 20
 * and destructive below 10. Its text reads "Battery 68 %" to screen readers.
 */
export function BatteryChip({ level, locale = "en-US", className, ...props }: BatteryChipProps) {
  const percent = Math.round(finiteOr(level, 0, 0, 100));
  const tone: StatusTone = percent < 10 ? "destructive" : percent < 20 ? "warning" : "neutral";
  return (
    <StatusChip data-slot="battery-chip" tone={tone} className={cn("gap-1.5", className)} {...props}>
      <svg aria-hidden="true" viewBox="0 0 14 8" className="h-2 w-3.5 shrink-0 overflow-visible">
        <rect x="0.5" y="0.5" width="11" height="7" rx="2" fill="none" stroke="currentColor" strokeOpacity={0.75} />
        <rect x="12.4" y="2.6" width="1.4" height="2.8" rx="0.6" fill="currentColor" fillOpacity={0.75} />
        {percent > 0 ? <rect x="2" y="2" width={Math.max(0.8, (8 * percent) / 100)} height="4" rx="0.8" fill="currentColor" /> : null}
      </svg>
      <span className="sr-only">Battery </span>
      {`${formatNumber(percent, 0, locale)} %`}
    </StatusChip>
  );
}

/* HomeSwitch ------------------------------------------------------------------------------------------ */

/** Props of `HomeSwitch`. */
export interface HomeSwitchProps extends Omit<React.ComponentProps<"button">, "value" | "onChange"> {
  /** Controlled state. Use with `onCheckedChange`. */
  checked?: boolean;
  /** Initial state when uncontrolled. Default false. */
  defaultChecked?: boolean;
  /** Called when the user toggles the switch. */
  onCheckedChange?: (checked: boolean) => void;
  /** `sm` 36x20, `md` 44x26 (default), `lg` 52x30. */
  size?: "sm" | "md" | "lg";
}

const SWITCH_TRACK = { sm: "h-5 w-9", md: "h-[26px] w-11", lg: "h-[30px] w-[52px]" } as const;
const SWITCH_THUMB = {
  sm: "size-4 group-data-[state=checked]/switch:translate-x-4",
  md: "size-[22px] group-data-[state=checked]/switch:translate-x-[18px]",
  lg: "size-[26px] group-data-[state=checked]/switch:translate-x-[22px]",
} as const;

/**
 * A `role="switch"` pill: `bg-muted` to `bg-lumesec` in 200 ms, the thumb moving on `cubic-bezier(.3,1.4,.5,1)`
 * over 280 ms. Space and Enter toggle (it is a native button). It has no visible label: pass `aria-label` or
 * `aria-labelledby`. With `name` it submits `on` through a hidden input while checked, like a checkbox.
 *
 * @example
 * <HomeSwitch aria-label="Oscillate" checked={oscillate} onCheckedChange={setOscillate} />
 */
export function HomeSwitch({ checked, defaultChecked = false, onCheckedChange, size = "md", name, disabled, className, onClick, ...props }: HomeSwitchProps) {
  const [on, setOn] = useControllableState({ value: checked, defaultValue: defaultChecked, onChange: onCheckedChange });
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      data-slot="home-switch"
      data-state={on ? "checked" : "unchecked"}
      disabled={disabled}
      onClick={(event) => {
        onClick?.(event);
        if (!event.defaultPrevented) setOn((value) => !value);
      }}
      className={cn(
        "group/switch relative inline-flex shrink-0 cursor-pointer items-center rounded-full bg-muted p-[2px] font-[inherit] shadow-[inset_0_0_0_1px_var(--border)] transition-[background-color,box-shadow] duration-200 select-none [-webkit-tap-highlight-color:transparent] data-[state=checked]:bg-lumesec data-[state=checked]:shadow-[inset_0_0_0_1px_transparent] disabled:cursor-not-allowed disabled:opacity-50 motion-reduce:transition-none",
        HOME_FOCUS_RING,
        SWITCH_TRACK[size],
        className,
      )}
      {...props}
    >
      <span
        aria-hidden="true"
        className={cn(
          "pointer-events-none block rounded-full bg-lumesec-foreground shadow-[0_1px_2px_rgb(0_0_0/0.28),0_0_0_0.5px_rgb(0_0_0/0.12)] transition-transform duration-[280ms] ease-[cubic-bezier(.3,1.4,.5,1)] motion-reduce:transition-none",
          SWITCH_THUMB[size],
        )}
      />
      {name && on ? <input type="hidden" name={name} value="on" /> : null}
    </button>
  );
}

/* HomeSegmented --------------------------------------------------------------------------------------- */

/** One option of `HomeSegmented`. */
export interface SegmentedOption<T extends string> {
  value: T;
  /** Visible text and the radio's accessible name. */
  label: string;
  /** A 14px icon before the label, such as `<HomeIcon name="flame" />`. */
  icon?: React.ReactNode;
  disabled?: boolean;
}

/** Props of `HomeSegmented`; `label` is the group's accessible name. */
export interface HomeSegmentedProps<T extends string> extends Omit<React.ComponentProps<"div">, "defaultValue" | "onChange"> {
  /** Controlled selection. Use with `onValueChange`. */
  value?: T;
  /** Initial selection when uncontrolled. */
  defaultValue: T;
  /** Called when the user picks an option (click or arrow keys). */
  onValueChange?: (value: T) => void;
  /** The options, in order. All columns get the same width. */
  options: readonly SegmentedOption<T>[];
  /** Accessible name of the radio group. */
  label: string;
  /** `sm` (34px, 12px text) for many or long options in a narrow card, `md` (38px) otherwise. */
  size?: "sm" | "md";
  /** Disables every option. */
  disabled?: boolean;
  /** Submits the selected value through a hidden input. */
  name?: string;
}

const SEGMENTED_SIZES = {
  sm: { root: "h-[34px]", option: "gap-1 px-1.5 text-[12px]" },
  md: { root: "h-[38px]", option: "gap-1.5 px-2.5 text-[12.5px]" },
} as const;

/**
 * A `role="radiogroup"` segmented control in equal columns, with roving focus (arrows, Home, End; selection follows
 * focus; disabled options are skipped). The selection pill slides to the chosen option over 300 ms on
 * `cubic-bezier(.3,1.3,.5,1)`; its position is pure CSS, so the server markup is already correct. Full width by
 * default; pass `className="w-auto inline-grid"` for a compact one.
 *
 * @example
 * <HomeSegmented label="Mode" defaultValue="heat" options={[{ value: "heat", label: "Heat" }, { value: "off", label: "Off" }]} />
 */
export function HomeSegmented<T extends string>({
  value,
  defaultValue,
  onValueChange,
  options,
  label,
  size = "md",
  disabled = false,
  name,
  className,
  ...props
}: HomeSegmentedProps<T>) {
  const [selected, setSelected] = useControllableState<T>({ value, defaultValue, onChange: onValueChange });
  const buttons = React.useRef<(HTMLButtonElement | null)[]>([]);
  const count = options.length;
  const selectedIndex = options.findIndex((option) => option.value === selected);
  const focusIndex = selectedIndex >= 0 && !options[selectedIndex].disabled ? selectedIndex : options.findIndex((option) => !option.disabled);

  function enabledFrom(from: number, step: 1 | -1) {
    for (let k = 1; k <= count; k++) {
      const index = (((from + step * k) % count) + count) % count;
      if (!options[index].disabled) return index;
    }
    return -1;
  }

  function handleKeyDown(event: React.KeyboardEvent<HTMLButtonElement>, index: number) {
    let next = -1;
    if (event.key === "ArrowRight" || event.key === "ArrowDown") next = enabledFrom(index, 1);
    else if (event.key === "ArrowLeft" || event.key === "ArrowUp") next = enabledFrom(index, -1);
    else if (event.key === "Home") next = enabledFrom(-1, 1);
    else if (event.key === "End") next = enabledFrom(count, -1);
    else return;
    event.preventDefault();
    if (next < 0) return;
    setSelected(options[next].value);
    buttons.current[next]?.focus();
  }

  const sizes = SEGMENTED_SIZES[size];
  return (
    <div
      role="radiogroup"
      aria-label={label}
      aria-disabled={disabled || undefined}
      data-slot="home-segmented"
      data-disabled={disabled ? "" : undefined}
      className={cn(
        "relative grid w-full auto-cols-fr grid-flow-col rounded-[10px] bg-muted p-[3px] shadow-[inset_0_0_0_1px_var(--border)] data-[disabled]:opacity-50",
        sizes.root,
        className,
      )}
      {...props}
    >
      {selectedIndex >= 0 && count > 0 ? (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute top-[3px] bottom-[3px] left-[3px] rounded-[7px] border border-border bg-card shadow-[0_1px_2px_rgb(0_0_0/0.1)] transition-transform duration-300 ease-[cubic-bezier(.3,1.3,.5,1)] motion-reduce:transition-none"
          style={{ width: `calc((100% - 6px) / ${count})`, transform: `translateX(${selectedIndex * 100}%)` }}
        />
      ) : null}
      {options.map((option, index) => {
        const checked = index === selectedIndex;
        return (
          <button
            key={option.value}
            ref={(node) => {
              buttons.current[index] = node;
            }}
            type="button"
            role="radio"
            aria-checked={checked}
            data-state={checked ? "checked" : "unchecked"}
            tabIndex={index === focusIndex ? 0 : -1}
            disabled={disabled || option.disabled}
            onClick={() => setSelected(option.value)}
            onKeyDown={(event) => handleKeyDown(event, index)}
            className={cn(
              "relative z-[1] inline-flex min-w-0 cursor-pointer items-center justify-center rounded-[7px] font-[inherit] leading-none font-medium whitespace-nowrap text-muted-foreground transition-colors duration-150 outline-none select-none hover:text-foreground focus-visible:outline-2 focus-visible:outline-solid focus-visible:-outline-offset-1 focus-visible:outline-lumesec disabled:cursor-not-allowed disabled:opacity-50 data-[state=checked]:text-foreground [&_svg]:size-3.5 [&_svg]:shrink-0",
              sizes.option,
            )}
          >
            {option.icon}
            <span className="truncate">{option.label}</span>
          </button>
        );
      })}
      {name ? <input type="hidden" name={name} value={selected} /> : null}
    </div>
  );
}

/* HomeSlider ------------------------------------------------------------------------------------------ */

/** Props of `HomeSlider`. */
export interface HomeSliderProps extends Omit<React.ComponentProps<"div">, "defaultValue" | "onChange"> {
  /** Controlled value. Use with `onValueChange`. */
  value?: number;
  /** Initial value when uncontrolled. Default `min`. */
  defaultValue?: number;
  /** Called with the committed value: on release, on a tap and on each key press. */
  onValueChange?: (value: number) => void;
  /** Called while dragging, each time the snapped value under the pointer changes. */
  onValueInput?: (value: number) => void;
  /** Default 0. */
  min?: number;
  /** Default 100. */
  max?: number;
  /** Snapping and arrow-key step. Default 1. */
  step?: number;
  /** PageUp and PageDown step. Default a tenth of the range, at least `step`. With `stops` they move two stops. */
  pageStep?: number;
  /**
   * Detent values: the slider only commits these (clipped to min-max), the thumb springs to the nearest one with a
   * small pop on release, arrows move one stop, and each stop gets a tick on the track.
   */
  stops?: readonly number[];
  /** Accessible name of the slider. */
  label: string;
  /** `aria-valuetext`, such as `(v) => \`${v} %\``. */
  valueText?: (value: number) => string;
  /**
   * Replaces the default `bg-lumesec` fill with a custom layer (a dot ramp, a kelvin scale), rendered inside the
   * 6px rounded track; size it with `absolute inset-0` or `size-full`.
   */
  track?: React.ReactNode;
  /** CSS colour for the thumb, such as the device colour. Default `--lumesec-foreground`, light in both themes like the switch thumb. */
  thumbColor?: string;
  /** Submits the committed value through a hidden input. */
  name?: string;
  /** Dims the slider and ignores input. */
  disabled?: boolean;
}

const THUMB_SIZE = 16;
const SLIDER_POSITION = "--home-slider-p";
const SLIDER_FILL_STYLE: React.CSSProperties = { width: `calc(${THUMB_SIZE / 2}px + (100% - ${THUMB_SIZE}px) * var(${SLIDER_POSITION}))` };
const SLIDER_THUMB_STYLE: React.CSSProperties = { left: `calc((100% - ${THUMB_SIZE}px) * var(${SLIDER_POSITION}))` };
const POP_KEYFRAMES: Keyframe[] = [{ transform: "scale(1)" }, { transform: "scale(1.22)", offset: 0.4 }, { transform: "scale(1)" }];

/**
 * CSS `left` of a value on a `HomeSlider` track as a fraction 0-1 of its range: the thumb's centre never leaves the
 * track. Use it to place tick labels under stops: `style={{ left: sliderOffset((stop - min) / (max - min)) }}` with
 * `-translate-x-1/2`.
 */
export function sliderOffset(fraction: number): string {
  return `calc(${THUMB_SIZE / 2}px + (100% - ${THUMB_SIZE}px) * ${clamp(finiteOr(fraction, 0), 0, 1)})`;
}

/** Sorted, unique stops inside the range. */
function sliderStops(stops: readonly number[] | undefined, low: number, high: number): number[] {
  if (!stops?.length) return [];
  const inside = stops.filter((stop) => Number.isFinite(stop) && stop >= low && stop <= high);
  return [...new Set(inside)].sort((a, b) => a - b);
}

function nearestStopIndex(stops: readonly number[], value: number): number {
  let best = 0;
  for (let i = 1; i < stops.length; i++) if (Math.abs(stops[i] - value) < Math.abs(stops[best] - value)) best = i;
  return best;
}

function snapSlider(raw: number, low: number, high: number, step: number, stops: readonly number[]): number {
  const value = clamp(finiteOr(raw, low), low, high);
  if (stops.length) return stops[nearestStopIndex(stops, value)];
  return clamp(snapToStep(value, step, low), low, high);
}

/** Writes the thumb position (0-1, with a little room for spring overshoot) into the slider's CSS variable. */
function paintSlider(element: HTMLElement | null, position: number) {
  element?.style.setProperty(SLIDER_POSITION, clamp(position, -0.03, 1.03).toFixed(4));
}

/** Hands a node to a caller's ref and to an internal one; returns the React 19 callback-ref cleanup. */
function attachRef<T>(node: T | null, own: React.RefObject<T | null>, ref: React.Ref<T> | undefined) {
  own.current = node;
  if (typeof ref === "function") {
    const cleanup = ref(node);
    return () => {
      own.current = null;
      if (typeof cleanup === "function") cleanup();
      else ref(null);
    };
  }
  if (ref) ref.current = node;
  return () => {
    own.current = null;
    if (ref) ref.current = null;
  };
}

/**
 * A plain horizontal slider: 24px hit area (`touch-action: none` on it only), a 6px `bg-muted` track with a
 * `bg-lumesec` fill and a 16px light thumb (the switch thumb colour) on a spring (k=520, d=0.72). Pressing glides the thumb to the press
 * point, dragging follows the pointer, release springs it to the snapped value. `onValueChange` fires on release
 * and keys, `onValueInput` while dragging. Arrows, PageUp/PageDown and Home/End. With reduced motion it jumps.
 *
 * @example
 * <HomeSlider label="Brightness" defaultValue={70} min={1} valueText={(v) => `${v} %`} onValueChange={setBrightness} />
 */
export function HomeSlider({
  value,
  defaultValue,
  onValueChange,
  onValueInput,
  min = 0,
  max = 100,
  step = 1,
  pageStep,
  stops,
  label,
  valueText,
  track,
  thumbColor,
  name,
  disabled = false,
  className,
  style,
  ref,
  onKeyDown,
  onPointerDown,
  ...props
}: HomeSliderProps) {
  const low = finiteOr(min, 0);
  const high = Math.max(low, finiteOr(max, 100));
  const span = high - low;
  const stepSize = finiteOr(step, 1) > 0 ? finiteOr(step, 1) : 1;
  const detents = React.useMemo(() => sliderStops(stops, low, high), [stops, low, high]);
  const snap = (raw: number) => snapSlider(raw, low, high, stepSize, detents);
  const fractionOf = (v: number) => (span > 0 ? clamp((v - low) / span, 0, 1) : 0);

  const [committed, setCommitted] = useControllableState<number>({
    value: value === undefined ? undefined : snap(value),
    defaultValue: snap(defaultValue ?? low),
    onChange: onValueChange,
  });
  const [live, setLive] = React.useState<number | null>(null);
  const [dragging, setDragging] = React.useState(false);
  const shown = live ?? committed;
  // The server markup places the thumb with this; the loop moves it from there through the CSS variable.
  const [origin] = React.useState(() => fractionOf(committed));

  const rootRef = React.useRef<HTMLDivElement>(null);
  const knobRef = React.useRef<HTMLSpanElement>(null);
  const motion = React.useRef({ position: origin, velocity: 0, target: origin, dragging: false, glide: false, pop: false, reported: committed });
  const setRootRef = React.useCallback((node: HTMLDivElement | null) => attachRef(node, rootRef, ref), [ref]);

  const loop = useAnimationLoop(rootRef, (_time, delta) => {
    const state = motion.current;
    if (!state.dragging || state.glide) {
      if (prefersReducedMotion()) {
        state.position = state.target;
        state.velocity = 0;
      } else springStep(state, state.target, delta);
    }
    const settled = Math.abs(state.position - state.target) < 0.0005 && Math.abs(state.velocity) < 0.002;
    if (settled) {
      state.position = state.target;
      state.velocity = 0;
      state.glide = false;
    }
    paintSlider(rootRef.current, state.position);
    if (state.pop && Math.abs(state.position - state.target) < 0.006) {
      state.pop = false;
      const knob = knobRef.current;
      if (knob && typeof knob.animate === "function" && !prefersReducedMotion()) {
        knob.animate(POP_KEYFRAMES, { duration: 260, easing: "cubic-bezier(.2,1.5,.4,1)" });
      }
    }
    return !settled;
  });

  // A committed value that changes from outside (or is refused by a controlled parent) moves the thumb.
  const committedFraction = fractionOf(committed);
  React.useEffect(() => {
    if (dragging) return;
    const state = motion.current;
    state.target = committedFraction;
    if (prefersReducedMotion()) {
      state.position = committedFraction;
      state.velocity = 0;
      paintSlider(rootRef.current, committedFraction);
    }
    loop.kick();
  }, [committedFraction, dragging, loop]);

  const pointerFraction = (drag: DragState) => clamp((drag.x - THUMB_SIZE / 2) / Math.max(1, drag.width - THUMB_SIZE), 0, 1);

  function report(fraction: number) {
    const state = motion.current;
    const next = snap(low + fraction * span);
    if (next === state.reported) return;
    state.reported = next;
    setLive(next);
    onValueInput?.(next);
  }

  const gesture = useDragGesture({
    disabled,
    onStart: (drag, event) => {
      event.preventDefault();
      rootRef.current?.focus({ preventScroll: true });
      const state = motion.current;
      const fraction = pointerFraction(drag);
      state.dragging = true;
      state.reported = committed;
      state.target = fraction;
      if (prefersReducedMotion()) {
        state.position = fraction;
        state.velocity = 0;
      } else state.glide = true; // glide to the press point instead of jumping
      setDragging(true);
      setLive(committed);
      report(fraction);
      loop.kick();
    },
    onMove: (drag) => {
      const state = motion.current;
      const fraction = pointerFraction(drag);
      state.glide = false;
      state.position = fraction;
      state.target = fraction;
      state.velocity = 0;
      report(fraction);
      loop.kick();
    },
    onEnd: (drag, { cancelled }) => {
      const state = motion.current;
      state.dragging = false;
      state.glide = false;
      setDragging(false);
      setLive(null);
      if (!cancelled) {
        const final = snap(low + pointerFraction(drag) * span);
        state.target = fractionOf(final);
        state.pop = detents.length > 0;
        setCommitted(final);
      }
      loop.kick();
    },
  });

  function keyValue(key: string, from: number): number | null {
    if (detents.length) {
      const index = nearestStopIndex(detents, from);
      const last = detents.length - 1;
      if (key === "ArrowRight" || key === "ArrowUp") return detents[Math.min(last, index + 1)];
      if (key === "ArrowLeft" || key === "ArrowDown") return detents[Math.max(0, index - 1)];
      if (key === "PageUp") return detents[Math.min(last, index + 2)];
      if (key === "PageDown") return detents[Math.max(0, index - 2)];
      if (key === "Home") return detents[0];
      if (key === "End") return detents[last];
      return null;
    }
    const page = pageStep !== undefined && pageStep > 0 ? pageStep : Math.max(stepSize, snapToStep(span / 10, stepSize));
    if (key === "ArrowRight" || key === "ArrowUp") return snap(from + stepSize);
    if (key === "ArrowLeft" || key === "ArrowDown") return snap(from - stepSize);
    if (key === "PageUp") return snap(from + page);
    if (key === "PageDown") return snap(from - page);
    if (key === "Home") return snap(low);
    if (key === "End") return snap(high);
    return null;
  }

  return (
    <div
      ref={setRootRef}
      role="slider"
      tabIndex={disabled ? -1 : 0}
      aria-label={label}
      aria-valuemin={low}
      aria-valuemax={high}
      aria-valuenow={shown}
      aria-valuetext={valueText?.(shown)}
      aria-orientation="horizontal"
      aria-disabled={disabled || undefined}
      data-slot="home-slider"
      data-disabled={disabled ? "" : undefined}
      data-dragging={dragging ? "" : undefined}
      {...props}
      {...gesture}
      onPointerDown={(event) => {
        onPointerDown?.(event);
        if (!event.defaultPrevented) gesture.onPointerDown?.(event);
      }}
      onKeyDown={(event) => {
        onKeyDown?.(event);
        if (event.defaultPrevented || disabled || keyValue(event.key, committed) === null) return;
        event.preventDefault();
        setCommitted((previous) => keyValue(event.key, previous) ?? previous);
      }}
      className={cn(
        "group/slider relative block h-6 w-full min-w-0 cursor-pointer touch-none outline-none select-none [-webkit-tap-highlight-color:transparent] data-[disabled]:cursor-not-allowed data-[disabled]:opacity-50 data-[dragging]:cursor-grabbing",
        className,
      )}
      style={{ [SLIDER_POSITION]: origin, ...style } as React.CSSProperties}
    >
      <span aria-hidden="true" className="absolute inset-x-0 top-1/2 block h-1.5 -translate-y-1/2 overflow-hidden rounded-full bg-muted">
        {track ?? <span className="absolute inset-y-0 left-0 block rounded-full bg-lumesec" style={SLIDER_FILL_STYLE} />}
      </span>
      {detents.length > 1
        ? detents.map((stop) => (
            <span
              key={stop}
              aria-hidden="true"
              className="pointer-events-none absolute top-1/2 block size-0.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-foreground/35"
              style={{ left: sliderOffset(fractionOf(stop)) }}
            />
          ))
        : null}
      <span aria-hidden="true" className="pointer-events-none absolute top-1/2 block size-4 -translate-y-1/2" style={SLIDER_THUMB_STYLE}>
        <span
          ref={knobRef}
          className="block size-full rounded-full border border-[color-mix(in_srgb,var(--foreground)_14%,transparent)] bg-lumesec-foreground shadow-[0_1px_3px_rgb(0_0_0/0.28)] transition-[scale] duration-150 group-focus-visible/slider:outline-2 group-focus-visible/slider:outline-offset-2 group-focus-visible/slider:outline-lumesec group-focus-visible/slider:outline-solid group-data-[dragging]/slider:scale-[.9] motion-reduce:transition-none"
          style={thumbColor ? { background: thumbColor } : undefined}
        />
      </span>
      {name ? <input type="hidden" name={name} value={String(committed)} /> : null}
    </div>
  );
}

/* HomeStepper ----------------------------------------------------------------------------------------- */

/** Props of `HomeStepper`. */
export interface HomeStepperProps extends Omit<React.ComponentProps<"div">, "defaultValue" | "onChange" | "children"> {
  /** Controlled value. Use with `onValueChange`. */
  value?: number;
  /** Initial value when uncontrolled. Default `min`. */
  defaultValue?: number;
  /** Called with every step: per click, per key press and per repeat while a button is held. */
  onValueChange?: (value: number) => void;
  /** Default 0. */
  min?: number;
  /** Default 100. */
  max?: number;
  /** Default 1. Values snap to it, counted from `min`. */
  step?: number;
  /** Accessible name of the spin button, such as "Target temperature". */
  label: string;
  /** `aria-valuetext`, such as `(v) => \`${v} degrees\``. */
  valueText?: (value: number) => string;
  /**
   * The readout between the buttons: a node, or a function of the current value. Default the value in
   * `RollDigits` with the step's decimals.
   */
  children?: React.ReactNode | ((value: number) => React.ReactNode);
  /** Accessible name of the minus button. Default "Decrease" plus the label. */
  decrementLabel?: string;
  /** Accessible name of the plus button. Default "Increase" plus the label. */
  incrementLabel?: string;
  /** `sm` 32px buttons with a 14px readout, `md` 36px buttons with a 20px semibold readout. */
  size?: "sm" | "md";
  /** Submits the value through a hidden input. */
  name?: string;
  disabled?: boolean;
}

const REPEAT_DELAY = 400;
const REPEAT_INTERVAL = 120;

/**
 * A minus button, a readout and a plus button. The readout is the `role="spinbutton"` (arrows ±step, PageUp and
 * PageDown ±10 steps, Home/End); the buttons are pointer targets outside the tab order. Holding a button repeats
 * every 120 ms after 400 ms. Radiator targets, schedule setpoints and run durations use it.
 *
 * @example
 * <HomeStepper label="Target" min={5} max={30} step={0.5} defaultValue={21}>
 *   {(v) => <RollDigits value={formatTemperature(v, "C")} />}
 * </HomeStepper>
 */
export function HomeStepper({
  value,
  defaultValue,
  onValueChange,
  min = 0,
  max = 100,
  step = 1,
  label,
  valueText,
  children,
  decrementLabel,
  incrementLabel,
  size = "md",
  name,
  disabled = false,
  className,
  ...props
}: HomeStepperProps) {
  const low = finiteOr(min, 0);
  const high = Math.max(low, finiteOr(max, 100));
  const stepSize = finiteOr(step, 1) > 0 ? finiteOr(step, 1) : 1;
  const fit = (raw: number) => clamp(snapToStep(clamp(finiteOr(raw, low), low, high), stepSize, low), low, high);
  const [current, setCurrent] = useControllableState<number>({
    value: value === undefined ? undefined : fit(value),
    defaultValue: fit(defaultValue ?? low),
    onChange: onValueChange,
  });
  const latest = React.useRef(current);
  const timers = React.useRef({ timeout: 0, interval: 0 });
  React.useEffect(() => {
    latest.current = current;
  });

  const stopRepeat = React.useCallback(() => {
    window.clearTimeout(timers.current.timeout);
    window.clearInterval(timers.current.interval);
  }, []);
  React.useEffect(() => stopRepeat, [stopRepeat]);

  /** Moves by `steps` from the latest value; returns false at a bound. */
  function nudge(steps: number) {
    const previous = latest.current;
    const next = fit(previous + steps * stepSize);
    if (next === previous) return false;
    latest.current = next;
    setCurrent(next);
    return true;
  }

  function startRepeat(direction: 1 | -1, event: React.PointerEvent<HTMLButtonElement>) {
    if (disabled || event.button !== 0) return;
    event.preventDefault();
    stopRepeat();
    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      // without capture the repeat still stops on pointerup over the button
    }
    if (!nudge(direction)) return;
    timers.current.timeout = window.setTimeout(() => {
      timers.current.interval = window.setInterval(() => {
        if (!nudge(direction)) stopRepeat();
      }, REPEAT_INTERVAL);
    }, REPEAT_DELAY);
  }

  function handleKeyDown(event: React.KeyboardEvent<HTMLDivElement>) {
    if (disabled) return;
    let steps = 0;
    if (event.key === "ArrowUp" || event.key === "ArrowRight") steps = 1;
    else if (event.key === "ArrowDown" || event.key === "ArrowLeft") steps = -1;
    else if (event.key === "PageUp") steps = 10;
    else if (event.key === "PageDown") steps = -10;
    else if (event.key === "Home" || event.key === "End") {
      event.preventDefault();
      const target = event.key === "Home" ? low : fit(high);
      latest.current = target;
      setCurrent(target);
      return;
    } else return;
    event.preventDefault();
    nudge(steps);
  }

  const readout =
    typeof children === "function" ? children(current) : (children ?? <RollDigits value={formatNumber(current, decimalsOf(stepSize))} />);
  const button = cn(
    "grid shrink-0 cursor-pointer place-items-center rounded-full border border-border bg-card p-0 font-[inherit] text-foreground transition-[border-color,scale,opacity] duration-150 outline-none select-none touch-manipulation [-webkit-tap-highlight-color:transparent] hover:border-[color-mix(in_srgb,var(--lumesec)_50%,var(--border))] active:scale-95 disabled:pointer-events-none disabled:opacity-40 motion-reduce:transition-none",
    size === "sm" ? "size-8" : "size-9",
  );
  // keyboard and assistive-technology activation; pointer presses already stepped on pointerdown
  const handleClick = (direction: 1 | -1, event: React.MouseEvent<HTMLButtonElement>) => {
    if (event.detail === 0) nudge(direction);
  };

  return (
    <div
      data-slot="home-stepper"
      data-disabled={disabled ? "" : undefined}
      className={cn("inline-flex items-center gap-2 data-[disabled]:opacity-50", className)}
      {...props}
    >
      <button
        type="button"
        tabIndex={-1}
        aria-label={decrementLabel ?? `Decrease ${label}`}
        disabled={disabled || current <= low}
        className={button}
        onPointerDown={(event) => startRepeat(-1, event)}
        onPointerUp={stopRepeat}
        onPointerCancel={stopRepeat}
        onLostPointerCapture={stopRepeat}
        onClick={(event) => handleClick(-1, event)}
      >
        <HomeIcon name="minus" size={14} />
      </button>
      <div
        role="spinbutton"
        tabIndex={disabled ? -1 : 0}
        aria-label={label}
        aria-valuenow={current}
        aria-valuemin={low}
        aria-valuemax={high}
        aria-valuetext={valueText?.(current)}
        aria-disabled={disabled || undefined}
        onKeyDown={handleKeyDown}
        className={cn(
          "min-w-[3ch] rounded-md px-1 text-center leading-tight tabular-nums",
          HOME_FOCUS_RING,
          size === "sm" ? "text-[14px] font-medium" : "text-[20px] font-semibold tracking-[-0.02em]",
        )}
      >
        {readout}
      </div>
      <button
        type="button"
        tabIndex={-1}
        aria-label={incrementLabel ?? `Increase ${label}`}
        disabled={disabled || current >= high}
        className={button}
        onPointerDown={(event) => startRepeat(1, event)}
        onPointerUp={stopRepeat}
        onPointerCancel={stopRepeat}
        onLostPointerCapture={stopRepeat}
        onClick={(event) => handleClick(1, event)}
      >
        <HomeIcon name="plus" size={14} />
      </button>
      {name ? <input type="hidden" name={name} value={String(current)} /> : null}
    </div>
  );
}

/* HomeIcon -------------------------------------------------------------------------------------------- */

const FILLED = { fill: "currentColor", stroke: "none" } as const;

/** Line icons on a 24-unit grid, drawn for 1.5-unit strokes with round caps and joins. */
const HOME_ICONS = {
  light: (
    <>
      <path d="M12 3a6 6 0 0 0-3.6 10.8c.7.5 1.1 1.3 1.1 2.2v.5h5V16c0-.9.4-1.7 1.1-2.2A6 6 0 0 0 12 3Z" />
      <path d="M9.5 19h5M10.5 21.5h3" />
    </>
  ),
  lamp: (
    <>
      <path d="M12 2.5v5" />
      <path d="M4.5 15a7.5 7.5 0 0 1 15 0Z" />
      <path d="M10 18a2 2 0 0 0 4 0" />
    </>
  ),
  heater: (
    <>
      <rect x="3" y="6" width="18" height="11" rx="1.5" />
      <path d="M7.5 6v11M12 6v11M16.5 6v11M6 17v2.5M18 17v2.5" />
    </>
  ),
  plug: (
    <>
      <path d="M9 2.5v4M15 2.5v4" />
      <path d="M6.5 6.5h11V10a5.5 5.5 0 0 1-11 0Z" />
      <path d="M12 15.5v6" />
    </>
  ),
  socket: (
    <>
      <rect x="3.5" y="3.5" width="17" height="17" rx="3" />
      <circle cx="12" cy="12" r="5" />
      <circle cx="10" cy="12" r="0.9" {...FILLED} />
      <circle cx="14" cy="12" r="0.9" {...FILLED} />
    </>
  ),
  pump: (
    <>
      <circle cx="11" cy="11" r="6" />
      <circle cx="11" cy="11" r="1.5" />
      <path d="M17 11h4.5M2.5 11H5M7.5 16l-1.5 4.5h10L14.5 16" />
    </>
  ),
  appliance: (
    <>
      <rect x="4.5" y="2.5" width="15" height="19" rx="2" />
      <path d="M4.5 7h15" />
      <circle cx="12" cy="14" r="4.5" />
      <circle cx="7.5" cy="4.8" r="0.7" {...FILLED} />
      <circle cx="10" cy="4.8" r="0.7" {...FILLED} />
    </>
  ),
  fan: (
    <>
      <circle cx="12" cy="12" r="1.6" />
      <path d="M12 10.4C11.4 6.8 12.6 4 15.3 3.6c2.3-.3 3.2 2.2 1.3 3.9-1.4 1.3-3 2.3-4.6 2.9Z" />
      <path d="M12 10.4C11.4 6.8 12.6 4 15.3 3.6c2.3-.3 3.2 2.2 1.3 3.9-1.4 1.3-3 2.3-4.6 2.9Z" transform="rotate(120 12 12)" />
      <path d="M12 10.4C11.4 6.8 12.6 4 15.3 3.6c2.3-.3 3.2 2.2 1.3 3.9-1.4 1.3-3 2.3-4.6 2.9Z" transform="rotate(240 12 12)" />
    </>
  ),
  media: (
    <>
      <rect x="2.5" y="4" width="19" height="13" rx="1.5" />
      <path d="M8 21h8M12 17v4" />
    </>
  ),
  window: (
    <>
      <rect x="4.5" y="3" width="15" height="18" rx="1" />
      <path d="M12 3v18M4.5 12h15" />
    </>
  ),
  door: (
    <>
      <path d="M6 21V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v17M3.5 21h17" />
      <circle cx="15" cy="12.5" r="0.9" {...FILLED} />
    </>
  ),
  motion: (
    <>
      <circle cx="12" cy="17.5" r="2" />
      <path d="M8.5 14a5 5 0 0 1 7 0M5.6 11.1a9 9 0 0 1 12.8 0M2.8 8.3a13 13 0 0 1 18.4 0" />
    </>
  ),
  presence: (
    <>
      <circle cx="12" cy="8" r="3.75" />
      <path d="M4.5 20.5a7.5 7.5 0 0 1 15 0" />
    </>
  ),
  temperature: (
    <>
      <path d="M14 14.8V5a2 2 0 0 0-4 0v9.8a4 4 0 1 0 4 0Z" />
      <path d="M12 17.8v-6" />
    </>
  ),
  thermostat: (
    <>
      <rect x="3" y="3" width="18" height="18" rx="5" />
      <circle cx="12" cy="12" r="5" />
      <path d="M12 7v2.5" />
    </>
  ),
  lock: (
    <>
      <rect x="5" y="10.5" width="14" height="10.5" rx="2" />
      <path d="M8 10.5V7a4 4 0 0 1 8 0v3.5M12 14.5v2.5" />
    </>
  ),
  unlock: (
    <>
      <rect x="5" y="10.5" width="14" height="10.5" rx="2" />
      <path d="M8 10.5V7a4 4 0 0 1 7.6-1.7M12 14.5v2.5" />
    </>
  ),
  sensor: (
    <>
      <rect x="5" y="9" width="14" height="12" rx="3.5" />
      <circle cx="12" cy="15" r="2" />
      <path d="M9.2 5.6a4 4 0 0 1 5.6 0M7 3.4a7 7 0 0 1 10 0" />
    </>
  ),
  switch: (
    <>
      <rect x="6" y="2.5" width="12" height="19" rx="2.5" />
      <rect x="9" y="6.5" width="6" height="11" rx="1.5" />
      <path d="M9 12h6" />
    </>
  ),
  shutter: (
    <>
      <rect x="3" y="3" width="18" height="4" rx="1" />
      <path d="M5 7v14M19 7v14M5 10.5h14M5 14h14M5 17.5h14" />
    </>
  ),
  button: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <circle cx="12" cy="12" r="4" />
    </>
  ),
  sun: (
    <>
      <circle cx="12" cy="12" r="4" />
      <path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4" />
    </>
  ),
  moon: <path d="M20 14.5A8.5 8.5 0 1 1 9.5 4a7 7 0 0 0 10.5 10.5Z" />,
  clock: (
    <>
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5l3.5 2" />
    </>
  ),
  bell: (
    <>
      <path d="M6 16.5V11a6 6 0 0 1 12 0v5.5l1.5 2h-15Z" />
      <path d="M10 21a2.2 2.2 0 0 0 4 0" />
    </>
  ),
  scene: (
    <>
      <path d="M10 3.5l1.6 4.4L16 9.5l-4.4 1.6L10 15.5l-1.6-4.4L4 9.5l4.4-1.6Z" />
      <path d="M18 14v6M15 17h6" />
    </>
  ),
  home: <path d="M3.5 10.5 12 3.5l8.5 7V20a1 1 0 0 1-1 1H15v-6.5H9V21H4.5a1 1 0 0 1-1-1Z" />,
  away: (
    <>
      <path d="M13.5 20.5H6a1 1 0 0 1-1-1v-15a1 1 0 0 1 1-1h7.5" />
      <path d="M10 12h11M17.5 8.5 21 12l-3.5 3.5" />
    </>
  ),
  shield: <path d="M12 3 19.5 6v5.5c0 4.4-3.1 8-7.5 9.5-4.4-1.5-7.5-5.1-7.5-9.5V6Z" />,
  solar: (
    <>
      <path d="M5.5 3.5h13l2 10h-17Z" />
      <path d="M4.5 8.5h15M10.2 3.5l-.6 10M13.8 3.5l.6 10M12 13.5v7M8 20.5h8" />
    </>
  ),
  grid: (
    <>
      <path d="M8 21 12 3l4 18" />
      <path d="M4.5 7.5h15M6.5 12h11M9.8 16.5h4.4" />
    </>
  ),
  battery: (
    <>
      <rect x="6.5" y="4.5" width="11" height="17" rx="2" />
      <path d="M10 2.5h4M9.5 14.5h5M9.5 18h5" />
    </>
  ),
  bolt: <path d="M13.5 2.5 5 13.5h6.5l-1 8 8.5-11h-6.5Z" />,
  hub: (
    <>
      <rect x="3" y="13" width="18" height="7.5" rx="2" />
      <path d="M8.5 9.5a5 5 0 0 1 7 0M5.7 6.7a9 9 0 0 1 12.6 0" />
      <circle cx="7" cy="16.75" r="0.9" {...FILLED} />
      <circle cx="10" cy="16.75" r="0.9" {...FILLED} />
    </>
  ),
  chip: (
    <>
      <rect x="6" y="6" width="12" height="12" rx="2" />
      <rect x="9.5" y="9.5" width="5" height="5" rx="0.5" />
      <path d="M9.5 3v3M14.5 3v3M9.5 18v3M14.5 18v3M3 9.5h3M3 14.5h3M18 9.5h3M18 14.5h3" />
    </>
  ),
  living: (
    <>
      <path d="M5 11V8a3 3 0 0 1 3-3h8a3 3 0 0 1 3 3v3" />
      <path d="M3 18.5V13a2 2 0 0 1 4 0v1.5h10V13a2 2 0 0 1 4 0v5.5Z" />
      <path d="M5.5 18.5v2M18.5 18.5v2" />
    </>
  ),
  kitchen: (
    <>
      <path d="M5 11h14v6a3 3 0 0 1-3 3H8a3 3 0 0 1-3-3Z" />
      <path d="M3 11h18M9.5 7.5c-.8-.8.8-1.7 0-2.5M14.5 7.5c-.8-.8.8-1.7 0-2.5" />
    </>
  ),
  bedroom: (
    <>
      <path d="M3 5.5v15M3 16h18v4.5M3 12.5h18v3.5" />
      <rect x="5" y="9" width="5" height="3.5" rx="1" />
    </>
  ),
  bath: (
    <>
      <path d="M3 12h18v2.5a5.5 5.5 0 0 1-5.5 5.5h-7A5.5 5.5 0 0 1 3 14.5Z" />
      <path d="M6 12V6a2.5 2.5 0 0 1 4.6-1.4M7.5 20l-1 1.5M16.5 20l1 1.5" />
    </>
  ),
  office: (
    <>
      <rect x="5" y="4.5" width="14" height="10" rx="1" />
      <path d="M2.5 18.5h19l-1.5-4h-16Z" />
    </>
  ),
  hall: (
    <>
      <path d="M10.2 5.8a1.8 1.8 0 1 1 1.8 1.8v1.4" />
      <path d="M12 9 3.6 15.2a1 1 0 0 0 .6 1.8h15.6a1 1 0 0 0 .6-1.8Z" />
    </>
  ),
  sprinkler: (
    <>
      <path d="M12 21v-7M9 21h6" />
      <path d="M7.2 9.5a6 6 0 0 1 9.6 0M4.4 6.8a10 10 0 0 1 15.2 0" />
      <circle cx="12" cy="12.5" r="1.5" />
    </>
  ),
  droplet: <path d="M12 3.5s6 6.4 6 10.7a6 6 0 0 1-12 0c0-4.3 6-10.7 6-10.7Z" />,
  flame: <path d="M12 3c.8 3.6 5.5 5.6 5.5 10.5a5.5 5.5 0 0 1-11 0c0-2.4 1.3-4 2.6-5 .3 1.7 1 2.7 2.2 3.3C10.6 9.3 10.6 6 12 3Z" />,
  snowflake: (
    <>
      <path d="M12 2.5v19M3.8 7.25l16.4 9.5M3.8 16.75l16.4-9.5" />
      <path d="M9.5 4.2 12 6.5l2.5-2.3M9.5 19.8 12 17.5l2.5 2.3" />
    </>
  ),
  power: (
    <>
      <path d="M12 3v8" />
      <path d="M7.2 6.3a7.5 7.5 0 1 0 9.6 0" />
    </>
  ),
  refresh: (
    <>
      <path d="M19.5 11a7.5 7.5 0 0 0-13.4-4.6L4.5 8.5M4.5 4v4.5H9" />
      <path d="M4.5 13a7.5 7.5 0 0 0 13.4 4.6l1.6-2.1M19.5 20v-4.5H15" />
    </>
  ),
  alert: (
    <>
      <path d="M10.3 4.3a2 2 0 0 1 3.4 0l7.5 13.2a2 2 0 0 1-1.7 3H4.5a2 2 0 0 1-1.7-3Z" />
      <path d="M12 9.5v4" />
      <circle cx="12" cy="16.8" r="0.9" {...FILLED} />
    </>
  ),
  play: <path d="M7.5 4.8v14.4a.8.8 0 0 0 1.2.7l11.4-7.2a.8.8 0 0 0 0-1.4L8.7 4.1a.8.8 0 0 0-1.2.7Z" />,
  pause: <path d="M8.5 5v14M15.5 5v14" />,
  stop: <rect x="6" y="6" width="12" height="12" rx="2" />,
  plus: <path d="M12 5v14M5 12h14" />,
  minus: <path d="M5 12h14" />,
  check: <path d="M4.5 12.5 9.5 17.5 19.5 7" />,
  close: <path d="M6 6l12 12M18 6 6 18" />,
  "chevron-down": <path d="M6 9.5l6 6 6-6" />,
  "chevron-right": <path d="M9.5 6l6 6-6 6" />,
} satisfies Record<string, React.ReactNode>;

/** Names of the collection's line icons. */
export type HomeIconName = keyof typeof HOME_ICONS;

/** Every icon name, in a stable order (for pickers and tests). */
export const HOME_ICON_NAMES = Object.keys(HOME_ICONS) as HomeIconName[];

/** Props of `HomeIcon`. */
export interface HomeIconProps extends Omit<React.ComponentProps<"svg">, "children"> {
  name: HomeIconName;
  /** Rendered size in px. Default 16. */
  size?: number;
  /** Stroke width in 24-unit grid units. Default 1.5 (1px at 16px). */
  strokeWidth?: number;
}

/**
 * The collection's line icons (devices, rooms, conditions, modes and a few interface glyphs), in `currentColor` on a
 * 24-unit grid. Decorative by default (`aria-hidden`); pass `aria-label` to make one meaningful (it then gets
 * `role="img"`).
 *
 * @example
 * <HomeIcon name="lamp" size={20} className="text-muted-foreground" />
 */
export function HomeIcon({ name, size = 16, strokeWidth = 1.5, className, ...props }: HomeIconProps) {
  const labelled = props["aria-label"] !== undefined || props["aria-labelledby"] !== undefined;
  return (
    <svg
      data-slot="home-icon"
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden={labelled ? undefined : true}
      role={labelled ? "img" : undefined}
      focusable="false"
      className={cn("shrink-0", className)}
      {...props}
    >
      {HOME_ICONS[name]}
    </svg>
  );
}
