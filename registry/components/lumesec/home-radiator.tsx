"use client";

import * as React from "react";

import { roundRectPath, useCanvas, type CanvasSurface } from "@/lib/lumesec/canvas";
import { usePalette, type ColorToken, type Palette } from "@/lib/lumesec/color";
import {
  approach,
  BatteryChip,
  createLattice,
  createPathSampler,
  DotBatch,
  drawChevrons,
  drawGlow,
  finiteOr,
  formatCountdown,
  formatNumber,
  formatTemperature,
  fromDisplayTemperature,
  FX_BLEED,
  HOME_CARD,
  HOME_FX_CANVAS,
  HomeIcon,
  HomeSegmented,
  HomeStepper,
  lightInk,
  mixOklab,
  RollDigits,
  snapToStep,
  temperatureSymbol,
  toDisplayTemperature,
  withLight,
  type PathPoint,
  type PathSampler,
  type Point,
  type SegmentedOption,
  type TemperatureUnit,
} from "@/lib/lumesec/home";
import { clamp, smoothstep, TAU, type RGB } from "@/lib/lumesec/math";
import { prefersReducedMotion, useAnimationLoop, useReducedMotion } from "@/lib/lumesec/motion";
import { RollText } from "@/lib/lumesec/roll-text";
import { useControllableState } from "@/lib/lumesec/use-controllable-state";
import { cn } from "@/lib/utils";

/** Mode of a radiator valve: regulate to the target, open fully for a while, or stay closed. */
export type RadiatorMode = "auto" | "boost" | "off";

/** Props of `HomeRadiator`. Temperatures are in °C whatever the display unit. */
export interface HomeRadiatorProps extends Omit<React.ComponentProps<"div">, "defaultValue" | "onChange"> {
  /** Controlled target in °C. Use with `onValueChange`. Clamped to `min`-`max`. */
  value?: number;
  /** Initial target in °C when uncontrolled. Default 21. */
  defaultValue?: number;
  /** Called with the new target in °C on each step of the stepper: per click, per repeat while held and per key press. */
  onValueChange?: (value: number) => void;
  /** Measured room temperature in °C. Default 19.2. */
  currentTemperature?: number;
  /**
   * Valve opening reported by the device, 0-100. When omitted it is estimated: closed when off or with a window
   * open, fully open during Boost, otherwise `clamp((target - current) / 2, 0, 1)`.
   */
  valve?: number;
  /** Controlled mode. Use with `onModeChange`. */
  mode?: RadiatorMode;
  /** Initial mode when uncontrolled. Default `"auto"`. */
  defaultMode?: RadiatorMode;
  /** Called when a mode is picked, and with `"auto"` when Boost runs out. */
  onModeChange?: (mode: RadiatorMode) => void;
  /** A window in the room is open: the valve pauses, the Boost countdown stops and a cold draft runs across the fins. */
  windowOpen?: boolean;
  /** Length of Boost in seconds. Default 300. */
  boostSeconds?: number;
  /** Number of fins, 6 to 16. Default 10. At most 8 are drawn when the drawing is narrower than 300px. */
  fins?: number;
  /** Lowest target in °C. Default 5. */
  min?: number;
  /** Highest target in °C. Default 30. */
  max?: number;
  /** Step of the target in the display unit. Default 0.5. */
  step?: number;
  /** Display unit, `"C"` or `"F"`. Values stay in Celsius. Default `"C"`. */
  unit?: TemperatureUnit;
  /** Battery level of the valve in percent. `null` hides the chip. Default 68. */
  battery?: number | null;
  /** Heading, and the accessible name of the group. Default "Bedroom radiator". */
  label?: string;
  /** Locale for numbers. Default `"en-US"`. */
  locale?: string;
  /** Dims the stepper and the mode control and ignores their input. The drawing keeps running. */
  disabled?: boolean;
}

/**
 * The valve opening, 0-100, that `HomeRadiator` assumes when the device does not report one: closed when the mode is
 * off or a window is open, fully open during Boost, otherwise proportional to how far the room is below the target
 * (fully open 2 °C below it). A simulation can use it to drive the room temperature, as the demo does.
 */
export function estimateRadiatorValve(mode: RadiatorMode, currentTemperature: number, target: number, windowOpen = false): number {
  if (mode === "off" || windowOpen) return 0;
  if (mode === "boost") return 100;
  const gap = finiteOr(target, 21) - finiteOr(currentTemperature, 19.2);
  return Math.round(clamp(gap / 2, 0, 1) * 100);
}

/**
 * A thermostatic radiator valve and the radiator it controls. Opening the valve lets hot water in at the inlet: it
 * runs up the supply pipe, and the fins warm one after another from that side, each filling from the top with a
 * jittered front, hotter at the top than at the bottom. Warm air rises from the hot fins. Closing the valve lets them
 * cool slowly. With a window open the valve pauses and a cold draft streams across the fins past both edges of the
 * card. Boost opens the valve fully and counts down on a ring around the valve head.
 *
 * @example
 * <HomeRadiator defaultValue={21} currentTemperature={19.4} onValueChange={(target) => save(target)} />
 */
