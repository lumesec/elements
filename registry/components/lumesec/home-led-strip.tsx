"use client";

import * as React from "react";

import { useCanvas, type CanvasSurface } from "@/lib/lumesec/canvas";
import { usePalette, type ColorToken, type Palette } from "@/lib/lumesec/color";
import {
  approach,
  createPathSampler,
  DotBatch,
  drawGlow,
  finiteOr,
  formatPower,
  FX_BLEED,
  glowSprite,
  hexToRgb,
  HOME_CARD,
  HOME_FOCUS_RING,
  HOME_FX_CANVAS,
  HomeSlider,
  hsvToRgb,
  kelvinToRgb,
  lightInk,
  rgbToHsv,
  RollDigits,
  snapToStep,
  withLight,
  type PathPoint,
  type Point,
} from "@/lib/lumesec/home";
import { clamp, hash, mixRgb, rgba, rgbToHex, type RGB } from "@/lib/lumesec/math";
import { prefersReducedMotion, useAnimationLoop, useReducedMotion } from "@/lib/lumesec/motion";
import { RollText } from "@/lib/lumesec/roll-text";
import { Sparks } from "@/lib/lumesec/sparks";
import { useControllableState } from "@/lib/lumesec/use-controllable-state";
import { cn } from "@/lib/utils";

/** An effect the strip can run. */
export type LedEffect = "solid" | "chase" | "theater" | "rainbow" | "comet" | "twinkle" | "fire" | "breathe";

/** The shape the strip is laid in: a straight line, two periods of a wave, or a closed loop. */
export type LedLayout = "line" | "wave" | "loop";

/** An effect and its name, as the effect picker lists it. */
export interface LedEffectOption {
  readonly value: LedEffect;
  readonly label: string;
}

/** The eight effects, in picker order. */
export const LED_EFFECTS: readonly LedEffectOption[] = [
  { value: "solid", label: "Solid" },
  { value: "chase", label: "Chase" },
  { value: "theater", label: "Theater chase" },
  { value: "rainbow", label: "Rainbow" },
  { value: "comet", label: "Comet" },
  { value: "twinkle", label: "Twinkle" },
  { value: "fire", label: "Fire" },
  { value: "breathe", label: "Breathe" },
];

/** The default colour choices: violet, blue, teal, amber, red and a warm white. */
export const LED_SWATCHES: readonly string[] = ["#8654fb", "#3d7bff", "#19c7b0", "#ffb020", "#ff4a3d", "#ffd9a8"];

/** Props of `HomeLedStrip`. */
export interface HomeLedStripProps extends Omit<React.ComponentProps<"div">, "color" | "defaultValue" | "onChange"> {
  /** Controlled effect. Use with `onEffectChange`. */
  effect?: LedEffect;
  /** Initial effect when uncontrolled. Default `rainbow`. */
  defaultEffect?: LedEffect;
  /** Called when an effect is picked. */
  onEffectChange?: (effect: LedEffect) => void;
  /** Controlled base colour as hex, used by every effect except rainbow and fire. Use with `onColorChange`. */
  color?: string;
  /** Initial colour when uncontrolled. Default `#8654fb`. */
  defaultColor?: string;
  /** Called with the swatch's hex (`#rrggbb`) when a swatch is picked. */
  onColorChange?: (color: string) => void;
  /** Controlled brightness, 0 to 100. Use with `onBrightnessChange`. */
  brightness?: number;
  /** Initial brightness when uncontrolled. Default 80. */
  defaultBrightness?: number;
  /** Called when the brightness slider is released or moved with the keyboard. */
  onBrightnessChange?: (brightness: number) => void;
  /** Controlled speed multiplier, 0.25 to 3 in steps of 0.25. Use with `onSpeedChange`. */
  speed?: number;
  /** Initial speed when uncontrolled. Default 1. */
  defaultSpeed?: number;
  /** Called when the speed slider is released or moved with the keyboard. */
  onSpeedChange?: (speed: number) => void;
  /** Number of LEDs, 8 to 300. Default 60. */
  count?: number;
  /** Shape the strip is laid in. A change moves the LEDs to the new shape, starting at the controller. Default `wave`. */
  layout?: LedLayout;
  /** Colour choices as hex strings. Invalid entries are skipped; an empty array hides the colour row. Default `LED_SWATCHES`. */
  swatches?: readonly string[];
  /** Draw of one LED at full white in watts, for the power estimate. Default 0.3 (60 mA at 5 V). */
  wattsPerLed?: number;
  /** Freezes the effect. Changes still travel down the strip. Default false. */
  paused?: boolean;
  /** Shows the effect, colour, speed and brightness controls. Default true. */
  showControls?: boolean;
  /** Heading of the card and the group's accessible name. Default "TV backlight". */
  label?: string;
}

/**
 * An addressable LED strip with eight effects: solid, chase, theater chase, rainbow, comet, twinkle, fire and
 * breathe. Each LED is a bright core with its own glow, laid along a line, a wave or a closed loop. A new effect or
 * colour leaves the controller as a pulse on its cable and then travels down the strip with an uneven, glinting
 * front, like data on a real strip: LEDs past the front keep the old effect until it reaches them, and a few sparks
 * leave the far end when it arrives. Speed and brightness are sliders, and the estimated power draw is measured from
 * the LEDs once per second.
 *
 * @example
 * <HomeLedStrip label="Shelf" defaultEffect="comet" defaultColor="#3d7bff" layout="line" count={90} />
 */
