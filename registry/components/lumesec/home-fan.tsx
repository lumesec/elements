"use client";

import * as React from "react";

import { roundRectPath, useCanvas, type CanvasSurface } from "@/lib/lumesec/canvas";
import { usePalette, type ColorToken, type Palette } from "@/lib/lumesec/color";
import {
  approach,
  createLattice,
  createPathSampler,
  DotBatch,
  drawChevrons,
  finiteOr,
  formatNumber,
  HOME_CARD,
  HomeSegmented,
  HomeSwitch,
  mixOklab,
  RollDigits,
  withLight,
  type PathSampler,
  type SegmentedOption,
} from "@/lib/lumesec/home";
import { clamp, rgba, smoothstep, TAU, type RGB } from "@/lib/lumesec/math";
import { prefersReducedMotion, springStep, useAnimationLoop } from "@/lib/lumesec/motion";
import { RollText } from "@/lib/lumesec/roll-text";
import { useControllableState } from "@/lib/lumesec/use-controllable-state";
import { cn } from "@/lib/utils";

/** Props of `HomeFan`. */
export interface HomeFanProps extends Omit<React.ComponentProps<"div">, "defaultValue" | "onChange"> {
  /** Controlled speed level, 0 (off) to `levels`. Use with `onValueChange`. */
  value?: number;
  /** Initial level when uncontrolled. Default 2. */
  defaultValue?: number;
  /** Called with the new level when one is picked. */
  onValueChange?: (value: number) => void;
  /** Number of speed levels, 1 to 6. Default 4. */
  levels?: number;
  /** Speed at the top level in revolutions per minute, for the readout. Default 1400. */
  maxRpm?: number;
  /** Controlled oscillation. Use with `onOscillateChange`. */
  oscillate?: boolean;
  /** Initial oscillation when uncontrolled. Default false. */
  defaultOscillate?: boolean;
  /** Called when oscillation is switched. */
  onOscillateChange?: (oscillate: boolean) => void;
  /** Heading of the card and the group's accessible name. Default "Desk fan". */
  label?: string;
  /** Dims the controls and ignores input. The fan keeps running at its level. */
  disabled?: boolean;
}

/**
 * A desk fan with up to six speeds. Picking a level does not jump the blades to speed: the motor spins them up in
 * about two seconds and they coast down in about four, and the speed in revolutions per minute rolls along with
 * them. As the blades turn faster they leave a motion blur and the swept disc fills with a veil of dots, and air
 * streams out from the blade tips toward the viewer, past the edge of the card. Oscillation swings the head from side
 * to side and the stream of air follows it.
 *
 * @example
 * <HomeFan label="Bedroom fan" defaultValue={2} onValueChange={(level) => setLevel(level)} />
 */
