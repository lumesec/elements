"use client";

import * as React from "react";

import { useCanvas, type CanvasSurface } from "@/lib/lumesec/canvas";
import { usePalette, type ColorToken, type Palette } from "@/lib/lumesec/color";
import {
  createLattice,
  DotBatch,
  drawGlow,
  finiteOr,
  FX_BLEED,
  HOME_FX_CANVAS,
  kelvinToRgb,
  lightInk,
  mixOklab,
  RollDigits,
  snapToStep,
  useDragGesture,
  withLight,
  type Lattice,
} from "@/lib/lumesec/home";
import { clamp, rgba, smoothstep, type RGB } from "@/lib/lumesec/math";
import { prefersReducedMotion, springStep, useAnimationLoop } from "@/lib/lumesec/motion";
import { Sparks } from "@/lib/lumesec/sparks";
import { useControllableState, useFormReset } from "@/lib/lumesec/use-controllable-state";
import { cn } from "@/lib/utils";

/** Colour of the fill: the LumeSec accent, or the light's own colour temperature from `kelvin`. */
export type DimmerTone = "accent" | "light";

/** Props of `HomeDimmer`. */
export interface HomeDimmerProps extends Omit<React.ComponentProps<"div">, "defaultValue" | "onChange"> {
  /** Controlled level, 0 to 100. 0 means off. Use with `onValueChange`. */
  value?: number;
  /** Initial level when uncontrolled. Default 60. */
  defaultValue?: number;
  /** Called once per gesture: on release, on a tap and on each key press that changes the level. */
  onValueChange?: (value: number) => void;
  /** Called while dragging, each time the level under the pointer changes, and with the old level when Escape cancels. */
  onValueInput?: (value: number) => void;
  /** Name above the readout and the slider's accessible name. Default "Ceiling light". */
  label?: string;
  /** Releasing below this level switches the light off; arrow keys skip from 0 straight to it. Default 1. */
  minLevel?: number;
  /** Arrow key step and snapping, in percent. Default 1. */
  step?: number;
  /** Colour of the fill. Default `accent`. */
  tone?: DimmerTone;
  /** Colour temperature of the light in kelvin, used when `tone` is `light`. Default 2700. */
  kelvin?: number;
  /** Submits the level (0-100) with a form through a hidden input. */
  name?: string;
  /** Dims the control and ignores pointer and keyboard input. */
  disabled?: boolean;
}

/**
 * A vertical dimmer for one light, where the fill is the light itself. The fill is a dot lattice that switches on
 * in ordered-dither order, so the level reads as density as well as height, and its top two rows glow like a
 * filament. Dragging is relative and pulling past either end stretches the pill like a rubber band. Switching the
 * light off pours its dots out through the bottom of the pill; switching it on fills it from the bottom; at 100 %
 * a bloom spills over the top edge. A tap switches the light and brings back the last level.
 *
 * @example
 * <HomeDimmer label="Kitchen" tone="light" kelvin={3000} defaultValue={70} onValueChange={(level) => setKitchen(level)} />
 */
