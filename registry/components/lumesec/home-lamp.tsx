"use client";

import * as React from "react";

import { useCanvas, type CanvasSurface } from "@/lib/lumesec/canvas";
import { usePalette, type ColorToken, type Palette } from "@/lib/lumesec/color";
import {
  approach,
  createLattice,
  createLayer,
  DotBatch,
  drawGlow,
  finiteOr,
  HOME_CARD,
  HomeIcon,
  HomeSlider,
  HomeSwitch,
  kelvinToMired,
  kelvinToRgb,
  lightInk,
  miredToKelvin,
  mixOklab,
  RollDigits,
  whiteName,
  withLight,
  type Lattice,
} from "@/lib/lumesec/home";
import { clamp, easeOutCubic, lerp, rgba, smoothstep, TAU, type RGB } from "@/lib/lumesec/math";
import { prefersReducedMotion, useAnimationLoop, useReducedMotion } from "@/lib/lumesec/motion";
import { useControllableState } from "@/lib/lumesec/use-controllable-state";
import { cn } from "@/lib/utils";

/** Shape of the lamp's shade. A `globe` is clear glass and lights the whole scene; `dome` and `cone` cast a beam. */
export type LampShade = "dome" | "cone" | "globe";

/** The shades in a stable order, for pickers and demos that cycle through them. */
export const LAMP_SHADES: readonly LampShade[] = ["dome", "cone", "globe"];

/** Props of `HomeLamp`. */
export interface HomeLampProps extends React.ComponentProps<"div"> {
  /** Controlled on/off state. Use with `onCheckedChange`. */
  checked?: boolean;
  /** Initial state when uncontrolled. Default true. */
  defaultChecked?: boolean;
  /** Called when the lamp is switched: by the switch, a click on the scene, or a brightness change while it is off. */
  onCheckedChange?: (checked: boolean) => void;
  /** Controlled brightness, 1 to 100. Use with `onBrightnessChange`. */
  brightness?: number;
  /** Initial brightness when uncontrolled, 1 to 100. Default 70. */
  defaultBrightness?: number;
  /** Called when the brightness slider is released or moved with the keyboard. */
  onBrightnessChange?: (brightness: number) => void;
  /** Colour temperature of the light, 1800 to 6500 K. Default 2700. */
  kelvin?: number;
  /** Shape of the shade. A globe lights the whole scene. Default `dome`. */
  shade?: LampShade;
  /** Opening angle of the beam in degrees, 30 to 120. Ignored for a globe. Default 70. */
  beamAngle?: number;
  /** Name next to the switch and its accessible name. Default "Dining table". */
  label?: string;
  /** Shows the switch and brightness rows under the scene. Without them the scene itself is the switch. Default true. */
  showControls?: boolean;
  /** Dims the controls and ignores input. */
  disabled?: boolean;
}

/**
 * A pendant lamp over a table, casting its light onto it as a dithered cone of dots. Switching on warms the filament
 * from 1000 K through orange to its colour temperature while the cone grows down from the shade with an uneven front,
 * and the pool on the table flares briefly when the light lands. Dust drifts through the beam. Switching off pulls
 * the cone back into the shade and lets the filament glow out. The light falls off with distance and angle, and the
 * table casts its shadow onto the floor.
 *
 * @example
 * <HomeLamp label="Dining table" kelvin={2700} defaultBrightness={70} onCheckedChange={(on) => setDining(on)} />
 */