export function HomeRadiator({
  value,
  defaultValue = 21,
  onValueChange,
  currentTemperature = 19.2,
  valve,
  mode,
  defaultMode = "auto",
  onModeChange,
  windowOpen = false,
  boostSeconds = 300,
  fins = 10,
  min = 5,
  max = 30,
  step = 0.5,
  unit = "C",
  battery = 68,
  label = "Bedroom radiator",
  locale = "en-US",
  disabled = false,
  className,
  ...props
}: HomeRadiatorProps) {
  const low = finiteOr(min, 5);
  const high = Math.max(low + 1, finiteOr(max, 30));
  const displayUnit: TemperatureUnit = unit === "F" ? "F" : "C";
  const stepSize = Number.isFinite(step) && step > 0 ? step : 0.5;
  const digits = stepDigits(stepSize);
  const finCount = Math.round(finiteOr(fins, 10, MIN_FINS, MAX_FINS));
  const boostTotal = Math.max(1, Math.ceil(finiteOr(boostSeconds, 300, 1)));
  const clampTarget = (celsius: number) => clamp(finiteOr(celsius, 21), low, high);

  const [target, setTarget] = useControllableState<number>({
    value: value === undefined ? undefined : clampTarget(value),
    defaultValue: clampTarget(defaultValue),
    onChange: onValueChange,
  });
  const [currentMode, setMode] = useControllableState<RadiatorMode>({ value: mode, defaultValue: defaultMode, onChange: onModeChange });
  const room = finiteOr(currentTemperature, 19.2);
  const isBoost = currentMode === "boost";
  const valveFraction =
    valve === undefined ? estimateRadiatorValve(currentMode, room, target, windowOpen) / 100 : finiteOr(valve, 0, 0, 100) / 100;
  const status = radiatorStatus(currentMode, windowOpen, valveFraction);
  const reducedMotion = useReducedMotion();

  // The status line rolls up toward Boost and down toward Off.
  const [statusRoll, setStatusRoll] = React.useState<{ status: RadiatorStatus; direction: 1 | -1 }>({ status, direction: 1 });
  if (statusRoll.status !== status) {
    setStatusRoll({ status, direction: STATUS_RANK[status] >= STATUS_RANK[statusRoll.status] ? 1 : -1 });
  }

  // Whole seconds of Boost left, for the countdown. Starting Boost, or changing its length, starts it over.
  const [boostLeft, setBoostLeft] = React.useState(boostTotal);
  const boostKey = isBoost ? boostTotal : -1;
  const [boostShownKey, setBoostShownKey] = React.useState(boostKey);
  if (boostShownKey !== boostKey) {
    setBoostShownKey(boostKey);
    setBoostLeft(boostTotal);
  }

  const labelId = React.useId();
  const symbol = temperatureSymbol(displayUnit);
  const displayLow = toDisplayTemperature(low, displayUnit);
  const displayHigh = toDisplayTemperature(high, displayUnit);
  const displayTarget = toDisplayTemperature(target, displayUnit);
  const roomText = formatTemperature(room, displayUnit, { locale });
  const percentText = formatNumber(Math.round(valveFraction * 100), 0, locale);
  const countdown = formatCountdown(boostLeft);
  const off = currentMode === "off";

  const stageRef = React.useRef<HTMLDivElement>(null);
  const canvasRef = React.useRef<HTMLCanvasElement>(null);
  const fxRef = React.useRef<HTMLCanvasElement>(null);
  const scaleArcRef = React.useRef<SVGCircleElement>(null);
  const ringRef = React.useRef<SVGRectElement>(null);
  const motion = React.useRef(createMotion(valveFraction));
  const geometry = React.useRef<RadiatorGeometry | null>(null);
  const batch = React.useRef<DotBatch | null>(null);
  const boostClock = React.useRef<BoostClock>({ left: boostTotal, total: boostTotal, at: 0, running: false });
  // The server markup draws the scale arc and the Boost ring from these; the loop moves them from there.
  const [origins] = React.useState(() => ({
    scale: (1 - valveFraction).toFixed(3),
    ring: (1 - clamp(boostLeft / boostTotal, 0, 1)).toFixed(4),
  }));

  const loop = useAnimationLoop(stageRef, frame);
  const colors = usePalette(stageRef, RADIATOR_COLORS, () => loop.kick());
  const surface = useCanvas(canvasRef, (next) => {
    geometry.current = buildGeometry(next.width, next.height, finCount);
    loop.kick();
  });
  const fx = useCanvas(fxRef, () => loop.kick());

  React.useEffect(() => {
    const current = surface.current;
    if (current) geometry.current = buildGeometry(current.width, current.height, finCount);
    loop.kick();
  }, [finCount, surface, loop]);

  React.useEffect(() => {
    const state = motion.current;
    state.valveGoal = valveFraction;
    state.windowOpen = windowOpen;
    loop.kick();
  }, [valveFraction, windowOpen, loop]);

  // The ambient flow stops with reduced motion; restart the loop when that changes.
  React.useEffect(() => {
    loop.kick();
  }, [reducedMotion, loop]);

  // Starting Boost, or changing its length, resets the clock the countdown and the ring read.
  React.useEffect(() => {
    const clock = boostClock.current;
    clock.total = boostTotal;
    clock.left = boostTotal;
    clock.at = performance.now();
    loop.kick();
  }, [isBoost, boostTotal, loop]);

  // Boost counts down while it runs and stops while a window is open. When it runs out the mode returns to Auto.
  const boostRunning = isBoost && !windowOpen;
  React.useEffect(() => {
    if (!boostRunning) return;
    const clock = boostClock.current;
    const settle = () => {
      const now = performance.now();
      clock.left = Math.max(0, clock.left - (now - clock.at) / 1000);
      clock.at = now;
    };
    clock.at = performance.now();
    clock.running = true;
    loop.kick();
    const id = window.setInterval(() => {
      settle();
      setBoostLeft(Math.ceil(clock.left - 1e-6));
      loop.kick();
      if (clock.left <= 0) {
        window.clearInterval(id);
        clock.running = false;
        setMode("auto");
      }
    }, BOOST_TICK_MS);
    return () => {
      window.clearInterval(id);
      if (clock.running) settle();
      clock.running = false;
    };
  }, [boostRunning, loop, setMode]);

  function frame(time: number, delta: number) {
    const state = motion.current;
    const reduced = prefersReducedMotion();
    const palette = colors.current;
    if (palette && state.inksFrom !== palette) {
      state.inks = buildInks(palette);
      state.inksFrom = palette;
    }
    const inks = state.inks;
    const layout = geometry.current;
    const changing = stepThermal(state, layout ? layout.fins.length : 0, delta, reduced);

    // The scale on the valve head follows the eased opening; the Boost ring empties as the time runs out.
    const scaleOffset = (1 - clamp(state.opening, 0, 1)).toFixed(3);
    const scaleArc = scaleArcRef.current;
    if (scaleArc && scaleOffset !== state.scaleKey) {
      state.scaleKey = scaleOffset;
      scaleArc.style.strokeDashoffset = scaleOffset;
    }
    const clock = boostClock.current;
    const left = clock.running ? Math.max(0, clock.left - (time * 1000 - clock.at) / 1000) : clock.left;
    const ringOffset = (1 - clamp(left / clock.total, 0, 1)).toFixed(4);
    const ring = ringRef.current;
    if (ring && ringOffset !== state.ringKey) {
      state.ringKey = ringOffset;
      ring.style.strokeDashoffset = ringOffset;
    }

    const current = surface.current;
    if (current && layout && inks) paintRadiator(current.context, layout, inks, state, time, reduced, (batch.current ??= new DotBatch()));
    const fxSurface = fx.current;
    const particles = fxSurface && layout && inks ? stepEffects(fxSurface, layout, inks, state, delta, reduced) : false;

    const flowing = !reduced && state.opening > OPEN_EPSILON; // water in the pipes and the shimmer in the fins
    return changing || flowing || particles || (clock.running && !reduced);
  }

  /** Commits a target given in the display unit, as °C. The ends map exactly onto `min` and `max`. */
  function commitDisplay(display: number) {
    const celsius = display <= displayLow ? low : display >= displayHigh ? high : fromDisplayTemperature(display, displayUnit);
    setTarget(Number(celsius.toFixed(4)));
  }

  // PageUp and PageDown move the target by 2 degrees; the stepper's own handler would move it by ten steps.
  function handlePageKeys(event: React.KeyboardEvent<HTMLDivElement>) {
    if (event.key !== "PageUp" && event.key !== "PageDown") return;
    event.preventDefault();
    event.stopPropagation();
    if (disabled) return;
    const page = Math.max(stepSize, Math.round(PAGE_DEGREES / stepSize) * stepSize);
    const next = displayTarget + (event.key === "PageUp" ? page : -page);
    commitDisplay(clamp(snapToStep(next, stepSize, displayLow), displayLow, displayHigh));
  }

  return (
    <div
      data-slot="home-radiator"
      role="group"
      aria-labelledby={labelId}
      data-status={status}
      data-mode={currentMode}
      data-disabled={disabled ? "" : undefined}
      className={cn(
        HOME_CARD,
        "isolate grid w-full max-w-[380px] min-w-0 gap-3 p-4 text-foreground select-none [-webkit-tap-highlight-color:transparent]",
        className,
      )}
      {...props}
    >
      <div className="flex min-w-0 items-start justify-between gap-3">
        <div className="grid min-w-0">
          <span id={labelId} className="truncate text-[13.5px] leading-5 font-medium text-foreground">
            {label}
          </span>
          <span aria-hidden="true" className="flex h-4 min-w-0 items-center gap-1 text-[12px] leading-4 whitespace-nowrap">
            <RollText
              text={STATUS_TEXT[status]}
              direction={statusRoll.direction}
              className={cn("font-medium transition-colors duration-300 motion-reduce:transition-none", STATUS_TONE[status])}
            />
            {status === "boost" ? (
              <>
                <span className="text-muted-foreground">·</span>
                <RollDigits value={countdown} className="font-mono text-[11.5px] text-muted-foreground" />
              </>
            ) : null}
          </span>
        </div>
        {battery !== null ? <BatteryChip level={battery} locale={locale} className="mt-px" /> : null}
      </div>

      <span aria-live="polite" className="sr-only">
        {`${label}: ${STATUS_TEXT[status]}`}
      </span>
      {status === "boost" ? <span className="sr-only">{`Boost ends in ${countdown}`}</span> : null}

      <div ref={stageRef} className="relative h-[150px] min-w-0">
        <canvas ref={canvasRef} aria-hidden="true" className="absolute inset-0 block size-full" />
        <canvas ref={fxRef} aria-hidden="true" className={cn(HOME_FX_CANVAS, "z-[1]")} />

        <div className="absolute top-1 left-0 z-[2] h-[58px] w-[38px]">
          <svg
            aria-hidden="true"
            viewBox="0 0 48 68"
            className={cn(
              "pointer-events-none absolute -top-[5px] -left-[5px] h-[68px] w-[48px] overflow-visible transition-opacity duration-300 motion-reduce:transition-none",
              isBoost ? "opacity-100" : "opacity-0",
            )}
          >
            <rect
              x="1"
              y="1"
              width="46"
              height="66"
              rx="14"
              fill="none"
              strokeWidth="2"
              className="stroke-[color-mix(in_srgb,var(--lumesec)_18%,transparent)]"
            />
            <rect
              ref={ringRef}
              x="1"
              y="1"
              width="46"
              height="66"
              rx="14"
              fill="none"
              strokeWidth="2"
              pathLength={1}
              strokeDasharray="1"
              strokeDashoffset={origins.ring}
              className={cn("transition-[stroke] duration-300", windowOpen ? "stroke-muted-foreground" : "stroke-lumesec")}
            />
          </svg>
          <div className="relative flex h-full w-full flex-col items-center rounded-[10px] border border-border bg-muted pt-1 pb-1.5">
            <svg aria-hidden="true" viewBox="0 0 24 24" className="size-[22px] shrink-0 -rotate-90">
              <circle cx="12" cy="12" r="8" fill="none" strokeWidth="2" className="stroke-[color-mix(in_srgb,var(--muted-foreground)_28%,transparent)]" />
              <circle
                ref={scaleArcRef}
                cx="12"
                cy="12"
                r="8"
                fill="none"
                strokeWidth="2"
                pathLength={1}
                strokeDasharray="1"
                strokeDashoffset={origins.scale}
                className={cn("transition-[stroke] duration-300", off ? "stroke-muted-foreground" : "stroke-lumesec")}
              />
              <circle cx="12" cy="12" r="1.5" className="fill-muted-foreground" />
            </svg>
            <span aria-hidden="true" className="mt-1 grid w-[22px] gap-[3px]">
              <span className="h-px bg-[color-mix(in_srgb,var(--muted-foreground)_30%,transparent)]" />
              <span className="h-px bg-[color-mix(in_srgb,var(--muted-foreground)_30%,transparent)]" />
              <span className="h-px bg-[color-mix(in_srgb,var(--muted-foreground)_30%,transparent)]" />
            </span>
            <span className="mt-auto flex items-baseline font-mono text-[11px] leading-none text-foreground tabular-nums">
              <span className="sr-only">Valve </span>
              <RollDigits value={percentText} />
              <span className="ml-px text-[10px] text-muted-foreground">%</span>
              <span className="sr-only"> open</span>
            </span>
          </div>
        </div>
      </div>

      <div className="flex min-w-0 items-end justify-between gap-3">
        <div className="grid min-w-0 gap-1">
          <span aria-hidden="true" className="text-[12px] leading-4 text-muted-foreground">
            Target
          </span>
          <HomeStepper
            label={`${label} target`}
            value={displayTarget}
            min={displayLow}
            max={displayHigh}
            step={stepSize}
            onValueChange={commitDisplay}
            valueText={(next) => `${formatNumber(next, digits, locale)} ${symbol}`}
            decrementLabel="Lower target"
            incrementLabel="Raise target"
            disabled={disabled}
            onKeyDownCapture={handlePageKeys}
            className="relative z-[3] -ml-0.5"
          >
            {(next) => (
              <span
                className={cn(
                  "flex items-start text-[28px] leading-none font-semibold tracking-[-0.02em] transition-colors duration-300",
                  off ? "text-muted-foreground" : "text-foreground",
                )}
              >
                <RollDigits value={formatNumber(next, digits, locale)} />
                <span className="mt-[3px] ml-0.5 text-[14px] leading-none font-medium tracking-normal text-muted-foreground">{symbol}</span>
              </span>
            )}
          </HomeStepper>
        </div>
        <div className="grid shrink-0 justify-items-end gap-1 text-right">
          <span className="text-[12px] leading-4 text-muted-foreground">Room</span>
          <span className="flex h-9 items-center gap-1 font-mono text-[15px] leading-none text-foreground tabular-nums">
            <RollDigits value={roomText} />
            <span className="text-[12px] text-muted-foreground">{symbol}</span>
          </span>
        </div>
      </div>

      <HomeSegmented
        label={`${label} mode`}
        value={currentMode}
        defaultValue={defaultMode}
        onValueChange={setMode}
        options={MODE_OPTIONS}
        disabled={disabled}
        className="relative z-[3]"
      />
    </div>
  );
}