export function HomeDimmer({
  value,
  defaultValue = DEFAULT_LEVEL,
  onValueChange,
  onValueInput,
  label = "Ceiling light",
  minLevel = 1,
  step = 1,
  tone = "accent",
  kelvin = 2700,
  name,
  disabled = false,
  className,
  ...props
}: HomeDimmerProps) {
  const minimum = finiteOr(minLevel, 1, 0, 100);
  const stepSize = finiteOr(step, 1) > 0 ? finiteOr(step, 1) : 1;
  const lightKelvin = finiteOr(kelvin, 2700, 1000, 40000);
  const [committed, setCommitted] = useControllableState<number>({
    value: value === undefined ? undefined : normalizeLevel(value),
    defaultValue: normalizeLevel(defaultValue),
    onChange: onValueChange,
  });
  const [resetLevel] = React.useState(() => normalizeLevel(defaultValue));
  /** The level under the pointer while dragging, else null. */
  const [live, setLive] = React.useState<number | null>(null);
  const [dragging, setDragging] = React.useState(false);
  // The level a tap or Enter brings back: the last level the light was on at.
  const [restore, setRestore] = React.useState(committed > 0 ? committed : DEFAULT_LEVEL);
  if (committed > 0 && committed !== restore) setRestore(committed);

  const shown = live ?? committed;
  const off = shown === 0;
  // While off, the digits keep the level a tap brings back, so switching on only slides them in.
  const digits = formatLevel(off ? restore : shown, stepSize);
  const labelId = React.useId();

  const pillRef = React.useRef<HTMLDivElement>(null);
  const bodyRef = React.useRef<HTMLDivElement>(null);
  const dotsRef = React.useRef<HTMLCanvasElement>(null);
  const fxRef = React.useRef<HTMLCanvasElement>(null);
  const motion = React.useRef(createMotion(committed));
  const layout = React.useRef<DotLayout | null>(null);
  const ramp = React.useRef<Ramp | null>(null);
  const particles = React.useRef<Particles | null>(null);
  const sparks = React.useRef<Sparks | null>(null);
  const batch = React.useRef<DotBatch | null>(null);

  const loop = useAnimationLoop(pillRef, frame);
  const colors = usePalette(pillRef, DIMMER_COLORS, () => {
    ramp.current = null;
    loop.kick();
  });
  const dotsSurface = useCanvas(dotsRef, (surface) => {
    layout.current = buildLayout(surface.width, surface.height);
    ramp.current = null;
    loop.kick();
  });
  const fxSurface = useCanvas(fxRef, () => loop.kick());

  useFormReset(pillRef, () => setCommitted(resetLevel));

  // The committed level drives the picture: off pours the dots out, on from empty fills from the bottom, anything
  // else springs. Also runs when a drag ends, so a level a controlled parent refused springs back.
  React.useEffect(() => {
    if (dragging) return;
    const state = motion.current;
    const previous = state.synced;
    const target = committed / 100;
    const reduced = prefersReducedMotion();
    state.synced = committed;
    state.target = target;
    if (previous > 0 && committed === 0) {
      const dots = layout.current;
      if (dots && !reduced) spawnPour(dots, state, (particles.current ??= createParticles()));
      state.fill.position = 0;
      state.fill.velocity = 0;
      state.reveal = 1;
    } else if (previous === 0 && committed > 0 && drawLevel(state) < 0.004 && !reduced) {
      state.fill.position = target;
      state.fill.velocity = 0;
      state.reveal = 0;
    } else if (reduced) {
      state.fill.position = target;
      state.fill.velocity = 0;
      state.reveal = 1;
    }
    state.pilot = false;
    loop.kick();
  }, [committed, dragging, loop]);

  // Tone and colour temperature change the ramp; the frame rebuilds it from its key.
  React.useEffect(() => {
    loop.kick();
  }, [tone, lightKelvin, loop]);

  function frame(_time: number, delta: number) {
    const state = motion.current;
    const reduced = prefersReducedMotion();
    const { fill, band } = state;

    if (!state.dragging) {
      if (state.reveal < 1) {
        fill.position = state.target;
        fill.velocity = 0;
        state.reveal = reduced ? 1 : Math.min(1, state.reveal + delta / REVEAL_SECONDS);
      } else if (reduced) {
        fill.position = state.target;
        fill.velocity = 0;
      } else {
        springStep(fill, state.target, delta, 520, 0.72);
      }
      if (reduced) {
        band.position = 0;
        band.velocity = 0;
      } else {
        // a softer, wobblier spring than the level: the pill overshoots into a slight squash
        springStep(band, 0, delta, 420, 0.6);
      }
    }
    const levelSettled = Math.abs(fill.position - state.target) < 0.0004 && Math.abs(fill.velocity) < 0.002;
    const bandSettled = Math.abs(band.position) < 0.04 && Math.abs(band.velocity) < 0.4;
    if (!state.dragging && levelSettled) {
      fill.position = state.target;
      fill.velocity = 0;
    }
    if (!state.dragging && bandSettled) {
      band.position = 0;
      band.velocity = 0;
    }
    applyBand(bodyRef.current, band.position, state.bandSide);

    const level = drawLevel(state);
    const palette = colors.current;
    const dots = layout.current;
    const pour = (particles.current ??= createParticles());
    const sparkList = (sparks.current ??= new Sparks());
    const dotBatch = (batch.current ??= new DotBatch());
    stepParticles(pour, delta);

    if (palette && dots) {
      const colorRamp = rampFor(ramp, dots.rows, tone, lightKelvin, palette);
      const lightTone = tone === "light";
      // reaching 100 % from below fires sparks up out of the top, once the light has filled the pill
      if (state.reveal >= 1 && level >= 0.999 && !state.full) {
        state.full = true;
        fireSparks(sparkList, colorRamp, palette.glint, state);
      } else if (level < 0.97) {
        state.full = false;
      }
      const dotsCanvas = dotsSurface.current;
      if (dotsCanvas) paintDots(dotsCanvas.context, dots, colorRamp, dotBatch, state, level, palette.dark, lightTone);
      const fxCanvas = fxSurface.current;
      if (fxCanvas) {
        paintEffects(fxCanvas, colorRamp, dotBatch, pour, state, level, palette.dark, lightTone);
        sparkList.step(fxCanvas.context, delta);
      } else {
        sparkList.clear();
      }
    } else {
      if (level < 0.97) state.full = false;
      sparkList.clear();
    }

    const springing = !state.dragging && (!levelSettled || !bandSettled);
    return springing || state.reveal < 1 || pour.count > 0 || sparkList.active;
  }

  /** Reports a new level under the pointer (snapped, with the off rule applied). */
  function report(next: number) {
    const state = motion.current;
    if (next === state.reported) return;
    state.reported = next;
    setLive(next);
    onValueInput?.(next);
  }

  const gesture = useDragGesture({
    disabled,
    onStart: (_drag, event) => {
      event.preventDefault();
      pillRef.current?.focus({ preventScroll: true });
      const state = motion.current;
      // the drag is relative: pressing holds the level where it is, wherever the press lands
      const start = clamp(state.fill.position, 0, 1);
      state.dragging = true;
      state.moved = false;
      state.reveal = 1;
      state.dragStart = start;
      state.startedOn = committed > 0;
      state.reported = committed;
      state.fill.position = start;
      state.fill.velocity = 0;
      state.target = start;
      setDragging(true);
      loop.kick();
    },
    onMove: (drag) => {
      const state = motion.current;
      // stay still inside the tap slop, so a tap never nudges the level first
      if (!state.moved) {
        if (Math.hypot(drag.dx, drag.dy) <= TAP_SLOP && drag.elapsed <= TAP_MS) return;
        state.moved = true;
      }
      const height = Math.max(1, drag.height);
      const raw = state.dragStart - drag.dy / height;
      const level = clamp(raw, 0, 1);
      state.fill.position = level;
      state.fill.velocity = 0;
      state.target = level;
      const overshoot = (raw > 1 ? raw - 1 : raw < 0 ? -raw : 0) * height;
      if (overshoot > 0 && !prefersReducedMotion()) {
        state.bandSide = raw > 1 ? 1 : -1;
        state.band.position = rubberBand(overshoot);
      } else {
        state.band.position = 0;
      }
      state.band.velocity = 0;
      const next = levelValue(level, stepSize, minimum);
      // below the minimum a lit light keeps a dim pilot row, which pours out on release
      state.pilot = state.startedOn && next === 0;
      report(next);
      loop.kick();
    },
    onEnd: (_drag, { tap, cancelled }) => {
      const state = motion.current;
      state.dragging = false;
      setDragging(false);
      setLive(null);
      if (cancelled) {
        state.pilot = false;
        if (state.reported !== committed) onValueInput?.(committed);
      } else if (tap) {
        setCommitted(committed > 0 ? 0 : Math.max(restore, minimum));
      } else {
        setCommitted(levelValue(state.fill.position, stepSize, minimum));
      }
      loop.kick();
    },
  });

  function handleKeyDown(event: React.KeyboardEvent<HTMLDivElement>) {
    if (disabled || motion.current.dragging) return;
    const { key } = event;
    if (key === "Enter" || key === " ") {
      event.preventDefault();
      if (!event.repeat) setCommitted((previous) => (previous > 0 ? 0 : Math.max(restore, minimum)));
      return;
    }
    const next = keyLevel(key, committed, stepSize, minimum);
    if (next === null) return;
    event.preventDefault();
    // at either end the pill gives a little, so the key press still answers
    if (next === committed && !prefersReducedMotion()) {
      const state = motion.current;
      state.bandSide = keyDirection(key);
      state.band.velocity += BUMP_VELOCITY;
      loop.kick();
    }
    // from the latest committed level, so presses that arrive before a re-render still add up
    setCommitted((previous) => keyLevel(key, previous, stepSize, minimum) ?? previous);
  }

  return (
    <div
      data-slot="home-dimmer"
      data-state={off ? "off" : "on"}
      data-disabled={disabled ? "" : undefined}
      className={cn(
        "group/dimmer inline-grid w-[132px] justify-items-center gap-3 text-foreground select-none [-webkit-tap-highlight-color:transparent] data-[disabled]:pointer-events-none data-[disabled]:opacity-50",
        className,
      )}
      {...props}
    >
      <div className="relative z-[2] grid w-full min-w-0 justify-items-center gap-0.5">
        <span id={labelId} className="block max-w-full truncate text-[13px] leading-[18px] font-medium">
          {label}
        </span>
        <div aria-hidden="true" className="grid h-[42px] place-items-center overflow-hidden">
          <span className="col-start-1 row-start-1 flex items-baseline gap-[3px] transition-[translate,opacity] duration-[380ms] ease-[cubic-bezier(.3,1.3,.5,1)] group-data-[state=off]/dimmer:translate-y-[60%] group-data-[state=off]/dimmer:opacity-0 motion-reduce:transition-none">
            <RollDigits value={digits} className="text-[34px] leading-none font-semibold tracking-[-0.02em]" />
            <span className="text-[14px] leading-none font-medium text-muted-foreground">%</span>
          </span>
          <span className="col-start-1 row-start-1 -translate-y-[60%] text-[34px] leading-none font-semibold tracking-[-0.02em] text-muted-foreground opacity-0 transition-[translate,opacity] duration-[380ms] ease-[cubic-bezier(.3,1.3,.5,1)] group-data-[state=off]/dimmer:translate-y-0 group-data-[state=off]/dimmer:opacity-100 motion-reduce:transition-none">
            Off
          </span>
        </div>
      </div>
      <div
        ref={pillRef}
        role="slider"
        tabIndex={disabled ? -1 : 0}
        aria-labelledby={labelId}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={shown}
        aria-valuetext={off ? "Off" : `${formatLevel(shown, stepSize)} %`}
        aria-orientation="vertical"
        aria-disabled={disabled || undefined}
        data-dragging={dragging ? "" : undefined}
        {...gesture}
        onKeyDown={handleKeyDown}
        className="group/pill relative h-[248px] w-[96px] cursor-grab touch-none outline-none data-[dragging]:cursor-grabbing"
      >
        <div
          ref={bodyRef}
          className="absolute inset-0 rounded-[30px] border border-border bg-muted transition-[border-color,box-shadow] duration-150 group-hover/pill:border-[color-mix(in_srgb,var(--lumesec)_40%,var(--border))] group-focus-visible/pill:shadow-[0_0_0_2px_var(--card),0_0_0_4px_var(--lumesec)] group-data-[dragging]/pill:border-[color-mix(in_srgb,var(--lumesec)_40%,var(--border))]"
        >
          <div className="absolute inset-0 overflow-hidden rounded-[29px]">
            <canvas ref={dotsRef} aria-hidden="true" className="block size-full" />
          </div>
        </div>
        <canvas ref={fxRef} aria-hidden="true" className={cn(HOME_FX_CANVAS, "z-[1]")} />
      </div>
      {name ? <input type="hidden" name={name} value={String(committed)} disabled={disabled} /> : null}
    </div>
  );
}

