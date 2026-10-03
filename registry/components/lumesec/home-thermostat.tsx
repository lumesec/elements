"use client";

import * as React from "react";

import { useCanvas, type CanvasSurface } from "@/lib/lumesec/canvas";
import { usePalette, type ColorToken, type Palette } from "@/lib/lumesec/color";
import {
  angleFromPointer,
  approach,
  bayer,
  DotBatch,
  drawGlow,
  finiteOr,
  formatDuration,
  formatNumber,
  formatTemperature,
  fromDisplayTemperature,
  FX_BLEED,
  HOME_CARD,
  HOME_FOCUS_RING,
  HOME_FX_CANVAS,
  HomeIcon,
  HomeSegmented,
  lightInk,
  mixOklab,
  RollDigits,
  snapToStep,
  temperatureSymbol,
  toDisplayTemperature,
  useDragGesture,
  withLight,
  type DragState,
  type SegmentedOption,
  type TemperatureUnit,
} from "@/lib/lumesec/home";
import { clamp, easeOutCubic, hash, smoothstep, TAU, type RGB } from "@/lib/lumesec/math";
import { prefersReducedMotion, springStep, useAnimationLoop } from "@/lib/lumesec/motion";
import { RollText } from "@/lib/lumesec/roll-text";
import { useControllableState } from "@/lib/lumesec/use-controllable-state";
import { cn } from "@/lib/utils";

/** Operating mode of a thermostat: heat only, cool only, either as needed, or off. */
export type ThermostatMode = "heat" | "cool" | "auto" | "off";

/** What the device is doing right now. */
export type ThermostatAction = "heating" | "cooling" | "idle";

/** Props of `HomeThermostat`. Temperatures are in °C whatever the display unit. */
export interface HomeThermostatProps extends Omit<React.ComponentProps<"div">, "defaultValue" | "onChange"> {
  /** Controlled target in °C. Use with `onValueChange`. Clamped to `min`-`max`. */
  value?: number;
  /** Initial target in °C when uncontrolled. Default 21.5. */
  defaultValue?: number;
  /** Called once per gesture with the new target in °C: on release of a drag and on each key press that changes it. */
  onValueChange?: (value: number) => void;
  /** Called while dragging, at each detent, and with the old target when Escape cancels the drag. */
  onValueInput?: (value: number) => void;
  /** Measured room temperature in °C. Default 20.4. */
  currentTemperature?: number;
  /** Lowest target in °C. Default 5. */
  min?: number;
  /** Highest target in °C. Default 30. */
  max?: number;
  /** Step of the target in the display unit. Default 0.5; use 1 with `unit="F"`. */
  step?: number;
  /** Display unit, `"C"` or `"F"`. Values stay in Celsius. Default `"C"`. */
  unit?: TemperatureUnit;
  /** Controlled mode. Use with `onModeChange`. */
  mode?: ThermostatMode;
  /** Initial mode when uncontrolled. Default `"heat"`. */
  defaultMode?: ThermostatMode;
  /** Called when a mode is picked. */
  onModeChange?: (mode: ThermostatMode) => void;
  /** What the device reports it is doing. When omitted it is derived from the mode, the temperatures and `hysteresis`. */
  action?: ThermostatAction;
  /** Band around the target, in °C, within which the derived action is idle. Default 0.3. */
  hysteresis?: number;
  /** How fast the room warms or cools, in °C per hour, for the time-to-target estimate. Default 1.5. */
  ratePerHour?: number;
  /** Room name in the dial, and part of the accessible names. Default "Living room". */
  label?: string;
  /** Locale for numbers. Default `"en-US"`. */
  locale?: string;
  /** Dims the dial and ignores pointer and keyboard input. */
  disabled?: boolean;
}

/**
 * The action a thermostat in `mode` takes for a room at `current` °C and a target of `target` °C: heating below
 * `target - hysteresis`, cooling above `target + hysteresis` (`auto` does both), idle in between and when off.
 * `HomeThermostat` uses it when no `action` is passed; a simulation can use it to drive the room temperature.
 */
export function deriveThermostatAction(mode: ThermostatMode, current: number, target: number, hysteresis = 0.3): ThermostatAction {
  const band = Math.max(0, finiteOr(hysteresis, 0.3));
  if ((mode === "heat" || mode === "auto") && current < target - band) return "heating";
  if ((mode === "cool" || mode === "auto") && current > target + band) return "cooling";
  return "idle";
}

/**
 * A thermostat dial: 121 ticks around 270 degrees, a knob that sets the target and a marker for the measured room
 * temperature. The target rolls in the direction you turn it, and each step is a detent: the target tick flashes and
 * the knob pops. While heating, the ticks between the room and the target turn amber, a pulse of light runs along
 * them toward the target and warm air rises from their tips past the top of the dial. While cooling they turn blue,
 * frost settles on the inside of the ring around the target and flakes drift down past the bottom. When the room is
 * within the band around the target the dial is plain and the animation stops.
 *
 * @example
 * <HomeThermostat defaultValue={21.5} currentTemperature={19.8} onValueChange={(target) => setTarget(target)} />
 */