export function HomeFan({
  value,
  defaultValue = 2,
  onValueChange,
  levels = 4,
  maxRpm = 1400,
  oscillate,
  defaultOscillate = false,
  onOscillateChange,
  label = "Desk fan",
  disabled = false,
  className,
  ...props
}: HomeFanProps) {
  const levelCount = Math.round(finiteOr(levels, 4, 1, MAX_LEVELS));
  const topRpm = Math.max(0, finiteOr(maxRpm, 1400));
  const [level, setLevel] = useControllableState<number>({
    value: value === undefined ? undefined : clampLevel(value, levelCount, 0),
    defaultValue: clampLevel(defaultValue, levelCount, 2),
    onChange: onValueChange,
  });
  const [swinging, setSwinging] = useControllableState<boolean>({ value: oscillate, defaultValue: defaultOscillate, onChange: onOscillateChange });
  const current = Math.min(level, levelCount);
  const targetSpeed = (current / levelCount) * MAX_SPEED;

  // The level name rolls up toward faster levels and down toward Off.
  const [levelRoll, setLevelRoll] = React.useState<{ level: number; direction: 1 | -1 }>({ level: current, direction: 1 });
  if (levelRoll.level !== current) setLevelRoll({ level: current, direction: current > levelRoll.level ? 1 : -1 });

  /** The rpm in the header, written by the loop four times a second while the blades change speed. */
  const [rpm, setRpm] = React.useState(() => rpmOf(targetSpeed, topRpm));

  const options = React.useMemo(() => levelOptions(levelCount), [levelCount]);
  const levelNames = React.useMemo(() => options.map((option) => levelName(Number(option.value))), [options]);
  const labelId = React.useId();
  const switchId = React.useId();

  const stageRef = React.useRef<HTMLDivElement>(null);
  const fanRef = React.useRef<HTMLCanvasElement>(null);
  const fxRef = React.useRef<HTMLCanvasElement>(null);
  const motion = React.useRef(createMotion(targetSpeed, rpm, topRpm));
  const geometry = React.useRef<FanGeometry | null>(null);
  const batch = React.useRef<DotBatch | null>(null);

  const loop = useAnimationLoop(stageRef, frame);
  const colors = usePalette(stageRef, FAN_COLORS, () => loop.kick());
  const fan = useCanvas(fanRef, (surface) => {
    geometry.current = buildGeometry(surface.width);
    loop.kick();
  });
  const fx = useCanvas(fxRef, () => loop.kick());

  // A new level, rpm range or oscillation reaches the loop here, also when it comes from a controlled parent.
  React.useEffect(() => {
    const state = motion.current;
    if (targetSpeed > state.targetSpeed + 0.01 && !prefersReducedMotion()) jolt(stageRef.current, (targetSpeed - state.speed) / MAX_SPEED);
    state.targetSpeed = targetSpeed;
    state.swing = swinging && current > 0;
    state.powerTarget = current > 0 ? 1 : 0;
    state.topRpm = topRpm;
    loop.kick();
  }, [targetSpeed, swinging, current, topRpm, loop]);

  function frame(time: number, delta: number) {
    const state = motion.current;
    const reduced = prefersReducedMotion();

    // The motor: a lag toward the target speed plus a constant torque or friction, so it arrives in finite time.
    if (reduced) {
      state.speed = state.targetSpeed;
    } else {
      state.speed = motorStep(state.speed, state.targetSpeed, delta);
      state.angle = (state.angle + state.speed * delta) % TAU;
    }
    stepSwing(state, delta, reduced);
    state.power = reduced ? state.powerTarget : approach(state.power, state.powerTarget, delta, POWER_HALF_LIFE);
    if (Math.abs(state.power - state.powerTarget) < 0.002) state.power = state.powerTarget;

    // The readout shows the true speed, four times a second while it changes and exactly once it has arrived.
    const atSpeed = state.speed === state.targetSpeed;
    const rpmNow = rpmOf(state.speed, state.topRpm);
    if (rpmNow !== state.shownRpm && (atSpeed || time - state.rpmAt >= RPM_INTERVAL)) {
      state.shownRpm = rpmNow;
      state.rpmAt = time;
      setRpm(rpmNow);
    }

    const palette = colors.current;
    if (palette && state.inksFrom !== palette) {
      state.inks = buildInks(palette);
      state.inksFrom = palette;
    }
    const inks = state.inks;
    const layout = geometry.current;
    const dots = (batch.current ??= new DotBatch());
    const fanSurface = fan.current;
    if (fanSurface && layout && inks) paintFan(fanSurface.context, layout, inks, state, time, reduced, dots);
    const fxSurface = fx.current;
    const airAlive = fxSurface && layout && inks ? paintEffects(fxSurface, layout, inks, state, delta, reduced, dots) : false;

    const spinning = !reduced && state.speed > 0;
    const swingBusy = state.swingLive || state.yaw.position !== 0 || state.yaw.velocity !== 0;
    return spinning || !atSpeed || swingBusy || state.power !== state.powerTarget || airAlive;
  }

  const name = levelName(current);

  return (
    <div
      data-slot="home-fan"
      role="group"
      aria-labelledby={labelId}
      data-state={current > 0 ? "on" : "off"}
      data-disabled={disabled ? "" : undefined}
      className={cn(
        HOME_CARD,
        "isolate grid w-full max-w-[340px] justify-items-center gap-3 p-4 text-foreground select-none [-webkit-tap-highlight-color:transparent]",
        className,
      )}
      {...props}
    >
      <div className="relative z-[2] flex w-full items-start justify-between gap-3">
        <div className="grid min-w-0 gap-0.5">
          <span id={labelId} className="truncate text-[13px] leading-4 font-medium">
            {label}
          </span>
          <RollText
            text={name}
            direction={levelRoll.direction}
            reserve={levelNames}
            className={cn("text-[12px] leading-4 transition-colors duration-300", current > 0 ? "text-foreground" : "text-muted-foreground")}
          />
        </div>
        <span className="flex shrink-0 items-baseline gap-1 text-[13px] leading-4 whitespace-nowrap">
          <RollDigits value={formatNumber(rpm, 0)} className="font-mono text-foreground" />
          <span className="text-[12px] text-muted-foreground">rpm</span>
        </span>
      </div>

      <div ref={stageRef} aria-hidden="true" className="relative aspect-square w-[220px] max-w-full origin-bottom">
        <canvas ref={fanRef} aria-hidden="true" className="absolute inset-0 block size-full" />
        <canvas ref={fxRef} aria-hidden="true" className={FX_CANVAS} />
      </div>

      <HomeSegmented
        label={`${label} speed`}
        value={String(current)}
        defaultValue={String(current)}
        onValueChange={(next) => setLevel(clampLevel(Number(next), levelCount, 0))}
        options={options}
        size={levelCount >= 6 ? "sm" : "md"}
        disabled={disabled}
        className="relative z-[2]"
      />
      <div className="relative z-[2] flex w-full items-center justify-between gap-3">
        <label
          htmlFor={switchId}
          className={cn("text-[13px] leading-4", disabled ? "cursor-not-allowed text-muted-foreground" : "cursor-pointer text-foreground")}
        >
          Oscillate
        </label>
        <HomeSwitch id={switchId} checked={swinging} onCheckedChange={setSwinging} disabled={disabled} />
      </div>
    </div>
  );
}