export function HomeLamp({
  checked,
  defaultChecked = true,
  onCheckedChange,
  brightness,
  defaultBrightness = DEFAULT_BRIGHTNESS,
  onBrightnessChange,
  kelvin = 2700,
  shade = "dome",
  beamAngle = 70,
  label = "Dining table",
  showControls = true,
  disabled = false,
  className,
  ...props
}: HomeLampProps) {
  const [on, setOn] = useControllableState({ value: checked, defaultValue: defaultChecked, onChange: onCheckedChange });
  const [level, setLevel] = useControllableState<number>({
    value: brightness === undefined ? undefined : normalizeBrightness(brightness),
    defaultValue: normalizeBrightness(defaultBrightness),
    onChange: onBrightnessChange,
  });
  /** The brightness under the pointer while the slider is dragged, else null. */
  const [live, setLive] = React.useState<number | null>(null);
  const shownLevel = live ?? level;
  const adjusting = live !== null;
  const lightKelvin = finiteOr(kelvin, 2700, MIN_KELVIN, MAX_KELVIN);
  const shadeKind: LampShade = shade === "cone" || shade === "globe" ? shade : "dome";
  const beam = finiteOr(beamAngle, 70, 30, 120);
  const reducedMotion = useReducedMotion();
  const labelId = React.useId();

  const sceneRef = React.useRef<HTMLDivElement>(null);
  const canvasRef = React.useRef<HTMLCanvasElement>(null);
  const [initialMotion] = React.useState(() => createMotion(on, level, lightKelvin));
  const motion = React.useRef(initialMotion);
  const layout = React.useRef<SceneLayout | null>(null);
  const layer = React.useRef<CanvasSurface | null>(null);
  const frameLight = React.useRef<FrameLight | null>(null);
  const dustRef = React.useRef<Dust | null>(null);
  const batches = React.useRef<Batches | null>(null);

  const loop = useAnimationLoop(sceneRef, frame);
  const colors = usePalette(sceneRef, LAMP_COLORS, () => {
    motion.current.dirty = true;
    loop.kick();
  });
  const canvas = useCanvas(canvasRef, (surface) => {
    const lattice = createLattice(surface.width, surface.height, { pitch: DOT_PITCH, inset: 2 });
    const geometry = sceneGeometry(surface.width, surface.height);
    layout.current = { lattice, geometry, field: buildField(lattice, geometry, shadeKind, beam), previous: null };
    layer.current = createLayer(surface.width, surface.height, surface.dpr, layer.current);
    const state = motion.current;
    state.fade = 1;
    state.dustSeeded = false;
    state.dirty = true;
    loop.kick();
  });

  // Switching starts the warm-up and the growing cone, or the retreat and the afterglow, from wherever they are.
  React.useEffect(() => {
    const state = motion.current;
    if (state.on === on) return;
    switchLamp(state, on, prefersReducedMotion());
    loop.kick();
  }, [on, loop]);

  React.useEffect(() => {
    motion.current.levelTarget = shownLevel / 100;
    loop.kick();
  }, [shownLevel, loop]);

  React.useEffect(() => {
    motion.current.miredTarget = kelvinToMired(lightKelvin);
    loop.kick();
  }, [lightKelvin, loop]);

  // A new shade or beam angle cross-fades from the old light field to the new one.
  React.useEffect(() => {
    const scene = layout.current;
    if (!scene || (scene.field.shade === shadeKind && scene.field.beam === beam)) return;
    const reduced = prefersReducedMotion();
    scene.previous = reduced ? null : scene.field;
    scene.field = buildField(scene.lattice, scene.geometry, shadeKind, beam);
    const state = motion.current;
    state.fade = reduced ? 1 : 0;
    state.dirty = true;
    loop.kick();
  }, [shadeKind, beam, loop]);

  // Dust stops (or starts again) when reduced motion is switched.
  React.useEffect(() => {
    motion.current.dirty = true;
    loop.kick();
  }, [reducedMotion, loop]);

  // Escape cancels a slider drag inside the slider; the scene then returns to the committed brightness.
  React.useEffect(() => {
    if (!adjusting) return;
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setLive(null);
    };
    window.addEventListener("keydown", handleKey, true);
    return () => window.removeEventListener("keydown", handleKey, true);
  }, [adjusting]);

  function frame(_time: number, delta: number) {
    const state = motion.current;
    const reduced = prefersReducedMotion();
    let changed = advance(state, delta, reduced);
    const scene = layout.current;
    const surface = canvas.current;
    const palette = colors.current;
    const fieldLayer = layer.current;
    if (!scene || !surface || !palette || !fieldLayer) return false;

    const growth = state.growing ? easeOutCubic(state.growth) : state.growth;
    // the beam lands on the table: the pool flares and settles
    if (state.on && !state.landed && growth >= frontAt(scene.field.tableReach)) {
      state.landed = true;
      state.landTime = reduced ? LAND_SECONDS : 0;
    }
    let poolFlash = 0;
    if (state.landTime < LAND_SECONDS) {
      state.landTime = state.on && !reduced ? state.landTime + delta : LAND_SECONDS;
      if (state.landTime < LAND_SECONDS) poolFlash = LAND_GAIN * Math.exp(-state.landTime / LAND_TAU);
      changed = true;
    }

    const light = (frameLight.current ??= createFrameLight());
    fillFrameLight(light, state, scene, palette, growth, poolFlash, reduced);

    const dust = (dustRef.current ??= createDust());
    const dustOn = state.on && !reduced && state.growth > 0;
    let dustMoved = false;
    if (dustOn) {
      if (!state.dustSeeded) {
        seedDust(dust, scene);
        state.dustSeeded = true;
        state.dustClock = 0;
        dustMoved = true;
      }
      // dust runs at 30 fps: it drifts slowly, and the field underneath is cached
      state.dustClock += delta;
      if (state.dustClock >= DUST_STEP) {
        stepDust(dust, scene, Math.min(state.dustClock, 0.1));
        state.dustClock = 0;
        dustMoved = true;
      }
    } else {
      state.dustSeeded = false;
    }

    const dots = (batches.current ??= { veil: new DotBatch(), lit: new DotBatch() });
    const repaint = changed || state.dirty;
    if (repaint) paintField(fieldLayer, scene, state.fade, light, palette, dots);
    if (repaint || dustMoved) composeScene(surface, fieldLayer, scene, state.fade, light, palette, dustOn ? dust : null, dots.lit);
    if (state.fade >= 1) scene.previous = null;
    state.dirty = false;
    return changed || dustOn;
  }

  function toggle() {
    if (!disabled) setOn((value) => !value);
  }

  function handleSceneKeyDown(event: React.KeyboardEvent<HTMLDivElement>) {
    if (event.key !== " " && event.key !== "Enter") return;
    event.preventDefault();
    if (!event.repeat) toggle();
  }

  /** Brightness moved while the lamp is off: switching it on is what the person means. */
  function handleBrightnessInput(value: number) {
    setLive(value);
    if (!on) setOn(true);
  }

  function handleBrightnessChange(value: number) {
    setLive(null);
    setLevel(value);
    if (!on) setOn(true);
  }

  const endAdjust = () => setLive(null);
  const sceneIsSwitch = !showControls;
  const swatch = rgba(kelvinToRgb(lightKelvin));

  return (
    <div
      data-slot="home-lamp"
      data-state={on ? "on" : "off"}
      data-disabled={disabled ? "" : undefined}
      className={cn(HOME_CARD, "group/lamp w-full max-w-[380px] min-w-0", className)}
      {...props}
    >
      <div
        ref={sceneRef}
        role={sceneIsSwitch ? "switch" : undefined}
        aria-checked={sceneIsSwitch ? on : undefined}
        aria-label={sceneIsSwitch ? label : undefined}
        aria-disabled={sceneIsSwitch && disabled ? true : undefined}
        aria-hidden={sceneIsSwitch ? undefined : true}
        tabIndex={sceneIsSwitch && !disabled ? 0 : undefined}
        onClick={toggle}
        onKeyDown={sceneIsSwitch ? handleSceneKeyDown : undefined}
        className={cn(
          "relative block h-[240px] touch-manipulation overflow-hidden outline-none select-none [-webkit-tap-highlight-color:transparent] focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-solid focus-visible:outline-lumesec",
          showControls ? "rounded-t-[15px]" : "rounded-[15px]",
          disabled ? "cursor-default" : "cursor-pointer",
        )}
      >
        <canvas ref={canvasRef} aria-hidden="true" className="absolute inset-0 block size-full" />
      </div>
      {showControls ? (
        <div className="grid gap-3 border-t border-border p-4">
          <div className="flex min-w-0 items-center gap-3">
            <HomeSwitch checked={on} onCheckedChange={setOn} aria-labelledby={labelId} disabled={disabled} />
            <div className="flex min-w-0 flex-1 flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5 group-data-[disabled]/lamp:opacity-50">
              <span id={labelId} className="min-w-0 truncate text-[13.5px] leading-5 font-medium text-foreground">
                {label}
              </span>
              <span className="inline-flex items-center gap-1.5 font-mono text-[12px] leading-5 whitespace-nowrap text-muted-foreground tabular-nums">
                <span
                  aria-hidden="true"
                  className="size-2 shrink-0 rounded-full shadow-[inset_0_0_0_1px_color-mix(in_srgb,var(--foreground)_18%,transparent)] transition-opacity duration-200 group-data-[state=off]/lamp:opacity-40 motion-reduce:transition-none"
                  style={{ backgroundColor: swatch }}
                />
                <span className="inline-flex">
                  <RollDigits value={String(Math.round(lightKelvin))} />
                  <span>&nbsp;K · {whiteName(lightKelvin)}</span>
                </span>
              </span>
            </div>
          </div>
          <div className="flex min-w-0 items-center gap-3" onPointerUp={endAdjust} onPointerCancel={endAdjust} onLostPointerCapture={endAdjust}>
            <span className="flex w-11 shrink-0 justify-center text-muted-foreground group-data-[disabled]/lamp:opacity-50">
              <HomeIcon name="sun" size={16} />
            </span>
            <HomeSlider
              value={level}
              min={1}
              max={100}
              step={1}
              label={`${label} brightness`}
              valueText={(value) => `${value} %`}
              disabled={disabled}
              onValueInput={handleBrightnessInput}
              onValueChange={handleBrightnessChange}
              className="flex-1"
            />
            <span
              aria-hidden="true"
              className="inline-flex w-[46px] shrink-0 justify-end font-mono text-[12.5px] leading-5 text-foreground tabular-nums transition-colors duration-200 group-data-[disabled]/lamp:opacity-50 group-data-[state=off]/lamp:text-muted-foreground motion-reduce:transition-none"
            >
              <RollDigits value={String(shownLevel)} />
              <span>&nbsp;%</span>
            </span>
          </div>
        </div>
      ) : null}
    </div>
  );
}

