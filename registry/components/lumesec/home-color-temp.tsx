"use client";

import * as React from "react";

import { useCanvas, type CanvasSurface } from "@/lib/lumesec/canvas";
import { usePalette, type ColorToken, type Palette } from "@/lib/lumesec/color";
import {
  approach,
  bayer,
  createLattice,
  DotBatch,
  drawGlow,
  finiteOr,
  FX_BLEED,
  HOME_CARD,
  HOME_FOCUS_RING,
  HOME_FX_CANVAS,
  kelvinToMired,
  kelvinToRgb,
  lightInk,
  miredToKelvin,
  mixOklab,
  RollDigits,
  snapToStep,
  useDragGesture,
  whiteName,
  withLight,
  type DragState,
  type Lattice,
} from "@/lib/lumesec/home";
import { clamp, lerp, type RGB } from "@/lib/lumesec/math";
import { prefersReducedMotion, springStep, useAnimationLoop } from "@/lib/lumesec/motion";
import { RollText } from "@/lib/lumesec/roll-text";
import { Sparks } from "@/lib/lumesec/sparks";
import { useControllableState, useFormReset } from "@/lib/lumesec/use-controllable-state";
import { cn } from "@/lib/utils";

/** A preset button: a colour temperature in kelvin and its short label. */
export interface WhitePreset {
  /** Colour temperature in kelvin. Snapped to `step` and clamped to `min`-`max`. */
  kelvin: number;
  /** Label under the swatch, such as "Warm". Keep it short: five presets share the width of the card. */
  label: string;
}

/**
 * The default presets, warm to cool. Their labels follow the names the readout uses (`whiteName`), so a preset and
 * the name above the track never disagree: 5000 K is a cool white and 6500 K is daylight.
 */
export const WHITE_PRESETS: readonly WhitePreset[] = [
  { kelvin: 2200, label: "Candle" },
  { kelvin: 2700, label: "Warm" },
  { kelvin: 4000, label: "Neutral" },
  { kelvin: 5000, label: "Cool" },
  { kelvin: 6500, label: "Daylight" },
];

/** Props of `HomeColorTemp`. */
export interface HomeColorTempProps extends Omit<React.ComponentProps<"div">, "defaultValue" | "onChange"> {
  /** Controlled colour temperature in kelvin. Use with `onValueChange`. */
  value?: number;
  /** Initial value in kelvin when uncontrolled. A form reset returns to it. Default 2700. */
  defaultValue?: number;
  /** Called once per gesture: on release, on a preset and on each key press that changes the value. */
  onValueChange?: (value: number) => void;
  /** Called while dragging, each time the snapped value under the pointer changes, and with the old value when Escape cancels. */
  onValueInput?: (value: number) => void;
  /** Warmest value in kelvin, 1500 to 6400. Default 2200. */
  min?: number;
  /** Coolest value in kelvin, at least 100 K above `min` and at most 6500. Default 6500. */
  max?: number;
  /** Step in kelvin for dragging and the arrow keys. Default 50. */
  step?: number;
  /** Preset buttons, at most five (the rest are ignored). Pass an empty array to hide the row. */
  presets?: readonly WhitePreset[];
  /** Shows the sky above the track. Default true. */
  showSky?: boolean;
  /** Heading above the readout and the slider's accessible name. Default "Colour temperature". */
  label?: string;
  /** Submits the kelvin value with a form through a hidden input. */
  name?: string;
  /** Dims the control and ignores pointer and keyboard input. */
  disabled?: boolean;
}

/**
 * A slider for tunable white, from warm to cool. The track is the black-body scale itself as a dot swatch, spaced in
 * mireds so every step looks the same size, and the thumb takes the colour it points at. Above it a small dithered
 * sky follows the value: at the warm end the sun sits low in a candle-coloured dusk, toward the cool end it climbs
 * into a pale daylight sky. The kelvin value rolls digit by digit, the name of the white rolls with it, and presets
 * glide the thumb to common whites and land with a few sparks.
 *
 * @example
 * <HomeColorTemp defaultValue={2700} onValueChange={(kelvin) => setLight({ kelvin })} />
 */