/* Constants ------------------------------------------------------------------------------------------- */

const DEFAULT_LEVEL = 60;

// Geometry in CSS pixels
const PILL_WIDTH = 96;
const PILL_HEIGHT = 248;
const PILL_RADIUS = 30;
const DOT_PITCH = 4;
const DOT_SIZE = 2;
/** The lowest level the fill shows while a drag sits below the minimum: just the bottom row. */
const PILOT_LEVEL = 0.008;
/** The pilot row (and the dots it pours) at this share of its alpha. */
const PILOT_ALPHA = 0.55;

// Gestures, matching the drag hook's tap rule
const TAP_SLOP = 6;
const TAP_MS = 250;

// Motion
/** The most the rubber band ever stretches, in px. */
const BAND_MAX = 36;
/** Initial speed of the small stretch a key press gives at either end, in px/s. */
const BUMP_VELOCITY = 140;
const REVEAL_SECONDS = 0.32;
const MAX_PARTICLES = 1600;
/** Gravity on poured dots in px/s². */
const GRAVITY = 900;
const BLOOM_RADIUS = 72;

const WHITE: RGB = [255, 255, 255];

const DIMMER_COLORS = {
  foreground: ["--foreground", "#09090b"],
  accent: ["--lumesec", "#6219f3"],
  soft: ["--lumesec-soft", "#a685ff"],
  glint: ["--lumesec-glint", "#c9bdff"],
  shine: ["--lumesec-shine", "#3f12b0"],
} as const satisfies Record<string, ColorToken>;