/* Constants ------------------------------------------------------------------------------------------- */

const DEFAULT_BRIGHTNESS = 70;
const MIN_KELVIN = 1800;
const MAX_KELVIN = 6500;
const DEG = Math.PI / 180;

// Geometry in CSS pixels
const DOT_PITCH = 4;
const DOT_SIZE = 1.75;
/** Where the shade hangs from the cord. */
const SHADE_TOP = 64;
/** The tabletop sits this far above the bottom of the scene, the floor this far. */
const TABLE_DROP = 54;
const FLOOR_DROP = 14;
const BULB_RADIUS = 7;
const GLOBE_RADIUS = 30;
const GLOW_RADIUS = 70;

// Light model
/** Light behind the table, in its shadow. */
const SHADOW = 0.12;
/** The tabletop and the floor catch the light: the rows just above them are brighter. */
const TABLE_GAIN = 3;
const FLOOR_GAIN = 2;
const SURFACE_TABLE = 1;
const SURFACE_FLOOR = 2;
/** Dots above this intensity take the hotter colour. */
const HOT_INTENSITY = 0.75;
/** How far behind the growing front dots still flash, as a share of the growth. */
const FRONT_BAND = 0.07;
/** Unlit lattice dots, so the room reads as a dim screen: foreground at this alpha. */
const VEIL_LIGHT = 0.1;
const VEIL_DARK = 0.07;

// Motion
const WARM_SECONDS = 0.42;
const GROW_SECONDS = 0.52;
const RETRACT_SECONDS = 0.22;
const AFTERGLOW_TAU = 0.35;
const AFTERGLOW_SECONDS = 1.2;
const LEVEL_HALF_LIFE = 0.09;
const MIRED_HALF_LIFE = 0.16;
const FADE_SECONDS = 0.2;
/** The pool flares by this much when the beam lands, then settles. */
const LAND_GAIN = 0.6;
const LAND_TAU = 0.28;
const LAND_SECONDS = 1;
/** A cold filament: the warm-up walks from here to the set colour temperature in mireds. */
const COLD_MIRED = kelvinToMired(1000);

// Dust
const DUST_COUNT = 26;
const DUST_STEP = 1 / 30;
/** Brownian speed (px/s), upward drift (px/s) and how fast a mote forgets its velocity (1/s). */
const DUST_SPEED = 6;
const DUST_RISE = 2;
const DUST_REVERSION = 1.5;
const DUST_SIZE = 1.5;
const DUST_FADE_IN = 0.6;

const WHITE: RGB = [255, 255, 255];

const LAMP_COLORS = {
  foreground: ["--foreground", "#09090b"],
  card: ["--card", "#ffffff"],
} as const satisfies Record<string, ColorToken>;

type LampPalette = Palette<keyof typeof LAMP_COLORS>;

/** Where each shade's mouth and bulb sit (y in CSS px), and the half width of its mouth. */
interface ShadeGeometry {
  mouthY: number;
  bulbY: number;
  mouthRadius: number;
}

const SHADES: Record<LampShade, ShadeGeometry> = {
  // half ellipse 88 x 42 opening down
  dome: { mouthY: SHADE_TOP + 42, bulbY: SHADE_TOP + 46, mouthRadius: 44 },
  // trapezoid from 26 to 96 wide, 54 high
  cone: { mouthY: SHADE_TOP + 54, bulbY: SHADE_TOP + 58, mouthRadius: 48 },
  // glass sphere r = 30 with the bulb at its centre
  globe: { mouthY: SHADE_TOP + GLOBE_RADIUS, bulbY: SHADE_TOP + GLOBE_RADIUS, mouthRadius: 0 },
};

/** Any number to a brightness 1-100 in whole percent. */
const normalizeBrightness = (value: number) => clamp(Math.round(finiteOr(value, DEFAULT_BRIGHTNESS)), 1, 100);