export function HomeColorTemp({
  value,
  defaultValue = DEFAULT_KELVIN,
  onValueChange,
  onValueInput,
  min = 2200,
  max = 6500,
  step = 50,
  presets = WHITE_PRESETS,
  showSky = true,
  label = "Colour temperature",
  name,
  disabled = false,
  className,
  ...props
}: HomeColorTempProps) {
  const low = finiteOr(min, 2200, KELVIN_FLOOR, KELVIN_CEILING - 100);
  const high = finiteOr(max, 6500, low + 100, KELVIN_CEILING);
  const stepSize = Math.max(1, finiteOr(step, 50));
  // The scale is linear in mireds: equal distances on the track look like equal changes of colour.
  const warmMired = kelvinToMired(low);
  const miredSpan = warmMired - kelvinToMired(high);
  const normalize = (kelvin: number) => clamp(snapToStep(finiteOr(kelvin, DEFAULT_KELVIN), stepSize), low, high);
  const fractionOf = (kelvin: number) => clamp((warmMired - kelvinToMired(kelvin)) / miredSpan, 0, 1);
  const kelvinAt = (fraction: number) => miredToKelvin(warmMired - clamp(fraction, 0, 1) * miredSpan);

  const [committed, setCommitted] = useControllableState<number>({
    value: value === undefined ? undefined : normalize(value),
    defaultValue: normalize(defaultValue),
    onChange: onValueChange,
  });
  const [resetValue] = React.useState(() => normalize(defaultValue));
  /** The value under the pointer while dragging, else null. */
  const [live, setLive] = React.useState<number | null>(null);
  const [dragging, setDragging] = React.useState(false);
  // an uncontrolled value stays inside a range that changed after it was set
  const current = clamp(committed, low, high);
  const shown = live ?? current;

  // The name rolls up toward cool and down toward warm, like the digits.
  const [nameMotion, setNameMotion] = React.useState<{ kelvin: number; direction: 1 | -1 }>({ kelvin: shown, direction: 1 });
  if (nameMotion.kelvin !== shown) setNameMotion({ kelvin: shown, direction: shown > nameMotion.kelvin ? 1 : -1 });

  const presetList = React.useMemo(() => normalizePresets(presets, low, high, stepSize), [presets, low, high, stepSize]);
  const labelId = React.useId();

  // The server markup places and colours the thumb with these; the loop moves and recolours it from there.
  const [origin] = React.useState(() => fractionOf(current));
  const [originColor] = React.useState(() => rgbCss(kelvinToRgb(current)));

  const trackRef = React.useRef<HTMLDivElement>(null);
  const knobRef = React.useRef<HTMLSpanElement>(null);
  const skyRef = React.useRef<HTMLCanvasElement>(null);
  const swatchRef = React.useRef<HTMLCanvasElement>(null);
  const fxRef = React.useRef<HTMLCanvasElement>(null);
  const motion = React.useRef(createMotion(origin, warmMired - origin * miredSpan, originColor, current));
  const sky = React.useRef<SkyLayout | null>(null);
  const trackWidth = React.useRef(0);
  const batch = React.useRef<DotBatch | null>(null);
  const sparks = React.useRef<Sparks | null>(null);

  const loop = useAnimationLoop(trackRef, frame);
  const colors = usePalette(trackRef, SKY_COLORS, () => loop.kick());
  const skySurface = useCanvas(skyRef, (surface) => {
    sky.current = buildSky(surface.width, surface.height);
    loop.kick();
  });
  const swatchSurface = useCanvas(swatchRef, (surface) => {
    trackWidth.current = surface.width;
    paintSwatch(surface, low, high);
  });
  const fxSurface = useCanvas(fxRef, () => loop.kick());

  useFormReset(trackRef, () => setCommitted(resetValue));

  // A committed value that changes from outside (or is refused by a controlled parent) moves the thumb and the sun.
  // Also runs when a drag ends, so the thumb springs to the snapped value.
  const committedFraction = fractionOf(current);
  React.useEffect(() => {
    if (dragging) return;
    motion.current.target = committedFraction;
    loop.kick();
  }, [committedFraction, dragging, loop]);

  // A new range repaints the swatch; the sky follows on the next frame.
  React.useEffect(() => {
    const surface = swatchSurface.current;
    if (surface) paintSwatch(surface, low, high);
    loop.kick();
  }, [low, high, swatchSurface, loop]);

  function frame(_time: number, delta: number) {
    const state = motion.current;
    const reduced = prefersReducedMotion();
    const { thumb, sun, target } = state;
    const targetMired = warmMired - target * miredSpan;

    if (reduced) {
      thumb.position = target;
      thumb.velocity = 0;
      sun.position = target;
      sun.velocity = 0;
      state.skyMired = targetMired;
    } else {
      if (!state.dragging || state.glide) springStep(thumb, target, delta, 520, 0.72);
      // the sun is heavier than the thumb: it trails a little and settles without a bounce
      springStep(sun, target, delta, 260, 0.8);
      state.skyMired = approach(state.skyMired, targetMired, delta, SKY_HALF_LIFE);
    }

    const thumbSettled = Math.abs(thumb.position - target) < 0.0005 && Math.abs(thumb.velocity) < 0.002;
    if (thumbSettled && (!state.dragging || state.glide)) {
      thumb.position = target;
      thumb.velocity = 0;
      state.glide = false;
    }
    const sunSettled = Math.abs(sun.position - target) < 0.0008 && Math.abs(sun.velocity) < 0.003;
    if (sunSettled) {
      sun.position = target;
      sun.velocity = 0;
    }
    const skySettled = Math.abs(state.skyMired - targetMired) < 0.05;
    if (skySettled) state.skyMired = targetMired;

    // the thumb: its place through a CSS variable, its colour the light it points at
    trackRef.current?.style.setProperty(POSITION_VAR, clamp(thumb.position, -0.02, 1.02).toFixed(4));
    const thumbColor = rgbCss(kelvinToRgb(kelvinAt(thumb.position), THUMB_RGB));
    const knob = knobRef.current;
    if (knob && thumbColor !== state.thumbColor) {
      state.thumbColor = thumbColor;
      knob.style.background = thumbColor;
    }

    const palette = colors.current;
    const sparkList = (sparks.current ??= new Sparks());

    // a preset lands with a pop and a few sparks once the thumb arrives
    if (state.burstAt !== null) {
      if (Math.abs(target - state.burstAt) > 1e-6) {
        if (thumbSettled) state.burstAt = null;
      } else if (Math.abs(thumb.position - target) < 0.012) {
        state.burstAt = null;
        if (palette && !reduced) fireLanding(sparkList, palette, kelvinAt(target), thumb.position);
      }
    }

    let revealing = false;
    const layout = sky.current;
    const skyCanvas = skySurface.current;
    if (palette && layout && skyCanvas && showSky) {
      if (state.reveal < 1) state.reveal = reduced ? 1 : Math.min(1, state.reveal + delta / REVEAL_SECONDS);
      paintSky(skyCanvas.context, layout, (batch.current ??= new DotBatch()), palette, {
        kelvin: miredToKelvin(state.skyMired),
        warmth: clamp((warmMired - state.skyMired) / miredSpan, 0, 1),
        sun: sun.position,
        reveal: state.reveal,
        candle: low,
      });
      revealing = state.reveal < 1;
    }

    let sparking = false;
    const fx = fxSurface.current;
    if (!fx) {
      sparkList.clear();
    } else if (sparkList.active || state.fxDirty) {
      fx.context.clearRect(0, 0, fx.width, fx.height);
      sparking = sparkList.step(fx.context, delta);
      state.fxDirty = sparking;
    }

    return !thumbSettled || !sunSettled || !skySettled || revealing || sparking;
  }

  /** The landing of a preset: the knob pops and sparks in the new light fly out past the card. */
  function fireLanding(sparkList: Sparks, palette: SkyPalette, kelvin: number, position: number) {
    const knob = knobRef.current;
    if (knob && typeof knob.animate === "function") knob.animate(POP_KEYFRAMES, { duration: 360, easing: "cubic-bezier(.2,1.5,.4,1)" });
    const width = trackWidth.current;
    if (!width) return;
    const x = FX_BLEED + THUMB_SIZE / 2 + clamp(position, 0, 1) * (width - THUMB_SIZE);
    const y = FX_BLEED + TRACK_HEIGHT / 2;
    const light = lightInk(kelvinToRgb(kelvin), palette);
    sparkList.add(x, y, 22, [light, palette.glint, light], {
      speed: [70, 250],
      life: [0.35, 0.8],
      size: [1.5, 2.5],
      drag: 3.2,
      jitter: 6,
    });
    motion.current.fxDirty = true;
  }

  const pointerFraction = (drag: DragState) => clamp((drag.x - THUMB_SIZE / 2) / Math.max(1, drag.width - THUMB_SIZE), 0, 1);

  /** Reports the snapped value under the pointer when it changes. */
  function report(fraction: number) {
    const state = motion.current;
    const next = normalize(kelvinAt(fraction));
    if (next === state.reported) return;
    state.reported = next;
    setLive(next);
    onValueInput?.(next);
  }

  const gesture = useDragGesture({
    disabled,
    onStart: (drag, event) => {
      event.preventDefault();
      trackRef.current?.focus({ preventScroll: true });
      const state = motion.current;
      const fraction = pointerFraction(drag);
      state.dragging = true;
      state.burstAt = null;
      state.reported = current;
      state.target = fraction;
      if (prefersReducedMotion()) {
        state.thumb.position = fraction;
        state.thumb.velocity = 0;
      } else {
        // glide to the press point instead of jumping
        state.glide = true;
      }
      setDragging(true);
      setLive(current);
      report(fraction);
      loop.kick();
    },
    onMove: (drag) => {
      const state = motion.current;
      const fraction = pointerFraction(drag);
      state.glide = false;
      state.thumb.position = fraction;
      state.thumb.velocity = 0;
      state.target = fraction;
      report(fraction);
      loop.kick();
    },
    onEnd: (drag, { cancelled }) => {
      const state = motion.current;
      state.dragging = false;
      state.glide = false;
      setDragging(false);
      setLive(null);
      if (cancelled) {
        state.target = committedFraction;
        if (state.reported !== current) onValueInput?.(current);
      } else {
        const final = normalize(kelvinAt(pointerFraction(drag)));
        state.target = fractionOf(final);
        setCommitted(final);
      }
      loop.kick();
    },
  });

  /** The value a key moves to from `from`, or null for keys the slider ignores. */
  function keyValue(key: string, from: number): number | null {
    switch (key) {
      case "ArrowRight":
      case "ArrowUp":
        return normalize(from + stepSize);
      case "ArrowLeft":
      case "ArrowDown":
        return normalize(from - stepSize);
      case "PageUp":
        return normalize(from + PAGE_KELVIN);
      case "PageDown":
        return normalize(from - PAGE_KELVIN);
      case "Home":
        return low;
      case "End":
        return high;
      default:
        return null;
    }
  }

  function handleKeyDown(event: React.KeyboardEvent<HTMLDivElement>) {
    if (disabled || motion.current.dragging || keyValue(event.key, current) === null) return;
    event.preventDefault();
    // from the latest committed value, so presses that arrive before a re-render still add up
    setCommitted((previous) => keyValue(event.key, previous) ?? previous);
  }

  function selectPreset(kelvin: number) {
    if (disabled) return;
    if (kelvin !== current) motion.current.burstAt = fractionOf(kelvin);
    setCommitted(kelvin);
  }

  const valueText = `${formatKelvin(shown)} K, ${whiteName(shown)}`;

  return (
    <div
      data-slot="home-color-temp"
      data-disabled={disabled ? "" : undefined}
      className={cn(
        HOME_CARD,
        "grid w-full max-w-[380px] gap-3 p-4 text-foreground select-none [-webkit-tap-highlight-color:transparent] data-[disabled]:pointer-events-none data-[disabled]:opacity-50",
        className,
      )}
      {...props}
    >
      <div className="flex items-end justify-between gap-3">
        <div className="grid min-w-0 gap-1">
          <span id={labelId} className="block truncate text-[13px] leading-[18px] text-muted-foreground">
            {label}
          </span>
          <span aria-hidden="true" className="flex items-baseline gap-1">
            <RollDigits value={formatKelvin(shown)} className="text-[30px] leading-none font-semibold tracking-[-0.02em]" />
            <span className="text-[14px] leading-none font-medium text-muted-foreground">K</span>
          </span>
        </div>
        <RollText
          aria-hidden="true"
          text={whiteName(shown)}
          direction={nameMotion.direction}
          reserve={WHITE_NAMES}
          className="shrink-0 justify-items-end text-[13px] leading-[18px] font-medium"
        />
      </div>

      <div hidden={!showSky} aria-hidden="true" className="relative h-[96px] overflow-hidden rounded-xl bg-muted">
        <canvas ref={skyRef} className="absolute inset-0 block size-full" />
      </div>

      <div className="grid gap-1.5">
        <div
          ref={trackRef}
          role="slider"
          tabIndex={disabled ? -1 : 0}
          aria-labelledby={labelId}
          aria-valuemin={low}
          aria-valuemax={high}
          aria-valuenow={shown}
          aria-valuetext={valueText}
          aria-orientation="horizontal"
          aria-disabled={disabled || undefined}
          data-dragging={dragging ? "" : undefined}
          {...gesture}
          onKeyDown={handleKeyDown}
          className="group/track relative h-[34px] cursor-pointer touch-none rounded-[12px] outline-none focus-visible:shadow-[0_0_0_2px_var(--card),0_0_0_4px_var(--lumesec)] data-[dragging]:cursor-grabbing"
          style={{ [POSITION_VAR]: origin } as React.CSSProperties}
        >
          <div aria-hidden="true" className="absolute inset-0 overflow-hidden rounded-[12px] bg-muted">
            <canvas ref={swatchRef} className="block size-full" />
          </div>
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 rounded-[12px] shadow-[inset_0_0_0_1px_color-mix(in_srgb,var(--foreground)_12%,transparent)]"
          />
          <canvas ref={fxRef} aria-hidden="true" className={cn(HOME_FX_CANVAS, "z-[1]")} />
          <span aria-hidden="true" className="pointer-events-none absolute top-1/2 z-[2] block size-[26px] -translate-y-1/2" style={THUMB_STYLE}>
            <span
              ref={knobRef}
              className="block size-full rounded-full shadow-[0_0_0_2px_var(--card),0_0_0_3px_color-mix(in_srgb,var(--foreground)_16%,transparent),0_2px_8px_rgb(0_0_0/0.32)] transition-[scale] duration-150 ease-out group-data-[dragging]/track:scale-[.92] motion-reduce:transition-none"
              style={{ background: originColor }}
            />
          </span>
        </div>
        {presetList.length ? (
          <div aria-hidden="true" className="relative h-1.5">
            {presetList.map((preset) => (
              <span
                key={preset.key}
                className={cn(
                  "absolute top-0 block h-1.5 w-0.5 -translate-x-1/2 rounded-[1px] bg-foreground/25 transition-colors duration-150",
                  preset.kelvin === shown && "bg-lumesec",
                )}
                style={{ left: trackOffset(fractionOf(preset.kelvin)) }}
              />
            ))}
          </div>
        ) : null}
      </div>

      {presetList.length ? (
        <div role="group" aria-label="Presets" className="grid gap-1" style={{ gridTemplateColumns: `repeat(${presetList.length}, minmax(0, 1fr))` }}>
          {presetList.map((preset) => (
            <button
              key={preset.key}
              type="button"
              aria-pressed={preset.kelvin === shown}
              aria-label={`${preset.label}, ${formatKelvin(preset.kelvin)} K`}
              disabled={disabled}
              onClick={() => selectPreset(preset.kelvin)}
              className={cn(
                HOME_FOCUS_RING,
                "grid h-[44px] min-w-0 cursor-pointer content-center justify-items-center gap-1.5 rounded-lg border border-border bg-card px-1 font-[inherit] text-foreground transition-[border-color,background-color] duration-150 hover:border-[color-mix(in_srgb,var(--lumesec)_50%,var(--border))] disabled:cursor-not-allowed aria-pressed:border-lumesec aria-pressed:bg-lumesec/6",
              )}
            >
              <span
                aria-hidden="true"
                className="block size-2.5 rounded-full shadow-[inset_0_0_0_1px_color-mix(in_srgb,var(--foreground)_18%,transparent)]"
                style={{ background: preset.swatch }}
              />
              <span className="block max-w-full truncate text-[11px] leading-[13px] font-medium">{preset.label}</span>
            </button>
          ))}
        </div>
      ) : null}

      {name ? <input type="hidden" name={name} value={formatKelvin(current)} disabled={disabled} /> : null}
    </div>
  );
}