/* Constants ------------------------------------------------------------------------------------------- */

/** What the card says the radiator is doing. */
type RadiatorStatus = "heating" | "holding" | "paused" | "boost" | "off";

const STATUS_TEXT: Record<RadiatorStatus, string> = {
  heating: "Heating",
  holding: "Holding",
  paused: "Paused · window open",
  boost: "Boost",
  off: "Off",
};
/** Order for the roll direction of the status line. */
const STATUS_RANK: Record<RadiatorStatus, number> = { off: 0, paused: 1, holding: 2, heating: 3, boost: 4 };
const STATUS_TONE: Record<RadiatorStatus, string> = {
  heating: "text-lumesec-warning",
  holding: "text-muted-foreground",
  paused: "text-lumesec-info",
  boost: "text-lumesec",
  off: "text-muted-foreground",
};

const MODE_OPTIONS: readonly SegmentedOption<RadiatorMode>[] = [
  { value: "auto", label: "Auto", icon: <HomeIcon name="thermostat" /> },
  { value: "boost", label: "Boost", icon: <HomeIcon name="flame" /> },
  { value: "off", label: "Off", icon: <HomeIcon name="power" /> },
];

const MIN_FINS = 6;
const MAX_FINS = 16;

// Geometry in CSS pixels, inside the 150px stage
/** The valve head (DOM) sits at the left, centred on the corner where the supply pipe turns into the inlet. */
const HEAD_TOP = 4;
const HEAD_HEIGHT = 58;
const HEAD_WIDTH = 38;
const PIPE_X = 19;
/** Space between the valve head and the first fin; the inlet pipe shows here. */
const RADIATOR_GAP = 14;
/** Room for the return pipe on the right. */
const RIGHT_MARGIN = 14;
const RETURN_INSET = 7;
/** The radiator starts below a band where the warm air rises, and ends above the floor the pipes run into. */
const RADIATOR_TOP = 22;
const RADIATOR_BOTTOM = 8;
/** The manifolds run 8px inside the top and bottom of the fins; the top one meets the inlet at the head's centre. */
const MANIFOLD_INSET = 8;
const PIPE_WIDTH = 6;
const FIN_GAP = 4;
const FIN_RADIUS = 5;
/** Below this stage width at most `NARROW_FINS` fins are drawn, so each stays wide enough for its dots. */
const NARROW_STAGE = 300;
const NARROW_FINS = 8;
const DOT_PITCH = 4;
const DOT_SIZE = 2;
const DOT_INSET = 4;
const COLD_ALPHA = 0.22;