/** Perceived lightness L* (0-1) of a brightness 0-1, so low settings still read as light. */
function perceived(level: number) {
  const y = clamp(level, 0, 1);
  return (y > 0.008856 ? 116 * Math.cbrt(y) - 16 : 903.3 * y) / 100;
}

/** The growth at which the front reaches a dot at `reach` with average jitter. */
const frontAt = (reach: number) => reach * 0.82 + 0.09;

/* Motion state ---------------------------------------------------------------------------------------- */

/** Everything the animation loop mutates. Lives in a ref, never in React state. */
interface LampMotion {
  /** The switch state the picture follows. */
  on: boolean;
  /** Filament warm-up, 0 (cold) to 1 (at its colour temperature). */
  progress: number;
  /** Cone growth over time, 0 (inside the shade) to 1 (reaching the floor). */
  growth: number;
  /** Whether the cone grows (eased front) rather than retracts (linear). */
  growing: boolean;
  /** Warmth of the light while the cone retracts: what it had when switched off. */
  retractWarm: number;
  /** The bulb's afterglow now, from `glowStart` down to 0. */
  glow: number;
  glowStart: number;
  /** Seconds since switching off. */
  glowTime: number;
  /** Filament colour at switch-off, in mireds. */
  glowMired: number;
  /** Brightness 0-1, eased toward `levelTarget`. */
  level: number;
  levelTarget: number;
  /** Colour temperature in mireds, eased toward `miredTarget`. */
  mired: number;
  miredTarget: number;
  /** Cross-fade 0-1 from the previous light field after a shade or beam change. */
  fade: number;
  /** Whether the growing front has reached the table since switching on. */
  landed: boolean;
  /** Seconds since the front landed; `LAND_SECONDS` once the flare is over. */
  landTime: number;
  dustSeeded: boolean;
  dustClock: number;
  /** Repaint even if nothing moved: new size, theme or palette. */
  dirty: boolean;
}

function createMotion(on: boolean, level: number, kelvin: number): LampMotion {
  const mired = kelvinToMired(kelvin);
  return {
    on,
    progress: on ? 1 : 0,
    growth: on ? 1 : 0,
    growing: on,
    retractWarm: 0,
    glow: 0,
    glowStart: 0,
    glowTime: 0,
    glowMired: COLD_MIRED,
    level: level / 100,
    levelTarget: level / 100,
    mired,
    miredTarget: mired,
    fade: 1,
    landed: true,
    landTime: LAND_SECONDS,
    dustSeeded: false,
    dustClock: 0,
    dirty: true,
  };
}

/** Starts switching on or off from the current state, so quick toggles never jump. */
function switchLamp(state: LampMotion, on: boolean, reduced: boolean) {
  state.on = on;
  state.dirty = true;
  if (on) {
    // a filament that still glows warms up from where it is
    const warmth = state.glowStart > 0 ? state.retractWarm * (state.glow / state.glowStart) : 0;
    state.progress = reduced ? 1 : Math.pow(clamp(warmth, 0, 1), 2 / 3);
    // keep the front where it is: invert the ease the growing cone uses
    if (!state.growing) state.growth = 1 - Math.cbrt(1 - clamp(state.growth, 0, 1));
    state.growing = true;
    if (reduced) state.growth = 1;
    state.landed = reduced || state.growth > 0.05;
    state.landTime = LAND_SECONDS;
    state.glow = 0;
    state.glowStart = 0;
    return;
  }
  const warm = Math.pow(state.progress, 1.5);
  state.retractWarm = warm;
  state.glowStart = reduced ? 0 : warm * (0.35 + 0.65 * perceived(state.level));
  state.glow = state.glowStart;
  state.glowTime = 0;
  state.glowMired = lerp(COLD_MIRED, state.mired, easeOutCubic(state.progress));
  if (state.growing) state.growth = easeOutCubic(state.growth);
  state.growing = false;
  state.progress = 0;
  if (reduced) state.growth = 0;
}

/** Advances the timed parts of the picture. Returns whether anything changed this frame. */
function advance(state: LampMotion, delta: number, reduced: boolean): boolean {
  let changed = false;

  let level = reduced ? state.levelTarget : approach(state.level, state.levelTarget, delta, LEVEL_HALF_LIFE);
  if (Math.abs(level - state.levelTarget) < 0.0008) level = state.levelTarget;
  if (level !== state.level) {
    state.level = level;
    changed = true;
  }

  let mired = reduced ? state.miredTarget : approach(state.mired, state.miredTarget, delta, MIRED_HALF_LIFE);
  if (Math.abs(mired - state.miredTarget) < 0.4) mired = state.miredTarget;
  if (mired !== state.mired) {
    state.mired = mired;
    changed = true;
  }

  const fade = reduced ? 1 : Math.min(1, state.fade + delta / FADE_SECONDS);
  if (fade !== state.fade) {
    state.fade = fade;
    changed = true;
  }

  if (state.on) {
    const progress = reduced ? 1 : Math.min(1, state.progress + delta / WARM_SECONDS);
    const growth = reduced ? 1 : Math.min(1, state.growth + delta / GROW_SECONDS);
    if (progress !== state.progress || growth !== state.growth) changed = true;
    state.progress = progress;
    state.growth = growth;
  } else {
    const growth = reduced ? 0 : Math.max(0, state.growth - delta / RETRACT_SECONDS);
    if (growth !== state.growth) changed = true;
    state.growth = growth;
    if (state.glow > 0) {
      state.glowTime += delta;
      state.glow = reduced || state.glowTime >= AFTERGLOW_SECONDS ? 0 : state.glowStart * Math.exp(-state.glowTime / AFTERGLOW_TAU);
      changed = true;
    }
  }
  return changed;
}

/* Scene and light field ------------------------------------------------------------------------------- */

/** The room around the lamp, in CSS px. */
interface SceneGeometry {
  width: number;
  height: number;
  /** Centre line of the cord and the lamp, on a half pixel so the 1px cord stays sharp. */
  cx: number;
  tableY: number;
  tableLeft: number;
  tableRight: number;
  floorY: number;
}