/* Constants ------------------------------------------------------------------------------------------- */

const DEFAULT_KELVIN = 2700;
const KELVIN_FLOOR = 1500;
const KELVIN_CEILING = 6500;
/** PageUp and PageDown move this far. */
const PAGE_KELVIN = 500;

// Geometry in CSS pixels
const THUMB_SIZE = 26;
const TRACK_HEIGHT = 34;
const SWATCH_PITCH = 4;
const SWATCH_DOT = 3;
const SWATCH_ROWS = 7;
/** Kelvin between the colour stops the swatch is mixed from. */
const SWATCH_STOP = 250;
const SKY_PITCH = 4;
const SKY_DOT = 2;
const SUN_RADIUS = 11;
const SUN_PITCH = 3;
const SUN_DOT = 2;
const SUN_GLOW = 34;
/** Height of the warm band along the horizon. */
const HORIZON_BAND = 6;

// Motion
/** Half-life of the sky colour easing, in seconds. */
const SKY_HALF_LIFE = 0.12;
/** Seconds for the sky to come up out of the sun on first view. */
const REVEAL_SECONDS = 0.9;

/** The thumb position 0-1, written by the loop. The thumb and the tick marks share the mapping. */
const POSITION_VAR = "--home-color-temp-position";
const THUMB_STYLE: React.CSSProperties = { left: `calc((100% - ${THUMB_SIZE}px) * var(${POSITION_VAR}))` };