// Heat model
/** At or below this opening the valve counts as closed (1 % already counts as open). */
const OPEN_EPSILON = 0.005;
/** Half-life of the valve motor, in seconds. */
const OPEN_HALF_LIFE = 0.3;
/** Fin i is reached i × 0.35 s / max(opening, 0.15) after the valve opens. */
const FIN_DELAY = 0.35;
const MIN_FLOW = 0.15;
/** Each fin further from the inlet settles 6 % cooler. */
const FIN_FALLOFF = 0.06;
/** Time constants in seconds: fins warm quickly and cool slowly, faster in a draft. */
const HEAT_RISE_TAU = 1.2;
const HEAT_FALL_TAU = 6;
const DRAFT_FALL_TAU = 3.5;
/** Seconds for hot water to fill a fin from top to bottom. */
const FILL_SECONDS = 0.9;
/** Width of the brighter front of incoming water, as a share of the fin's height. */
const FRONT_WIDTH = 0.12;
/** With the valve closed the hot front falls back across all fins in this many seconds, so a reopening sweeps again. */
const RETREAT_SECONDS = 8;
/** Brightness wave of the water moving down inside open fins. */
const SHIMMER = 0.18;
/** Temperature levels in the colour table. */
const HEAT_LEVELS = 32;
/** Above this temperature the dots mix toward the hot ink, by at most `HOT_MIX`. */
const HOT_FROM = 0.8;
const HOT_MIX = 0.3;
/** Water dots in the pipes: spacing in px and speed in px/s at a fully open valve. */
const WATER_SPACING = 9;
const WATER_SPEED = 60;