function sceneGeometry(width: number, height: number): SceneGeometry {
  return {
    width,
    height,
    cx: Math.floor(width / 2) + 0.5,
    tableY: Math.round(height - TABLE_DROP),
    tableLeft: Math.round(width * 0.16),
    tableRight: Math.round(width * 0.84),
    floorY: Math.round(height - FLOOR_DROP),
  };
}

/** The light per lattice dot for one shade and beam, precomputed so a frame only scales it. */
interface LightField {
  shade: LampShade;
  /** Beam angle in degrees, and half of it in radians. */
  beam: number;
  half: number;
  bulbX: number;
  bulbY: number;
  /** The virtual apex the beam's angles are measured from (the bulb itself for a globe). */
  apexY: number;
  /** Light reaching each dot before brightness and warmth: falloff, beam, surfaces and the table's shadow. */
  attenuation: Float32Array;
  /** Distance from the bulb as a share of the lit reach, 0-1: the order in which the growing front reveals dots. */
  reach: Float32Array;
  /** `SURFACE_TABLE` or `SURFACE_FLOOR` for the rows that catch the light, else 0. */
  surface: Uint8Array;
  /** Distance in px that `reach` 1 stands for. */
  reachRadius: number;
  /** `reach` of the tabletop straight under the bulb. */
  tableReach: number;
}

/** The lattice, the room and the current light field (plus the previous one while they cross-fade). */
interface SceneLayout {
  lattice: Lattice;
  geometry: SceneGeometry;
  field: LightField;
  previous: LightField | null;
}

/**
 * Share of light inside the beam at a point `(dx, dy)` from the beam's apex: full within the half angle, soft over
 * the 10 degrees around its edge.
 */
function beamFactor(dx: number, dy: number, half: number) {
  return smoothstep(half + 6 * DEG, half - 4 * DEG, Math.abs(Math.atan2(dx, dy)));
}

/**
 * The beam spreads from the whole mouth of the shade, not from a point: its angles are measured from a virtual apex
 * up to 30 px above the bulb, placed so the beam's edge passes close to the rim. A globe has no beam.
 */
function apexFor(shade: LampShade, half: number) {
  const { bulbY, mouthRadius } = SHADES[shade];
  if (shade === "globe") return bulbY;
  return bulbY - Math.min(30, (mouthRadius * 0.7) / Math.tan(half + 6 * DEG));
}

/**
 * Direct light at a point: inverse-square falloff from the bulb (capped within 40 px), times the beam and the cosine
 * of the angle from straight down. A globe lights every direction, most strongly downward, and washes the ceiling.
 */
function directLight(x: number, y: number, bulbX: number, bulbY: number, apexY: number, shade: LampShade, half: number) {
  const dx = x - bulbX;
  const dy = y - bulbY;
  const squared = Math.max(1, dx * dx + dy * dy);
  const falloff = Math.min(1, 1600 / squared);
  if (shade === "globe") {
    const cosine = dy / Math.sqrt(squared);
    const wash = dy < 0 ? 0.35 * Math.min(1, 900 / squared) : 0;
    return falloff * (0.3 + 0.7 * Math.max(0, cosine)) + wash;
  }
  // inside and above the shade there is no light
  if (y <= SHADES[shade].mouthY) return 0;
  const below = y - apexY;
  return beamFactor(dx, below, half) * falloff * (below / Math.hypot(dx, below));
}

function buildField(lattice: Lattice, geometry: SceneGeometry, shade: LampShade, beam: number): LightField {
  const bulbX = geometry.cx;
  const bulbY = SHADES[shade].bulbY;
  const half = (beam / 2) * DEG;
  const apexY = apexFor(shade, half);
  const { tableY, tableLeft, tableRight, floorY } = geometry;
  const attenuation = new Float32Array(lattice.count);
  const reach = new Float32Array(lattice.count);
  const surface = new Uint8Array(lattice.count);
  let reachRadius = 1;

  for (let i = 0; i < lattice.count; i++) {
    const x = lattice.x[i];
    const y = lattice.y[i];
    const dx = x - bulbX;
    const dy = y - bulbY;
    const distance = Math.max(1, Math.hypot(dx, dy));
    let light = directLight(x, y, bulbX, bulbY, apexY, shade, half);
    // the ray to a dot below the tabletop crosses the table's plane: inside the table, the dot is in its shadow
    let shadowed = false;
    if (y > tableY + 1 && dy > 0) {
      const crossing = bulbX + (dx * (tableY - bulbY)) / dy;
      shadowed = crossing >= tableLeft && crossing <= tableRight;
    }
    if (shadowed) {
      light *= SHADOW;
    } else if (y <= tableY && y >= tableY - 4 && x >= tableLeft && x <= tableRight) {
      light *= TABLE_GAIN;
      surface[i] = SURFACE_TABLE;
    } else if (y <= floorY && y >= floorY - 4) {
      light *= FLOOR_GAIN;
      surface[i] = SURFACE_FLOOR;
    }
    attenuation[i] = light;
    reach[i] = distance;
    // the front reaches the furthest lit dot outside the shadow last; shadowed dots come in with it
    if (!shadowed && light > 0.02) reachRadius = Math.max(reachRadius, distance);
  }
  for (let i = 0; i < lattice.count; i++) reach[i] = Math.min(1, reach[i] / reachRadius);
  const tableReach = Math.min(1, (tableY - bulbY) / reachRadius);
  return { shade, beam, half, bulbX, bulbY, apexY, attenuation, reach, surface, reachRadius, tableReach };
}

/* Per-frame light ------------------------------------------------------------------------------------- */

/** What one frame paints with, rebuilt every frame into one reused object. */
interface FrameLight {
  /** Multiplies the field: brightness times warmth. */
  scale: number;
  /** The eased growth of the cone, 0-1. */
  growth: number;
  /** Whether the growing front flashes (only while switching on). */
  front: boolean;
  poolFlash: number;
  /** Lit dots, and the hotter colour near the bulb and at the front. */
  base: RGB;
  hot: RGB;
  /** The filament as painted: its own colour, also during the afterglow. */
  bulb: RGB;
  /** How strongly the bulb, the shade's mouth and the globe glass glow, 0-1. */
  bulbGlow: number;
  /** Alpha of the halo around the bulb. */
  haloAlpha: number;
  /** Brightness of the dust, 0 while off. */
  dust: number;
  /** The bulb's y, between the old and new shade while they cross-fade. */
  bulbY: number;
}