/* Constants ------------------------------------------------------------------------------------------- */

const MAX_LEVELS = 6;

// Motor, in radians per second of the drawing. The top speed is capped well below the 36° per frame at which five
// blades would seem to stand still or turn backwards at 60 Hz.
const MAX_SPEED = 9;
/** Spin-up: a lag of 0.9/s toward the target plus a constant torque, about 2.5 s from Off to full speed. */
const SPIN_UP_RATE = 0.9;
const SPIN_UP_TORQUE = 0.9;
/** Coasting: a lag of 0.45/s plus bearing friction, about 4.5 s from full speed to a stop. */
const COAST_RATE = 0.45;
const COAST_FRICTION = 0.6;
/** Seconds between rpm readout updates while the speed changes. */
const RPM_INTERVAL = 0.25;
/** Half-life in seconds of the power light in the hub. */
const POWER_HALF_LIFE = 0.12;

// Head geometry, as shares of the stage width unless noted (CSS px)
/** Centre of the head, from the top. */
const HEAD_Y = 0.44;
/** Radius of the cage rim. */
const CAGE_RATIO = 0.4;
/** The three rings of the cage, as shares of its radius. The rim is drawn a little stronger. */
const RING_RATIOS = [1, 0.68, 0.36] as const;
const RIM_ALPHA = 0.4;
const RING_ALPHA = 0.25;
const SPOKES = 24;
const SPOKE_ALPHA = 0.12;
/** The blade tips reach this share of the cage radius. */
const TIP_RATIO = 0.84;
/** Air leaves the blades at this share of the cage radius. */
const AIR_RATIO = 0.85;
const HUB_RADIUS = 13;
const HUB_LIGHT_RADIUS = 3;

// Blades
const BLADES = 5;
const ROOT_WIDTH = 14;
const TIP_WIDTH = 34;
/** How far the rounded tip bulges past the end of the straight edges. */
const TIP_ROUND = 7;
/** The blades curve back against the spin by this much from root to tip. */
const SWEEP = (12 * Math.PI) / 180;
const BLADE_STEPS = 12;
const BLADE_FILL = 0.12;
const BLADE_EDGE = 0.32;
/** Motion blur: copies of the blades trail behind at `angle - i * speed * BLUR_OFFSET`. */
const BLUR_OFFSET = 0.012;
const BLUR_ALPHAS = [1, 0.45, 0.28, 0.16, 0.08] as const;
/** The blur and the veil of dots fade in between these speeds. */
const BLUR_FROM = 2;
const BLUR_TO = MAX_SPEED;
/** At full blur the sharp blade fades this much, so the turning blades read as a translucent disc. */
const MAIN_FADE = 0.4;

// The veil of dots over the swept disc
const VEIL_PITCH = 3;
const VEIL_DOT = 1.5;
/** At full speed this share of the dots near the tips shows; fewer near the hub, where the blades are narrow. */
const VEIL_DENSITY = 0.6;
const VEIL_ALPHA = 0.3;

// Stand, fixed while the head swings
const STEM_WIDTH = 6;
const BASE_Y = 0.935;
const BASE_WIDTH = 0.36;
const BASE_HEIGHT = 8;
const STAND_FILL = 0.06;
const STAND_EDGE = 0.3;

// Oscillation
const SWING_AMPLITUDE = (35 * Math.PI) / 180;
/** Seconds for one sweep from side to side and back. */
const SWING_PERIOD = 8;
/** How far the face shifts sideways at full yaw, in px: the pivot sits behind it. */
const SWING_SHIFT = 14;
const SWING_STIFFNESS = 40;
const SWING_DAMPING = 0.9;