export function HomeThermostat({
  value,
  defaultValue = 21.5,
  onValueChange,
  onValueInput,
  currentTemperature = 20.4,
  min = 5,
  max = 30,
  step = 0.5,
  unit = "C",
  mode,
  defaultMode = "heat",
  onModeChange,
  action,
  hysteresis = 0.3,
  ratePerHour = 1.5,
  label = "Living room",
  locale = "en-US",
  disabled = false,
  className,
  ...props
}: HomeThermostatProps) {
  const low = finiteOr(min, 5);
  const stepSize = step > 0 && Number.isFinite(step) ? step : 0.5;
  const scale: DialScale = {
    low,
    high: Math.max(low + 1, finiteOr(max, 30)),
    step: stepSize,
    unit: unit === "F" ? "F" : "C",
    digits: stepDigits(stepSize),
  };

  const [committed, setCommitted] = useControllableState<number>({
    value: value === undefined ? undefined : clampTarget(value, scale),
    defaultValue: clampTarget(defaultValue, scale),
    onChange: onValueChange,
  });
  const [currentMode, setMode] = useControllableState<ThermostatMode>({ value: mode, defaultValue: defaultMode, onChange: onModeChange });
  /** The target under the pointer while dragging, else null. */
  const [live, setLive] = React.useState<number | null>(null);
  const [dragging, setDragging] = React.useState(false);

  const target = live ?? committed;
  const room = finiteOr(currentTemperature, 20.4);
  const status: DialStatus = currentMode === "off" ? "off" : (action ?? deriveThermostatAction(currentMode, room, target, hysteresis));

  // The action line rolls up toward heating and down toward cooling.
  const [statusRoll, setStatusRoll] = React.useState<{ status: DialStatus; direction: 1 | -1 }>({ status, direction: 1 });
  if (statusRoll.status !== status) {
    setStatusRoll({ status, direction: STATUS_RANK[status] >= STATUS_RANK[statusRoll.status] ? 1 : -1 });
  }

  const committedFraction = fractionOf(committed, scale);
  const roomFraction = fractionOf(room, scale);
  const symbol = temperatureSymbol(scale.unit);
  const targetText = formatTemperature(target, scale.unit, { locale, digits: scale.digits });
  const roomText = formatTemperature(room, scale.unit, { locale });
  const statusText = STATUS_TEXT[status];
  const heatingOrCooling = status === "heating" || status === "cooling";
  const gap = Math.abs(target - room);
  const rate = finiteOr(ratePerHour, 1.5);
  const eta = heatingOrCooling && rate > 0 && gap >= 0.05 ? `about ${formatDuration((gap / rate) * 3600)}` : null;
  const displayLow = toDisplayTemperature(scale.low, scale.unit);
  const displayHigh = toDisplayTemperature(scale.high, scale.unit);
  const valueNow = Number(toDisplayTemperature(target, scale.unit).toFixed(scale.digits));
  const valueText = `Target ${targetText} ${symbol}, ${statusText.toLowerCase()}, room ${roomText} ${symbol}`;

  const dialRef = React.useRef<HTMLDivElement>(null);
  const ticksRef = React.useRef<HTMLCanvasElement>(null);
  const fxRef = React.useRef<HTMLCanvasElement>(null);
  const knobRef = React.useRef<HTMLSpanElement>(null);
  const motion = React.useRef(createMotion(committedFraction, roomFraction, committed));
  const geometry = React.useRef<DialGeometry | null>(null);
  const batch = React.useRef<DotBatch | null>(null);
  // The server markup places the knob with these; the loop moves it from there.
  const [origin] = React.useState(() => knobVars(committedFraction));

  const loop = useAnimationLoop(dialRef, frame);
  const colors = usePalette(dialRef, DIAL_COLORS, () => loop.kick());
  const ticks = useCanvas(ticksRef, (surface) => {
    geometry.current = buildGeometry(surface.width, surface.height);
    loop.kick();
  });
  const fx = useCanvas(fxRef, () => loop.kick());

  // A target that changes from outside (or is refused by a controlled parent) moves the knob. Also runs when a drag
  // ends, so the knob settles on the snapped value.
  React.useEffect(() => {
    const state = motion.current;
    if (state.dragging) return;
    state.knobTarget = committedFraction;
    state.targetFraction = committedFraction;
    state.glide = false;
    if (prefersReducedMotion()) snapKnob(state);
    loop.kick();
  }, [committedFraction, dragging, loop]);

  React.useEffect(() => {
    motion.current.markerTarget = roomFraction;
    loop.kick();
  }, [roomFraction, loop]);

  React.useEffect(() => {
    motion.current.status = status;
    loop.kick();
  }, [status, loop]);

  function frame(time: number, delta: number) {
    const state = motion.current;
    const reduced = prefersReducedMotion();
    const now = time * 1000;

    // The knob springs to its target; while dragging it is glued to the pointer once a press glide has caught up.
    const free = !state.dragging || state.glide;
    if (free) {
      if (reduced) snapKnob(state);
      else springStep(state.knob, state.knobTarget, delta, KNOB_STIFFNESS, KNOB_DAMPING);
    }
    if (state.dragging && state.glide && Math.abs(state.knob.position - state.knobTarget) < 0.003) {
      state.glide = false;
      snapKnob(state);
    }
    const knobSettled = Math.abs(state.knob.position - state.knobTarget) < 0.0004 && Math.abs(state.knob.velocity) < 0.003;
    if (free && knobSettled) snapKnob(state);
    const dial = dialRef.current;
    if (dial) {
      const angle = arcAngle(clamp(state.knob.position, -0.03, 1.03));
      const x = Math.sin(angle).toFixed(4);
      const y = Math.cos(angle).toFixed(4);
      const key = `${x}|${y}`;
      if (key !== state.knobKey) {
        state.knobKey = key;
        dial.style.setProperty(KNOB_X, x);
        dial.style.setProperty(KNOB_Y, y);
      }
    }

    // The room marker eases toward the reading.
    state.marker = reduced ? state.markerTarget : approach(state.marker, state.markerTarget, delta, MARKER_HALF_LIFE);
    if (Math.abs(state.marker - state.markerTarget) < 0.0005) state.marker = state.markerTarget;

    // The lit span grows from the room toward the target, and pulls back before it changes colour or goes out.
    const goal = spanGoal(state.status);
    if (state.spanAction !== goal) {
      if (state.spanAction === null || state.span <= 0 || reduced) {
        state.span = 0;
        state.spanAction = goal;
      } else {
        state.span = Math.max(0, state.span - delta / RETRACT_SECONDS);
      }
    }
    const growing = state.spanAction !== null && state.spanAction === goal;
    if (growing && state.span < 1) state.span = reduced ? 1 : Math.min(1, state.span + delta / GROW_SECONDS);
    const reach = growing ? easeOutCubic(state.span) : state.span;

    // Frost settles while cooling and melts faster than it forms.
    const frostGoal = goal === "cooling" ? FROST_LEVEL : 0;
    if (reduced) state.frost = frostGoal;
    else state.frost = approach(state.frost, frostGoal, delta, frostGoal > state.frost ? FROST_HALF_LIFE : MELT_HALF_LIFE);
    if (Math.abs(state.frost - frostGoal) < 0.003) state.frost = frostGoal;

    const palette = colors.current;
    if (palette && state.inksFrom !== palette) {
      state.inks = buildInks(palette);
      state.inksFrom = palette;
    }
    const inks = state.inks;
    const layout = geometry.current;
    const paint: PaintState = { time, now, reduced, reach };
    const surface = ticks.current;
    if (surface && layout && inks) paintDial(surface.context, layout, inks, state, paint, (batch.current ??= new DotBatch()));
    const fxSurface = fx.current;
    const particles = fxSurface && layout && inks ? stepParticles(fxSurface, layout, inks, state, paint, delta) : false;

    const flashing = now < state.flashUntil + 34; // one more frame paints the tick back
    const ambient = !reduced && state.spanAction !== null && state.span > 0; // pulse, shimmer and twinkle
    const settling =
      !knobSettled || state.marker !== state.markerTarget || state.spanAction !== goal || (growing && state.span < 1) || state.frost !== frostGoal;
    return settling || ambient || particles || flashing;
  }

  /** A new detent: the target tick flashes and the knob pops. */
  function detent() {
    const state = motion.current;
    state.flashUntil = clockNow() + FLASH_MS;
    const knob = knobRef.current;
    if (!prefersReducedMotion() && knob && typeof knob.animate === "function") {
      knob.animate(POP_KEYFRAMES, { duration: 140, easing: "ease-out" });
    }
    loop.kick();
  }

  /** Moves the live target to the detent at `fraction` of the arc and reports it when it changes. */
  function input(fraction: number) {
    const state = motion.current;
    const next = valueAt(fraction, scale);
    if (next === state.reported) return;
    state.reported = next;
    state.targetFraction = fractionOf(next, scale);
    setLive(next);
    onValueInput?.(next);
    detent();
  }

  const gesture = useDragGesture({
    disabled,
    onStart: (drag, event) => {
      const dx = drag.x - drag.width / 2;
      const dy = drag.y - drag.height / 2;
      const radius = Math.min(drag.width, drag.height) * RING_RATIO;
      const distance = Math.hypot(dx, dy);
      // the centre keeps the readout still, and the corners of the box are not part of the dial
      if (distance < radius * CENTER_RATIO || distance > radius + EDGE_SLOP) return false;
      event.preventDefault();
      event.currentTarget.focus({ preventScroll: true });
      const state = motion.current;
      // a press in the gap at the bottom takes the nearer end
      const fraction = pointerFraction(drag, dx > 0 ? 1 : 0);
      state.dragging = true;
      state.pointer = fraction;
      state.reported = committed;
      state.knobTarget = fraction;
      if (prefersReducedMotion()) snapKnob(state);
      else state.glide = true; // glide to the press point instead of jumping
      setDragging(true);
      input(fraction);
      loop.kick();
    },
    onMove: (drag) => {
      const state = motion.current;
      // in the gap the knob sticks to the end it came from, so it never jumps across
      const fraction = pointerFraction(drag, state.pointer);
      state.pointer = fraction;
      state.knobTarget = fraction;
      if (!state.glide) {
        state.knob.position = fraction;
        state.knob.velocity = 0;
      }
      input(fraction);
      loop.kick();
    },
    onEnd: (_drag, { cancelled }) => {
      const state = motion.current;
      const next = cancelled ? committed : state.reported;
      state.dragging = false;
      state.glide = false;
      state.knobTarget = fractionOf(next, scale);
      state.targetFraction = state.knobTarget;
      setDragging(false);
      setLive(null);
      if (cancelled) {
        if (state.reported !== committed) onValueInput?.(committed);
        state.reported = committed;
      } else {
        setCommitted(next);
      }
      loop.kick();
    },
  });

  function handleKeyDown(event: React.KeyboardEvent<HTMLDivElement>) {
    if (disabled || motion.current.dragging) return;
    const next = keyTarget(event.key, committed, scale);
    if (next === null) return;
    event.preventDefault();
    if (next === committed) return;
    motion.current.targetFraction = fractionOf(next, scale);
    setCommitted(next);
    detent();
  }

  const off = status === "off";
  const endText = (celsius: number) => {
    const display = toDisplayTemperature(celsius, scale.unit);
    return `${formatNumber(display, Number.isInteger(Number(display.toFixed(1))) ? 0 : 1, locale)}°`;
  };

  return (
    <div
      data-slot="home-thermostat"
      data-status={status}
      data-disabled={disabled ? "" : undefined}
      className={cn(
        HOME_CARD,
        "isolate grid w-full max-w-[320px] justify-items-center gap-3 p-4 text-foreground select-none [-webkit-tap-highlight-color:transparent]",
        className,
      )}
      {...props}
    >
      <div
        ref={dialRef}
        role="slider"
        tabIndex={disabled ? -1 : 0}
        aria-label={`${label} target temperature`}
        aria-valuemin={Number(displayLow.toFixed(2))}
        aria-valuemax={Number(displayHigh.toFixed(2))}
        aria-valuenow={valueNow}
        aria-valuetext={valueText}
        aria-disabled={disabled || undefined}
        data-dragging={dragging ? "" : undefined}
        onKeyDown={handleKeyDown}
        {...gesture}
        className={cn(
          HOME_FOCUS_RING,
          "group/dial @container relative aspect-square w-full max-w-[288px] touch-none rounded-full transition-opacity duration-200 aria-disabled:opacity-50",
        )}
        style={origin}
      >
        <canvas ref={ticksRef} aria-hidden="true" className="absolute inset-0 block size-full" />
        <canvas ref={fxRef} aria-hidden="true" className={cn(HOME_FX_CANVAS, "z-[1]")} />

        <span
          aria-hidden="true"
          className="pointer-events-none absolute z-[2] -translate-x-1/2 -translate-y-1/2 font-mono text-[11px] leading-none text-muted-foreground tabular-nums"
          style={LOW_LABEL_STYLE}
        >
          {endText(scale.low)}
        </span>
        <span
          aria-hidden="true"
          className="pointer-events-none absolute z-[2] -translate-x-1/2 -translate-y-1/2 font-mono text-[11px] leading-none text-muted-foreground tabular-nums"
          style={HIGH_LABEL_STYLE}
        >
          {endText(scale.high)}
        </span>

        <div aria-hidden="true" className="pointer-events-none absolute inset-0 z-[2] grid place-content-center justify-items-center text-center">
          <span className="block max-w-[56cqw] truncate text-[12px] leading-4 text-muted-foreground">{label}</span>
          <RollText
            text={statusText}
            direction={statusRoll.direction}
            reserve={STATUS_RESERVE}
            className={cn("justify-items-center text-[12px] leading-4 font-medium transition-colors duration-300", STATUS_TONE[status])}
          />
          <span
            className={cn(
              "mt-1.5 flex items-start text-[length:clamp(36px,17cqw,52px)] leading-none font-semibold tracking-[-0.02em] transition-colors duration-300",
              off ? "text-muted-foreground" : "text-foreground",
            )}
          >
            <RollDigits value={targetText} />
            <span className="mt-[0.2em] ml-0.5 text-[18px] leading-none font-medium tracking-normal text-muted-foreground">{symbol}</span>
          </span>
          <span className="mt-2 flex items-baseline gap-1 text-[12px] leading-4 whitespace-nowrap text-muted-foreground">
            <span>Inside</span>
            <RollDigits value={roomText} className="font-mono text-foreground" />
            <span>{symbol}</span>
          </span>
          <span
            className={cn(
              "text-[12px] leading-4 whitespace-nowrap text-muted-foreground tabular-nums transition-opacity duration-300 motion-reduce:transition-none",
              eta ? "opacity-100" : "opacity-0",
            )}
          >
            {eta ?? <>&nbsp;</>}
          </span>
        </div>

        <span aria-hidden="true" className="absolute z-[3] block size-[22px] -translate-x-1/2 -translate-y-1/2" style={KNOB_STYLE}>
          <span
            ref={knobRef}
            className={cn(
              "block size-full cursor-grab rounded-full border-2 border-lumesec bg-card shadow-[0_1px_2px_rgb(0_0_0/0.2),0_3px_10px_-2px_rgb(0_0_0/0.3)] transition-colors duration-300 group-data-[dragging]/dial:cursor-grabbing",
              off && "border-muted-foreground",
            )}
          />
        </span>
      </div>

      <span aria-live="polite" className="sr-only">
        {`${label}: ${statusText.toLowerCase()}`}
      </span>

      <HomeSegmented
        label={`${label} mode`}
        value={currentMode}
        defaultValue={defaultMode}
        onValueChange={setMode}
        options={MODE_OPTIONS}
        disabled={disabled}
        className="relative z-[4]"
      />
    </div>
  );
}