/** Every name the readout can show, so its slot keeps the width of the longest. */
const WHITE_NAMES = ["Candle", "Warm white", "Soft white", "Neutral white", "Cool white", "Daylight"] as const;

const SKY_COLORS = {
  foreground: ["--foreground", "#09090b"],
  info: ["--lumesec-info", "#1e40af"],
  glint: ["--lumesec-glint", "#c9bdff"],
} as const satisfies Record<string, ColorToken>;

type SkyPalette = Palette<keyof typeof SKY_COLORS>;

const WHITE: RGB = [255, 255, 255];

const POP_KEYFRAMES: Keyframe[] = [{ transform: "scale(1)" }, { transform: "scale(1.2)", offset: 0.4 }, { transform: "scale(1)" }];

// Scratch colours for the loop, so a frame allocates nothing per dot or row.
const THUMB_RGB: RGB = [0, 0, 0];
const SKY_RAW: RGB = [0, 0, 0];
const SKY_ZENITH: RGB = [0, 0, 0];
const SKY_WARM: RGB = [0, 0, 0];
const SUN_RIM: RGB = [0, 0, 0];
const SUN_CORE: RGB = [0, 0, 0];
const SUN_MID: RGB = [0, 0, 0];

/* Values ---------------------------------------------------------------------------------------------- */