type DimmerPalette = Palette<keyof typeof DIMMER_COLORS>;

/* Levels ---------------------------------------------------------------------------------------------- */

/** Any number to a level 0-100. */
const normalizeLevel = (level: number) => clamp(finiteOr(level, 0), 0, 100);

/** Decimal places of the step (at most 2), so a step of 0.5 reads "60.5". */
function stepDecimals(step: number) {
  const text = String(step);
  const dot = text.indexOf(".");
  return dot < 0 || text.includes("e") ? 0 : Math.min(2, text.length - dot - 1);
}

/** The readout text of a level, without the unit. Plain `toFixed`, so server and client agree. */
const formatLevel = (level: number, step: number) => level.toFixed(stepDecimals(step));

/** The committed value for a fill level 0-1: snapped to the step, and 0 below the minimum. */
function levelValue(level: number, step: number, minimum: number) {
  const snapped = clamp(snapToStep(clamp(level, 0, 1) * 100, step), 0, 100);
  return snapped <= 0 || snapped < minimum ? 0 : snapped;
}

/** 1 for keys that raise the level, -1 for keys that lower it. */
const keyDirection = (key: string): 1 | -1 => (key === "ArrowUp" || key === "ArrowRight" || key === "PageUp" || key === "End" ? 1 : -1);