/* Constants ------------------------------------------------------------------------------------------- */

/** What the dial shows: the device's action, or off when the mode is off. */
type DialStatus = ThermostatAction | "off";

const STATUS_TEXT: Record<DialStatus, string> = { heating: "Heating", cooling: "Cooling", idle: "Idle", off: "Off" };
const STATUS_RESERVE: readonly string[] = Object.values(STATUS_TEXT);
/** Order for the roll direction of the action line: up toward heating, down toward cooling. */
const STATUS_RANK: Record<DialStatus, number> = { cooling: 0, off: 1, idle: 1, heating: 2 };
const STATUS_TONE: Record<DialStatus, string> = {
  heating: "text-lumesec-warning",
  cooling: "text-lumesec-info",
  idle: "text-muted-foreground",
  off: "text-muted-foreground",
};

const MODE_OPTIONS: readonly SegmentedOption<ThermostatMode>[] = [
  { value: "heat", label: "Heat", icon: <HomeIcon name="flame" /> },
  { value: "cool", label: "Cool", icon: <HomeIcon name="snowflake" /> },
  { value: "auto", label: "Auto", icon: <HomeIcon name="refresh" /> },
  { value: "off", label: "Off", icon: <HomeIcon name="power" /> },
];

// Geometry in CSS pixels
/** Sweep on each side of the top, in degrees: the dial covers 270°, and the 90° gap at the bottom is a dead zone. */
const ARC_DEGREES = 135;
const ARC_RADIANS = (ARC_DEGREES * Math.PI) / 180;
/** Intervals between ticks: 121 ticks from -135° to +135°. */
const TICK_STEPS = 120;
/** Radius of the ring (the outer ends of the ticks) as a percentage of the dial's width. */
const RING_PERCENT = 43;
const RING_RATIO = RING_PERCENT / 100;
const TICK_WIDTH = 2;
const TICK_LENGTH = 11;
/** Every tenth tick starts further in. */
const MAJOR_LENGTH = 15;
/** Lit ticks reach this much further in. */
const LIT_EXTRA = 3;
const TARGET_LENGTH = 17;
const TARGET_WIDTH = 2.5;
const PLAIN_ALPHA = 0.35;
const LIT_ALPHA = 0.9;
/** The room marker: a triangle pointing in, this far outside the ring, and its size. */
const MARKER_GAP = 3;
const MARKER_SIZE = 6;
/** The knob's centre sits this far inside the ring, pointing at the target tick. */
const KNOB_INSET = 31;
/** Presses closer to the centre than this share of the ring radius are declined, so the readout stays readable. */
const CENTER_RATIO = 0.55;
/** How far outside the ring a press still counts. */
const EDGE_SLOP = 24;
/** Frost: four rings of dots on a 4px pitch, from 24px to 12px inside the ring. */
const FROST_INNER = 24;
const FROST_RINGS = 4;
const FROST_PITCH = 4;
const FROST_DOT = 1.5;
/** The frost level while cooling: the share of the ring's dots that show near the target. */
const FROST_LEVEL = 0.6;
/** The end labels sit in the gap at the bottom, at ±152° and 37 % of the width from the centre. */
const END_LABEL_DEGREES = 152;
const END_LABEL_RADIUS = 37;