/** The readout text of a value. Plain integer text, so server and client agree. */
const formatKelvin = (kelvin: number) => String(Math.round(kelvin));

/** `rgb()` text of a colour, rounded, for inline styles. */
const rgbCss = (color: RGB) => `rgb(${Math.round(color[0])}, ${Math.round(color[1])}, ${Math.round(color[2])})`;

/** CSS `left` of a position 0-1 on the track: where the thumb's centre sits at that value. */
const trackOffset = (fraction: number) => `calc(${THUMB_SIZE / 2}px + (100% - ${THUMB_SIZE}px) * ${fraction.toFixed(4)})`;

interface PresetEntry {
  key: string;
  kelvin: number;
  label: string;
  /** `rgb()` of the preset's light, for its swatch. */
  swatch: string;
}

/** At most five presets, snapped and clamped like the value, with their swatch colours. */
function normalizePresets(presets: readonly WhitePreset[], low: number, high: number, step: number): PresetEntry[] {
  return presets
    .filter((preset) => Number.isFinite(preset.kelvin))
    .slice(0, 5)
    .map((preset, index) => {
      const kelvin = clamp(snapToStep(preset.kelvin, step), low, high);
      return { key: `${index}:${preset.label}`, kelvin, label: preset.label, swatch: rgbCss(kelvinToRgb(kelvin)) };
    });
}