/** The level a key moves to from `from`, or null for keys the dimmer ignores. Levels between 0 and the minimum are skipped. */
function keyLevel(key: string, from: number, step: number, minimum: number): number | null {
  let next: number;
  switch (key) {
    case "ArrowUp":
    case "ArrowRight":
      next = from + step;
      break;
    case "ArrowDown":
    case "ArrowLeft":
      next = from - step;
      break;
    case "PageUp":
      next = from + 10;
      break;
    case "PageDown":
      next = from - 10;
      break;
    case "Home":
      return 0;
    case "End":
      return 100;
    default:
      return null;
  }
  const snapped = clamp(snapToStep(next, step), 0, 100);
  if (snapped > 0 && snapped < minimum) return next > from ? Math.min(100, minimum) : 0;
  return snapped;
}

/** Perceived lightness L* (0-100) of a relative luminance 0-1: dim levels read brighter than their share. */
function lightness(luminance: number) {
  return Math.max(0, 116 * Math.cbrt(Math.max(0, luminance)) - 16);
}

/** Share of the lattice the fill shows at a level: brightness reads as density. */
const densityAt = (level: number) => 0.22 + (0.78 * lightness(level)) / 100;

/** A pull of `overshoot` px past an end, as a stretch that never exceeds `BAND_MAX`. */
const rubberBand = (overshoot: number) => BAND_MAX * (1 - 1 / ((overshoot * 0.55) / BAND_MAX + 1));

/* Motion state ---------------------------------------------------------------------------------------- */

/** Everything the animation loop and the gestures mutate. Lives in a ref, never in React state. */
interface DimmerMotion {
  /** The display level 0-1 (it overshoots slightly on the spring). */
  fill: { position: number; velocity: number };
  /** Where the level spring pulls. */
  target: number;
  /** Progress 0-1 of the fill rising from the bottom after switching on; 1 when no reveal runs. */
  reveal: number;
  /** The rubber-band stretch in px (negative while it squashes on the way back). */
  band: { position: number; velocity: number };
  /** 1: stretched past the top (grows upward); -1: past the bottom. */
  bandSide: 1 | -1;
  dragging: boolean;
  /** Whether the pointer has left the tap slop. */
  moved: boolean;
  /** The display level at the press. */
  dragStart: number;
  /** Whether the light was on at the press. */
  startedOn: boolean;
  /** A lit light dragged below the minimum: the bottom row stays, dimmed, until the release pours it out. */
  pilot: boolean;
  /** The level `onValueInput` last reported, or the committed level at the press. */
  reported: number;
  /** The committed level the picture last synced to. */
  synced: number;
  /** Whether the fill is at 100 % (sparks fire only on the way in). */
  full: boolean;
}

function createMotion(committed: number): DimmerMotion {
  const level = committed / 100;
  return {
    fill: { position: level, velocity: 0 },
    target: level,
    reveal: 1,
    band: { position: 0, velocity: 0 },
    bandSide: 1,
    dragging: false,
    moved: false,
    dragStart: level,
    startedOn: committed > 0,
    pilot: false,
    reported: committed,
    synced: committed,
    full: level >= 0.999,
  };
}

/** The level the picture shows, 0-1: the spring clipped to the pill, never below the pilot row while it is lit. */
function drawLevel(state: DimmerMotion) {
  const level = clamp(state.fill.position, 0, 1);
  return state.pilot ? Math.max(level, PILOT_LEVEL) : level;
}

/** Stretches the pill's body about its far end, a little narrower as it grows, like rubber. */
function applyBand(element: HTMLElement | null, stretch: number, side: 1 | -1) {
  if (!element) return;
  if (stretch === 0) {
    if (element.style.transform) element.style.transform = "";
    return;
  }
  const grow = stretch / PILL_HEIGHT;
  element.style.transformOrigin = side > 0 ? "50% 100%" : "50% 0%";
  element.style.transform = `scale(${(1 - grow * 0.35).toFixed(4)}, ${(1 + grow).toFixed(4)})`;
}