// Air
const MAX_AIR = 90;
/** Particles per second: a base plus this many per rad/s of blade speed. */
const AIR_BASE = 2;
const AIR_PER_SPEED = 10;
/** Outward speed in px/s: a base plus this much per rad/s. */
const AIR_SPEED = 40;
const AIR_SPEED_PER_SPEED = 18;
/** Mean life in seconds. */
const AIR_LIFE = 0.9;
/** Sideways drift as a share of the speed, times `tan(yaw)`, so the stream sweeps with the head. */
const AIR_DRIFT = 0.6;
/** The air leaves with a little of the blades' turn. */
const AIR_SWIRL = 0.18;
/** Air seems to speed up as it comes toward the viewer: velocity grows by this factor per second. */
const AIR_ACCELERATION = 0.6;
const AIR_ALPHA = 0.85;
/** The ghost dot behind each particle, in seconds of travel, gives a short streak. */
const AIR_GHOST = 0.025;
/** Air fades out this far (px) above and below the stage, so it never runs under the header or the controls. */
const BAND_FADE = 14;
/** And over this many px at the sides of the effects canvas, so it never ends in a hard edge. */
const EDGE_FADE = 24;

// Reduced motion: static chevrons stream out to the sides, longer at higher levels.
const STREAK_DEGREES = [-32, -16, 0, 16, 32] as const;
const STREAK_GAP = 6;
const STREAK_MIN = 12;

/** How far the effects canvas reaches past the stage: far to the sides, little above and below. */
const FX_X = 72;
const FX_Y = 24;
const FX_CANVAS = "pointer-events-none absolute -top-6 -left-[72px] z-[1] block h-[calc(100%+48px)] w-[calc(100%+144px)]";

const FAN_COLORS = {
  foreground: ["--foreground", "#09090b"],
  muted: ["--muted-foreground", "#71717b"],
  card: ["--card", "#ffffff"],
  accent: ["--lumesec", "#6219f3"],
  glint: ["--lumesec-glint", "#c9bdff"],
} as const satisfies Record<string, ColorToken>;

type FanPalette = Palette<keyof typeof FAN_COLORS>;

/** Scratch colour for the loop, so a frame allocates no arrays per particle. */
const MIX: RGB = [0, 0, 0];

/* Values ---------------------------------------------------------------------------------------------- */

/** A whole level from 0 to `count`; non-finite values become `fallback`. */
const clampLevel = (level: number, count: number, fallback: number) => Math.round(finiteOr(level, fallback, 0, count));

const levelName = (level: number) => (level > 0 ? `Speed ${level}` : "Off");

const rpmOf = (speed: number, topRpm: number) => Math.round((speed / MAX_SPEED) * topRpm);

function levelOptions(count: number): SegmentedOption<string>[] {
  return Array.from({ length: count + 1 }, (_, level) => ({ value: String(level), label: level > 0 ? String(level) : "Off" }));
}

/** One step of the motor toward `target` rad/s. */
function motorStep(speed: number, target: number, delta: number): number {
  if (target > speed) return Math.min(target, speed + (SPIN_UP_RATE * (target - speed) + SPIN_UP_TORQUE) * delta);
  if (target < speed) return Math.max(target, speed - (COAST_RATE * (speed - target) + COAST_FRICTION) * delta);
  return speed;
}

/**
 * The whole fan rocks on its base when the motor speeds up, the way the body takes the reaction of the torque: a
 * small turn against the spin that springs back. `amount` is the jump in speed as a share of the top speed.
 */
function jolt(element: HTMLElement | null, amount: number) {
  if (!element || typeof element.animate !== "function") return;
  const degrees = 1.6 * clamp(amount, 0, 1);
  if (degrees < 0.1) return;
  element.animate(
    [
      { transform: "rotate(0deg)" },
      { transform: `rotate(${-degrees}deg)`, offset: 0.18 },
      { transform: `rotate(${degrees * 0.45}deg)`, offset: 0.5 },
      { transform: `rotate(${-degrees * 0.15}deg)`, offset: 0.76 },
      { transform: "rotate(0deg)" },
    ],
    { duration: 560, easing: "ease-out" },
  );
}

const rgbCss = (color: RGB) => `rgb(${color[0] | 0},${color[1] | 0},${color[2] | 0})`;

function mixInto(out: RGB, from: RGB, to: RGB, t: number): RGB {
  out[0] = from[0] + (to[0] - from[0]) * t;
  out[1] = from[1] + (to[1] - from[1]) * t;
  out[2] = from[2] + (to[2] - from[2]) * t;
  return out;
}

/* Motion state ---------------------------------------------------------------------------------------- */

/** Air particles in typed arrays; the live ones are `0..count-1`, in stage-relative effects-canvas px. */
interface AirField {
  count: number;
  x: Float32Array;
  y: Float32Array;
  vx: Float32Array;
  vy: Float32Array;
  age: Float32Array;
  life: Float32Array;
}