/* Motion state ---------------------------------------------------------------------------------------- */

/** Everything the animation loop and the gestures mutate. Lives in a ref, never in React state. */
interface TempMotion {
  /** Thumb position 0-1 along the track (it overshoots slightly on the spring). */
  thumb: { position: number; velocity: number };
  /** The sun's place 0-1 on its arc: the same scale as the thumb, on a heavier spring. */
  sun: { position: number; velocity: number };
  /** Where both springs pull. */
  target: number;
  /** The mired value the sky's colours show, eased toward the target. */
  skyMired: number;
  /** Progress 0-1 of the sky coming up on first view. */
  reveal: number;
  dragging: boolean;
  /** A press glides the thumb to the press point; moving the pointer then drags it directly. */
  glide: boolean;
  /** The value `onValueInput` last reported, or the committed value at the press. */
  reported: number;
  /** The position a preset sent the thumb to; it lands there with sparks. Null when no preset is on its way. */
  burstAt: number | null;
  /** The thumb's current `rgb()` background, so the loop writes it only when it changes. */
  thumbColor: string;
  /** Whether the effects canvas has something on it that needs clearing. */
  fxDirty: boolean;
}

function createMotion(fraction: number, mired: number, thumbColor: string, value: number): TempMotion {
  return {
    thumb: { position: fraction, velocity: 0 },
    sun: { position: fraction, velocity: 0 },
    target: fraction,
    skyMired: mired,
    reveal: 0,
    dragging: false,
    glide: false,
    reported: value,
    burstAt: null,
    thumbColor,
    fxDirty: false,
  };
}

/* Track swatch ---------------------------------------------------------------------------------------- */

interface SwatchStop {
  mired: number;
  color: RGB;
}

/** Black-body colours every 250 K from `low` to `high`, warm first. */
function swatchStops(low: number, high: number): SwatchStop[] {
  const stops: SwatchStop[] = [];
  for (let kelvin = low; kelvin < high; kelvin += SWATCH_STOP) stops.push({ mired: kelvinToMired(kelvin), color: kelvinToRgb(kelvin) });
  stops.push({ mired: kelvinToMired(high), color: kelvinToRgb(high) });
  return stops;
}

/** The swatch colour at a mired value: the two stops around it, mixed in OKLab by their mired distance. */
function swatchColor(stops: readonly SwatchStop[], mired: number, out: RGB): RGB {
  for (let i = 0; i < stops.length - 1; i++) {
    const from = stops[i];
    const to = stops[i + 1];
    if (mired >= to.mired || i === stops.length - 2) {
      return mixOklab(from.color, to.color, clamp((from.mired - mired) / (from.mired - to.mired), 0, 1), out);
    }
  }
  const only = stops[0].color;
  out[0] = only[0];
  out[1] = only[1];
  out[2] = only[2];
  return out;
}

/**
 * The track: one column of seven dots every 4px, in the raw black-body colour of the value under it (the track is a
 * swatch, so it is not adjusted for the theme). The gaps carry the colour faintly, so it reads as one strip. Painted
 * on resize and when the range changes, never per frame.
 */