function createFrameLight(): FrameLight {
  return {
    scale: 0,
    growth: 0,
    front: false,
    poolFlash: 0,
    base: [0, 0, 0],
    hot: [0, 0, 0],
    bulb: [0, 0, 0],
    bulbGlow: 0,
    haloAlpha: 0,
    dust: 0,
    bulbY: 0,
  };
}

const RAW_COLOR: RGB = [0, 0, 0];

function fillFrameLight(light: FrameLight, state: LampMotion, scene: SceneLayout, palette: LampPalette, growth: number, poolFlash: number, reduced: boolean) {
  const level = perceived(state.level);
  const warm = Math.pow(state.progress, 1.5);
  const filament = lerp(COLD_MIRED, state.mired, easeOutCubic(state.progress));
  let fieldMired = filament;
  let bulbMired = filament;
  if (state.on) {
    light.scale = level * warm;
    light.bulbGlow = warm * (0.35 + 0.65 * level);
    light.haloAlpha = 0.55 * level * warm;
    light.dust = level * warm;
  } else {
    // the cone retracts at the warmth it had; the filament alone cools toward 1000 K
    fieldMired = state.glowMired;
    bulbMired = state.glowStart > 0 ? lerp(state.glowMired, COLD_MIRED, 1 - state.glow / state.glowStart) : COLD_MIRED;
    light.scale = level * state.retractWarm;
    light.bulbGlow = state.glow;
    light.haloAlpha = 0.45 * state.glow;
    light.dust = 0;
  }
  light.growth = growth;
  light.front = state.on && state.growing && state.growth < 1 && !reduced;
  light.poolFlash = poolFlash;
  const { field, previous } = scene;
  light.bulbY = previous && state.fade < 1 ? lerp(previous.bulbY, field.bulbY, state.fade) : field.bulbY;

  // light on a light theme always goes through lightInk, so warm and cool whites stay visible on a white card
  lightInk(kelvinToRgb(miredToKelvin(fieldMired), RAW_COLOR), palette, 0.35, light.base);
  mixOklab(light.base, palette.dark ? WHITE : palette.foreground, palette.dark ? 0.45 : 0.12, light.hot);
  lightInk(kelvinToRgb(miredToKelvin(bulbMired), RAW_COLOR), palette, 0.35, light.bulb);
}

/* Drawing --------------------------------------------------------------------------------------------- */

interface Batches {
  veil: DotBatch;
  lit: DotBatch;
}

/**
 * The dot field on the cached layer: every dot inside the grown cone that passes its dither threshold is lit, the
 * rest form a faint veil so the room reads as a dim screen. Glows sit with the lit dots.
 */
function paintField(surface: CanvasSurface, scene: SceneLayout, fade: number, light: FrameLight, palette: LampPalette, batches: Batches) {
  const { context, width, height } = surface;
  context.clearRect(0, 0, width, height);
  const { lattice, field } = scene;
  const previous = scene.previous && fade < 1 ? scene.previous : null;
  const veil = palette.dark ? VEIL_DARK : VEIL_LIGHT;
  const full = light.growth >= 1;

  for (let i = 0; i < lattice.count; i++) {
    const x = lattice.x[i];
    const y = lattice.y[i];
    let attenuation = field.attenuation[i];
    if (previous) attenuation = previous.attenuation[i] + (attenuation - previous.attenuation[i]) * fade;
    let intensity = attenuation * light.scale;
    if (light.poolFlash > 0 && field.surface[i] === SURFACE_TABLE) intensity *= 1 + light.poolFlash;
    // procedural reveal: near dots first, with jitter so the front is uneven
    const ahead = light.growth - (field.reach[i] * 0.82 + lattice.jitter[i] * 0.18);
    if ((ahead > 0 || full) && intensity > 0.002 && lattice.bayer[i] < intensity * 1.5) {
      let alpha = Math.min(1, intensity * 1.7);
      let color = intensity > HOT_INTENSITY ? light.hot : light.base;
      if (light.front && ahead < FRONT_BAND) {
        alpha = Math.min(1, alpha + 0.4 * (1 - ahead / FRONT_BAND));
        color = light.hot;
      }
      batches.lit.add(x, y, DOT_SIZE, color, alpha);
      continue;
    }
    batches.veil.add(x, y, DOT_SIZE, palette.foreground, veil);
  }

  batches.veil.flush(context);
  withLight(context, palette.dark, () => {
    paintGlows(context, scene, light, palette);
    batches.lit.flush(context);
  });
}

/** The halo around the bulb and the soft pool on the tabletop. */
function paintGlows(context: CanvasRenderingContext2D, scene: SceneLayout, light: FrameLight, palette: LampPalette) {
  const { field, geometry } = scene;
  const x = field.bulbX;

  if (light.haloAlpha > 0.003) {
    if (palette.dark) {
      drawGlow(context, light.bulb, x, light.bulbY, GLOW_RADIUS, light.haloAlpha);
    } else {
      const halo = context.createRadialGradient(x, light.bulbY, 0, x, light.bulbY, GLOW_RADIUS);
      halo.addColorStop(0, rgba(light.bulb, 0.45 * light.haloAlpha));
      halo.addColorStop(0.4, rgba(light.bulb, 0.14 * light.haloAlpha));
      halo.addColorStop(1, rgba(light.bulb, 0));
      context.fillStyle = halo;
      context.fillRect(x - GLOW_RADIUS, light.bulbY - GLOW_RADIUS, GLOW_RADIUS * 2, GLOW_RADIUS * 2);
    }
  }

  const start = frontAt(field.tableReach);
  const pool = smoothstep(start - 0.04, start + 0.1, light.growth) * light.scale;
  if (pool <= 0.003) return;
  const halfTable = (geometry.tableRight - geometry.tableLeft) / 2;
  const radius = field.shade === "globe" ? halfTable * 0.85 : Math.min(halfTable, (geometry.tableY - field.apexY) * Math.tan(field.half + 3 * DEG));
  if (radius < 2) return;
  const alpha = (palette.dark ? 0.3 : 0.14) * Math.min(1, pool * (1 + light.poolFlash));
  context.save();
  // only above the tabletop: the table blocks the rest
  context.beginPath();
  context.rect(0, 0, geometry.width, geometry.tableY - 1);
  context.clip();
  context.translate(x, geometry.tableY);
  context.scale(1, 0.14);
  const gradient = context.createRadialGradient(0, 0, 0, 0, 0, radius);
  gradient.addColorStop(0, rgba(light.base, alpha));
  gradient.addColorStop(0.55, rgba(light.base, alpha * 0.4));
  gradient.addColorStop(1, rgba(light.base, 0));
  context.fillStyle = gradient;
  context.fillRect(-radius, -radius, radius * 2, radius * 2);
  context.restore();
}