/** Scale factors and origin of the body's current stretch, to place effects where the stretched dots are. */
function bandTransform(state: DimmerMotion) {
  const grow = state.band.position / PILL_HEIGHT;
  return { scaleX: 1 - grow * 0.35, scaleY: 1 + grow, originY: state.bandSide > 0 ? PILL_HEIGHT : 0 };
}

/* Lattice and colour ---------------------------------------------------------------------------------- */

/** The fill's dot lattice plus what the drawing needs per row. */
interface DotLayout {
  lattice: Lattice;
  width: number;
  height: number;
  /** Rows of the full grid. */
  rows: number;
  /** Height of each row 0 (bottom) to 1 (top), by row index (row 0 is the top). */
  rowNorm: Float32Array;
  /** One row as a share of the height. */
  rowStep: number;
  /** y of the top and bottom rows in px. */
  topY: number;
  bottomY: number;
}

/** Whether a point lies inside the rounded pill, `margin` px in from its edge. */
function insidePill(x: number, y: number, width: number, height: number, radius: number, margin: number) {
  const left = margin;
  const right = width - margin;
  const top = margin;
  const bottom = height - margin;
  if (x < left || x > right || y < top || y > bottom) return false;
  const corner = Math.max(0, radius - margin);
  const cx = clamp(x, left + corner, right - corner);
  const cy = clamp(y, top + corner, bottom - corner);
  return (x - cx) * (x - cx) + (y - cy) * (y - cy) <= corner * corner;
}

function buildLayout(width: number, height: number): DotLayout {
  // the canvas sits inside the 1px border, so its corners are 1px tighter than the pill's
  const radius = PILL_RADIUS - 1;
  const lattice = createLattice(width, height, {
    pitch: DOT_PITCH,
    inset: 3,
    mask: (x, y) => insidePill(x, y, width, height, radius, 2.5),
  });
  const rows = Math.max(1, lattice.rows);
  const rowNorm = new Float32Array(rows);
  for (let row = 0; row < rows; row++) rowNorm[row] = rows > 1 ? (rows - 1 - row) / (rows - 1) : 1;
  const topY = (height - (rows - 1) * DOT_PITCH) / 2;
  return { lattice, width, height, rows, rowNorm, rowStep: rows > 1 ? 1 / (rows - 1) : 1, topY, bottomY: topY + (rows - 1) * DOT_PITCH };
}

/** Fill colours per row: `base` for the body of the fill, `hot` for the filament rows at its top. */
interface Ramp {
  key: string;
  base: RGB[];
  hot: RGB[];
}

/** The ramp for the current tone, rebuilt when the tone, the kelvin, the lattice or the theme changes. */
function rampFor(ref: React.RefObject<Ramp | null>, rows: number, tone: DimmerTone, kelvin: number, palette: DimmerPalette): Ramp {
  const key = `${tone}|${kelvin}|${rows}`;
  const cached = ref.current;
  if (cached && cached.key === key) return cached;
  const base: RGB[] = [];
  const hot: RGB[] = [];
  // light colours on a light theme go through lightInk, so a warm white stays visible on a white card
  const lamp = tone === "light" ? lightInk(kelvinToRgb(kelvin), palette) : null;
  for (let row = 0; row < rows; row++) {
    const height = rows > 1 ? (rows - 1 - row) / (rows - 1) : 1;
    const color: RGB = lamp ? [lamp[0], lamp[1], lamp[2]] : mixOklab(palette.soft, palette.accent, height);
    base.push(color);
    // the filament runs hotter: toward white on dark themes, deeper on light ones, where white would vanish
    if (palette.dark) hot.push(mixOklab(color, lamp ? WHITE : palette.shine, 0.6));
    else hot.push(lamp ? mixOklab(color, palette.foreground, 0.3) : mixOklab(color, palette.shine, 0.6));
  }
  const ramp: Ramp = { key, base, hot };
  ref.current = ramp;
  return ramp;
}

/** Set by `dotLight`: whether the dot it just lit belongs to the filament. Saves an allocation per dot. */
const LIT = { hot: false };

/**
 * The alpha of lattice dot `i` at a fill level (0 when it is dark), and in `LIT.hot` whether it is a filament dot.
 * A dot is in the fill below the level line (offset by its jitter, so the edge is uneven); inside, it shows where
 * its dither threshold is below the density. The two rows under the line show in full as the filament.
 */