function paintSwatch(surface: CanvasSurface, low: number, high: number) {
  const { context, width, height } = surface;
  context.clearRect(0, 0, width, height);
  const stops = swatchStops(low, high);
  const warmMired = kelvinToMired(low);
  const span = warmMired - kelvinToMired(high);
  const columns = Math.max(1, Math.floor((width - 4) / SWATCH_PITCH) + 1);
  const left = (width - (columns - 1) * SWATCH_PITCH) / 2;
  const top = (height - (SWATCH_ROWS - 1) * SWATCH_PITCH) / 2;
  const color: RGB = [0, 0, 0];
  for (let column = 0; column < columns; column++) {
    const x = left + column * SWATCH_PITCH;
    // the same mapping as the thumb, whose centre stops 13px short of either end
    const fraction = clamp((x - THUMB_SIZE / 2) / Math.max(1, width - THUMB_SIZE), 0, 1);
    context.fillStyle = rgbCss(swatchColor(stops, warmMired - fraction * span, color));
    const from = column === 0 ? 0 : x - SWATCH_PITCH / 2;
    const to = column === columns - 1 ? width : x + SWATCH_PITCH / 2;
    context.globalAlpha = 0.35;
    context.fillRect(from, 0, to - from, height);
    for (let row = 0; row < SWATCH_ROWS; row++) {
      context.globalAlpha = 0.78 + 0.22 * bayer(column, row);
      context.fillRect(x - SWATCH_DOT / 2, top + row * SWATCH_PITCH - SWATCH_DOT / 2, SWATCH_DOT, SWATCH_DOT);
    }
  }
  context.globalAlpha = 1;
}

/* Sky ------------------------------------------------------------------------------------------------- */

/** The sky's lattice plus per-row statics and the per-row colours each frame fills in. */
interface SkyLayout {
  lattice: Lattice;
  width: number;
  height: number;
  /** Share of the zenith colour per row: (1 - y / height)^0.8, 1 at the top. */
  rowZenith: Float32Array;
  /** How deep each row sits in the horizon band, 0-1. */
  rowHorizon: Float32Array;
  /** Per frame: the colour, alpha and warm-band strength of each row. */
  rowColor: RGB[];
  rowAlpha: Float32Array;
  rowBand: Float32Array;
  /** Distance from the sun at which its halo of denser dots has faded out. */
  reach: number;
}

function buildSky(width: number, height: number): SkyLayout {
  const lattice = createLattice(width, height, { pitch: SKY_PITCH, inset: 2, seed: 5 });
  const rows = Math.max(1, lattice.rows);
  const top = (height - (rows - 1) * SKY_PITCH) / 2;
  const rowZenith = new Float32Array(rows);
  const rowHorizon = new Float32Array(rows);
  for (let row = 0; row < rows; row++) {
    const y = top + row * SKY_PITCH;
    rowZenith[row] = Math.pow(clamp(1 - y / height, 0, 1), 0.8);
    rowHorizon[row] = clamp(1 - (height - 2 - y) / HORIZON_BAND, 0, 1);
  }
  return {
    lattice,
    width,
    height,
    rowZenith,
    rowHorizon,
    rowColor: Array.from({ length: rows }, (): RGB => [0, 0, 0]),
    rowAlpha: new Float32Array(rows),
    rowBand: new Float32Array(rows),
    reach: Math.max(1, Math.hypot(width, height) * 0.7),
  };
}

/** One point of the sun's disc, relative to its centre. */
interface DiscDot {
  dx: number;
  dy: number;
  distance: number;
}

/** The sun: a disc of dots on a 3px pitch, denser than the sky's 4px lattice, so it reads as a body. */
const SUN_DISC: readonly DiscDot[] = (() => {
  const dots: DiscDot[] = [];
  const reach = Math.floor(SUN_RADIUS / SUN_PITCH) * SUN_PITCH;
  for (let dy = -reach; dy <= reach; dy += SUN_PITCH) {
    for (let dx = -reach; dx <= reach; dx += SUN_PITCH) {
      const distance = Math.hypot(dx, dy);
      if (distance <= SUN_RADIUS + 0.25) dots.push({ dx, dy, distance });
    }
  }
  return dots;
})();

/** A point on the quadratic Bézier `a → b → c` at `t`. */
const quadratic = (a: number, b: number, c: number, t: number) => (1 - t) * (1 - t) * a + 2 * t * (1 - t) * b + t * t * c;

/** What one sky frame shows. */
interface SkyFrame {
  /** Colour temperature of the light, eased. */
  kelvin: number;
  /** 0 at the warm end of the range, 1 at the cool end (in mireds), eased with the colour. */
  warmth: number;
  /** The sun's place on its arc (the spring, which may overshoot a little). */
  sun: number;
  /** Progress 0-1 of the first reveal. */
  reveal: number;
  /** The warm end of the range, the colour of the band along the horizon. */
  candle: number;
}