interface FanInks {
  dark: boolean;
  blade: RGB;
  line: RGB;
  card: RGB;
  veil: RGB;
  air: RGB;
  /** The colour fresh air leaves the blades with: the glint on dark themes, the accent on light ones. */
  hot: RGB;
  accent: RGB;
}

/** Everything the animation loop mutates. Lives in a ref, never in React state. */
interface FanMotion {
  /** Blade speed in rad/s of the drawing, and the speed of the picked level. */
  speed: number;
  targetSpeed: number;
  /** Blade angle in radians. */
  angle: number;
  /** Head yaw in radians, on a spring. */
  yaw: { position: number; velocity: number };
  /** Whether the head should swing (oscillation on and the fan running), and whether the sweep is running. */
  swing: boolean;
  swingLive: boolean;
  /** Phase of the sweep in radians. */
  phase: number;
  /** The power light in the hub, 0 (off) to 1 (on), eased toward `powerTarget`. */
  power: number;
  powerTarget: number;
  topRpm: number;
  /** The rpm last written to the readout, and when (loop seconds). */
  shownRpm: number;
  rpmAt: number;
  air: AirField | null;
  /** Fractional particles owed by the spawn rate. */
  due: number;
  /** Whether the effects canvas has something on it that needs clearing. */
  fxDirty: boolean;
  inks: FanInks | null;
  inksFrom: FanPalette | null;
}

function createMotion(speed: number, rpm: number, topRpm: number): FanMotion {
  return {
    speed,
    targetSpeed: speed,
    angle: 0.3,
    yaw: { position: 0, velocity: 0 },
    swing: false,
    swingLive: false,
    phase: 0,
    power: speed > 0 ? 1 : 0,
    powerTarget: speed > 0 ? 1 : 0,
    topRpm,
    shownRpm: rpm,
    rpmAt: 0,
    air: null,
    due: 0,
    fxDirty: false,
    inks: null,
    inksFrom: null,
  };
}

function createAir(): AirField {
  return {
    count: 0,
    x: new Float32Array(MAX_AIR),
    y: new Float32Array(MAX_AIR),
    vx: new Float32Array(MAX_AIR),
    vy: new Float32Array(MAX_AIR),
    age: new Float32Array(MAX_AIR),
    life: new Float32Array(MAX_AIR),
  };
}

/** Removes particle `i` by moving the last one into its place. */
function removeAir(air: AirField, i: number) {
  const last = --air.count;
  air.x[i] = air.x[last];
  air.y[i] = air.y[last];
  air.vx[i] = air.vx[last];
  air.vy[i] = air.vy[last];
  air.age[i] = air.age[last];
  air.life[i] = air.life[last];
}

/** The oscillation: a sine sweep followed by a spring, which also brings the head back to the middle. */
function stepSwing(state: FanMotion, delta: number, reduced: boolean) {
  const yaw = state.yaw;
  const live = state.swing && !reduced;
  if (live && !state.swingLive) {
    // pick the sweep up where the head is, moving the way it already moves
    const start = Math.asin(clamp(yaw.position / SWING_AMPLITUDE, -1, 1));
    state.phase = yaw.velocity < 0 ? Math.PI - start : start;
  }
  state.swingLive = live;
  if (reduced) {
    yaw.position = 0;
    yaw.velocity = 0;
    return;
  }
  if (live) state.phase = (state.phase + (delta * TAU) / SWING_PERIOD) % TAU;
  springStep(yaw, live ? SWING_AMPLITUDE * Math.sin(state.phase) : 0, delta, SWING_STIFFNESS, SWING_DAMPING);
  if (!live && Math.abs(yaw.position) < 1e-4 && Math.abs(yaw.velocity) < 1e-3) {
    yaw.position = 0;
    yaw.velocity = 0;
  }
}

/* Geometry -------------------------------------------------------------------------------------------- */

/** The dots of the veil, as offsets from the hub. */
interface Veil {
  count: number;
  dx: Float32Array;
  dy: Float32Array;
  /** 0 at the hub, 1 at the blade tips. */
  reach: Float32Array;
  seed: Float32Array;
  phase: Float32Array;
}

interface FanGeometry {
  /** Stage width and height in CSS px. */
  size: number;
  /** Centre of the head with no yaw. */
  cx: number;
  cy: number;
  radius: number;
  blade: Path2D;
  veil: Veil;
  /** Reduced-motion streaks in effects-canvas px, and how long they may grow. */
  streaks: PathSampler[];
  streakLength: number;
}