// Motion
const KNOB_STIFFNESS = 520;
const KNOB_DAMPING = 0.72;
/** Half-lives in seconds. */
const MARKER_HALF_LIFE = 0.4;
const FROST_HALF_LIFE = 0.75;
const MELT_HALF_LIFE = 0.35;
/** Seconds for the lit span to grow from the room to the target, and to pull back. */
const GROW_SECONDS = 0.6;
const RETRACT_SECONDS = 0.3;
/** A pulse of light runs from the room to the target every 1.6 s; its width in ticks. */
const PULSE_PERIOD = 1.6;
const PULSE_SIGMA = 4;
const FLASH_MS = 120;
/** Particles per second, and how many of each kind may be alive. */
const HEAT_RATE = 18;
const FLAKE_RATE = 4;
const MAX_MOTES = 64;
/** Sideways sway of the rising warm air, in px. */
const HEAT_SWAY = 6;
const FLAKE_SWAY = 4;
/** The PageUp and PageDown keys move the target by this much in the display unit. */
const PAGE_DEGREES = 2;

/** The knob's place as `sin` and `cos` of its angle (-1 to 1), written by the loop. */
const KNOB_X = "--home-thermostat-x";
const KNOB_Y = "--home-thermostat-y";
const KNOB_STYLE: React.CSSProperties = {
  left: `calc(50% + (${RING_PERCENT}% - ${KNOB_INSET}px) * var(${KNOB_X}))`,
  top: `calc(50% - (${RING_PERCENT}% - ${KNOB_INSET}px) * var(${KNOB_Y}))`,
};