/** The visible canvas: the cached field, the dust, then the room and the lamp in hairlines on top. */
function composeScene(
  surface: CanvasSurface,
  fieldLayer: CanvasSurface,
  scene: SceneLayout,
  fade: number,
  light: FrameLight,
  palette: LampPalette,
  dust: Dust | null,
  batch: DotBatch,
) {
  const { context, width, height } = surface;
  context.clearRect(0, 0, width, height);
  context.drawImage(fieldLayer.canvas, 0, 0, fieldLayer.width, fieldLayer.height);
  if (dust) drawDust(context, dust, scene, light, palette.dark, batch);
  drawRoom(context, scene.geometry, palette);
  const { field, previous } = scene;
  const crossing = previous !== null && fade < 1 && previous.shade !== field.shade;
  if (crossing) drawLamp(context, scene.geometry, previous.shade, 1 - fade, light, palette);
  drawLamp(context, scene.geometry, field.shade, crossing ? fade : 1, light, palette);
}

/** Floor, table and the cord with its ceiling canopy, as hairlines in the foreground colour. */
function drawRoom(context: CanvasRenderingContext2D, geometry: SceneGeometry, palette: LampPalette) {
  const { cx, width, tableY, tableLeft, tableRight, floorY } = geometry;
  const ink = palette.foreground;
  context.fillStyle = rgba(ink, 0.12);
  context.fillRect(0, floorY, width, 1);
  context.fillStyle = rgba(ink, 0.4);
  context.fillRect(tableLeft + 8, tableY, 1, floorY - tableY);
  context.fillRect(tableRight - 9, tableY, 1, floorY - tableY);
  context.fillStyle = rgba(ink, 0.72);
  context.fillRect(tableLeft, tableY - 1, tableRight - tableLeft, 1.5);
  context.fillStyle = rgba(ink, 0.7);
  context.fillRect(cx - 9.5, 0, 19, 3);
  context.fillStyle = rgba(ink, 0.5);
  context.fillRect(cx - 0.5, 3, 1, SHADE_TOP - 6);
}

/** One shade with its bulb at `alpha` (both shades draw while they cross-fade). */
function drawLamp(context: CanvasRenderingContext2D, geometry: SceneGeometry, shade: LampShade, alpha: number, light: FrameLight, palette: LampPalette) {
  if (alpha <= 0) return;
  const { mouthY, bulbY, mouthRadius } = SHADES[shade];
  const x = geometry.cx;
  const ink = palette.foreground;
  const body = rgba(ink, 0.82);
  const highlight = rgba(WHITE, palette.dark ? 0.5 : 0.28);
  context.globalAlpha = alpha;
  context.lineWidth = 1;

  if (shade === "globe") {
    context.beginPath();
    context.arc(x, bulbY, GLOBE_RADIUS, 0, TAU);
    context.fillStyle = rgba(ink, palette.dark ? 0.07 : 0.04);
    context.fill();
    if (light.bulbGlow > 0) {
      context.fillStyle = rgba(light.bulb, 0.35 * light.bulbGlow);
      context.fill();
    }
    drawBulb(context, x, bulbY, light, palette);
    context.beginPath();
    context.arc(x, bulbY, GLOBE_RADIUS - 0.5, 0, TAU);
    context.strokeStyle = rgba(ink, 0.45);
    context.stroke();
    context.beginPath();
    context.arc(x, bulbY, GLOBE_RADIUS - 5, Math.PI * 1.12, Math.PI * 1.4);
    context.strokeStyle = highlight;
    context.stroke();
    context.fillStyle = body;
    context.fillRect(x - 6, SHADE_TOP - 3, 12, 5);
    context.globalAlpha = 1;
    return;
  }

  context.beginPath();
  if (shade === "dome") {
    context.ellipse(x, mouthY, mouthRadius, mouthY - SHADE_TOP, 0, Math.PI, TAU);
  } else {
    context.moveTo(x - 13, SHADE_TOP);
    context.lineTo(x + 13, SHADE_TOP);
    context.lineTo(x + mouthRadius, mouthY);
    context.lineTo(x - mouthRadius, mouthY);
  }
  context.closePath();
  context.fillStyle = body;
  context.fill();

  // a 1px highlight along the top of the shade
  if (shade === "dome") {
    context.beginPath();
    context.ellipse(x, mouthY, mouthRadius - 1.5, mouthY - SHADE_TOP - 1.5, 0, Math.PI * 1.2, Math.PI * 1.8);
    context.strokeStyle = highlight;
    context.stroke();
  } else {
    context.fillStyle = highlight;
    context.fillRect(x - 12, SHADE_TOP + 1, 24, 1);
  }
  context.fillStyle = body;
  context.fillRect(x - 4, SHADE_TOP - 3, 8, 4);

  // the inside of the shade, seen from slightly below: dark, lit by the bulb while it glows
  context.beginPath();
  context.ellipse(x, mouthY, mouthRadius - 1, 3.5, 0, 0, TAU);
  context.fillStyle = palette.dark ? rgba(palette.card, 0.85) : rgba(ink, 0.92);
  context.fill();
  if (light.bulbGlow > 0) {
    context.fillStyle = rgba(light.bulb, 0.9 * light.bulbGlow);
    context.fill();
  }
  drawBulb(context, x, bulbY, light, palette);
  context.globalAlpha = 1;
}