function dotLight(dots: DotLayout, i: number, level: number, density: number, reveal: number) {
  const { lattice } = dots;
  const height = dots.rowNorm[lattice.row[i]];
  const jitter = lattice.jitter[i];
  const edge = level + (jitter - 0.5) * 0.012;
  if (level <= 0 || height >= edge) return 0;
  let hot = height >= edge - 2 * dots.rowStep;
  if (!hot && lattice.bayer[i] >= density) return 0;
  if (reveal < 1) {
    // switching on fills the pill from the bottom, the rising edge hot like the filament
    const threshold = (height / Math.max(level, 0.001)) * 0.85 + jitter * 0.15;
    if (reveal <= threshold) return 0;
    if (reveal - threshold < 0.06) hot = true;
  }
  LIT.hot = hot;
  return hot ? 1 : 0.5 + 0.45 * Math.min(1, height / Math.max(level, 0.001));
}

/* Drawing --------------------------------------------------------------------------------------------- */

function paintDots(
  context: CanvasRenderingContext2D,
  dots: DotLayout,
  ramp: Ramp,
  batch: DotBatch,
  state: DimmerMotion,
  level: number,
  dark: boolean,
  lightTone: boolean,
) {
  context.clearRect(0, 0, dots.width, dots.height);
  if (level <= 0) return;
  const dim = state.pilot ? PILOT_ALPHA : 1;
  const density = densityAt(level);
  const { lattice } = dots;
  for (let i = 0; i < lattice.count; i++) {
    const alpha = dotLight(dots, i, level, density, state.reveal);
    if (alpha <= 0) continue;
    const row = lattice.row[i];
    batch.add(lattice.x[i], lattice.y[i], DOT_SIZE, LIT.hot ? ramp.hot[row] : ramp.base[row], alpha * dim);
  }

  // a soft haze just above the filament, so the top of the fill reads as a light source at rest
  const top = state.reveal < 1 ? clamp((level * (state.reveal - 0.075)) / 0.85, 0, level) : level;
  const topRow = clamp(Math.round((1 - top) * (dots.rows - 1)), 0, dots.rows - 1);
  const y = dots.bottomY - top * (dots.bottomY - dots.topY);
  const haze = context.createLinearGradient(0, y + 2, 0, y - 18);
  const color = dark ? ramp.hot[topRow] : ramp.base[topRow];
  haze.addColorStop(0, rgba(color, (dark ? 0.3 : 0.16) * dim));
  haze.addColorStop(1, rgba(color, 0));

  const draw = () => {
    context.fillStyle = haze;
    context.fillRect(0, y - 18, dots.width, 20);
    batch.flush(context);
  };
  if (lightTone) withLight(context, dark, draw);
  else draw();
}

/** The bloom at 100 % and the poured dots, on the canvas that reaches past the pill. */
function paintEffects(
  surface: CanvasSurface,
  ramp: Ramp,
  batch: DotBatch,
  particles: Particles,
  state: DimmerMotion,
  level: number,
  dark: boolean,
  lightTone: boolean,
) {
  const { context, width, height } = surface;
  context.clearRect(0, 0, width, height);

  const shownTop = state.reveal < 1 ? level * state.reveal : level;
  const bloom = smoothstep(0.93, 1, shownTop);
  if (bloom > 0) {
    const x = FX_BLEED + PILL_WIDTH / 2;
    const y = FX_BLEED + 26 - (state.bandSide > 0 ? state.band.position : 0);
    const color = ramp.base[0];
    if (dark) {
      withLight(context, true, () => drawGlow(context, color, x, y, BLOOM_RADIUS, 0.32 * bloom));
    } else {
      const gradient = context.createRadialGradient(x, y, 0, x, y, BLOOM_RADIUS);
      gradient.addColorStop(0, rgba(color, 0.22 * bloom));
      gradient.addColorStop(0.45, rgba(color, 0.08 * bloom));
      gradient.addColorStop(1, rgba(color, 0));
      context.fillStyle = gradient;
      context.fillRect(x - BLOOM_RADIUS, y - BLOOM_RADIUS, BLOOM_RADIUS * 2, BLOOM_RADIUS * 2);
    }
  }

  if (particles.count === 0) return;
  for (let i = 0; i < particles.count; i++) {
    const age = particles.age[i];
    const fade = age <= 0 ? 1 : Math.pow(1 - age / particles.life[i], 1.3);
    const row = particles.row[i];
    batch.add(particles.x[i], particles.y[i], DOT_SIZE, particles.hot[i] ? ramp.hot[row] : ramp.base[row], particles.alpha[i] * fade);
  }
  if (lightTone) withLight(context, dark, () => batch.flush(context));
  else batch.flush(context);
}