const END_LABEL_X = END_LABEL_RADIUS * Math.sin((END_LABEL_DEGREES * Math.PI) / 180);
const END_LABEL_Y = -END_LABEL_RADIUS * Math.cos((END_LABEL_DEGREES * Math.PI) / 180);
const LOW_LABEL_STYLE: React.CSSProperties = { left: `${(50 - END_LABEL_X).toFixed(2)}%`, top: `${(50 + END_LABEL_Y).toFixed(2)}%` };
const HIGH_LABEL_STYLE: React.CSSProperties = { left: `${(50 + END_LABEL_X).toFixed(2)}%`, top: `${(50 + END_LABEL_Y).toFixed(2)}%` };

const POP_KEYFRAMES: Keyframe[] = [{ transform: "scale(1)" }, { transform: "scale(1.12)", offset: 0.4 }, { transform: "scale(1)" }];

const DIAL_COLORS = {
  foreground: ["--foreground", "#09090b"],
  muted: ["--muted-foreground", "#71717b"],
  accent: ["--lumesec", "#6219f3"],
  glint: ["--lumesec-glint", "#c9bdff"],
  shine: ["--lumesec-shine", "#3f12b0"],
  warning: ["--lumesec-warning", "#d97706"],
  info: ["--lumesec-info", "#1e40af"],
} as const satisfies Record<string, ColorToken>;

type DialPalette = Palette<keyof typeof DIAL_COLORS>;

/** Scratch colour for the loop, so a frame allocates no arrays per tick. */
const MIX: RGB = [0, 0, 0];

/* Values ---------------------------------------------------------------------------------------------- */

/** The range, step and unit of the dial. Values are in °C; snapping happens in the display unit. */
interface DialScale {
  low: number;
  high: number;
  step: number;
  unit: TemperatureUnit;
  /** Decimals of the step, at most 2: how the target is printed. */
  digits: number;
}

/** Decimals needed to print multiples of `step`, at most 2. */
function stepDigits(step: number): number {
  for (let digits = 0; digits < 2; digits++) {
    const scaled = step * Math.pow(10, digits);
    if (Math.abs(scaled - Math.round(scaled)) < 1e-9) return digits;
  }
  return 2;
}

const clampTarget = (celsius: number, scale: DialScale) => clamp(finiteOr(celsius, 21.5), scale.low, scale.high);

/** Where a temperature sits on the arc, 0 (the low end) to 1 (the high end). */
const fractionOf = (celsius: number, scale: DialScale) => clamp((celsius - scale.low) / (scale.high - scale.low), 0, 1);

/** °C of a display value snapped to the step and clamped to the range. */
function celsiusAt(display: number, scale: DialScale): number {
  const low = toDisplayTemperature(scale.low, scale.unit);
  const high = toDisplayTemperature(scale.high, scale.unit);
  const snapped = clamp(snapToStep(display, scale.step), low, high);
  if (snapped === low) return scale.low;
  if (snapped === high) return scale.high;
  return fromDisplayTemperature(snapped, scale.unit);
}

/** The snapped °C at `fraction` of the arc. */
function valueAt(fraction: number, scale: DialScale): number {
  const low = toDisplayTemperature(scale.low, scale.unit);
  const high = toDisplayTemperature(scale.high, scale.unit);
  return celsiusAt(low + clamp(fraction, 0, 1) * (high - low), scale);
}

/** The target a key moves to from `celsius`, or null for keys the dial ignores. */
function keyTarget(key: string, celsius: number, scale: DialScale): number | null {
  const display = toDisplayTemperature(celsius, scale.unit);
  const page = Math.max(scale.step, Math.round(PAGE_DEGREES / scale.step) * scale.step);
  switch (key) {
    case "ArrowUp":
    case "ArrowRight":
      return celsiusAt(display + scale.step, scale);
    case "ArrowDown":
    case "ArrowLeft":
      return celsiusAt(display - scale.step, scale);
    case "PageUp":
      return celsiusAt(display + page, scale);
    case "PageDown":
      return celsiusAt(display - page, scale);
    case "Home":
      return scale.low;
    case "End":
      return scale.high;
    default:
      return null;
  }
}

/** Angle in radians (0 at the top, clockwise) of `fraction` of the arc. */
const arcAngle = (fraction: number) => ((-ARC_DEGREES + fraction * 2 * ARC_DEGREES) * Math.PI) / 180;

/**
 * The pointer's place on the arc, 0 to 1. In the gap at the bottom it sticks to the end `previous` is nearer to, so a
 * drag past an end does not jump to the other one.
 */
function pointerFraction(drag: DragState, previous: number): number {
  const angle = angleFromPointer({ left: 0, top: 0, width: drag.width, height: drag.height }, drag.x, drag.y);
  if (angle > ARC_DEGREES || angle < -ARC_DEGREES) return previous >= 0.5 ? 1 : 0;
  return (angle + ARC_DEGREES) / (2 * ARC_DEGREES);
}

/** The CSS variables that place the knob in the server markup. */
function knobVars(fraction: number): React.CSSProperties {
  const angle = arcAngle(fraction);
  return { [KNOB_X]: Math.sin(angle).toFixed(4), [KNOB_Y]: Math.cos(angle).toFixed(4) } as React.CSSProperties;
}

const spanGoal = (status: DialStatus): SpanAction | null => (status === "heating" || status === "cooling" ? status : null);