// Effects
/** Warm air rises from fins hotter than this, about four dots a second. */
const AIR_HEAT = 0.5;
const AIR_RATE = 4;
const AIR_MAX = 24;
const AIR_ALPHA = 0.55;
const AIR_SWAY = 3;
/** Warm air has faded out this far above the stage, before it reaches the header text. */
const AIR_CEILING = 12;
const DRAFT_COUNT = 20;
const DRAFT_SPEED = 60;
const DRAFT_ALPHA = 0.8;
/** The draft keeps this far inside the top and bottom of the fins. */
const DRAFT_MARGIN = 8;
/** Distance over which the draft fades in and out at the edges of the effects canvas. */
const DRAFT_EDGE = 30;

const BOOST_TICK_MS = 200;
/** PageUp and PageDown move the target by this much in the display unit. */
const PAGE_DEGREES = 2;

const RADIATOR_COLORS = {
  foreground: ["--foreground", "#09090b"],
  muted: ["--muted-foreground", "#71717b"],
  track: ["--muted", "#f4f4f5"],
  border: ["--border", "#e4e4e7"],
  card: ["--card", "#ffffff"],
  glint: ["--lumesec-glint", "#c9bdff"],
  warning: ["--lumesec-warning", "#d97706"],
  info: ["--lumesec-info", "#1e40af"],
} as const satisfies Record<string, ColorToken>;

type RadiatorPalette = Palette<keyof typeof RADIATOR_COLORS>;

/** Scratch values for the loop, so a frame allocates no arrays per tick. */
const MIX: RGB = [0, 0, 0];
const POINT: PathPoint = { x: 0, y: 0, angle: 0 };
const HOT_FINS = new Uint8Array(MAX_FINS);

/* Values ---------------------------------------------------------------------------------------------- */

function radiatorStatus(mode: RadiatorMode, windowOpen: boolean, opening: number): RadiatorStatus {
  if (mode === "off") return "off";
  if (windowOpen) return "paused";
  if (mode === "boost") return "boost";
  return opening > OPEN_EPSILON ? "heating" : "holding";
}

/** Decimals needed to print multiples of `step`, at most 2. */
function stepDigits(step: number): number {
  for (let digits = 0; digits < 2; digits++) {
    const scaled = step * Math.pow(10, digits);
    if (Math.abs(scaled - Math.round(scaled)) < 1e-9) return digits;
  }
  return 2;
}

const rgbCss = (color: RGB) => `rgb(${color[0] | 0},${color[1] | 0},${color[2] | 0})`;

function mixInto(out: RGB, from: RGB, to: RGB, t: number): RGB {
  out[0] = from[0] + (to[0] - from[0]) * t;
  out[1] = from[1] + (to[1] - from[1]) * t;
  out[2] = from[2] + (to[2] - from[2]) * t;
  return out;
}

/* Motion state ---------------------------------------------------------------------------------------- */

/** The Boost countdown: seconds left as of `at` (a `performance.now()` time), and whether it is running. */
interface BoostClock {
  left: number;
  total: number;
  at: number;
  running: boolean;
}

/** A dot of warm air rising from a fin. */
interface Mote {
  /** Start x in effects-canvas px; the sway is added when drawing. */
  x: number;
  y: number;
  /** Rise speed in px per second. */
  speed: number;
  age: number;
  life: number;
  phase: number;
  size: number;
}

/** A dot of the cold draft, streaming right to left. */
interface DraftDot {
  x: number;
  /** Centre line of its wobble, in effects-canvas px. */
  baseY: number;
  speed: number;
  phase: number;
  amplitude: number;
  size: number;
  age: number;
}

/** Everything the animation loop mutates. Lives in a ref, never in React state. */
interface RadiatorMotion {
  /** The valve opening the device commands, 0-1. */
  valveGoal: number;
  /** The opening the water sees, eased toward `valveGoal` like a valve motor. */
  opening: number;
  /** How far the hot water has reached, in fins from the inlet: fin i is reached once `front >= i`. */
  front: number;
  /** Per fin: temperature (0-1) and how far hot water has filled it from the top (0-1). */
  heat: Float32Array;
  fill: Float32Array;
  windowOpen: boolean;
  /** Offset of the water dots along the pipes, in px. */
  water: number;
  air: Mote[];
  /** Fractional warm-air dots owed by the spawn rate. */
  airDue: number;
  draft: DraftDot[];
  /** Whether the effects canvas has something on it that needs clearing. */
  fxDirty: boolean;
  /** The values last written to the valve head, so the loop writes them only when they change. */
  scaleKey: string;
  ringKey: string;
  inks: RadiatorInks | null;
  /** The palette `inks` were built from. */
  inksFrom: RadiatorPalette | null;
}

/** A radiator whose valve is open at mount has been heating for a while: it starts warm, not with a sweep. */
function createMotion(opening: number): RadiatorMotion {
  const heat = new Float32Array(MAX_FINS);
  const fill = new Float32Array(MAX_FINS);
  const warm = opening > OPEN_EPSILON;
  for (let i = 0; i < MAX_FINS; i++) {
    heat[i] = warm ? opening * (1 - FIN_FALLOFF * i) : 0;
    fill[i] = warm ? 1 : 0;
  }
  return {
    valveGoal: opening,
    opening,
    front: warm ? MAX_FINS : 0,
    heat,
    fill,
    windowOpen: false,
    water: 0,
    air: [],
    airDue: 0,
    draft: [],
    fxDirty: false,
    scaleKey: "",
    ringKey: "",
    inks: null,
    inksFrom: null,
  };
}

/**
 * One step of the heat model: the valve eases toward its goal, the hot front advances from the inlet (faster the
 * wider the valve), reached fins warm toward `opening × (1 - 0.06 i)` and fill from the top, and fins cool slowly
 * when the water stops. Returns whether anything is still changing.
 */