export function HomeLedStrip({
  effect,
  defaultEffect = "rainbow",
  onEffectChange,
  color,
  defaultColor = DEFAULT_COLOR,
  onColorChange,
  brightness,
  defaultBrightness = 80,
  onBrightnessChange,
  speed,
  defaultSpeed = 1,
  onSpeedChange,
  count = 60,
  layout = "wave",
  swatches,
  wattsPerLed = 0.3,
  paused = false,
  showControls = true,
  label = "TV backlight",
  className,
  ...props
}: HomeLedStripProps) {
  const [effectValue, setEffect] = useControllableState<LedEffect>({ value: effect, defaultValue: defaultEffect, onChange: onEffectChange });
  const [colorValue, setColor] = useControllableState<string>({ value: color, defaultValue: defaultColor, onChange: onColorChange });
  const [brightnessValue, setBrightness] = useControllableState<number>({
    value: brightness === undefined ? undefined : normalizeBrightness(brightness),
    defaultValue: normalizeBrightness(defaultBrightness),
    onChange: onBrightnessChange,
  });
  const [speedValue, setSpeed] = useControllableState<number>({
    value: speed === undefined ? undefined : normalizeSpeed(speed),
    defaultValue: normalizeSpeed(defaultSpeed),
    onChange: onSpeedChange,
  });
  /** Slider values while a slider is dragged, so the strip follows the pointer before the value is committed. */
  const [liveBrightness, setLiveBrightness] = React.useState<number | null>(null);
  const [liveSpeed, setLiveSpeed] = React.useState<number | null>(null);
  /** The power measured from the LEDs, once per second. Null until the first measurement. */
  const [measured, setMeasured] = React.useState<number | null>(null);

  const shownEffect: LedEffect = isLedEffect(effectValue) ? effectValue : "rainbow";
  const colorHex = normalizeHex(colorValue) ?? DEFAULT_COLOR;
  const shownBrightness = liveBrightness ?? brightnessValue;
  const shownSpeed = liveSpeed ?? speedValue;
  const shape: LedLayout = layout === "line" || layout === "loop" ? layout : "wave";
  const ledCount = Math.round(finiteOr(count, 60, MIN_LEDS, MAX_LEDS));
  const watts = finiteOr(wattsPerLed, 0.3, 0);
  const swatchList = (swatches ?? LED_SWATCHES).map(normalizeHex).filter((value): value is string => value !== null);
  const colorUnused = !usesColor(shownEffect);
  const effectName = effectLabel(shownEffect);
  const power = formatPower(measured ?? estimateWatts(shownEffect, hexToRgb(colorHex), ledCount, brightnessValue, watts));

  // The effect name rolls toward the picker's direction of travel.
  const [nameMotion, setNameMotion] = React.useState<{ effect: LedEffect; direction: 1 | -1 }>({ effect: shownEffect, direction: 1 });
  if (nameMotion.effect !== shownEffect) {
    setNameMotion({ effect: shownEffect, direction: effectIndex(shownEffect) >= effectIndex(nameMotion.effect) ? 1 : -1 });
  }

  const labelId = React.useId();
  const colorLabelId = React.useId();
  const stageRef = React.useRef<HTMLDivElement>(null);
  const stripRef = React.useRef<HTMLCanvasElement>(null);
  const fxRef = React.useRef<HTMLCanvasElement>(null);
  const controllerDotRef = React.useRef<HTMLSpanElement>(null);
  const chipRefs = React.useRef<(HTMLButtonElement | null)[]>([]);
  const geometry = React.useRef<StripGeometry | null>(null);
  const motion = React.useRef(createMotion(brightnessValue / 100));
  const inputs = React.useRef<StripInputs>({
    effect: shownEffect,
    color: hexToRgb(colorHex),
    colorHex,
    brightness: shownBrightness,
    speed: shownSpeed,
    paused,
    layout: shape,
    count: ledCount,
    wattsPerLed: watts,
  });

  const loop = useAnimationLoop(stageRef, frame);
  const colors = usePalette(stageRef, LED_COLORS, () => {
    const state = motion.current;
    state.ink.clear();
    state.dirty = true;
    loop.kick();
  });
  const stripSurface = useCanvas(stripRef, () => {
    motion.current.dirty = true;
    loop.kick();
  });
  const fxSurface = useCanvas(fxRef, () => {
    motion.current.fxDirty = true;
    loop.kick();
  });
  const reducedMotion = useReducedMotion();

  // The loop reads the inputs from a ref; it notices new effects, colours, layouts and counts on its next frame.
  React.useEffect(() => {
    inputs.current = {
      effect: shownEffect,
      color: hexToRgb(colorHex),
      colorHex,
      brightness: shownBrightness,
      speed: shownSpeed,
      paused,
      layout: shape,
      count: ledCount,
      wattsPerLed: watts,
    };
    const state = motion.current;
    state.dirty = true;
    state.sampleDue = true;
    loop.kick();
  }, [shownEffect, colorHex, shownBrightness, shownSpeed, paused, shape, ledCount, watts, loop]);

  // Reduced motion freezes the effects on a still frame; redraw when it changes.
  React.useEffect(() => {
    motion.current.dirty = true;
    loop.kick();
  }, [reducedMotion, loop]);

  function frame(time: number, delta: number) {
    const state = motion.current;
    const input = inputs.current;
    const surface = stripSurface.current;
    const palette = colors.current;
    if (!surface || !palette) return false;
    const now = time * 1000;
    const reduced = prefersReducedMotion();

    let strip = geometry.current;
    if (!strip || strip.width !== surface.width || strip.height !== surface.height || strip.count !== input.count || strip.layout !== input.layout) {
      // only a new layout morphs; a resize or a new count lays the strip out at once
      const morph = strip !== null && !reduced && strip.width === surface.width && strip.height === surface.height && strip.count === input.count;
      strip = buildGeometry(surface.width, surface.height, input.layout, input.count, morph ? strip : null, now);
      geometry.current = strip;
      state.dirty = true;
    }
    const n = strip.count;
    if (state.visible.length !== n * 3) resizeBuffers(state, n);
    if (syncPrograms(state, input, n, now, reduced)) {
      state.sendTime = now;
      pulseController();
    }

    const running = !input.paused && !reduced;
    let moving = false;
    for (const program of state.programs) {
      if (running) advanceProgram(program, delta * input.speed, n);
      renderProgram(program, n, reduced ? stillTime(program.effect, n) : program.time);
      if (running && program.effect !== "solid") moving = true;
    }
    const wipe = composeStrip(state, strip, now, palette);

    const target = input.brightness / 100;
    state.brightness = reduced ? target : approach(state.brightness, target, delta, BRIGHTNESS_HALF_LIFE);
    if (Math.abs(state.brightness - target) < 0.002) state.brightness = target;
    const easing = state.brightness !== target;
    const morphing = stepMorph(strip, now, reduced);
    let pulse = -1;
    if (state.sendTime >= 0) {
      pulse = (now - state.sendTime) / CABLE_MS;
      if (pulse >= 1 || reduced) {
        state.sendTime = -1;
        pulse = -1;
      }
    }

    const active = moving || wipe || morphing || easing || pulse >= 0;
    // one more paint after the last active frame draws the settled state
    if (active || state.dirty || state.wasActive) {
      paintStrip(surface, strip, state, palette, pulse);
      state.dirty = false;
    }
    state.wasActive = active;

    const fx = fxSurface.current;
    let sparking = false;
    if (!fx) {
      state.sparks.clear();
    } else if (state.sparks.active || state.fxDirty) {
      fx.context.clearRect(0, 0, fx.width, fx.height);
      sparking = state.sparks.step(fx.context, delta);
      state.fxDirty = sparking;
    }

    // the estimate is measured from what the LEDs show, at most once per second
    if ((state.sampleDue || moving || wipe) && now - state.lastSample >= POWER_INTERVAL_MS) {
      state.lastSample = now;
      state.sampleDue = wipe;
      reportPower(measureWatts(state.visible, input));
    }
    return active || sparking || state.sampleDue;
  }

  function reportPower(value: number) {
    const state = motion.current;
    const { value: text, unit } = formatPower(value);
    const key = `${text} ${unit}`;
    if (key === state.powerText) return;
    state.powerText = key;
    setMeasured(value);
  }

  /** The controller's dot pulses when it sends a change down the cable. */
  function pulseController() {
    const dot = controllerDotRef.current;
    if (dot && typeof dot.animate === "function") dot.animate(SEND_KEYFRAMES, { duration: 520, easing: "cubic-bezier(.2,.8,.2,1)" });
  }

  function handleEffectKeyDown(event: React.KeyboardEvent<HTMLButtonElement>, index: number) {
    const last = LED_EFFECTS.length - 1;
    let next: number;
    switch (event.key) {
      case "ArrowRight":
      case "ArrowDown":
        next = index === last ? 0 : index + 1;
        break;
      case "ArrowLeft":
      case "ArrowUp":
        next = index === 0 ? last : index - 1;
        break;
      case "Home":
        next = 0;
        break;
      case "End":
        next = last;
        break;
      default:
        return;
    }
    event.preventDefault();
    // selection follows focus, as in a native radio group
    setEffect(LED_EFFECTS[next].value);
    chipRefs.current[next]?.focus();
  }

  const endLiveInput = () => {
    setLiveBrightness(null);
    setLiveSpeed(null);
  };

  return (
    <div
      data-slot="home-led-strip"
      data-state={paused ? "paused" : "running"}
      role="group"
      aria-labelledby={labelId}
      className={cn(HOME_CARD, "@container w-full max-w-[660px] min-w-0 text-foreground", className)}
      {...props}
    >
      <div className="flex items-start justify-between gap-3 px-4 pt-4">
        <div className="grid min-w-0 gap-0.5">
          <span id={labelId} className="block truncate text-[13.5px] leading-5 font-medium">
            {label}
          </span>
          <span className="flex min-w-0 items-center text-[12px] leading-4 whitespace-nowrap text-muted-foreground">
            <span className="font-mono tabular-nums">{ledCount}</span>
            <span>&nbsp;LEDs ·&nbsp;</span>
            <RollText text={effectName} direction={nameMotion.direction} className="text-foreground" />
            {paused ? <span>&nbsp;· Paused</span> : null}
          </span>
        </div>
        <div className="grid shrink-0 justify-items-end gap-0.5">
          <span className="inline-flex items-baseline font-mono text-[13px] leading-5 whitespace-nowrap tabular-nums">
            <span aria-hidden="true" className="text-muted-foreground">
              ≈&nbsp;
            </span>
            <RollDigits value={power.value} />
            <span className="text-muted-foreground">&nbsp;{power.unit}</span>
          </span>
          <span className="text-[11.5px] leading-4 whitespace-nowrap text-muted-foreground">Estimated draw</span>
        </div>
      </div>

      <div ref={stageRef} aria-hidden="true" className={cn("relative h-[150px] @max-[440px]:h-[120px]", !showControls && "mb-2")}>
        <canvas ref={stripRef} aria-hidden="true" className="absolute inset-0 block size-full" />
        <canvas ref={fxRef} aria-hidden="true" className={cn(HOME_FX_CANVAS, "z-[1]")} />
        {/* The cable leaves the chip at (CHIP_ANCHOR_X, CHIP_ANCHOR_Y): left-3 + border + px-1.5 + half the dot, and top-2.5 + h-5. */}
        <span className="pointer-events-none absolute top-2.5 left-3 z-[2] inline-flex h-5 items-center gap-1.5 rounded-md border border-border bg-card px-1.5 text-[11px] leading-none font-medium whitespace-nowrap text-muted-foreground">
          <span ref={controllerDotRef} className="size-1.5 shrink-0 rounded-full bg-lumesec" />
          Controller
        </span>
      </div>

      {showControls ? (
        <div className="grid min-w-0 gap-3 px-4 pt-1 pb-4">
          <div
            role="radiogroup"
            aria-label="Effect"
            className="-mx-4 -my-1 flex snap-x snap-proximity scroll-px-4 gap-1.5 overflow-x-auto px-4 py-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
            style={{ maskImage: CHIP_FADE, WebkitMaskImage: CHIP_FADE }}
          >
            {LED_EFFECTS.map((option, index) => {
              const checked = option.value === shownEffect;
              return (
                <button
                  key={option.value}
                  ref={(node) => {
                    chipRefs.current[index] = node;
                  }}
                  type="button"
                  role="radio"
                  aria-checked={checked}
                  tabIndex={checked ? 0 : -1}
                  onClick={() => setEffect(option.value)}
                  onKeyDown={(event) => handleEffectKeyDown(event, index)}
                  className={cn(
                    HOME_FOCUS_RING,
                    "inline-flex h-8 shrink-0 cursor-pointer snap-start items-center gap-2 rounded-lg border border-border bg-card px-2.5 font-[inherit] text-[12.5px] leading-none font-medium whitespace-nowrap text-muted-foreground transition-[border-color,background-color,color] duration-150 select-none hover:border-[color-mix(in_srgb,var(--lumesec)_40%,var(--border))] hover:text-foreground aria-checked:border-[color-mix(in_srgb,var(--lumesec)_65%,var(--border))] aria-checked:bg-lumesec/10 aria-checked:text-foreground motion-reduce:transition-none",
                  )}
                >
                  <EffectGlyph effect={option.value} color={colorHex} />
                  {option.label}
                </button>
              );
            })}
          </div>

          {swatchList.length > 0 ? (
            <div className="flex min-w-0 items-center gap-3">
              <span id={colorLabelId} className="w-[68px] shrink-0 text-[12px] leading-4 text-muted-foreground">
                Colour
              </span>
              <div
                role="group"
                aria-labelledby={colorLabelId}
                className={cn("flex min-w-0 flex-wrap gap-1 transition-opacity duration-200 motion-reduce:transition-none", colorUnused && "opacity-45")}
              >
                {swatchList.map((swatch, index) => (
                  <button
                    key={`${index}:${swatch}`}
                    type="button"
                    aria-label={`${colorName(hexToRgb(swatch))} ${swatch}`}
                    aria-pressed={swatch === colorHex}
                    onClick={() => setColor(swatch)}
                    className={cn(HOME_FOCUS_RING, "group/swatch grid size-7 cursor-pointer place-items-center rounded-full border-0 bg-transparent p-0")}
                  >
                    <span
                      className="size-5 rounded-full shadow-[inset_0_0_0_1px_color-mix(in_srgb,var(--foreground)_16%,transparent)] transition-[box-shadow,scale] duration-150 group-hover/swatch:scale-110 group-aria-pressed/swatch:shadow-[0_0_0_2px_var(--card),0_0_0_3.5px_var(--foreground)] motion-reduce:transition-none"
                      style={{ backgroundColor: swatch }}
                    />
                  </button>
                ))}
              </div>
              {colorUnused ? (
                <span className="ml-auto hidden text-[11.5px] leading-4 whitespace-nowrap text-muted-foreground @min-[520px]:inline">
                  {effectName} uses its own colours
                </span>
              ) : null}
            </div>
          ) : null}

          <div
            className="grid gap-3 @min-[560px]:grid-cols-2 @min-[560px]:gap-x-6"
            onPointerUp={endLiveInput}
            onPointerCancel={endLiveInput}
            onLostPointerCapture={endLiveInput}
          >
            <div className="flex min-w-0 items-center gap-3">
              <span aria-hidden="true" className="w-[68px] shrink-0 text-[12px] leading-4 text-muted-foreground">
                Speed
              </span>
              <HomeSlider
                value={speedValue}
                min={MIN_SPEED}
                max={MAX_SPEED}
                step={SPEED_STEP}
                pageStep={0.5}
                label="Speed"
                valueText={(value) => `${trimSpeed(value)}×`}
                onValueInput={setLiveSpeed}
                onValueChange={(value) => {
                  setLiveSpeed(null);
                  setSpeed(value);
                }}
                className="min-w-0 flex-1"
              />
              <span aria-hidden="true" className="inline-flex w-[46px] shrink-0 justify-end font-mono text-[12.5px] leading-5 text-foreground tabular-nums">
                <RollDigits value={shownSpeed.toFixed(2)} />
                <span className="text-muted-foreground">×</span>
              </span>
            </div>
            <div className="flex min-w-0 items-center gap-3">
              <span aria-hidden="true" className="w-[68px] shrink-0 text-[12px] leading-4 text-muted-foreground">
                Brightness
              </span>
              <HomeSlider
                value={brightnessValue}
                min={0}
                max={100}
                step={1}
                label="Brightness"
                valueText={(value) => `${value} %`}
                onValueInput={setLiveBrightness}
                onValueChange={(value) => {
                  setLiveBrightness(null);
                  setBrightness(value);
                }}
                className="min-w-0 flex-1"
              />
              <span aria-hidden="true" className="inline-flex w-[46px] shrink-0 justify-end font-mono text-[12.5px] leading-5 text-foreground tabular-nums">
                <RollDigits value={String(shownBrightness)} />
                <span className="text-muted-foreground">&nbsp;%</span>
              </span>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}

/** Four dots that show an effect at rest, in front of its name in the picker. */
function EffectGlyph({ effect, color }: { effect: LedEffect; color: string }) {
  const dots = glyphDots(effect, hexToRgb(color));
  return (
    <span aria-hidden="true" className="grid shrink-0 grid-cols-4 gap-px">
      {dots.map((dot, index) => (
        <span
          key={index}
          className={cn("size-[3px]", dot === null && "bg-muted-foreground/30")}
          style={dot === null ? undefined : { backgroundColor: dot }}
        />
      ))}
    </span>
  );
}

/* Constants ------------------------------------------------------------------------------------------- */

const DEFAULT_COLOR = "#8654fb";
const MIN_LEDS = 8;
const MAX_LEDS = 300;
const MIN_SPEED = 0.25;
const MAX_SPEED = 3;
const SPEED_STEP = 0.25;

// Geometry in CSS pixels
const MARGIN = 28;
/** Spacing of the wave's sample points. */
const WAVE_STEP = 6;
const BODY_WIDTH = 7;
/** Points of the strip body's polyline (plus one), resampled evenly along every layout so layouts can morph. */
const BODY_POINTS = 160;
/** Where the cable leaves the controller chip, matching its classes (see the JSX). */
const CHIP_ANCHOR_X = 22;
const CHIP_ANCHOR_Y = 30;

// The wipe
/** LEDs per millisecond the front travels (120 per second). */
const WIPE_RATE = 0.12;
/** The front is uneven by up to this many LEDs. */
const FRONT_JITTER = 3;
/** LEDs behind the front that glint. */
const FRONT_WIDTH = 3;
const FRONT_GLINT = 0.6;
const FRONT_SPARK_CHANCE = 0.3;
const END_BURST = 16;
/** Time the send pulse takes along the cable before the front enters the strip. */
const CABLE_MS = 160;
/** Programs (effects) kept at once: the settled one plus up to two fronts. */
const MAX_PROGRAMS = 3;

// Layout morph: an under-damped spring per point, staggered from the controller
const MORPH_STAGGER = 0.28;
const MORPH_SETTLE = 1;
const MORPH_OMEGA = 12;
const MORPH_DAMPING = 0.68;

// Effects
const TICK = 1 / 60;
const MAX_TICKS = 6;
const CHASE_BLOCK = 5;
const CHASE_RATE = 30;
const CHASE_TAIL = 0.6;
const THEATER_STEPS = 12;
const RAINBOW_RATE = 90;
const COMET_RATE = 40;
const COMET_TAIL = 0.82;
/** Dark LEDs after the comet's head leaves the end, long enough for its tail to fade out. */
const COMET_GAP = 20;
const TWINKLE_CHANCE = 0.006;
const TWINKLE_DECAY = 0.92;
const TWINKLE_PREWARM = 90;
const FIRE_PREWARM = 120;
const BREATHE_RATE = 1.6;
const BREATHE_FLOOR = 0.08;

// Drawing and power
/** LEDs below this peak level are off and drawn as plain dots. */
const OFF_LEVEL = 0.03;
const BRIGHTNESS_HALF_LIFE = 0.08;
const POWER_INTERVAL_MS = 1000;

const WHITE: RGB = [255, 255, 255];
const WARM_WHITE: RGB = kelvinToRgb(2700);

/** Fades the effect row's ends, so chips scrolled under the card's padding fade out. */
const CHIP_FADE = "linear-gradient(to right, transparent 0, #000 16px, #000 calc(100% - 16px), transparent 100%)";

const SEND_KEYFRAMES: Keyframe[] = [
  { transform: "scale(1)", boxShadow: "0 0 0 0 color-mix(in srgb, var(--lumesec) 60%, transparent)" },
  { transform: "scale(1.6)", boxShadow: "0 0 0 4px color-mix(in srgb, var(--lumesec) 25%, transparent)", offset: 0.4 },
  { transform: "scale(1)", boxShadow: "0 0 0 7px color-mix(in srgb, var(--lumesec) 0%, transparent)" },
];

const LED_COLORS = {
  foreground: ["--foreground", "#09090b"],
  muted: ["--muted-foreground", "#71717b"],
  track: ["--muted", "#f4f4f5"],
  border: ["--border", "#e4e4e7"],
  accent: ["--lumesec", "#6219f3"],
  glint: ["--lumesec-glint", "#c9bdff"],
} as const satisfies Record<string, ColorToken>;

type LedPalette = Palette<keyof typeof LED_COLORS>;

/* Values ---------------------------------------------------------------------------------------------- */

const isLedEffect = (value: unknown): value is LedEffect => LED_EFFECTS.some((option) => option.value === value);

const effectIndex = (effect: LedEffect) => LED_EFFECTS.findIndex((option) => option.value === effect);

const effectLabel = (effect: LedEffect) => LED_EFFECTS[effectIndex(effect)]?.label ?? "Rainbow";

/** Whether an effect paints with the base colour. Rainbow and fire bring their own. */
const usesColor = (effect: LedEffect) => effect !== "rainbow" && effect !== "fire";

const normalizeBrightness = (value: number) => Math.round(clamp(finiteOr(value, 80), 0, 100));

const normalizeSpeed = (value: number) => clamp(snapToStep(finiteOr(value, 1), SPEED_STEP), MIN_SPEED, MAX_SPEED);

/** A speed as short text: 1, 1.5, 0.25. */
const trimSpeed = (value: number) => String(Number(value.toFixed(2)));

const HEX_COLOR = /^#?([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i;

/** `#rrggbb` in lower case for any hex colour, or null when the text is not one. */
function normalizeHex(value: string): string | null {
  if (typeof value !== "string" || !HEX_COLOR.test(value.trim())) return null;
  return rgbToHex(hexToRgb(value));
}

/** A plain colour name for a swatch's accessible name. */
function colorName(color: RGB): string {
  const { hue, saturation, value } = rgbToHsv(color);
  if (value < 0.15) return "Black";
  if (saturation < 0.4 && value > 0.85 && hue >= 20 && hue < 60) return "Warm white";
  if (saturation < 0.15) return value > 0.85 ? "White" : "Grey";
  if (hue < 14 || hue >= 345) return "Red";
  if (hue < 32) return "Orange";
  if (hue < 50) return "Amber";
  if (hue < 70) return "Yellow";
  if (hue < 160) return "Green";
  if (hue < 195) return "Teal";
  if (hue < 245) return "Blue";
  if (hue < 290) return "Violet";
  return "Pink";
}

const positiveMod = (value: number, modulo: number) => ((value % modulo) + modulo) % modulo;

/** Blocks repeat every third of the strip, so a long strip carries three. */
const chasePeriod = (n: number) => Math.max(Math.min(n, 12), Math.round(n / 3));

/**
 * The draw before the first measurement (and on the server): each effect's average light share times the LEDs, the
 * draw per LED and the brightness. The measurement replaces it within a second.
 */
function estimateWatts(effect: LedEffect, color: RGB, n: number, brightness: number, wattsPerLed: number) {
  const share = (color[0] + color[1] + color[2]) / 765;
  const warmShare = (WARM_WHITE[0] + WARM_WHITE[1] + WARM_WHITE[2]) / 765;
  let lit = share;
  if (effect === "chase") lit = Math.min(1, (CHASE_BLOCK + CHASE_TAIL / (1 - CHASE_TAIL)) / chasePeriod(n)) * share;
  else if (effect === "theater") lit = share / 3;
  else if (effect === "rainbow") lit = 0.5;
  else if (effect === "comet") lit = Math.min(1, 1 / (1 - COMET_TAIL) / (n + COMET_GAP)) * share * 0.85;
  else if (effect === "twinkle") lit = 0.075 * (share * 0.65 + warmShare * 0.35);
  else if (effect === "fire") lit = 0.2;
  else if (effect === "breathe") lit = 0.43 * share;
  return lit * n * wattsPerLed * (brightness / 100);
}

/** The draw of what the strip shows now: Σ(r+g+b)/765 per LED, times the draw per LED and the brightness. */
function measureWatts(visible: Uint8ClampedArray, input: StripInputs) {
  let sum = 0;
  for (let i = 0; i < visible.length; i++) sum += visible[i];
  return (sum / 765) * input.wattsPerLed * (input.brightness / 100);
}

/** The colour of a heat value 0-255: black to red to yellow to white, in three equal ramps. */
function heatColor(heat: number, out: RGB): RGB {
  const scaled = Math.round((clamp(heat, 0, 255) * 191) / 255);
  const ramp = (scaled & 63) << 2;
  if (scaled & 128) {
    out[0] = 255;
    out[1] = 255;
    out[2] = ramp;
  } else if (scaled & 64) {
    out[0] = 255;
    out[1] = ramp;
    out[2] = 0;
  } else {
    out[0] = ramp;
    out[1] = 0;
    out[2] = 0;
  }
  return out;
}

/** The four glyph dots of an effect at rest, as CSS colours; null is an unlit dot. */
function glyphDots(effect: LedEffect, color: RGB): (string | null)[] {
  const at = (rgb: RGB, alpha: number) => rgba(rgb, alpha);
  switch (effect) {
    case "solid":
      return [at(color, 1), at(color, 1), at(color, 1), at(color, 1)];
    case "chase":
      return [at(color, 0.35), at(color, 1), at(color, 1), null];
    case "theater":
      return [at(color, 1), null, null, at(color, 1)];
    case "rainbow":
      return [0, 90, 180, 270].map((hue) => rgba(hsvToRgb(hue, 1, 1)));
    case "comet":
      return [at(color, 0.2), at(color, 0.45), at(color, 0.75), rgba(mixRgb(color, WHITE, 0.45))];
    case "twinkle":
      return [null, at(color, 1), null, at(WARM_WHITE, 0.8)];
    case "fire":
      return [240, 180, 120, 70].map((heat) => rgba(heatColor(heat, [0, 0, 0])));
    default:
      // breathe: the whole strip at a steady middle level
      return [at(color, 0.5), at(color, 0.5), at(color, 0.5), at(color, 0.5)];
  }
}

/* Effects ---------------------------------------------------------------------------------------------- */

/** What an effect paints with. */
interface EffectParams {
  color: RGB;
  warm: RGB;
}

/**
 * Paints `n` LEDs at effect time `t` (seconds, already scaled by speed) into `out` as RGB triples. Pure: the same
 * inputs give the same frame. Twinkle and fire keep their state in `scratch` and step it with `tickEffect`.
 */
type EffectRenderer = (t: number, out: Uint8ClampedArray, n: number, params: EffectParams, scratch: Float32Array) => void;

/** Scratch colour for the renderers (single-threaded, never kept). */
const RGB_SCRATCH: RGB = [0, 0, 0];

function put(out: Uint8ClampedArray, i: number, color: RGB, level: number) {
  const at = i * 3;
  out[at] = color[0] * level;
  out[at + 1] = color[1] * level;
  out[at + 2] = color[2] * level;
}

const renderSolid: EffectRenderer = (_t, out, n, params) => {
  for (let i = 0; i < n; i++) put(out, i, params.color, 1);
};

/** Blocks of five at 30 LED/s, stepping LED by LED, each with a tail that falls ×0.6 per LED. */
const renderChase: EffectRenderer = (t, out, n, params) => {
  const period = chasePeriod(n);
  const head = t * CHASE_RATE;
  for (let i = 0; i < n; i++) {
    const behind = Math.floor(positiveMod(head - i, period));
    const level = behind < CHASE_BLOCK ? 1 : Math.pow(CHASE_TAIL, behind - CHASE_BLOCK + 1);
    put(out, i, params.color, level < 0.02 ? 0 : level);
  }
};

/** Every third LED, the pattern stepping away from the controller 12 times a second. */
const renderTheater: EffectRenderer = (t, out, n, params) => {
  const offset = Math.floor(t * THEATER_STEPS);
  for (let i = 0; i < n; i++) put(out, i, params.color, positiveMod(i - offset, 3) === 0 ? 1 : 0);
};

/** One full hue cycle along the strip, flowing away from the controller at 90° per second. */
const renderRainbow: EffectRenderer = (t, out, n) => {
  for (let i = 0; i < n; i++) put(out, i, hsvToRgb((i / n) * 360 - t * RAINBOW_RATE, 1, 1, RGB_SCRATCH), 1);
};

/** A white-hot head at 40 LED/s with a tail that falls ×0.82 per LED and sparkles, then a dark gap before it wraps. */
const renderComet: EffectRenderer = (t, out, n, params) => {
  const head = positiveMod(t * COMET_RATE, n + COMET_GAP);
  const flicker = Math.floor(t * 24);
  for (let i = 0; i < n; i++) {
    const behind = head - i;
    if (behind < 0) {
      put(out, i, params.color, 0);
      continue;
    }
    const k = Math.floor(behind);
    let level = Math.pow(COMET_TAIL, k);
    if (level < 0.02) {
      put(out, i, params.color, 0);
      continue;
    }
    if (k === 0) {
      const c = params.color;
      RGB_SCRATCH[0] = c[0] + (255 - c[0]) * 0.45;
      RGB_SCRATCH[1] = c[1] + (255 - c[1]) * 0.45;
      RGB_SCRATCH[2] = c[2] + (255 - c[2]) * 0.45;
      put(out, i, RGB_SCRATCH, 1);
      continue;
    }
    // deterministic sparkle, so a frozen frame stays the same
    const sparkle = hash(i * 12.9898 + flicker * 78.233);
    level *= 0.72 + 0.28 * sparkle;
    if (sparkle > 0.93) level = Math.min(1, level + 0.45);
    put(out, i, params.color, level);
  }
};

/** Levels in `scratch[0..n)`, the tint in `scratch[n..2n)` (1 for warm white). */
const renderTwinkle: EffectRenderer = (_t, out, n, params, scratch) => {
  for (let i = 0; i < n; i++) put(out, i, scratch[n + i] > 0.5 ? params.warm : params.color, scratch[i]);
};

/** Heat in `scratch[0..n)`; the base of the flame is at the controller. */
const renderFire: EffectRenderer = (_t, out, n, _params, scratch) => {
  for (let i = 0; i < n; i++) put(out, i, heatColor(scratch[i], RGB_SCRATCH), 1);
};

/** The whole strip breathes on an exp(sin) curve, which lingers at the top and bottom like breath. */
const renderBreathe: EffectRenderer = (t, out, n, params) => {
  const level = BREATHE_FLOOR + ((1 - BREATHE_FLOOR) * (Math.exp(Math.sin(t * BREATHE_RATE)) - 0.3679)) / 2.3504;
  for (let i = 0; i < n; i++) put(out, i, params.color, level);
};

const RENDERERS: Record<LedEffect, EffectRenderer> = {
  solid: renderSolid,
  chase: renderChase,
  theater: renderTheater,
  rainbow: renderRainbow,
  comet: renderComet,
  twinkle: renderTwinkle,
  fire: renderFire,
  breathe: renderBreathe,
};

/** One 60 Hz step of twinkle: every level decays ×0.92, and each LED ignites with a 0.6 % chance. */
function tickTwinkle(scratch: Float32Array, n: number) {
  for (let i = 0; i < n; i++) {
    let level = scratch[i] * TWINKLE_DECAY;
    if (Math.random() < TWINKLE_CHANCE) {
      level = 0.65 + 0.35 * Math.random();
      scratch[n + i] = Math.random() < 0.35 ? 1 : 0;
    }
    scratch[i] = level < 0.01 ? 0 : level;
  }
}

/** One 60 Hz step of fire: every cell cools, heat drifts up the strip, and a spark may flare near the base. */
function tickFire(scratch: Float32Array, n: number) {
  const cooling = (55 * 10) / n + 2;
  for (let i = 0; i < n; i++) scratch[i] = Math.max(0, scratch[i] - Math.random() * cooling);
  for (let k = n - 1; k >= 2; k--) scratch[k] = (scratch[k - 1] + 2 * scratch[k - 2]) / 3;
  if (Math.random() < 120 / 255) {
    const cell = Math.floor(Math.random() * Math.min(7, n));
    scratch[cell] = Math.min(255, scratch[cell] + 160 + Math.random() * 95);
  }
}

function tickEffect(effect: LedEffect, scratch: Float32Array, n: number) {
  if (effect === "twinkle") tickTwinkle(scratch, n);
  else if (effect === "fire") tickFire(scratch, n);
}

const hasTicks = (effect: LedEffect) => effect === "twinkle" || effect === "fire";

/** The effect time of the still frame with reduced motion: patterns where they read best at rest. */
function stillTime(effect: LedEffect, n: number) {
  switch (effect) {
    case "chase":
      return (chasePeriod(n) * 0.5) / CHASE_RATE;
    case "comet":
      return (n * 0.62) / COMET_RATE;
    case "breathe":
      return Math.asin(0.8) / BREATHE_RATE;
    default:
      return 0;
  }
}

/* Programs: an effect running in its own buffer -------------------------------------------------------- */

interface Program {
  effect: LedEffect;
  color: RGB;
  /** Effect plus colour, when the effect uses it; a new key means a new program. */
  key: string;
  /** Effect time in seconds, scaled by speed. */
  time: number;
  /** Time not yet spent on 60 Hz ticks. */
  accumulator: number;
  scratch: Float32Array;
  out: Uint8ClampedArray;
  /** When its front enters LED 0, in ms; -Infinity for the settled program. */
  start: number;
  /** LEDs the front has passed, for its sparks. */
  crossed: number;
  /** Whether the front reached the end and fired its burst. */
  ended: boolean;
}

const programKey = (effect: LedEffect, colorHex: string) => (usesColor(effect) ? `${effect}|${colorHex}` : effect);

/**
 * A program for an effect. With `previous` (the same effect in a new colour) it continues the pattern where it is,
 * so only the colour runs down the strip. Otherwise twinkle and fire start warmed up rather than dark.
 */
function createProgram(effect: LedEffect, color: RGB, colorHex: string, n: number, previous: Program | null): Program {
  const program: Program = {
    effect,
    color: [color[0], color[1], color[2]],
    key: programKey(effect, colorHex),
    time: previous ? previous.time : 0,
    accumulator: previous ? previous.accumulator : 0,
    scratch: previous ? previous.scratch.slice() : new Float32Array(n * 2),
    out: new Uint8ClampedArray(n * 3),
    start: Number.NEGATIVE_INFINITY,
    crossed: 0,
    ended: false,
  };
  if (!previous) {
    const warmUp = effect === "fire" ? FIRE_PREWARM : effect === "twinkle" ? TWINKLE_PREWARM : 0;
    for (let i = 0; i < warmUp; i++) tickEffect(effect, program.scratch, n);
  }
  return program;
}

function advanceProgram(program: Program, delta: number, n: number) {
  program.time += delta;
  if (!hasTicks(program.effect)) return;
  program.accumulator = Math.min(program.accumulator + delta, TICK * MAX_TICKS);
  while (program.accumulator >= TICK) {
    tickEffect(program.effect, program.scratch, n);
    program.accumulator -= TICK;
  }
}

function renderProgram(program: Program, n: number, t: number) {
  RENDERERS[program.effect](t, program.out, n, { color: program.color, warm: WARM_WHITE }, program.scratch);
}

/** How many LEDs the program's front has covered (negative while the send is still on the cable). */
const frontOf = (program: Program, now: number) => (now - program.start) * WIPE_RATE;

/**
 * Starts a program when the effect or colour changed. Returns true when a change was sent down the strip; with
 * reduced motion the new program replaces the old one at once.
 */
function syncPrograms(state: StripMotion, input: StripInputs, n: number, now: number, reduced: boolean) {
  const programs = state.programs;
  const newest = programs.length ? programs[programs.length - 1] : null;
  if (!newest) {
    state.programs = [createProgram(input.effect, input.color, input.colorHex, n, null)];
    return false;
  }
  if (newest.key === programKey(input.effect, input.colorHex)) return false;
  const next = createProgram(input.effect, input.color, input.colorHex, n, newest.effect === input.effect ? newest : null);
  state.sampleDue = true;
  if (reduced) {
    state.programs = [next];
    return false;
  }
  next.start = now + CABLE_MS;
  programs.push(next);
  // a third change during a wipe drops the oldest effect
  if (programs.length > MAX_PROGRAMS) programs.shift();
  programs[0].start = Number.NEGATIVE_INFINITY;
  return true;
}

/**
 * Composes what each LED shows: the newest program whose front has passed it, else the settled one. The LEDs just
 * behind a front glint, the front throws sparks as it goes, and a burst leaves the far end when it gets there.
 * Returns whether a front is still travelling.
 */
function composeStrip(state: StripMotion, strip: StripGeometry, now: number, palette: LedPalette) {
  const programs = state.programs;
  const last = programs.length - 1;
  const n = strip.count;
  const { visible, glint } = state;
  for (let i = 0; i < n; i++) {
    let source = programs[0];
    let shine = 0;
    for (let k = last; k >= 1; k--) {
      const edge = frontOf(programs[k], now) + strip.jitter[i];
      if (i < edge) {
        source = programs[k];
        const lead = edge - i;
        if (lead < FRONT_WIDTH) shine = FRONT_GLINT * (1 - lead / FRONT_WIDTH);
        break;
      }
    }
    const at = i * 3;
    visible[at] = source.out[at];
    visible[at + 1] = source.out[at + 1];
    visible[at + 2] = source.out[at + 2];
    glint[i] = shine;
  }

  let complete = 0;
  for (let k = 1; k <= last; k++) {
    const program = programs[k];
    const front = frontOf(program, now);
    while (program.crossed < n && program.crossed < front) {
      if (Math.random() < FRONT_SPARK_CHANCE) emitSparks(state, strip, program, program.crossed, palette, 1);
      program.crossed++;
    }
    if (!program.ended && front >= n) {
      program.ended = true;
      emitSparks(state, strip, program, n - 1, palette, END_BURST);
    }
    // fully in, jitter and glint included
    if (front >= n + FRONT_JITTER / 2 + FRONT_WIDTH) complete = k;
  }
  if (complete > 0) {
    programs.splice(0, complete);
    programs[0].start = Number.NEGATIVE_INFINITY;
    state.sampleDue = true;
  }
  return programs.length > 1;
}

/** Sparks off LED `i` in the program's colour there: one at the front, a burst at the end. */
function emitSparks(state: StripMotion, strip: StripGeometry, program: Program, i: number, palette: LedPalette, count: number) {
  const at = i * 3;
  const own: RGB = [program.out[at], program.out[at + 1], program.out[at + 2]];
  const lit = Math.max(own[0], own[1], own[2]) > 24 ? lightInk(own, palette) : palette.accent;
  const x = FX_BLEED + strip.ledX[i];
  const y = FX_BLEED + strip.ledY[i];
  const angle = strip.ledAngle[i];
  if (count === 1) {
    state.sparks.add(x, y, 1, [lit, palette.glint], { angle, spread: 1.4, speed: [24, 80], life: [0.2, 0.45], size: [1.5, 2], drag: 3, jitter: 1 });
  } else {
    state.sparks.add(x, y, count, [lit, palette.glint, palette.accent], {
      angle,
      spread: 1.1,
      speed: [110, 300],
      life: [0.3, 0.75],
      size: [1.5, 2.5],
      drag: 2.4,
      jitter: 2,
    });
  }
}

/* Geometry ---------------------------------------------------------------------------------------------- */

/** The strip laid out on the stage: LED and body positions now, and where a layout morph started from and goes to. */
interface StripGeometry {
  width: number;
  height: number;
  layout: LedLayout;
  count: number;
  /** Arc length per LED in px. */
  pitch: number;
  ledX: Float32Array;
  ledY: Float32Array;
  /** Direction of travel at each LED, in radians. */
  ledAngle: Float32Array;
  ledFromX: Float32Array;
  ledFromY: Float32Array;
  ledToX: Float32Array;
  ledToY: Float32Array;
  bodyX: Float32Array;
  bodyY: Float32Array;
  bodyFromX: Float32Array;
  bodyFromY: Float32Array;
  bodyToX: Float32Array;
  bodyToY: Float32Array;
  /** Per LED offset of the uneven front, in LEDs. */
  jitter: Float32Array;
  /** When the layout morph started, in ms; -1 when settled. */
  morphStart: number;
}

/**
 * The polyline of a layout. Every layout starts at the left, below the controller chip: the line and the wave at
 * mid height, the loop at the middle of its left side, running down and counter-clockwise.
 */
function layoutPoints(layout: LedLayout, width: number, height: number): { points: Point[]; closed: boolean } {
  const middle = height / 2;
  if (layout === "line") {
    return { points: [{ x: MARGIN, y: middle }, { x: Math.max(MARGIN + 1, width - MARGIN), y: middle }], closed: false };
  }
  if (layout === "wave") {
    const amplitude = width < 440 ? 18 : 26;
    const span = Math.max(1, width - 2 * MARGIN);
    const points: Point[] = [];
    for (let offset = 0; offset < span; offset += WAVE_STEP) {
      points.push({ x: MARGIN + offset, y: middle + amplitude * Math.sin((offset / span) * Math.PI * 4) });
    }
    points.push({ x: MARGIN + span, y: middle });
    return { points, closed: false };
  }
  const left = Math.max(MARGIN, Math.round(width * 0.09));
  const right = Math.max(left + 2, width - left);
  const top = Math.round(height * 0.3);
  const bottom = Math.max(top + 2, height - Math.round(height * 0.1));
  const radius = Math.min(22, (right - left) / 2, (bottom - top) / 2);
  const centre = (top + bottom) / 2;
  const points: Point[] = [{ x: left, y: centre }];
  const corner = (cx: number, cy: number, from: number, to: number) => {
    for (let step = 0; step <= 8; step++) {
      const angle = from + ((to - from) * step) / 8;
      points.push({ x: cx + radius * Math.cos(angle), y: cy + radius * Math.sin(angle) });
    }
  };
  corner(left + radius, bottom - radius, Math.PI, Math.PI / 2);
  corner(right - radius, bottom - radius, Math.PI / 2, 0);
  corner(right - radius, top + radius, 0, -Math.PI / 2);
  corner(left + radius, top + radius, -Math.PI / 2, -Math.PI);
  return { points, closed: true };
}

/** Lays the strip out. With `previous`, the LEDs and the body morph from where they are now. */
function buildGeometry(width: number, height: number, layout: LedLayout, count: number, previous: StripGeometry | null, now: number): StripGeometry {
  const { points, closed } = layoutPoints(layout, width, height);
  const path = createPathSampler(points, closed);
  const length = path.length;
  const point: PathPoint = { x: 0, y: 0, angle: 0 };

  const ledToX = new Float32Array(count);
  const ledToY = new Float32Array(count);
  const ledAngle = new Float32Array(count);
  const jitter = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    path.at(((i + 0.5) / count) * length, point);
    ledToX[i] = point.x;
    ledToY[i] = point.y;
    ledAngle[i] = point.angle;
    jitter[i] = (hash(i * 1.618 + 0.37) - 0.5) * FRONT_JITTER;
  }
  const bodyToX = new Float32Array(BODY_POINTS + 1);
  const bodyToY = new Float32Array(BODY_POINTS + 1);
  for (let j = 0; j <= BODY_POINTS; j++) {
    path.at((j / BODY_POINTS) * length, point);
    bodyToX[j] = point.x;
    bodyToY[j] = point.y;
  }

  const source = previous !== null && previous.count === count ? previous : null;
  const ledFromX = source ? source.ledX.slice() : ledToX.slice();
  const ledFromY = source ? source.ledY.slice() : ledToY.slice();
  const bodyFromX = source ? source.bodyX.slice() : bodyToX.slice();
  const bodyFromY = source ? source.bodyY.slice() : bodyToY.slice();
  return {
    width,
    height,
    layout,
    count,
    pitch: length / count,
    ledX: ledFromX.slice(),
    ledY: ledFromY.slice(),
    ledAngle,
    ledFromX,
    ledFromY,
    ledToX,
    ledToY,
    bodyX: bodyFromX.slice(),
    bodyY: bodyFromY.slice(),
    bodyFromX,
    bodyFromY,
    bodyToX,
    bodyToY,
    jitter,
    morphStart: source ? now : -1,
  };
}

/** Step response of an under-damped spring at `seconds` after it was released: 0 to 1 with a small overshoot. */
function springResponse(seconds: number) {
  if (seconds <= 0) return 0;
  const decay = MORPH_DAMPING * MORPH_OMEGA;
  const damped = MORPH_OMEGA * Math.sqrt(1 - MORPH_DAMPING * MORPH_DAMPING);
  return 1 - Math.exp(-decay * seconds) * (Math.cos(damped * seconds) + (decay / damped) * Math.sin(damped * seconds));
}

/** Moves points toward their new layout. Each starts later the further it is from the controller. */
function morphPoints(
  x: Float32Array,
  y: Float32Array,
  fromX: Float32Array,
  fromY: Float32Array,
  toX: Float32Array,
  toY: Float32Array,
  elapsed: number,
  centred: boolean,
) {
  const total = x.length;
  for (let i = 0; i < total; i++) {
    const along = centred ? (i + 0.5) / total : i / Math.max(1, total - 1);
    const s = springResponse(elapsed - along * MORPH_STAGGER);
    x[i] = fromX[i] + (toX[i] - fromX[i]) * s;
    y[i] = fromY[i] + (toY[i] - fromY[i]) * s;
  }
}

/** Advances a layout morph. Returns whether it is still moving. */
function stepMorph(strip: StripGeometry, now: number, reduced: boolean) {
  if (strip.morphStart < 0) return false;
  const elapsed = (now - strip.morphStart) / 1000;
  if (reduced || elapsed >= MORPH_STAGGER + MORPH_SETTLE) {
    strip.ledX.set(strip.ledToX);
    strip.ledY.set(strip.ledToY);
    strip.bodyX.set(strip.bodyToX);
    strip.bodyY.set(strip.bodyToY);
    strip.morphStart = -1;
    return false;
  }
  morphPoints(strip.ledX, strip.ledY, strip.ledFromX, strip.ledFromY, strip.ledToX, strip.ledToY, elapsed, true);
  morphPoints(strip.bodyX, strip.bodyY, strip.bodyFromX, strip.bodyFromY, strip.bodyToX, strip.bodyToY, elapsed, false);
  return true;
}

/* Motion state ------------------------------------------------------------------------------------------ */

/** What the loop reads from props and state, mirrored into a ref after each render. */
interface StripInputs {
  effect: LedEffect;
  color: RGB;
  colorHex: string;
  brightness: number;
  speed: number;
  paused: boolean;
  layout: LedLayout;
  count: number;
  wattsPerLed: number;
}

/** Everything the animation loop mutates. Lives in a ref, never in React state. */
interface StripMotion {
  /** Oldest first: the settled program, then up to two whose fronts are travelling. */
  programs: Program[];
  /** What each LED shows, as RGB triples before brightness. */
  visible: Uint8ClampedArray;
  /** How far each LED is pulled toward the glint by a passing front. */
  glint: Float32Array;
  /** Per LED: its colour at full value (inked on light themes) and its peak level 0-1. */
  shade: Float32Array;
  /** Brightness 0-1 as drawn, easing toward the input. */
  brightness: number;
  /** When the last change left the controller, in ms; -1 once its pulse has reached the strip. */
  sendTime: number;
  lastSample: number;
  /** A power measurement is owed after a change. */
  sampleDue: boolean;
  /** The last power reading as text, so state updates only when the reading changes. */
  powerText: string;
  /** Something changed that needs a repaint even if nothing moves. */
  dirty: boolean;
  wasActive: boolean;
  fxDirty: boolean;
  sparks: Sparks;
  batch: DotBatch;
  /** Light-theme ink per quantised colour, cleared when the theme changes. */
  ink: Map<number, RGB>;
}

function createMotion(brightness: number): StripMotion {
  return {
    programs: [],
    visible: new Uint8ClampedArray(0),
    glint: new Float32Array(0),
    shade: new Float32Array(0),
    brightness,
    sendTime: -1,
    lastSample: Number.NEGATIVE_INFINITY,
    sampleDue: true,
    powerText: "",
    dirty: true,
    wasActive: false,
    fxDirty: false,
    sparks: new Sparks(),
    batch: new DotBatch(),
    ink: new Map<number, RGB>(),
  };
}

/** A new LED count: fresh buffers, and the programs restart. */
function resizeBuffers(state: StripMotion, n: number) {
  state.visible = new Uint8ClampedArray(n * 3);
  state.glint = new Float32Array(n);
  state.shade = new Float32Array(n * 4);
  state.programs = [];
}

/* Drawing ----------------------------------------------------------------------------------------------- */

/** The light-theme ink of a colour, cached per 5-bit colour (lightInk is too slow to call per LED and frame). */
function inkFor(cache: Map<number, RGB>, r: number, g: number, b: number, palette: LedPalette): RGB {
  const key = ((r >> 3) << 10) | ((g >> 3) << 5) | (b >> 3);
  let hit = cache.get(key);
  if (!hit) {
    if (cache.size > 2048) cache.clear();
    hit = lightInk([r, g, b], palette);
    cache.set(key, hit);
  }
  return hit;
}

/** Each LED's colour at full value and its peak level, after brightness and the front's glint. */
function shadeLeds(state: StripMotion, n: number, palette: LedPalette) {
  const { visible, glint, shade, brightness } = state;
  const sparkle = palette.glint;
  for (let i = 0; i < n; i++) {
    const at = i * 3;
    let r = visible[at] * brightness;
    let g = visible[at + 1] * brightness;
    let b = visible[at + 2] * brightness;
    const shine = glint[i];
    if (shine > 0) {
      r += (sparkle[0] - r) * shine;
      g += (sparkle[1] - g) * shine;
      b += (sparkle[2] - b) * shine;
    }
    const peak = Math.max(r, g, b) / 255;
    const out = i * 4;
    shade[out + 3] = peak;
    if (peak < OFF_LEVEL) continue;
    const red = Math.min(255, r / peak) | 0;
    const green = Math.min(255, g / peak) | 0;
    const blue = Math.min(255, b / peak) | 0;
    if (palette.dark) {
      shade[out] = red;
      shade[out + 1] = green;
      shade[out + 2] = blue;
    } else {
      const ink = inkFor(state.ink, red, green, blue, palette);
      shade[out] = ink[0];
      shade[out + 1] = ink[1];
      shade[out + 2] = ink[2];
    }
  }
}

/** Glow colours are quantised to 8 levels per channel, so a rainbow needs a few dozen cached sprites, not hundreds. */
const quantiseGlow = (value: number) => Math.round((value * 7) / 255) * (255 / 7);

const GLOW_RGB: RGB = [0, 0, 0];
const CORE_RGB: RGB = [0, 0, 0];

/** The cable from the controller chip to the start of the strip, as a cubic Bézier. */
const CABLE = { x0: 0, y0: 0, x1: 0, y1: 0, x2: 0, y2: 0, x3: 0, y3: 0 };

function updateCable(strip: StripGeometry) {
  const endX = strip.bodyX[0];
  const endY = strip.bodyY[0];
  let tangentX = strip.bodyX[1] - endX;
  let tangentY = strip.bodyY[1] - endY;
  const size = Math.hypot(tangentX, tangentY) || 1;
  tangentX /= size;
  tangentY /= size;
  const reach = clamp(Math.hypot(endX - CHIP_ANCHOR_X, endY - CHIP_ANCHOR_Y) * 0.5, 8, 28);
  // leaves the chip downward and arrives along the strip's direction
  CABLE.x0 = CHIP_ANCHOR_X;
  CABLE.y0 = CHIP_ANCHOR_Y;
  CABLE.x1 = CHIP_ANCHOR_X;
  CABLE.y1 = CHIP_ANCHOR_Y + reach * 0.8;
  CABLE.x2 = endX - tangentX * reach;
  CABLE.y2 = endY - tangentY * reach;
  CABLE.x3 = endX;
  CABLE.y3 = endY;
}

function cablePoint(t: number, out: Point) {
  const u = 1 - t;
  const a = u * u * u;
  const b = 3 * u * u * t;
  const c = 3 * u * t * t;
  const d = t * t * t;
  out.x = a * CABLE.x0 + b * CABLE.x1 + c * CABLE.x2 + d * CABLE.x3;
  out.y = a * CABLE.y0 + b * CABLE.y1 + c * CABLE.y2 + d * CABLE.y3;
  return out;
}

const PULSE_POINT: Point = { x: 0, y: 0 };

/** The cable, the strip body and the LEDs: a glow each, then the cores, with unlit LEDs as plain dots. */
function paintStrip(surface: CanvasSurface, strip: StripGeometry, state: StripMotion, palette: LedPalette, pulse: number) {
  const { context, width, height } = surface;
  const dark = palette.dark;
  const n = strip.count;
  context.clearRect(0, 0, width, height);
  context.lineCap = "round";
  context.lineJoin = "round";

  updateCable(strip);
  context.beginPath();
  context.moveTo(CABLE.x0, CABLE.y0);
  context.bezierCurveTo(CABLE.x1, CABLE.y1, CABLE.x2, CABLE.y2, CABLE.x3, CABLE.y3);
  context.strokeStyle = rgba(palette.muted, 0.55);
  context.lineWidth = 1.5;
  context.stroke();

  context.beginPath();
  context.moveTo(strip.bodyX[0], strip.bodyY[0]);
  for (let j = 1; j < strip.bodyX.length; j++) context.lineTo(strip.bodyX[j], strip.bodyY[j]);
  context.strokeStyle = rgba(palette.border);
  context.lineWidth = BODY_WIDTH + 2;
  context.stroke();
  context.strokeStyle = rgba(palette.track);
  context.lineWidth = BODY_WIDTH;
  context.stroke();

  shadeLeds(state, n, palette);
  const { shade, batch } = state;
  // dense strips get smaller cores and softer, smaller glows, so neighbours do not merge into a bar
  const glowRadius = clamp(strip.pitch * 1.25, 6, 12);
  const coreSize = clamp(strip.pitch * 0.4, 1.5, 3.5);
  const offSize = Math.min(2, coreSize);
  const glowGain = 0.85 * (dark ? 1 : 0.55) * clamp(strip.pitch / 10, 0.35, 1);

  withLight(context, dark, () => {
    for (let i = 0; i < n; i++) {
      const at = i * 4;
      const peak = shade[at + 3];
      if (peak < OFF_LEVEL) continue;
      GLOW_RGB[0] = quantiseGlow(shade[at]);
      GLOW_RGB[1] = quantiseGlow(shade[at + 1]);
      GLOW_RGB[2] = quantiseGlow(shade[at + 2]);
      const sprite = glowSprite(GLOW_RGB, glowRadius);
      if (!sprite) continue;
      context.globalAlpha = clamp(peak * glowGain, 0, 1);
      context.drawImage(sprite, strip.ledX[i] - glowRadius, strip.ledY[i] - glowRadius, glowRadius * 2, glowRadius * 2);
    }
    context.globalAlpha = 1;
  });

  for (let i = 0; i < n; i++) {
    const at = i * 4;
    const peak = shade[at + 3];
    if (peak < OFF_LEVEL) {
      batch.add(strip.ledX[i], strip.ledY[i], offSize, palette.muted, 0.3);
      continue;
    }
    // bright cores run white-hot on dark themes; on light themes the ink already carries the colour
    const white = dark ? peak * 0.6 : 0;
    CORE_RGB[0] = shade[at] + (255 - shade[at]) * white;
    CORE_RGB[1] = shade[at + 1] + (255 - shade[at + 1]) * white;
    CORE_RGB[2] = shade[at + 2] + (255 - shade[at + 2]) * white;
    batch.add(strip.ledX[i], strip.ledY[i], coreSize, CORE_RGB, 0.35 + 0.65 * Math.pow(peak, 0.6));
  }
  batch.flush(context);

  if (pulse >= 0) {
    // the change travels down the cable before the front enters the strip
    const point = cablePoint(clamp(pulse, 0, 1), PULSE_POINT);
    const spark = dark ? palette.glint : palette.accent;
    withLight(context, dark, () => drawGlow(context, spark, point.x, point.y, 7, dark ? 0.9 : 0.45));
    context.fillStyle = rgba(spark);
    context.fillRect(point.x - 1.5, point.y - 1.5, 3, 3);
  }
}