const rgbCss = (color: RGB) => `rgb(${color[0] | 0},${color[1] | 0},${color[2] | 0})`;

function mixInto(out: RGB, from: RGB, to: RGB, t: number): RGB {
  out[0] = from[0] + (to[0] - from[0]) * t;
  out[1] = from[1] + (to[1] - from[1]) * t;
  out[2] = from[2] + (to[2] - from[2]) * t;
  return out;
}

/* Motion state ---------------------------------------------------------------------------------------- */

type SpanAction = "heating" | "cooling";

/** A particle: warm air rising from a tick, or a flake falling from the frost. */
interface Mote {
  /** Start x in effects-canvas px; the sway is added when drawing. */
  x: number;
  y: number;
  /** Rise or fall speed in px per second. */
  speed: number;
  age: number;
  life: number;
  phase: number;
  size: number;
}

/** Everything the animation loop and the gestures mutate. Lives in a ref, never in React state. */
interface DialMotion {
  /** Knob position as a fraction of the arc (it overshoots slightly on the spring). */
  knob: { position: number; velocity: number };
  knobTarget: number;
  /** Fraction of the target value: the accent tick, and the centre of the frost. */
  targetFraction: number;
  /** Room marker, eased toward `markerTarget`. */
  marker: number;
  markerTarget: number;
  status: DialStatus;
  /** The action whose colour the span shows, and how far it has grown (0-1). */
  spanAction: SpanAction | null;
  span: number;
  /** Frost level 0-0.6. */
  frost: number;
  dragging: boolean;
  /** A press glides the knob to the press point; once it catches up it follows the pointer directly. */
  glide: boolean;
  /** The pointer's last place on the arc, for the dead zone at the bottom. */
  pointer: number;
  /** The °C `onValueInput` last reported, or the committed target at the press. */
  reported: number;
  /** `clockNow()` until which the target tick flashes. */
  flashUntil: number;
  /** The knob variables last written, so the loop writes them only when they change. */
  knobKey: string;
  heat: Mote[];
  flakes: Mote[];
  /** Fractional particles owed by the spawn rates. */
  heatDue: number;
  flakeDue: number;
  /** Whether the effects canvas has something on it that needs clearing. */
  fxDirty: boolean;
  inks: DialInks | null;
  /** The palette `inks` were built from. */
  inksFrom: DialPalette | null;
}

function createMotion(fraction: number, roomFraction: number, celsius: number): DialMotion {
  return {
    knob: { position: fraction, velocity: 0 },
    knobTarget: fraction,
    targetFraction: fraction,
    marker: roomFraction,
    markerTarget: roomFraction,
    status: "idle",
    spanAction: null,
    span: 0,
    frost: 0,
    dragging: false,
    glide: false,
    pointer: fraction,
    reported: celsius,
    flashUntil: 0,
    knobKey: "",
    heat: [],
    flakes: [],
    heatDue: 0,
    flakeDue: 0,
    fxDirty: false,
    inks: null,
    inksFrom: null,
  };
}

/** Puts the knob on its target at rest. */
function snapKnob(state: DialMotion) {
  state.knob.position = state.knobTarget;
  state.knob.velocity = 0;
}

/* Drawing --------------------------------------------------------------------------------------------- */

/** A dot of the frost ring. */
interface FrostDot {
  x: number;
  y: number;
  /** Place on the arc, 0-1. */
  fraction: number;
  /** The dot shows where the frost density exceeds it: ordered dither with a little noise. */
  threshold: number;
  /** Twinkle phase and speed. */
  phase: number;
  speed: number;
}

/** The dial's layout in CSS px, rebuilt on resize. */
interface DialGeometry {
  width: number;
  height: number;
  cx: number;
  cy: number;
  /** Ring radius: the outer ends of the ticks. */
  radius: number;
  frost: FrostDot[];
}

/** The colours of a frame, resolved once per theme. */
interface DialInks {
  dark: boolean;
  muted: RGB;
  mutedStyle: string;
  accent: RGB;
  /** The detent flash: the glint on dark themes, the deeper shine on light ones, where the glint would vanish. */
  flash: RGB;
  foregroundStyle: string;
  warm: RGB;
  /** The pulse colour: toward the glint on dark themes, a deeper, more saturated tone on light ones. */
  warmHot: RGB;
  warmStyle: string;
  cool: RGB;
  coolHot: RGB;
  coolStyle: string;
}

interface PaintState {
  /** Seconds and milliseconds of `clockNow()`. */
  time: number;
  now: number;
  reduced: boolean;
  /** How far the lit span reaches from the room toward the target, 0-1, eased while it grows. */
  reach: number;
}

/** The lit span in tick units: from the room marker toward the knob. */
interface SpanShape {
  from: number;
  length: number;
  low: number;
  high: number;
  reach: number;
}

function buildInks(palette: DialPalette): DialInks {
  const hot = (color: RGB): RGB => (palette.dark ? mixOklab(color, palette.glint, 0.6) : lightInk(color, palette, 0.3));
  return {
    dark: palette.dark,
    muted: palette.muted,
    mutedStyle: rgbCss(palette.muted),
    accent: palette.accent,
    flash: palette.dark ? palette.glint : palette.shine,
    foregroundStyle: rgbCss(palette.foreground),
    warm: palette.warning,
    warmHot: hot(palette.warning),
    warmStyle: rgbCss(palette.warning),
    cool: palette.info,
    coolHot: hot(palette.info),
    coolStyle: rgbCss(palette.info),
  };
}

/** The ring, the frost lattice (four polar rings, 4px pitch, over the 270° arc) and the centre, for a canvas size. */
function buildGeometry(width: number, height: number): DialGeometry {
  const cx = width / 2;
  const cy = height / 2;
  const radius = Math.min(width, height) * RING_RATIO;
  const frost: FrostDot[] = [];
  for (let row = 0; row < FROST_RINGS; row++) {
    const ringRadius = radius - FROST_INNER + row * FROST_PITCH;
    if (ringRadius <= 0) continue;
    const count = Math.max(2, Math.floor((ringRadius * ARC_RADIANS * 2) / FROST_PITCH));
    for (let column = 0; column <= count; column++) {
      const fraction = column / count;
      const angle = arcAngle(fraction);
      const seed = row * 1009 + column * 7.3 + 1;
      frost.push({
        x: cx + Math.sin(angle) * ringRadius,
        y: cy - Math.cos(angle) * ringRadius,
        fraction,
        threshold: bayer(column, row) * 0.85 + hash(seed) * 0.15,
        phase: hash(seed + 0.37) * TAU,
        speed: 1.5 + hash(seed + 0.71) * 3,
      });
    }
  }
  return { width, height, cx, cy, radius, frost };
}