function stepThermal(state: RadiatorMotion, count: number, delta: number, reduced: boolean): boolean {
  let changing = false;
  if (reduced) {
    state.opening = state.valveGoal;
  } else {
    state.opening = approach(state.opening, state.valveGoal, delta, OPEN_HALF_LIFE);
    if (Math.abs(state.opening - state.valveGoal) < 0.001) state.opening = state.valveGoal;
    else changing = true;
  }
  const open = state.opening > OPEN_EPSILON;

  if (reduced) {
    state.front = open ? MAX_FINS : 0;
  } else if (open) {
    if (state.front < count) {
      state.front = Math.min(count, state.front + (delta * Math.max(state.opening, MIN_FLOW)) / FIN_DELAY);
      changing = true;
    }
  } else if (state.front > 0) {
    state.front = Math.max(0, Math.min(state.front, count) - (delta * count) / RETREAT_SECONDS);
    changing = true;
  }

  const fallTau = state.windowOpen ? DRAFT_FALL_TAU : HEAT_FALL_TAU;
  for (let i = 0; i < count; i++) {
    const reached = state.front >= i;
    const goal = reached ? state.opening * (1 - FIN_FALLOFF * i) : 0;
    let heat = state.heat[i];
    if (reduced) {
      heat = goal;
    } else {
      heat = goal + (heat - goal) * Math.exp(-delta / (goal > heat ? HEAT_RISE_TAU : fallTau));
      if (Math.abs(heat - goal) < 0.003) heat = goal;
      else changing = true;
    }
    state.heat[i] = heat;

    let fill = state.fill[i];
    if (reached && open) {
      if (fill < 1) {
        fill = reduced ? 1 : Math.min(1, fill + delta / FILL_SECONDS);
        if (fill < 1) changing = true;
      }
    } else if (heat < 0.03) {
      // a cold fin fills from the top again when the water comes back
      fill = 0;
    }
    state.fill[i] = fill;
  }

  if (!reduced && open) state.water = (state.water + delta * WATER_SPEED * state.opening) % WATER_SPACING;
  return changing;
}

/* Drawing --------------------------------------------------------------------------------------------- */

/** The dot lattice inside one fin, in stage px, with each dot's height in the fin (0 top, 1 bottom). */
interface FinDots {
  count: number;
  x: Float32Array;
  y: Float32Array;
  yNorm: Float32Array;
  jitter: Float32Array;
  phase: Float32Array;
}

interface Fin {
  left: number;
  width: number;
  dots: FinDots;
}

/** The radiator's layout in CSS px, rebuilt on resize and when `fins` changes. */
interface RadiatorGeometry {
  width: number;
  height: number;
  left: number;
  right: number;
  top: number;
  bottom: number;
  fins: Fin[];
  /** Supply: up from the floor behind the valve head, then right into the top manifold. */
  inlet: PathSampler;
  /** Return: out of the bottom manifold at the right, then down to the floor. */
  outlet: PathSampler;
  /** Every pipe and manifold as a polyline, stroked as one tube. */
  pipes: Point[][];
}

/** The colours of a frame, resolved once per theme. */
interface RadiatorInks {
  dark: boolean;
  cold: RGB;
  border: RGB;
  warm: RGB;
  /** Water on its way back: between the muted text colour and the warm one. */
  returnWater: RGB;
  mutedStyle: string;
  borderStyle: string;
  trackStyle: string;
  cardStyle: string;
  warmStyle: string;
  infoStyle: string;
  /** Dot colour by temperature, `HEAT_LEVELS + 1` entries from cold to hot. */
  levels: RGB[];
}

function buildInks(palette: RadiatorPalette): RadiatorInks {
  // the hottest dots go white-hot on dark themes and deeper, more saturated amber on light ones
  const hot = palette.dark ? palette.glint : lightInk(palette.warning, palette, 0.3);
  const levels: RGB[] = [];
  for (let k = 0; k <= HEAT_LEVELS; k++) {
    const t = k / HEAT_LEVELS;
    const base = mixOklab(palette.muted, palette.warning, t);
    levels.push(mixOklab(base, hot, smoothstep(HOT_FROM, 1, t) * HOT_MIX));
  }
  return {
    dark: palette.dark,
    cold: palette.muted,
    border: palette.border,
    warm: palette.warning,
    returnWater: mixOklab(palette.muted, palette.warning, 0.4),
    mutedStyle: rgbCss(palette.muted),
    borderStyle: rgbCss(palette.border),
    trackStyle: rgbCss(palette.track),
    cardStyle: rgbCss(palette.card),
    warmStyle: rgbCss(palette.warning),
    infoStyle: rgbCss(palette.info),
    levels,
  };
}

function buildGeometry(width: number, height: number, finCount: number): RadiatorGeometry {
  const drawn = width < NARROW_STAGE ? Math.min(finCount, NARROW_FINS) : finCount;
  const left = HEAD_WIDTH + RADIATOR_GAP;
  const right = Math.max(left + drawn * (FIN_GAP + 4), width - RIGHT_MARGIN);
  const top = RADIATOR_TOP;
  const bottom = Math.max(top + 40, height - RADIATOR_BOTTOM);
  const pitch = (right - left + FIN_GAP) / drawn;
  const fins: Fin[] = [];
  for (let i = 0; i < drawn; i++) {
    // whole pixels, so every hairline is crisp
    const finLeft = Math.round(left + i * pitch);
    const finWidth = Math.max(4, Math.round(left + (i + 1) * pitch - FIN_GAP) - finLeft);
    fins.push({ left: finLeft, width: finWidth, dots: finDots(finLeft, top, finWidth, bottom - top, i) });
  }
  const topPipe = top + MANIFOLD_INSET + PIPE_WIDTH / 2;
  const bottomPipe = bottom - MANIFOLD_INSET - PIPE_WIDTH / 2;
  const returnX = width - RETURN_INSET;
  const inletPoints: Point[] = [
    { x: PIPE_X, y: height + PIPE_WIDTH },
    { x: PIPE_X, y: topPipe },
    { x: left + 2, y: topPipe },
  ];
  const outletPoints: Point[] = [
    { x: right - 2, y: bottomPipe },
    { x: returnX, y: bottomPipe },
    { x: returnX, y: height + PIPE_WIDTH },
  ];
  return {
    width,
    height,
    left,
    right,
    top,
    bottom,
    fins,
    inlet: createPathSampler(inletPoints),
    outlet: createPathSampler(outletPoints),
    pipes: [
      inletPoints,
      outletPoints,
      [
        { x: left, y: topPipe },
        { x: right, y: topPipe },
      ],
      [
        { x: left, y: bottomPipe },
        { x: right, y: bottomPipe },
      ],
    ],
  };
}