function drawBulb(context: CanvasRenderingContext2D, x: number, y: number, light: FrameLight, palette: LampPalette) {
  const glow = clamp(light.bulbGlow, 0, 1);
  context.beginPath();
  context.arc(x, y, BULB_RADIUS, 0, TAU);
  context.fillStyle = rgba(palette.card);
  context.fill();
  if (glow > 0) {
    context.fillStyle = rgba(light.bulb, glow);
    context.fill();
  }
  const outline = 0.35 * (1 - glow);
  if (outline > 0.01) {
    context.beginPath();
    context.arc(x, y, BULB_RADIUS - 0.5, 0, TAU);
    context.strokeStyle = rgba(palette.foreground, outline);
    context.stroke();
  }
  if (palette.dark && glow > 0) {
    // the hot core of the filament
    context.beginPath();
    context.arc(x, y, 3.5, 0, TAU);
    context.fillStyle = rgba(WHITE, 0.75 * glow);
    context.fill();
  }
}

/* Dust ------------------------------------------------------------------------------------------------ */

/** The motes drifting in the beam, in typed arrays (scene coordinates). */
interface Dust {
  x: Float32Array;
  y: Float32Array;
  vx: Float32Array;
  vy: Float32Array;
  /** Seconds since the mote (re)spawned; it fades in over `DUST_FADE_IN`. */
  age: Float32Array;
}

function createDust(): Dust {
  const floats = () => new Float32Array(DUST_COUNT);
  return { x: floats(), y: floats(), vx: floats(), vy: floats(), age: floats() };
}

function seedDust(dust: Dust, scene: SceneLayout) {
  for (let i = 0; i < DUST_COUNT; i++) spawnMote(dust, i, scene);
}

/** Puts mote `i` somewhere inside the light, between the bulb and the tabletop. */
function spawnMote(dust: Dust, i: number, scene: SceneLayout) {
  const { field, geometry } = scene;
  let x = field.bulbX;
  let y = field.bulbY + 30;
  if (field.shade === "globe") {
    for (let attempt = 0; attempt < 8; attempt++) {
      const angle = Math.random() * TAU;
      const distance = 40 + Math.random() * 80;
      const px = field.bulbX + Math.cos(angle) * distance;
      const py = field.bulbY + Math.sin(angle) * distance;
      if (py > 6 && py < geometry.tableY - 6 && px > 6 && px < geometry.width - 6) {
        x = px;
        y = py;
        break;
      }
    }
  } else {
    // along a ray from the apex, between just below the mouth and just above the table
    const angle = (Math.random() * 2 - 1) * field.half * 0.8;
    const cosine = Math.cos(angle);
    const near = (SHADES[field.shade].mouthY + 10 - field.apexY) / cosine;
    const far = (geometry.tableY - 6 - field.apexY) / cosine;
    const distance = near + Math.random() * Math.max(0, far - near);
    x = field.bulbX + Math.sin(angle) * distance;
    y = field.apexY + cosine * distance;
  }
  dust.x[i] = x;
  dust.y[i] = y;
  dust.vx[i] = (Math.random() * 2 - 1) * DUST_SPEED * 0.5;
  dust.vy[i] = (Math.random() * 2 - 1) * DUST_SPEED * 0.5;
  dust.age[i] = 0;
}

/** Whether a mote is still inside the light and above the table. */
function insideBeam(x: number, y: number, scene: SceneLayout) {
  const { field, geometry } = scene;
  if (x < 2 || x > geometry.width - 2 || y < 2 || y > geometry.tableY - 3) return false;
  const dx = x - field.bulbX;
  const distance = Math.hypot(dx, y - field.bulbY);
  if (distance < 12) return false;
  if (field.shade === "globe") return distance < 130;
  return y > SHADES[field.shade].mouthY + 4 && beamFactor(dx, y - field.apexY, field.half) > 0.05;
}

/** Brownian drift (an Ornstein-Uhlenbeck velocity at about 6 px/s) with a slow rise; motes that leave the light respawn. */
function stepDust(dust: Dust, scene: SceneLayout, delta: number) {
  // uniform noise scaled to unit variance, so the speed settles near DUST_SPEED
  const kick = DUST_SPEED * Math.sqrt(2 * DUST_REVERSION * delta) * Math.sqrt(3);
  for (let i = 0; i < DUST_COUNT; i++) {
    dust.vx[i] += -DUST_REVERSION * dust.vx[i] * delta + (Math.random() * 2 - 1) * kick;
    dust.vy[i] += -DUST_REVERSION * dust.vy[i] * delta + (Math.random() * 2 - 1) * kick;
    dust.x[i] += dust.vx[i] * delta;
    dust.y[i] += (dust.vy[i] - DUST_RISE) * delta;
    dust.age[i] += delta;
    if (!insideBeam(dust.x[i], dust.y[i], scene)) spawnMote(dust, i, scene);
  }
}

function drawDust(context: CanvasRenderingContext2D, dust: Dust, scene: SceneLayout, light: FrameLight, dark: boolean, batch: DotBatch) {
  if (light.dust <= 0) return;
  const { field } = scene;
  for (let i = 0; i < DUST_COUNT; i++) {
    const dx = dust.x[i] - field.bulbX;
    const distance = Math.max(1, Math.hypot(dx, dust.y[i] - field.bulbY));
    // no dust ahead of the growing front
    if (light.growth < distance / field.reachRadius) continue;
    const inBeam = field.shade === "globe" ? clamp(1 - distance / 150, 0, 1) : beamFactor(dx, dust.y[i] - field.apexY, field.half);
    const near = 0.5 + 0.5 * Math.min(1, 2500 / (distance * distance));
    const alpha = inBeam * 0.6 * near * light.dust * Math.min(1, dust.age[i] / DUST_FADE_IN);
    batch.add(dust.x[i], dust.y[i], DUST_SIZE, light.hot, alpha);
  }
  withLight(context, dark, () => batch.flush(context));
}