const tickLength = (index: number) => (index % 10 === 0 ? MAJOR_LENGTH : TICK_LENGTH);

/** Adds one radial tick at `fraction` of the arc, from radius `inner` to `outer`, to the current path. */
function addTick(context: CanvasRenderingContext2D, geometry: DialGeometry, fraction: number, inner: number, outer: number) {
  const angle = arcAngle(fraction);
  const sin = Math.sin(angle);
  const cos = Math.cos(angle);
  context.moveTo(geometry.cx + sin * inner, geometry.cy - cos * inner);
  context.lineTo(geometry.cx + sin * outer, geometry.cy - cos * outer);
}

/** How lit tick `index` is, 0-1: it lies between the room and the target and the growing span has reached it. */
function litAmount(span: SpanShape, index: number): number {
  if (span.reach <= 0 || index < span.low || index > span.high) return 0;
  const along = Math.abs(span.length) < 0.5 ? 0 : clamp((index - span.from) / span.length, 0, 1);
  return clamp((span.reach * 1.1 - along) / 0.1, 0, 1);
}

/**
 * The dial: frost, the plain ticks in one path, the lit span with its travelling pulse (additive on dark themes), the
 * target tick and the room marker.
 */
function paintDial(context: CanvasRenderingContext2D, geometry: DialGeometry, inks: DialInks, state: DialMotion, paint: PaintState, batch: DotBatch) {
  const { width, height, cx, cy, radius } = geometry;
  context.clearRect(0, 0, width, height);
  if (state.frost > 0) paintFrost(context, geometry, inks, state, paint, batch);

  const from = clamp(state.marker, 0, 1) * TICK_STEPS;
  const to = clamp(state.knob.position, 0, 1) * TICK_STEPS;
  const span: SpanShape = {
    from,
    length: to - from,
    low: Math.min(from, to) - 0.5,
    high: Math.max(from, to) + 0.5,
    reach: state.spanAction ? paint.reach : 0,
  };
  const targetTick = Math.round(clamp(state.targetFraction, 0, 1) * TICK_STEPS);

  context.lineCap = "butt";
  context.lineWidth = TICK_WIDTH;
  context.strokeStyle = inks.mutedStyle;
  context.globalAlpha = PLAIN_ALPHA;
  context.beginPath();
  for (let i = 0; i <= TICK_STEPS; i++) {
    if (i === targetTick || litAmount(span, i) >= 1) continue;
    addTick(context, geometry, i / TICK_STEPS, radius - tickLength(i), radius);
  }
  context.stroke();

  if (state.spanAction && span.reach > 0) {
    const heating = state.spanAction === "heating";
    const base = heating ? inks.warm : inks.cool;
    const hot = heating ? inks.warmHot : inks.coolHot;
    const pulseStrength = paint.reduced ? 0 : smoothstep(0.7, 1, span.reach);
    const cycle = (paint.time % PULSE_PERIOD) / PULSE_PERIOD;
    // the pulse enters before the room and leaves past the target, so it fades in and out at the ends
    const pulseAt = from + span.length * (cycle * 1.3 - 0.15);
    withLight(context, inks.dark, () => {
      for (let i = 0; i <= TICK_STEPS; i++) {
        if (i === targetTick) continue;
        const lit = litAmount(span, i);
        if (lit <= 0) continue;
        const distance = i - pulseAt;
        const pulse = pulseStrength * Math.exp(-(distance * distance) / (2 * PULSE_SIGMA * PULSE_SIGMA));
        context.globalAlpha = Math.min(1, LIT_ALPHA + (1 - LIT_ALPHA) * pulse) * lit;
        context.strokeStyle = rgbCss(mixInto(MIX, base, hot, pulse * 0.85));
        context.lineWidth = TICK_WIDTH + pulse;
        context.beginPath();
        addTick(context, geometry, i / TICK_STEPS, radius - tickLength(i) - LIT_EXTRA - pulse * 2, radius);
        context.stroke();
      }
      // on dark themes the pulse carries a little light with it
      const head = litAmount(span, Math.round(pulseAt));
      if (inks.dark && pulseStrength > 0 && head > 0) {
        const angle = arcAngle(clamp(pulseAt / TICK_STEPS, 0, 1));
        const glowRadius = radius - 6;
        drawGlow(context, hot, cx + Math.sin(angle) * glowRadius, cy - Math.cos(angle) * glowRadius, 18, 0.32 * pulseStrength * head);
      }
    });
  }

  // The target tick: accent (muted when off), flashing at each detent.
  const flash = paint.now < state.flashUntil ? (state.flashUntil - paint.now) / FLASH_MS : 0;
  const off = state.status === "off";
  context.globalAlpha = off ? 0.8 : 1;
  context.strokeStyle = rgbCss(mixInto(MIX, off ? inks.muted : inks.accent, inks.flash, flash));
  context.lineWidth = TARGET_WIDTH;
  context.beginPath();
  addTick(context, geometry, targetTick / TICK_STEPS, radius - TARGET_LENGTH - flash * 3, radius + 1);
  context.stroke();

  // The room marker: a small triangle just outside the ring, pointing in.
  const markerAngle = arcAngle(clamp(state.marker, 0, 1));
  const sin = Math.sin(markerAngle);
  const cos = Math.cos(markerAngle);
  const tip = radius + MARKER_GAP;
  const base = tip + MARKER_SIZE;
  const half = MARKER_SIZE / 2;
  context.globalAlpha = 1;
  context.fillStyle = inks.foregroundStyle;
  context.beginPath();
  context.moveTo(cx + sin * tip, cy - cos * tip);
  context.lineTo(cx + sin * base + cos * half, cy - cos * base + sin * half);
  context.lineTo(cx + sin * base - cos * half, cy - cos * base - sin * half);
  context.closePath();
  context.fill();
}