/** A pitch-4 lattice of 2px dots inside a fin, on whole pixels, with a different jitter per fin. */
function finDots(left: number, top: number, width: number, height: number, index: number): FinDots {
  const lattice = createLattice(width, height, { pitch: DOT_PITCH, inset: DOT_INSET, seed: index + 1 });
  const count = lattice.count;
  let minY = Infinity;
  let maxY = -Infinity;
  for (let k = 0; k < count; k++) {
    minY = Math.min(minY, lattice.y[k]);
    maxY = Math.max(maxY, lattice.y[k]);
  }
  const span = Math.max(1, maxY - minY);
  const x = new Float32Array(count);
  const y = new Float32Array(count);
  const yNorm = new Float32Array(count);
  for (let k = 0; k < count; k++) {
    x[k] = Math.round(left + lattice.x[k]);
    y[k] = Math.round(top + lattice.y[k]);
    yNorm[k] = (lattice.y[k] - minY) / span;
  }
  return { count, x, y, yNorm, jitter: lattice.jitter, phase: lattice.phase };
}

/** Water dots stepping along a pipe on whole pixels. */
function drawWater(context: CanvasRenderingContext2D, path: PathSampler, offset: number, color: RGB, alpha: number) {
  context.globalAlpha = clamp(alpha, 0, 1);
  context.fillStyle = rgbCss(color);
  for (let distance = offset; distance <= path.length; distance += WATER_SPACING) {
    path.at(distance, POINT);
    context.fillRect(Math.round(POINT.x) - DOT_SIZE / 2, Math.round(POINT.y) - DOT_SIZE / 2, DOT_SIZE, DOT_SIZE);
  }
  context.globalAlpha = 1;
}

/**
 * The radiator: pipes and manifolds as hairline tubes, the water in them, the fins, a soft glow in hot fins on dark
 * themes, and the dot lattice in each fin. A dot is lit where the fin's fill has passed it (top first, with a jittered
 * front) and takes the fin's heat, cooler toward the bottom; the rest stay cold grey.
 */
function paintRadiator(
  context: CanvasRenderingContext2D,
  layout: RadiatorGeometry,
  inks: RadiatorInks,
  state: RadiatorMotion,
  time: number,
  reduced: boolean,
  batch: DotBatch,
) {
  const { width, height, top, bottom, fins } = layout;
  context.clearRect(0, 0, width, height);

  // Tubes: every border first, then every bore, so joints between pipes and manifolds stay open.
  context.lineJoin = "round";
  context.lineCap = "butt";
  context.beginPath();
  for (const pipe of layout.pipes) {
    context.moveTo(pipe[0].x, pipe[0].y);
    for (let i = 1; i < pipe.length; i++) context.lineTo(pipe[i].x, pipe[i].y);
  }
  context.lineWidth = PIPE_WIDTH;
  context.strokeStyle = inks.borderStyle;
  context.stroke();
  context.lineWidth = PIPE_WIDTH - 2;
  context.strokeStyle = inks.trackStyle;
  context.stroke();

  const opening = state.opening;
  if (opening > OPEN_EPSILON) {
    if (reduced) {
      drawChevrons(context, layout.inlet, { color: inks.warm, alpha: 0.75, spacing: 14, size: 2.5 });
      drawChevrons(context, layout.outlet, { color: inks.returnWater, alpha: 0.6, spacing: 14, size: 2.5 });
    } else {
      withLight(context, inks.dark, () => {
        drawWater(context, layout.inlet, state.water, inks.warm, 0.4 + 0.5 * opening);
        drawWater(context, layout.outlet, state.water, inks.returnWater, 0.3 + 0.4 * opening);
      });
    }
  }

  // the nut under the valve head
  context.globalAlpha = 0.45;
  context.fillStyle = inks.mutedStyle;
  context.fillRect(PIPE_X - 6, HEAD_TOP + HEAD_HEIGHT, 12, 4);
  context.globalAlpha = 1;

  // Fins: filled with the card colour, so the manifolds show only in the gaps, with a border that warms with them.
  const finHeight = bottom - top;
  context.lineWidth = 1;
  context.fillStyle = inks.cardStyle;
  for (let i = 0; i < fins.length; i++) {
    const fin = fins[i];
    roundRectPath(context, fin.left + 0.5, top + 0.5, fin.width - 1, finHeight - 1, Math.max(0, Math.min(FIN_RADIUS, fin.width / 2 - 1)));
    context.fill();
    context.strokeStyle = rgbCss(mixInto(MIX, inks.border, inks.warm, clamp(state.heat[i], 0, 1) * 0.5));
    context.stroke();
  }

  if (inks.dark) {
    withLight(context, true, () => {
      for (let i = 0; i < fins.length; i++) {
        const heat = state.heat[i];
        if (heat < 0.05) continue;
        const fin = fins[i];
        drawGlow(context, inks.warm, fin.left + fin.width / 2, top + finHeight * 0.32, Math.min(40, fin.width * 1.5), 0.16 * heat);
      }
    });
  }

  const shimmer = reduced ? 0 : SHIMMER * clamp(opening, 0, 1);
  for (let i = 0; i < fins.length; i++) {
    const dots = fins[i].dots;
    const heat = state.heat[i];
    const fill = state.fill[i];
    for (let k = 0; k < dots.count; k++) {
      const yNorm = dots.yNorm[k];
      const threshold = yNorm * 0.8 + dots.jitter[k] * 0.2;
      if (heat < 0.01 || fill <= threshold) {
        batch.add(dots.x[k], dots.y[k], DOT_SIZE, inks.cold, COLD_ALPHA);
        continue;
      }
      // the front of the incoming water is hotter for a moment
      const front = fill < 1 ? Math.max(0, 1 - (fill - threshold) / FRONT_WIDTH) : 0;
      const temperature = Math.min(1, heat * (1 - 0.45 * yNorm) + front * 0.35 * heat);
      let alpha = 0.3 + 0.7 * temperature;
      // the water moves down inside the fin
      if (shimmer > 0) alpha *= 1 - shimmer * (0.5 + 0.5 * Math.sin(time * 2.4 - dots.y[k] * 0.14 + dots.phase[k] * 0.35));
      batch.add(dots.x[k], dots.y[k], DOT_SIZE, inks.levels[Math.round(temperature * HEAT_LEVELS)], alpha);
    }
  }
  withLight(context, inks.dark, () => batch.flush(context));
}