/** Sixteen sparks out of the top of the full pill, past the edge of the component. */
function fireSparks(sparks: Sparks, ramp: Ramp, glint: RGB, state: DimmerMotion) {
  const { scaleY, originY } = bandTransform(state);
  const y = FX_BLEED + originY + (6 - originY) * scaleY;
  const colors = [ramp.base[0], ramp.hot[0], glint];
  for (const offset of [-26, -9, 9, 26]) {
    sparks.add(FX_BLEED + PILL_WIDTH / 2 + offset, y, 4, colors, {
      angle: -Math.PI / 2,
      spread: 1.1,
      speed: [110, 260],
      life: [0.35, 0.8],
      size: [1.5, 2.5],
      gravity: 240,
      drag: 2.6,
      jitter: 5,
    });
  }
}

/* Poured dots ----------------------------------------------------------------------------------------- */

/** The dots that fall out of the pill when the light goes off, in typed arrays (fx canvas coordinates). */
interface Particles {
  count: number;
  x: Float32Array;
  y: Float32Array;
  vx: Float32Array;
  vy: Float32Array;
  /** Seconds since release; negative while the dot still waits for its turn. */
  age: Float32Array;
  life: Float32Array;
  alpha: Float32Array;
  /** Lattice row, for the colour. */
  row: Uint16Array;
  /** 1 for filament dots. */
  hot: Uint8Array;
}

function createParticles(): Particles {
  const floats = () => new Float32Array(MAX_PARTICLES);
  return {
    count: 0,
    x: floats(),
    y: floats(),
    vx: floats(),
    vy: floats(),
    age: floats(),
    life: floats(),
    alpha: floats(),
    row: new Uint16Array(MAX_PARTICLES),
    hot: new Uint8Array(MAX_PARTICLES),
  };
}

/**
 * Turns every lit dot into a falling particle. Each waits up to 120 ms (by its jitter), then falls; higher dots
 * live longer, so the light pours out through the bottom of the pill instead of fading in place.
 */
function spawnPour(dots: DotLayout, state: DimmerMotion, particles: Particles) {
  const level = drawLevel(state);
  if (level <= 0) return;
  const density = densityAt(level);
  const dim = state.pilot ? PILOT_ALPHA : 1;
  const { scaleX, scaleY, originY } = bandTransform(state);
  const { lattice } = dots;
  for (let i = 0; i < lattice.count && particles.count < MAX_PARTICLES; i++) {
    const alpha = dotLight(dots, i, level, density, 1);
    if (alpha <= 0) continue;
    const at = particles.count++;
    const row = lattice.row[i];
    const height = dots.rowNorm[row];
    // the canvas sits inside the 1px border of the body, which may still be stretched
    const bodyX = lattice.x[i] + 1;
    const bodyY = lattice.y[i] + 1;
    particles.x[at] = FX_BLEED + PILL_WIDTH / 2 + (bodyX - PILL_WIDTH / 2) * scaleX;
    particles.y[at] = FX_BLEED + originY + (bodyY - originY) * scaleY;
    particles.vx[at] = (Math.random() * 2 - 1) * 20;
    particles.vy[at] = 20 + Math.random() * 50;
    particles.age[at] = -lattice.jitter[i] * 0.12;
    particles.life[at] = 0.38 + 0.3 * height;
    particles.alpha[at] = alpha * dim;
    particles.row[at] = row;
    particles.hot[at] = LIT.hot ? 1 : 0;
  }
}

/** Advances the poured dots and drops the ones that have faded. */
function stepParticles(particles: Particles, delta: number) {
  let i = 0;
  while (i < particles.count) {
    const age = particles.age[i] + delta;
    particles.age[i] = age;
    if (age >= particles.life[i]) {
      removeParticle(particles, i);
      continue;
    }
    if (age > 0) {
      particles.vy[i] += GRAVITY * delta;
      particles.x[i] += particles.vx[i] * delta;
      particles.y[i] += particles.vy[i] * delta;
    }
    i++;
  }
}

/** Removes particle `i` by moving the last one into its place. */
function removeParticle(particles: Particles, i: number) {
  const last = --particles.count;
  if (i === last) return;
  particles.x[i] = particles.x[last];
  particles.y[i] = particles.y[last];
  particles.vx[i] = particles.vx[last];
  particles.vy[i] = particles.vy[last];
  particles.age[i] = particles.age[last];
  particles.life[i] = particles.life[last];
  particles.alpha[i] = particles.alpha[last];
  particles.row[i] = particles.row[last];
  particles.hot[i] = particles.hot[last];
}