function buildGeometry(size: number): FanGeometry {
  const radius = size * CAGE_RATIO;
  const cx = size / 2;
  const cy = size * HEAD_Y;
  const tip = radius * TIP_RATIO;
  const inner = HUB_RADIUS - 3;
  const outer = Math.max(inner + 8, tip - TIP_ROUND);

  const lattice = createLattice(tip * 2, tip * 2, {
    pitch: VEIL_PITCH,
    inset: 0,
    seed: 7,
    mask: (x, y) => {
      const r = Math.hypot(x - tip, y - tip);
      return r >= HUB_RADIUS + 2 && r <= tip;
    },
  });
  const veil: Veil = {
    count: lattice.count,
    dx: new Float32Array(lattice.count),
    dy: new Float32Array(lattice.count),
    reach: new Float32Array(lattice.count),
    seed: lattice.seed,
    phase: lattice.phase,
  };
  for (let i = 0; i < lattice.count; i++) {
    const dx = lattice.x[i] - tip;
    const dy = lattice.y[i] - tip;
    veil.dx[i] = dx;
    veil.dy[i] = dy;
    veil.reach[i] = smoothstep(HUB_RADIUS, tip, Math.hypot(dx, dy));
  }

  const start = radius + STREAK_GAP;
  const streakLength = Math.max(STREAK_MIN, size / 2 + FX_X - EDGE_FADE / 2 - start);
  const streaks: PathSampler[] = [];
  for (const side of [-1, 1]) {
    for (const degrees of STREAK_DEGREES) {
      const angle = side < 0 ? Math.PI - (degrees * Math.PI) / 180 : (degrees * Math.PI) / 180;
      const point = (r: number) => ({ x: FX_X + cx + Math.cos(angle) * r, y: FX_Y + cy + Math.sin(angle) * r });
      streaks.push(createPathSampler([point(start), point(start + streakLength)]));
    }
  }

  return { size, cx, cy, radius, blade: buildBlade(inner, outer), veil, streaks, streakLength };
}

/**
 * One blade pointing along +x: a paddle that widens from `ROOT_WIDTH` at the hub to `TIP_WIDTH` near the tip, curves
 * back against the spin by `SWEEP` and ends in a rounded tip.
 */
function buildBlade(inner: number, outer: number): Path2D {
  const path = new Path2D();
  const edge = (step: number, side: 1 | -1) => {
    const s = step / BLADE_STEPS;
    const r = inner + (outer - inner) * s;
    const centre = -SWEEP * s * s;
    const half = (ROOT_WIDTH + (TIP_WIDTH - ROOT_WIDTH) * Math.sin((s * Math.PI) / 2)) / 2;
    const angle = centre + side * Math.min(half / r, 0.7);
    return { x: Math.cos(angle) * r, y: Math.sin(angle) * r };
  };
  const root = edge(0, 1);
  path.moveTo(root.x, root.y);
  for (let step = 1; step <= BLADE_STEPS; step++) {
    const point = edge(step, 1);
    path.lineTo(point.x, point.y);
  }
  const end = edge(BLADE_STEPS, -1);
  const reach = outer + TIP_ROUND * 2;
  path.quadraticCurveTo(Math.cos(-SWEEP) * reach, Math.sin(-SWEEP) * reach, end.x, end.y);
  for (let step = BLADE_STEPS - 1; step >= 0; step--) {
    const point = edge(step, -1);
    path.lineTo(point.x, point.y);
  }
  path.closePath();
  return path;
}

function buildInks(palette: FanPalette): FanInks {
  return {
    dark: palette.dark,
    blade: palette.foreground,
    line: palette.muted,
    card: palette.card,
    veil: mixOklab(palette.muted, palette.foreground, 0.35),
    air: palette.muted,
    hot: palette.dark ? palette.glint : palette.accent,
    accent: palette.accent,
  };
}

/* Drawing --------------------------------------------------------------------------------------------- */

/** The stand, the veil, the blades with their blur, the hub and the cage. The head is foreshortened by its yaw. */
function paintFan(
  context: CanvasRenderingContext2D,
  geometry: FanGeometry,
  inks: FanInks,
  state: FanMotion,
  time: number,
  reduced: boolean,
  batch: DotBatch,
) {
  const { size, cy } = geometry;
  context.clearRect(0, 0, size, size);
  context.lineWidth = 1;
  paintStand(context, geometry, inks);

  const yaw = state.yaw.position;
  const squash = Math.cos(yaw);
  const hx = geometry.cx + Math.sin(yaw) * SWING_SHIFT;
  const blur = reduced ? 0 : smoothstep(BLUR_FROM, BLUR_TO, state.speed);
  if (blur > 0) paintVeil(context, geometry, inks, hx, squash, blur, time, batch);

  context.save();
  context.translate(hx, cy);
  context.scale(squash, 1);
  paintBlades(context, geometry, inks, state, blur);
  paintHub(context, inks, state.power);
  paintCage(context, geometry, inks);
  context.restore();
}