/**
 * Frost on the inside of the ring: a dot shows where its threshold is below the frost density, which is highest at
 * the target and thins out around the ring, so the frost spreads outward from the set point as it forms. Each dot
 * twinkles at its own speed.
 */
function paintFrost(context: CanvasRenderingContext2D, geometry: DialGeometry, inks: DialInks, state: DialMotion, paint: PaintState, batch: DotBatch) {
  for (const dot of geometry.frost) {
    const distance = Math.abs(dot.fraction - state.targetFraction);
    const density = state.frost * (1.35 - 0.9 * distance);
    const shown = clamp((density - dot.threshold) * 10, 0, 1);
    if (shown <= 0) continue;
    const twinkle = paint.reduced ? 0.8 : 0.55 + 0.4 * Math.sin(paint.time * dot.speed + dot.phase);
    batch.add(dot.x, dot.y, FROST_DOT, inks.cool, shown * twinkle);
  }
  withLight(context, inks.dark, () => batch.flush(context));
}

/** Warm air from a random lit tick tip, rising 28-50 px/s. */
function spawnHeat(state: DialMotion, geometry: DialGeometry, reach: number) {
  if (state.heat.length >= MAX_MOTES) return;
  const from = clamp(state.marker, 0, 1);
  const to = clamp(state.knob.position, 0, 1);
  const tick = Math.round((from + (to - from) * Math.random() * reach) * TICK_STEPS) / TICK_STEPS;
  const angle = arcAngle(tick);
  const radius = geometry.radius + 1;
  state.heat.push({
    x: FX_BLEED + geometry.cx + Math.sin(angle) * radius,
    y: FX_BLEED + geometry.cy - Math.cos(angle) * radius,
    speed: 28 + Math.random() * 22,
    age: 0,
    life: 1.2 + Math.random() * 0.4,
    phase: Math.random() * TAU,
    size: Math.random() < 0.5 ? 1.5 : 2,
  });
}

/** A flake from the frost on the lower sides of the ring, outside the readout, falling 16-28 px/s. */
function spawnFlake(state: DialMotion, geometry: DialGeometry) {
  if (state.flakes.length >= MAX_MOTES) return;
  const side = Math.random() < 0.5 ? -1 : 1;
  const angle = (side * (70 + Math.random() * 65) * Math.PI) / 180;
  const radius = geometry.radius - 18 + (Math.random() - 0.5) * 12;
  state.flakes.push({
    x: FX_BLEED + geometry.cx + Math.sin(angle) * radius,
    y: FX_BLEED + geometry.cy - Math.cos(angle) * radius,
    speed: 16 + Math.random() * 12,
    age: 0,
    life: 2.6 + Math.random() * 0.8,
    phase: Math.random() * TAU,
    size: Math.random() < 0.35 ? 2 : 1.5,
  });
}

/**
 * Spawns, moves and draws the particles on the effects canvas, which reaches `FX_BLEED` px past the dial, so warm
 * air rises past the top and flakes fall past the bottom. Returns whether any particle is alive.
 */
function stepParticles(surface: CanvasSurface, geometry: DialGeometry, inks: DialInks, state: DialMotion, paint: PaintState, delta: number): boolean {
  const { context, width, height } = surface;
  const goal = spanGoal(state.status);
  if (!paint.reduced && state.spanAction === "heating" && goal === "heating" && paint.reach > 0.4) {
    state.heatDue += delta * HEAT_RATE;
    for (; state.heatDue >= 1; state.heatDue--) spawnHeat(state, geometry, paint.reach);
  } else {
    state.heatDue = 0;
  }
  if (!paint.reduced && goal === "cooling" && state.frost > 0.25) {
    state.flakeDue += delta * FLAKE_RATE;
    for (; state.flakeDue >= 1; state.flakeDue--) spawnFlake(state, geometry);
  } else {
    state.flakeDue = 0;
  }
  if (paint.reduced) {
    state.heat.length = 0;
    state.flakes.length = 0;
  }

  if (!state.heat.length && !state.flakes.length) {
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
    for (let i = 0; i < state.heat.length; i++) {
      const mote = state.heat[i];
      mote.age += delta;
      if (mote.age >= mote.life) continue;
      mote.y -= mote.speed * delta;
      const sway = Math.sin(mote.age * 4 + mote.phase) * HEAT_SWAY * Math.min(1, mote.age / 0.5);
      context.globalAlpha = 0.85 * Math.min(1, mote.age / 0.12) * Math.pow(1 - mote.age / mote.life, 1.2);
      context.fillRect(mote.x + sway - mote.size / 2, mote.y - mote.size / 2, mote.size, mote.size);
      state.heat[kept++] = mote;
    }
    state.heat.length = kept;

    context.fillStyle = inks.coolStyle;
    kept = 0;
    for (let i = 0; i < state.flakes.length; i++) {
      const flake = state.flakes[i];
      flake.age += delta;
      if (flake.age >= flake.life) continue;
      flake.y += flake.speed * delta;
      const x = flake.x + Math.sin(flake.age * 1.7 + flake.phase) * FLAKE_SWAY;
      const alpha = 0.85 * Math.min(1, flake.age / 0.4) * Math.min(1, (flake.life - flake.age) / (flake.life * 0.35));
      context.globalAlpha = alpha;
      context.fillRect(x - 0.75, flake.y - 0.75, 1.5, 1.5);
      if (flake.size > 1.5) {
        // larger flakes are a small cross of pixels
        context.globalAlpha = alpha * 0.7;
        context.fillRect(x - 2.75, flake.y - 0.75, 1.5, 1.5);
        context.fillRect(x + 1.25, flake.y - 0.75, 1.5, 1.5);
        context.fillRect(x - 0.75, flake.y - 2.75, 1.5, 1.5);
        context.fillRect(x - 0.75, flake.y + 1.25, 1.5, 1.5);
      }
      state.flakes[kept++] = flake;
    }
    state.flakes.length = kept;
  });
  context.globalAlpha = 1;
  return state.heat.length > 0 || state.flakes.length > 0;
}

/** The current time in ms, for the animation loop and event handlers (never read during render). */
function clockNow() {
  return performance.now();
}