/**
 * The sky: a dot lattice from the light's colour at the horizon to a cooler zenith, denser around the sun. At the
 * warm end the zenith thins out into dusk and a band of candle light lies along the horizon; toward the cool end the
 * whole sky fills in evenly. The sun is a disc of dots on a Bézier arc with a glow, additive on dark themes. On first
 * view the dots come up outward from the sun with an uneven front.
 */
function paintSky(context: CanvasRenderingContext2D, sky: SkyLayout, batch: DotBatch, palette: SkyPalette, frame: SkyFrame) {
  const { lattice, width, height } = sky;
  context.clearRect(0, 0, width, height);
  const u = frame.warmth;
  const reveal = frame.reveal;

  const raw = kelvinToRgb(frame.kelvin, SKY_RAW);
  const zenith = mixOklab(raw, palette.info, 0.35 * u, SKY_ZENITH);
  const warm = kelvinToRgb(frame.candle, SKY_WARM);
  for (let row = 0; row < sky.rowColor.length; row++) {
    const color = mixOklab(raw, zenith, sky.rowZenith[row], sky.rowColor[row]);
    const band = sky.rowHorizon[row] * (1 - u);
    if (band > 0) mixOklab(color, warm, band * 0.85, color);
    // light on a light theme is deepened and saturated so it stays visible on the muted panel
    lightInk(color, palette, 0.35, color);
    // dusk thins out toward the top; daylight fills the sky evenly
    sky.rowAlpha[row] = lerp(1 - 0.6 * sky.rowZenith[row], 1 - 0.18 * sky.rowZenith[row], u);
    sky.rowBand[row] = band;
  }

  const sunPlace = clamp(frame.sun, -0.04, 1.04);
  const sunX = width * quadratic(0.12, 0.5, 0.88, sunPlace);
  const sunY = height * quadratic(0.92, 0.18, 0.3, sunPlace);
  const sunReveal = reveal >= 1 ? 1 : clamp(reveal / 0.3, 0, 1);

  const rim = lightInk(raw, palette, 0.3, SUN_RIM);
  // the core runs hotter: toward the glint (white) on dark themes, toward white before the ink on light ones
  const core = lightInk(mixOklab(raw, palette.dark ? palette.glint : WHITE, 0.6, SUN_CORE), palette, 0.3, SUN_CORE);
  const middle = mixOklab(core, rim, 0.5, SUN_MID);

  if (palette.dark) withLight(context, true, () => drawGlow(context, raw, sunX, sunY, SUN_GLOW, (0.45 + 0.25 * u) * sunReveal));
  else drawGlow(context, rim, sunX, sunY, SUN_GLOW, 0.28 * sunReveal);

  const clearance = SUN_RADIUS + 2.5;
  for (let i = 0; i < lattice.count; i++) {
    const x = lattice.x[i];
    const y = lattice.y[i];
    const dx = x - sunX;
    const dy = y - sunY;
    const distance = Math.sqrt(dx * dx + dy * dy);
    if (distance < clearance) continue;
    const row = lattice.row[i];
    const near = Math.max(0, 1 - distance / sky.reach);
    const glow = Math.pow(near, 1.6);
    const band = sky.rowBand[row];
    // ordered dither: the density rises toward the sun, with the daylight and along the warm horizon
    const density = 0.25 + 0.55 * glow + 0.2 * u + 0.5 * band;
    if (lattice.bayer[i] >= density) continue;
    let alpha = sky.rowAlpha[row] * (0.4 + 0.5 * glow) + 0.35 * band;
    if (reveal < 1) {
      // outward from the sun, the front made uneven by each dot's jitter; every dot is in by the end
      const threshold = Math.min(1, distance / sky.reach) * 0.72 + lattice.jitter[i] * 0.18;
      const shown = (reveal - threshold) / 0.1;
      if (shown <= 0) continue;
      alpha *= Math.min(1, shown);
    }
    batch.add(x, y, SKY_DOT, sky.rowColor[row], Math.min(1, alpha));
  }
  batch.flush(context);

  // the sun on top, snapped to half pixels; on first view it grows out of its centre
  const centerX = Math.round(sunX * 2) / 2;
  const centerY = Math.round(sunY * 2) / 2;
  const radius = SUN_RADIUS * sunReveal + 0.5;
  for (const dot of SUN_DISC) {
    if (dot.distance > radius) continue;
    const t = dot.distance / SUN_RADIUS;
    const color = t < 0.4 ? core : t < 0.75 ? middle : rim;
    batch.add(centerX + dot.dx, centerY + dot.dy, SUN_DOT, color, t > 0.85 ? 0.85 : 1);
  }
  batch.flush(context);
}