function paintStand(context: CanvasRenderingContext2D, geometry: FanGeometry, inks: FanInks) {
  const { size, cx, cy, radius } = geometry;
  const top = cy + radius - 1;
  const baseY = Math.round(size * BASE_Y) + 0.5;
  const baseWidth = Math.round(size * BASE_WIDTH);
  context.fillStyle = rgba(inks.blade, STAND_FILL);
  context.strokeStyle = rgba(inks.line, STAND_EDGE);
  const stemX = Math.round(cx - STEM_WIDTH / 2) + 0.5;
  context.beginPath();
  context.rect(stemX, top, STEM_WIDTH, baseY - top);
  context.fill();
  context.stroke();
  roundRectPath(context, Math.round(cx - baseWidth / 2) + 0.5, baseY, baseWidth, BASE_HEIGHT, BASE_HEIGHT / 2);
  context.fillStyle = rgba(inks.card);
  context.fill();
  context.fillStyle = rgba(inks.blade, STAND_FILL);
  context.fill();
  context.stroke();
}

/**
 * The swept disc as a veil of dots. Each dot shows once the blur passes its own random threshold, so the veil fills in
 * from the tips toward the hub with an uneven front as the blades speed up, and thins out again as they coast.
 */
function paintVeil(
  context: CanvasRenderingContext2D,
  geometry: FanGeometry,
  inks: FanInks,
  hx: number,
  squash: number,
  blur: number,
  time: number,
  batch: DotBatch,
) {
  const { veil, cy } = geometry;
  const density = blur * VEIL_DENSITY;
  for (let i = 0; i < veil.count; i++) {
    const coverage = density * (0.35 + 0.65 * veil.reach[i]);
    const seed = veil.seed[i];
    if (seed >= coverage) continue;
    const appear = Math.min(1, (coverage - seed) / 0.08);
    const twinkle = 0.75 + 0.25 * Math.sin(time * 6 + veil.phase[i]);
    batch.add(hx + veil.dx[i] * squash, cy + veil.dy[i], VEIL_DOT, inks.veil, VEIL_ALPHA * appear * twinkle);
  }
  batch.flush(context);
}

/** The five blades, with fainter copies trailing behind them as they turn faster. Runs in head space. */
function paintBlades(context: CanvasRenderingContext2D, geometry: FanGeometry, inks: FanInks, state: FanMotion, blur: number) {
  const passes = blur > 0 ? BLUR_ALPHAS.length : 1;
  // the oldest copy first, so the sharp blade lies on top
  for (let pass = passes - 1; pass >= 0; pass--) {
    const weight = pass === 0 ? 1 - MAIN_FADE * blur : BLUR_ALPHAS[pass] * blur;
    if (weight < 0.01) continue;
    const offset = state.angle - pass * state.speed * BLUR_OFFSET;
    context.fillStyle = rgba(inks.blade, BLADE_FILL * weight);
    context.strokeStyle = rgba(inks.blade, BLADE_EDGE * weight);
    for (let blade = 0; blade < BLADES; blade++) {
      context.save();
      context.rotate(offset + (blade * TAU) / BLADES);
      context.fill(geometry.blade);
      context.stroke(geometry.blade);
      context.restore();
    }
  }
}

/** The hub covers the blade roots; its light turns to the accent while the fan is on. Runs in head space. */
function paintHub(context: CanvasRenderingContext2D, inks: FanInks, power: number) {
  context.beginPath();
  context.arc(0, 0, HUB_RADIUS, 0, TAU);
  context.fillStyle = rgbCss(inks.card);
  context.fill();
  context.fillStyle = rgba(inks.blade, BLADE_FILL);
  context.fill();
  context.strokeStyle = rgba(inks.line, 0.45);
  context.stroke();
  if (power > 0) {
    context.beginPath();
    context.arc(0, 0, HUB_LIGHT_RADIUS + 2.5, 0, TAU);
    context.fillStyle = rgba(inks.accent, 0.18 * power);
    context.fill();
  }
  context.beginPath();
  context.arc(0, 0, HUB_LIGHT_RADIUS, 0, TAU);
  context.fillStyle = rgbCss(mixInto(MIX, inks.line, inks.accent, power));
  context.fill();
}

/** The front guard: three hairline rings and 24 spokes from the inner ring to the rim. Runs in head space. */
function paintCage(context: CanvasRenderingContext2D, geometry: FanGeometry, inks: FanInks) {
  const { radius } = geometry;
  for (const ratio of RING_RATIOS) {
    context.strokeStyle = rgba(inks.line, ratio === 1 ? RIM_ALPHA : RING_ALPHA);
    context.beginPath();
    context.arc(0, 0, radius * ratio, 0, TAU);
    context.stroke();
  }
  const inner = radius * RING_RATIOS[2];
  context.strokeStyle = rgba(inks.line, SPOKE_ALPHA);
  context.beginPath();
  for (let i = 0; i < SPOKES; i++) {
    const angle = (i * TAU) / SPOKES;
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    context.moveTo(cos * inner, sin * inner);
    context.lineTo(cos * radius, sin * radius);
  }
  context.stroke();
}