/** Warm air from the top of a hot fin, rising 14-24 px/s. */
function spawnAir(state: RadiatorMotion, layout: RadiatorGeometry, index: number) {
  if (state.air.length >= AIR_MAX) return;
  const fin = layout.fins[index];
  state.air.push({
    x: FX_BLEED + fin.left + fin.width * (0.2 + Math.random() * 0.6),
    y: FX_BLEED + layout.top - 2,
    speed: 14 + Math.random() * 10,
    age: 0,
    life: 1.6 + Math.random() * 0.6,
    phase: Math.random() * TAU,
    size: Math.random() < 0.4 ? 2 : 1.5,
  });
}

/**
 * A dot of the draft. While the window opens, dots start spread over the right of the canvas and fade in, so the
 * draft shows at once; later ones enter at the right edge.
 */
function spawnDraft(layout: RadiatorGeometry, fxWidth: number, entering: boolean): DraftDot {
  const band = Math.max(1, layout.bottom - layout.top - DRAFT_MARGIN * 2);
  return {
    x: entering ? fxWidth + Math.random() * 24 : fxWidth * (0.3 + Math.random() * 0.75),
    baseY: FX_BLEED + layout.top + DRAFT_MARGIN + Math.random() * band,
    speed: DRAFT_SPEED * (0.85 + Math.random() * 0.3),
    phase: Math.random() * TAU,
    amplitude: 2.5 + Math.random() * 2.5,
    size: Math.random() < 0.3 ? 2 : 1.5,
    age: 0,
  };
}

const draftY = (dot: DraftDot, x: number) => dot.baseY + Math.sin(x * 0.045 + dot.phase) * dot.amplitude;

/**
 * Spawns, moves and draws the warm air and the draft on the effects canvas, which reaches `FX_BLEED` px past the stage,
 * so the draft streams past both edges of the card. Warm air fades out before it reaches the header. Returns whether
 * any particle is alive.
 */
function stepEffects(surface: CanvasSurface, layout: RadiatorGeometry, inks: RadiatorInks, state: RadiatorMotion, delta: number, reduced: boolean): boolean {
  const { context, width, height } = surface;
  if (reduced) {
    state.air.length = 0;
    state.draft.length = 0;
    state.airDue = 0;
  } else {
    const count = layout.fins.length;
    let hot = 0;
    for (let i = 0; i < count; i++) if (state.heat[i] > AIR_HEAT) HOT_FINS[hot++] = i;
    if (hot > 0) {
      // more warm air the more of the radiator is hot
      state.airDue += delta * AIR_RATE * (0.4 + (0.6 * hot) / count);
      for (; state.airDue >= 1; state.airDue--) spawnAir(state, layout, HOT_FINS[Math.floor(Math.random() * hot)]);
    } else {
      state.airDue = 0;
    }
    if (state.windowOpen) while (state.draft.length < DRAFT_COUNT) state.draft.push(spawnDraft(layout, width, false));
  }

  if (!state.air.length && !state.draft.length) {
    if (state.fxDirty) {
      context.clearRect(0, 0, width, height);
      state.fxDirty = false;
    }
    return false;
  }
  state.fxDirty = true;
  context.clearRect(0, 0, width, height);
  withLight(context, inks.dark, () => {
    context.fillStyle = inks.warmStyle;
    let kept = 0;
    for (let i = 0; i < state.air.length; i++) {
      const mote = state.air[i];
      mote.age += delta;
      mote.y -= mote.speed * delta;
      const stageY = mote.y - FX_BLEED;
      if (mote.age >= mote.life || stageY < -AIR_CEILING) continue;
      const sway = Math.sin(mote.age * 3 + mote.phase) * AIR_SWAY * Math.min(1, mote.age / 0.4);
      const fade = Math.min(1, mote.age / 0.2) * (1 - mote.age / mote.life) * smoothstep(-AIR_CEILING, layout.top, stageY);
      context.globalAlpha = AIR_ALPHA * fade;
      context.fillRect(mote.x + sway - mote.size / 2, mote.y - mote.size / 2, mote.size, mote.size);
      state.air[kept++] = mote;
    }
    state.air.length = kept;

    context.fillStyle = inks.infoStyle;
    kept = 0;
    for (let i = 0; i < state.draft.length; i++) {
      let dot = state.draft[i];
      dot.age += delta;
      dot.x -= dot.speed * delta;
      if (dot.x < -4) {
        // a dot that has crossed comes round again while the window stays open
        if (!state.windowOpen || reduced) continue;
        dot = spawnDraft(layout, width, true);
      }
      const alpha = DRAFT_ALPHA * Math.min(1, dot.age / 0.3) * clamp(dot.x / DRAFT_EDGE, 0, 1) * clamp((width - dot.x) / DRAFT_EDGE, 0, 1);
      if (alpha > 0.01) {
        const half = dot.size / 2;
        context.globalAlpha = alpha;
        context.fillRect(dot.x - half, draftY(dot, dot.x) - half, dot.size, dot.size);
        // a short tail shows which way it streams
        context.globalAlpha = alpha * 0.45;
        context.fillRect(dot.x + 3 - half, draftY(dot, dot.x + 3) - half, dot.size, dot.size);
        context.globalAlpha = alpha * 0.2;
        context.fillRect(dot.x + 6 - half, draftY(dot, dot.x + 6) - half, dot.size, dot.size);
      }
      state.draft[kept++] = dot;
    }
    state.draft.length = kept;
  });
  context.globalAlpha = 1;
  return state.air.length > 0 || state.draft.length > 0;
}