/** Starts a particle at a random blade tip, heading out from the hub with the drift of the head's yaw. */
function spawnAir(air: AirField, geometry: FanGeometry, state: FanMotion) {
  const i = air.count++;
  const yaw = state.yaw.position;
  const angle = Math.random() * TAU;
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const tip = geometry.radius * AIR_RATIO;
  const speed = (AIR_SPEED + AIR_SPEED_PER_SPEED * state.speed) * (0.85 + Math.random() * 0.3);
  air.x[i] = FX_X + geometry.cx + Math.sin(yaw) * SWING_SHIFT + cos * tip * Math.cos(yaw);
  air.y[i] = FX_Y + geometry.cy + sin * tip;
  air.vx[i] = (cos - sin * AIR_SWIRL + Math.tan(yaw) * AIR_DRIFT) * speed;
  air.vy[i] = (sin + cos * AIR_SWIRL) * speed;
  air.age[i] = 0;
  air.life[i] = AIR_LIFE * (0.8 + Math.random() * 0.4);
}

/**
 * The air on the canvas that reaches past the stage: particles that grow and fade as they fly out, the freshest
 * tinted toward the accent light. With reduced motion, static chevrons to both sides instead. Returns whether any
 * particle is alive.
 */
function paintEffects(
  surface: CanvasSurface,
  geometry: FanGeometry,
  inks: FanInks,
  state: FanMotion,
  delta: number,
  reduced: boolean,
  batch: DotBatch,
): boolean {
  const { context, width, height } = surface;
  const air = (state.air ??= createAir());

  const strength = reduced ? 0 : smoothstep(0, 0.6, state.speed);
  if (strength > 0) {
    state.due += (AIR_BASE + AIR_PER_SPEED * state.speed) * strength * delta;
    while (state.due >= 1) {
      state.due -= 1;
      if (air.count < MAX_AIR) spawnAir(air, geometry, state);
    }
  } else {
    state.due = 0;
    if (reduced) air.count = 0;
  }

  const still = reduced && state.targetSpeed > 0;
  if (!air.count && !still) {
    if (state.fxDirty) {
      context.clearRect(0, 0, width, height);
      state.fxDirty = false;
    }
    return false;
  }
  context.clearRect(0, 0, width, height);
  state.fxDirty = true;

  if (still) {
    const length = STREAK_MIN + (geometry.streakLength - STREAK_MIN) * (state.targetSpeed / MAX_SPEED);
    for (const streak of geometry.streaks) drawChevrons(context, streak, { color: inks.air, alpha: 0.55, spacing: 10, size: 3, to: length });
    return false;
  }

  const growth = 1 + AIR_ACCELERATION * delta;
  const stageTop = FX_Y;
  const stageBottom = FX_Y + geometry.size;
  for (let i = 0; i < air.count; ) {
    const age = air.age[i] + delta;
    const life = air.life[i];
    const vx = (air.vx[i] *= growth);
    const vy = (air.vy[i] *= growth);
    const x = (air.x[i] += vx * delta);
    const y = (air.y[i] += vy * delta);
    const outside = Math.max(stageTop - y, y - stageBottom);
    // particles that faded out or left the canvas free their slot for fresh air
    if (age >= life || outside >= BAND_FADE || x <= 0 || x >= width) {
      removeAir(air, i);
      continue;
    }
    air.age[i] = age;
    i++;

    const k = age / life;
    const band = 1 - smoothstep(-6, BAND_FADE, outside);
    const edge = smoothstep(0, EDGE_FADE, Math.min(x, width - x));
    const alpha = AIR_ALPHA * Math.pow(1 - k, 1.2) * Math.min(1, age / 0.06) * band * edge;
    if (alpha < 0.03) continue;
    // the freshest fifth leaves the blades lit, then cools to the grey of moving air
    mixInto(MIX, inks.air, inks.hot, 0.85 * (1 - smoothstep(0.05, 0.25, k)));
    const size = 1 + 1.5 * k;
    batch.add(x, y, size, MIX, alpha);
    batch.add(x - vx * AIR_GHOST, y - vy * AIR_GHOST, size * 0.8, MIX, alpha * 0.4);
  }
  withLight(context, inks.dark, () => batch.flush(context));
  return air.count > 0;
}
