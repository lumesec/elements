"use client";

import * as React from "react";

import { useCanvas, type CanvasSurface } from "@/lib/lumesec/canvas";
import { usePalette, type ColorToken, type Palette } from "@/lib/lumesec/color";
import {
  approach,
  bayer,
  createPathSampler,
  cubicPoints,
  DotBatch,
  drawChevrons,
  drawGlow,
  finiteOr,
  formatCost,
  formatEnergy,
  formatNumber,
  formatPower,
  HOME_CARD,
  HomeIcon,
  HomeSwitch,
  powerFlow,
  powerUnitFor,
  RollDigits,
  seededRandom,
  StatusChip,
  withLight,
  type HomeIconName,
  type PathPoint,
  type PathSampler,
  type PowerUnit,
  type StatusTone,
} from "@/lib/lumesec/home";
import { clamp, easeOutCubic, hash, mixRgb, smoothstep, type RGB } from "@/lib/lumesec/math";
import { prefersReducedMotion, springStep, useAnimationLoop, useInView, useInterval, useReducedMotion } from "@/lib/lumesec/motion";
import { RollText } from "@/lib/lumesec/roll-text";
import { BurstLayer, useBurst, type BurstOptions } from "@/lib/lumesec/sparks";
import { useControllableState } from "@/lib/lumesec/use-controllable-state";
import { cn } from "@/lib/utils";

/** The kind of load a relay switches. It picks the glyph at the end of the wire and the name under the label. */
export type RelayLoad = "lamp" | "heater" | "socket" | "pump" | "appliance";

/** Props of `HomeRelay`. */
export interface HomeRelayProps extends React.ComponentProps<"div"> {
  /** Controlled relay state. Use with `onCheckedChange`. */
  checked?: boolean;
  /** Initial state when uncontrolled. Default true. */
  defaultChecked?: boolean;
  /** Called when the relay is switched, including when it trips (`false`). */
  onCheckedChange?: (checked: boolean) => void;
  /**
   * Measured power of the load in watts while the relay is on. While it is undefined the card shows a demo lamp of
   * about 64 W that drifts by up to ±3 % once a second.
   */
  power?: number;
  /**
   * The last 60 one-second samples in watts, oldest first; non-finite entries are gaps. While it is undefined the card
   * collects one sample a second from `power` (0 while the relay is off). An empty array shows an empty chart.
   */
  history?: readonly number[];
  /**
   * Energy used today in kWh. While it is undefined the card starts from a demo value of 1.24 kWh and adds what it
   * measures from then on.
   */
  energyToday?: number;
  /** Price per kWh in `currency`, for the cost line. Default 0.32. */
  price?: number;
  /** ISO 4217 currency code for the cost line. Default `EUR`. */
  currency?: string;
  /** Power limit in watts. Above it the reading turns amber. Default 2300. */
  limit?: number;
  /** Switches the relay off after 1.5 s above `limit` and calls `onCheckedChange(false)`. Default false. */
  autoOff?: boolean;
  /** Glyph and name of the load. Default `lamp`. */
  load?: RelayLoad;
  /** Name of the circuit: the visible label of the switch and its accessible name. Default "Hall lights". */
  label?: string;
  /** Locale for numbers and currency. Default `en-US`. */
  locale?: string;
  /** Dims the switch and ignores input. The meter keeps reading and the relay can still trip. */
  disabled?: boolean;
}

/**
 * A relay with power metering for one load. Switching on sends a pulse of light along the wire from the switch to
 * the load; when it arrives the load's glyph flashes, sparks fly out past the card and the reading jumps to the
 * inrush peak (1.6 times the power) before it springs back and settles, so the digits roll up and back down. While
 * the load runs, current flows along the wire as dots whose speed and spacing follow the power. Underneath sit
 * today's energy and its cost and a dotted 60-second history. Above `limit` the wire, the reading and the chart turn
 * amber and the reading shudders; with `autoOff` the relay trips after 1.5 s.
 *
 * @example
 * <HomeRelay label="Kitchen socket" load="appliance" power={watts} checked={on} onCheckedChange={setOn} autoOff />
 */
export function HomeRelay({
  checked,
  defaultChecked = true,
  onCheckedChange,
  power,
  history,
  energyToday,
  price = 0.32,
  currency = "EUR",
  limit = 2300,
  autoOff = false,
  load = "lamp",
  label = "Hall lights",
  locale = "en-US",
  disabled = false,
  className,
  ...props
}: HomeRelayProps) {
  const [on, setOn] = useControllableState<boolean>({ value: checked, defaultValue: defaultChecked, onChange: onCheckedChange });
  const reducedMotion = useReducedMotion();
  const loadKind: RelayLoad = load in LOAD_ICONS ? load : "lamp";
  const limitWatts = Math.max(1, finiteOr(limit, 2300));
  const priceValue = Math.max(0, finiteOr(price, 0.32));
  const demo = power === undefined;

  // Demo mode: a lamp that drifts a little every second, with a minute of matching history.
  const [demoPower, setDemoPower] = React.useState(DEMO_POWER);
  const draw = demo ? demoPower : Math.max(0, finiteOr(power, 0));
  const measured = on ? draw : 0;
  const overloaded = on && draw > limitWatts;

  const [collected, setCollected] = React.useState<number[]>(() => (demo && history === undefined && on ? demoHistory() : []));
  const [collectedFor, setCollectedFor] = React.useState(demo);
  if (collectedFor !== demo) {
    // demo samples never mix with measured ones
    setCollectedFor(demo);
    setCollected([]);
  }
  const [accrued, setAccrued] = React.useState(0);
  const samples = React.useMemo(() => (history === undefined ? collected : normalizeHistory(history)), [history, collected]);
  const energy = energyToday === undefined ? DEMO_ENERGY + accrued : Math.max(0, finiteOr(energyToday, 0));

  // Switching on holds the reading at 0 until the pulse reaches the load; the loop then plays the inrush.
  const [prevOn, setPrevOn] = React.useState(on);
  const [pending, setPending] = React.useState(false);
  const [inrush, setInrush] = React.useState<number | null>(null);
  const [tripped, setTripped] = React.useState(false);
  if (prevOn !== on) {
    setPrevOn(on);
    setInrush(null);
    setPending(on && !reducedMotion);
    if (on) setTripped(false);
  }
  const shownWatts = pending ? 0 : (inrush ?? measured);
  /** The load has power: the pulse has arrived (or was skipped). */
  const lit = on && !pending;
  /** The reading and the glyph turn amber once the overloaded load has power. */
  const alarm = lit && overloaded;

  // The unit keeps its hysteresis between renders, and the digits roll in the direction the power moves.
  const [unit, setUnit] = React.useState<PowerUnit>(() => powerUnitFor(shownWatts));
  const nextUnit = powerUnitFor(shownWatts, unit);
  if (nextUnit !== unit) setUnit(nextUnit);
  const [roll, setRoll] = React.useState<{ watts: number; direction: 1 | -1 }>({ watts: shownWatts, direction: 1 });
  if (!Object.is(roll.watts, shownWatts)) setRoll({ watts: shownWatts, direction: shownWatts >= roll.watts ? 1 : -1 });
  const reading = formatPower(shownWatts, { unit: nextUnit, locale });

  const [hover, setHover] = React.useState<number | null>(null);
  const hoverIndex = hover !== null && hover < samples.length ? hover : null;

  const labelId = React.useId();
  const switchId = React.useId();
  const rootRef = React.useRef<HTMLDivElement>(null);
  const switchRef = React.useRef<HTMLButtonElement>(null);
  const glyphRef = React.useRef<HTMLSpanElement>(null);
  const readingRef = React.useRef<HTMLParagraphElement>(null);
  const wireRef = React.useRef<HTMLCanvasElement>(null);
  const chartRef = React.useRef<HTMLCanvasElement>(null);
  const limitLabelRef = React.useRef<HTMLSpanElement>(null);
  const motion = React.useRef(createMotion(on, measured));
  const wireLayout = React.useRef<WireLayout | null>(null);
  const chart = React.useRef<ChartData>({ samples, limit: limitWatts, hover: null });
  const batchRef = React.useRef<DotBatch | null>(null);
  const { ref: sparksRef, fire: fireSparks } = useBurst();

  const loop = useAnimationLoop(rootRef, step);
  const colors = usePalette(rootRef, RELAY_COLORS, () => loop.kick());
  const wireCanvas = useCanvas(wireRef, (surface) => {
    wireLayout.current = buildWire(surface.width, surface.height);
    loop.kick();
  });
  const chartCanvas = useCanvas(chartRef, () => loop.kick());

  // One sample a second while the card is on screen: the demo drift, the collected history and the energy count.
  const inView = useInView(rootRef);
  useInterval(
    () => {
      let watts = draw;
      if (demo) {
        watts = driftDemoPower(demoPower);
        setDemoPower(watts);
      }
      const sample = on ? watts : 0;
      if (history === undefined) setCollected((list) => appendSample(list, sample));
      if (energyToday === undefined) setAccrued((total) => total + sample / 3_600_000);
    },
    1000,
    inView && (demo || history === undefined || energyToday === undefined),
  );

  // Switching reaches the loop here, also when it comes from a controlled parent or a trip.
  React.useEffect(() => {
    const state = motion.current;
    if (state.on === on) return;
    state.on = on;
    state.springing = false;
    state.reading.velocity = 0;
    state.phaseTime = 0;
    if (on) {
      state.phase = "pulse";
      state.front = 0;
      state.reading.position = 0;
    } else {
      state.phase = "drain";
      state.drainFrom = state.front;
    }
    loop.kick();
  }, [on, loop]);

  React.useEffect(() => {
    const state = motion.current;
    state.target = measured;
    state.over = overloaded;
    loop.kick();
  }, [measured, overloaded, loop]);

  React.useEffect(() => {
    const previous = chart.current.samples;
    chart.current = { samples, limit: limitWatts, hover: hoverIndex };
    // a new sample slides the line one slot to the left instead of jumping
    if (advancedByOne(previous, samples) && !prefersReducedMotion()) motion.current.scroll = 1;
    loop.kick();
  }, [samples, limitWatts, hoverIndex, loop]);

  // Over the limit the reading shudders for 400 ms every 1.5 s.
  React.useEffect(() => {
    const element = readingRef.current;
    if (!alarm || reducedMotion || !element || typeof element.animate !== "function") return;
    const animation = element.animate(JITTER_KEYFRAMES, { duration: JITTER_PERIOD, iterations: Infinity });
    return () => animation.cancel();
  }, [alarm, reducedMotion]);

  // Auto-off: 1.5 s over the limit trips the relay.
  React.useEffect(() => {
    if (!overloaded || !autoOff) return;
    const timer = window.setTimeout(() => {
      setTripped(true);
      setOn(false);
      const origin = switchRef.current;
      if (origin) fireSparks(origin, TRIP_BURST);
    }, TRIP_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [overloaded, autoOff, setOn, fireSparks]);

  function step(time: number, delta: number) {
    const state = motion.current;
    const reduced = prefersReducedMotion();

    // The pulse runs out to the load on easeOutCubic; switching off drains the wire back toward the switch.
    if (state.phase === "pulse") {
      state.phaseTime += delta;
      const t = reduced ? 1 : clamp(state.phaseTime / PULSE_SECONDS, 0, 1);
      state.front = easeOutCubic(t);
      if (t >= 1) arrive(time, reduced);
    } else if (state.phase === "drain") {
      state.phaseTime += delta;
      const t = reduced ? 1 : clamp(state.phaseTime / DRAIN_SECONDS, 0, 1);
      state.front = state.drainFrom * (1 - t * t);
      if (t >= 1) {
        state.front = 0;
        state.phase = "idle";
      }
    }

    // The reading: held at 0 while the pulse travels, then the inrush spring, else the measured power.
    const value = state.reading;
    if (state.phase === "pulse") {
      value.position = 0;
      value.velocity = 0;
    } else if (state.springing && !reduced) {
      springStep(value, state.target, delta, INRUSH_STIFFNESS, INRUSH_DAMPING);
      const tolerance = Math.max(0.5, state.target * 0.004);
      if (Math.abs(value.position - state.target) < tolerance && Math.abs(value.velocity) < tolerance * 4) {
        settleReading();
      } else if (time - state.shownAt >= READING_INTERVAL) {
        // the digits take 380 ms to roll, so the spring is shown a few times rather than every frame
        state.shownAt = time;
        setInrush(Math.max(0, value.position));
      }
    } else {
      if (state.springing) settleReading();
      value.position = state.target;
      value.velocity = 0;
    }

    const warnGoal = state.over ? 1 : 0;
    state.warn = reduced ? warnGoal : approach(state.warn, warnGoal, delta, WARN_HALF_LIFE);
    if (Math.abs(state.warn - warnGoal) < 0.005) state.warn = warnGoal;

    // Current: speed and spacing follow the power on the wire, including the inrush surge.
    powerFlow(Math.max(0, value.position), FLOW);
    const flowing = FLOW.speed > 0 && state.front > 0;
    if (FLOW.speed > 0) {
      if (state.spacing > 0) {
        state.spacing = approach(state.spacing, FLOW.spacing, delta, SPACING_HALF_LIFE);
        state.speed = approach(state.speed, FLOW.speed, delta, SPEED_HALF_LIFE);
      } else {
        state.spacing = FLOW.spacing;
        state.speed = FLOW.speed;
      }
    }
    const flowGoal = flowing ? 1 : 0;
    state.flowAlpha = reduced ? flowGoal : approach(state.flowAlpha, flowGoal, delta, FLOW_FADE_HALF_LIFE);
    if (Math.abs(state.flowAlpha - flowGoal) < 0.01) state.flowAlpha = flowGoal;
    if (!reduced && state.spacing > 0) state.flowPhase = (state.flowPhase + (state.speed * delta) / state.spacing) % 1;

    // The chart scale and the one-slot scroll ease in instead of jumping.
    const data = chart.current;
    chartDomain(data.samples, DOMAIN);
    if (reduced || !state.domainReady) {
      state.lo = DOMAIN.lo;
      state.hi = DOMAIN.hi;
      state.domainReady = true;
    } else {
      state.lo = approach(state.lo, DOMAIN.lo, delta, DOMAIN_HALF_LIFE);
      state.hi = approach(state.hi, DOMAIN.hi, delta, DOMAIN_HALF_LIFE);
      const snapDistance = (DOMAIN.hi - DOMAIN.lo) * 0.002;
      if (Math.abs(state.lo - DOMAIN.lo) < snapDistance) state.lo = DOMAIN.lo;
      if (Math.abs(state.hi - DOMAIN.hi) < snapDistance) state.hi = DOMAIN.hi;
    }
    state.scroll = reduced ? 0 : approach(state.scroll, 0, delta, SCROLL_HALF_LIFE);
    if (state.scroll < 0.004) state.scroll = 0;

    const palette = colors.current;
    if (palette && state.inksFrom !== palette) {
      state.inks = buildInks(palette);
      state.inksFrom = palette;
    }
    const inks = state.inks;
    const batch = (batchRef.current ??= new DotBatch());
    const wireSurface = wireCanvas.current;
    const layout = wireLayout.current;
    if (inks && wireSurface && layout) paintWire(wireSurface.context, layout, inks, state, reduced, batch);
    const chartSurface = chartCanvas.current;
    if (inks && chartSurface) placeLimitLabel(limitLabelRef.current, paintChart(chartSurface, data, inks, state, batch));

    const domainMoving = state.lo !== DOMAIN.lo || state.hi !== DOMAIN.hi;
    const particles = !reduced && state.flowAlpha > 0;
    return state.phase !== "idle" || state.springing || particles || state.warn !== warnGoal || state.scroll !== 0 || domainMoving || !inks;
  }

  /** The pulse reached the load: light it, burst, and jump the reading to the inrush peak. */
  function arrive(time: number, reduced: boolean) {
    const state = motion.current;
    state.phase = "idle";
    state.front = 1;
    setPending(false);
    if (reduced) return;
    const peak = state.target * INRUSH_FACTOR;
    state.reading.position = peak;
    state.reading.velocity = 0;
    state.springing = true;
    state.shownAt = time;
    setInrush(peak);
    const glyph = glyphRef.current;
    if (!glyph) return;
    if (typeof glyph.animate === "function") {
      glyph.animate(GLYPH_FLASH_KEYFRAMES, { duration: 500, easing: "cubic-bezier(.1,.8,.3,1)" });
      glyph.animate(GLYPH_POP_KEYFRAMES, { duration: 420, easing: "cubic-bezier(.2,.8,.2,1)" });
    }
    fireSparks(glyph, ARRIVAL_BURST);
  }

  function settleReading() {
    const state = motion.current;
    state.springing = false;
    state.reading.position = state.target;
    state.reading.velocity = 0;
    setInrush(null);
  }

  function handleChartPointer(event: React.PointerEvent<HTMLDivElement>) {
    const count = samples.length;
    if (count === 0) {
      setHover(null);
      return;
    }
    const rect = event.currentTarget.getBoundingClientRect();
    const slotWidth = (rect.width - 2 * CHART_PAD_X) / (SLOTS - 1);
    if (!(slotWidth > 0)) return;
    const slot = Math.round((event.clientX - rect.left - CHART_PAD_X) / slotWidth);
    setHover(clamp(slot - (SLOTS - count), 0, count - 1));
  }

  const limitText = `${formatNumber(limitWatts, 0, locale)} W`;
  const showTripped = tripped && !on;
  const status: { tone: StatusTone; text: string } = showTripped
    ? { tone: "destructive", text: "Tripped · overload" }
    : overloaded
      ? { tone: "warning", text: `Over ${limitText}` }
      : on
        ? { tone: "accent", text: "On" }
        : { tone: "neutral", text: "Off" };
  const announcement = showTripped
    ? `${label} tripped on overload and switched off.`
    : overloaded
      ? `${label} is over the limit of ${limitText}.`
      : "";
  const energyText = formatEnergy(energy, locale);
  const costText = formatCost(energy * priceValue, currency, locale);
  const hoverSlot = hoverIndex === null ? 0 : SLOTS - samples.length + hoverIndex;

  return (
    <div
      ref={rootRef}
      data-slot="home-relay"
      role="group"
      aria-labelledby={labelId}
      data-state={on ? "on" : "off"}
      data-overload={overloaded ? "" : undefined}
      data-tripped={showTripped ? "" : undefined}
      data-disabled={disabled ? "" : undefined}
      className={cn(HOME_CARD, "relative grid w-full max-w-[380px] gap-3 p-4 text-foreground [-webkit-tap-highlight-color:transparent]", className)}
      {...props}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="grid min-w-0 gap-0.5">
          <label
            id={labelId}
            htmlFor={switchId}
            className={cn("truncate text-[13px] leading-4 font-medium select-none", disabled ? "cursor-not-allowed" : "cursor-pointer")}
          >
            {label}
          </label>
          <span className="truncate text-[12px] leading-4 text-muted-foreground">
            {LOAD_NAMES[loadKind]} · limit <span className="font-mono tabular-nums">{limitText}</span>
          </span>
        </div>
        <StatusChip tone={status.tone} dot>
          {status.text}
        </StatusChip>
      </div>

      <div className="relative flex h-[56px] items-center justify-between">
        <canvas ref={wireRef} aria-hidden="true" className="absolute inset-0 block size-full" />
        <HomeSwitch ref={switchRef} id={switchId} size="lg" checked={on} onCheckedChange={setOn} disabled={disabled} className="z-[1]" />
        <span
          ref={glyphRef}
          aria-hidden="true"
          className={cn(
            "relative z-[1] grid size-[52px] shrink-0 place-items-center rounded-full border bg-card transition-[color,border-color] duration-300 motion-reduce:transition-none",
            alarm
              ? "border-[color-mix(in_srgb,var(--lumesec-warning)_55%,var(--border))] text-lumesec-warning"
              : lit
                ? "border-[color-mix(in_srgb,var(--lumesec)_45%,var(--border))] text-lumesec"
                : "border-border text-muted-foreground",
          )}
        >
          <HomeIcon name={LOAD_ICONS[loadKind]} size={22} />
        </span>
      </div>

      <div className="grid gap-1.5">
        <p
          ref={readingRef}
          className={cn(
            "m-0 flex items-baseline gap-1.5 text-[40px] leading-none font-semibold tracking-[-0.02em] whitespace-nowrap transition-colors duration-300 motion-reduce:transition-none",
            alarm ? "text-lumesec-warning" : lit ? "text-foreground" : "text-muted-foreground",
          )}
        >
          <RollDigits value={reading.value} direction={roll.direction} />
          <RollText
            text={reading.unit}
            direction={roll.direction}
            reserve={POWER_UNITS}
            className="text-[16px] leading-none font-medium tracking-normal text-muted-foreground"
          />
        </p>
        <p className="m-0 flex items-baseline gap-1 text-[12px] leading-4 whitespace-nowrap text-muted-foreground">
          <span>Today</span>
          <RollDigits value={energyText.value} className="font-mono text-foreground" />
          <span>{energyText.unit}</span>
          <span aria-hidden="true">·</span>
          <RollDigits value={costText} className="font-mono text-foreground" />
        </p>
      </div>

      <div className="grid gap-1">
        <div
          role="img"
          aria-label={chartSummary(samples, locale)}
          onPointerDown={handleChartPointer}
          onPointerMove={handleChartPointer}
          onPointerLeave={() => setHover(null)}
          onPointerCancel={() => setHover(null)}
          className="relative h-[44px] touch-pan-y"
        >
          <canvas ref={chartRef} aria-hidden="true" className="absolute inset-0 block size-full" />
          <span
            ref={limitLabelRef}
            aria-hidden="true"
            className="pointer-events-none absolute top-0 left-0 rounded-[3px] bg-card px-1 font-mono text-[10px] leading-[14px] text-[color-mix(in_srgb,var(--lumesec-warning)_78%,var(--foreground))] tabular-nums opacity-0 transition-opacity duration-200 motion-reduce:transition-none"
          >
            {limitText}
          </span>
          {samples.length === 0 ? (
            <span aria-hidden="true" className="absolute inset-0 grid place-items-center">
              <span className="rounded-md bg-card px-2 text-[12px] leading-4 text-muted-foreground">No readings yet</span>
            </span>
          ) : null}
          {hoverIndex !== null ? (
            <span
              aria-hidden="true"
              className="pointer-events-none absolute -top-7 z-[2] -translate-x-1/2 rounded-md border border-border bg-card px-1.5 py-0.5 font-mono text-[11px] leading-4 whitespace-nowrap text-foreground tabular-nums shadow-[0_6px_16px_-8px_rgb(0_0_0/0.35)]"
              style={{ left: `clamp(50px, calc(${CHART_PAD_X}px + (100% - ${CHART_PAD_X * 2}px) * ${hoverSlot / (SLOTS - 1)}), calc(100% - 50px))` }}
            >
              {sampleText(samples, hoverIndex, locale)}
            </span>
          ) : null}
        </div>
        <div aria-hidden="true" className="flex justify-between font-mono text-[10.5px] leading-3 text-muted-foreground tabular-nums">
          <span>−1 min</span>
          <span>now</span>
        </div>
      </div>

      <span role="status" className="sr-only">
        {announcement}
      </span>
      <BurstLayer ref={sparksRef} />
    </div>
  );
}

/* Constants ------------------------------------------------------------------------------------------- */

const LOAD_ICONS: Record<RelayLoad, HomeIconName> = {
  lamp: "lamp",
  heater: "heater",
  socket: "socket",
  pump: "pump",
  appliance: "appliance",
};

const LOAD_NAMES: Record<RelayLoad, string> = {
  lamp: "Lamp",
  heater: "Heater",
  socket: "Socket",
  pump: "Pump",
  appliance: "Appliance",
};

const POWER_UNITS: readonly string[] = ["W", "kW", "MW"];

// Demo data
const DEMO_POWER = 64;
const DEMO_ENERGY = 1.24;
/** The demo lamp drifts by up to ±1.2 % a second and stays within ±3 % of its draw. */
const DEMO_DRIFT = 0.024;
const DEMO_RANGE = 0.03;

/** Samples in the history: one minute at one per second. */
const SLOTS = 60;

// Switching on
/** Seconds for the pulse to run from the switch to the load. */
const PULSE_SECONDS = 0.28;
/** Width (standard deviation) of the pulse's Gaussian brightening, in px along the wire. */
const PULSE_SIGMA = 10;
/** Seconds for the live wire to drain back to the switch. */
const DRAIN_SECONDS = 0.2;
/** A load draws this multiple of its running power for a moment when it is switched on. */
const INRUSH_FACTOR = 1.6;
const INRUSH_STIFFNESS = 180;
const INRUSH_DAMPING = 0.55;
/** Seconds between reading updates while the inrush spring moves. */
const READING_INTERVAL = 0.16;
const TRIP_DELAY_MS = 1500;

// Wire, in CSS px
/** Width of the large `HomeSwitch` and the glyph circle. */
const SWITCH_WIDTH = 52;
const GLYPH_SIZE = 52;
/** Room between the wire's ends and the switch and the glyph. */
const WIRE_GAP = 5;
/** How far the middle of the wire hangs below its ends. */
const WIRE_DIP = 14;
const WIRE_PITCH = 3;
const WIRE_DOT = 1.5;
const IDLE_ALPHA = 0.35;
const LIVE_ALPHA = 0.55;
/** Under the reduced-motion chevrons the live wire is quieter, so the arrows read. */
const REDUCED_LIVE_ALPHA = 0.32;
/** The live front is fuzzy by up to this many px, so it advances like a reveal rather than a ruler. */
const REVEAL_JITTER = 6;
/** Particles fade in and out over this many px at the ends of the wire. */
const PARTICLE_FADE = 10;

// Easing half-lives in seconds
const WARN_HALF_LIFE = 0.08;
const SPACING_HALF_LIFE = 0.2;
const SPEED_HALF_LIFE = 0.12;
const FLOW_FADE_HALF_LIFE = 0.08;
const DOMAIN_HALF_LIFE = 0.15;
const SCROLL_HALF_LIFE = 0.08;

// Chart, in CSS px
const CHART_PAD_X = 2;
const CHART_TOP = 4;
const CHART_BOTTOM = 2;
/** Dots of the line sit every 2px along it. */
const LINE_STEP = 2;
const LINE_DOT = 1.5;
/** The area under the line is an ordered dither on a 2px grid, showing cells whose threshold is below 0.3. */
const AREA_PITCH = 2;
const AREA_THRESHOLD = 0.3;
const AREA_ALPHA = 0.5;
/** Headroom above the highest sample, as a share of the shown span. */
const HEADROOM = 0.1;

const RELAY_COLORS = {
  foreground: ["--foreground", "#09090b"],
  muted: ["--muted-foreground", "#71717b"],
  accent: ["--lumesec", "#6219f3"],
  glint: ["--lumesec-glint", "#c9bdff"],
  warning: ["--lumesec-warning", "#d97706"],
} as const satisfies Record<string, ColorToken>;

type RelayPalette = Palette<keyof typeof RELAY_COLORS>;

const accentMix = (percent: number) => `color-mix(in srgb, var(--lumesec) ${percent}%, transparent)`;

const GLYPH_FLASH_KEYFRAMES: Keyframe[] = [
  { boxShadow: `0 0 0 1px ${accentMix(90)}, 0 0 24px 4px ${accentMix(55)}` },
  { boxShadow: `0 0 0 1px ${accentMix(0)}, 0 0 24px 4px ${accentMix(0)}` },
];

const GLYPH_POP_KEYFRAMES: Keyframe[] = [{ transform: "scale(1)" }, { transform: "scale(1.12)", offset: 0.35 }, { transform: "scale(1)" }];

const JITTER_PERIOD = 1500;
/** Eight 50 ms steps of ±0.6 px, then still for the rest of the 1.5 s period. */
const JITTER_KEYFRAMES: Keyframe[] = [
  ...Array.from({ length: 8 }, (_, i): Keyframe => ({
    offset: (i * 50) / JITTER_PERIOD,
    transform: `translateX(${i % 2 === 0 ? 0.6 : -0.6}px)`,
    easing: "step-end",
  })),
  { offset: 400 / JITTER_PERIOD, transform: "translateX(0)" },
  { offset: 1, transform: "translateX(0)" },
];

const ARRIVAL_BURST: BurstOptions = { count: 18, colors: ["--lumesec", "--lumesec-glint"], speed: [60, 220], life: [0.35, 0.8] };
const TRIP_BURST: BurstOptions = { count: 26, colors: ["--destructive", "--lumesec-warning"], speed: [70, 260], life: [0.35, 0.9] };

/** Scratch objects for the loop, so a frame allocates nothing per dot. */
const FLOW = { speed: 0, spacing: 0 };
const DOMAIN = { lo: 0, hi: 1 };
const POINT: PathPoint = { x: 0, y: 0, angle: 0 };
const LIVE: RGB = [0, 0, 0];
const HEAD: RGB = [0, 0, 0];
const MIX: RGB = [0, 0, 0];
const LINE_X = new Float32Array(SLOTS);
const LINE_Y = new Float32Array(SLOTS);
const LINE_V = new Float32Array(SLOTS);

/* Values ---------------------------------------------------------------------------------------------- */

/** A minute of demo readings that ends on the demo lamp's current draw, the same on server and client. */
function demoHistory(): number[] {
  const random = seededRandom(17);
  const samples = new Array<number>(SLOTS);
  let watts = DEMO_POWER;
  for (let i = SLOTS - 1; i >= 0; i--) {
    samples[i] = watts;
    watts = clampDemo(watts * (1 + (random() - 0.5) * DEMO_DRIFT));
  }
  return samples;
}

function driftDemoPower(watts: number): number {
  return clampDemo(watts * (1 + (Math.random() - 0.5) * DEMO_DRIFT));
}

const clampDemo = (watts: number) => Math.round(clamp(watts, DEMO_POWER * (1 - DEMO_RANGE), DEMO_POWER * (1 + DEMO_RANGE)) * 10) / 10;

function appendSample(list: readonly number[], sample: number): number[] {
  return list.length >= SLOTS ? [...list.slice(list.length - SLOTS + 1), sample] : [...list, sample];
}

/** The last 60 samples; negative readings become 0 and non-finite ones gaps. */
function normalizeHistory(history: readonly number[]): number[] {
  return history.slice(-SLOTS).map((value) => (Number.isFinite(value) ? Math.max(0, value) : Number.NaN));
}

/** Whether `next` is `previous` with one sample appended (and the oldest dropped once the minute is full). */
function advancedByOne(previous: readonly number[], next: readonly number[]): boolean {
  if (previous === next || previous.length === 0 || sameSamples(previous, next)) return false;
  if (next.length === previous.length + 1) {
    for (let i = 0; i < previous.length; i++) if (!Object.is(previous[i], next[i])) return false;
    return true;
  }
  if (next.length === previous.length) {
    for (let i = 0; i < previous.length - 1; i++) if (!Object.is(previous[i + 1], next[i])) return false;
    return true;
  }
  return false;
}

function sameSamples(a: readonly number[], b: readonly number[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) if (!Object.is(a[i], b[i])) return false;
  return true;
}

/** The y range of the chart: the samples' range plus 10 % headroom, never below 0 and never flatter than 10 % of the peak. */
function chartDomain(samples: readonly number[], out: { lo: number; hi: number }) {
  let min = Number.POSITIVE_INFINITY;
  let max = Number.NEGATIVE_INFINITY;
  for (const value of samples) {
    if (!Number.isFinite(value)) continue;
    if (value < min) min = value;
    if (value > max) max = value;
  }
  if (!Number.isFinite(max)) {
    out.lo = 0;
    out.hi = 1;
    return out;
  }
  const span = Math.max(max - min, max * 0.1, 1);
  out.hi = max + span * HEADROOM;
  out.lo = Math.max(0, min - span * HEADROOM);
  return out;
}

function chartSummary(samples: readonly number[], locale: string): string {
  let min = Number.POSITIVE_INFINITY;
  let max = Number.NEGATIVE_INFINITY;
  for (const value of samples) {
    if (!Number.isFinite(value)) continue;
    min = Math.min(min, value);
    max = Math.max(max, value);
  }
  if (!Number.isFinite(max)) return "Last minute: no readings yet";
  const unit = powerUnitFor(max);
  const low = formatPower(min, { unit, locale }).value;
  const high = formatPower(max, { unit, locale }).value;
  return low === high ? `Last minute: ${high} ${unit}` : `Last minute: ${low} to ${high} ${unit}`;
}

function sampleText(samples: readonly number[], index: number, locale: string): string {
  const age = samples.length - 1 - index;
  const when = age === 0 ? "now" : `−${age} s`;
  const value = samples[index];
  if (!Number.isFinite(value)) return `${when} · no reading`;
  const power = formatPower(value, { locale });
  return `${when} · ${power.value} ${power.unit}`;
}

const rgbCss = (color: RGB) => `rgb(${color[0] | 0},${color[1] | 0},${color[2] | 0})`;

function mixInto(out: RGB, from: RGB, to: RGB, t: number): RGB {
  out[0] = from[0] + (to[0] - from[0]) * t;
  out[1] = from[1] + (to[1] - from[1]) * t;
  out[2] = from[2] + (to[2] - from[2]) * t;
  return out;
}

/* Motion state ---------------------------------------------------------------------------------------- */

interface RelayInks {
  idle: RGB;
  accent: RGB;
  warning: RGB;
  /** The bright head of a particle and of the pulse: toward the glint on dark themes, deeper on light ones. */
  headAccent: RGB;
  headWarning: RGB;
  glow: RGB;
  dark: boolean;
}

function buildInks(palette: RelayPalette): RelayInks {
  return {
    idle: palette.muted,
    accent: palette.accent,
    warning: palette.warning,
    headAccent: palette.dark ? mixRgb(palette.accent, palette.glint, 0.7) : mixRgb(palette.accent, palette.foreground, 0.25),
    headWarning: mixRgb(palette.warning, palette.foreground, palette.dark ? 0.35 : 0.2),
    glow: palette.dark ? palette.glint : palette.accent,
    dark: palette.dark,
  };
}

/** The wire from the switch to the load, sampled once per resize. */
interface WireLayout {
  width: number;
  height: number;
  path: PathSampler;
  count: number;
  x: Float32Array;
  y: Float32Array;
  /** Distance of each dot along the wire. */
  distance: Float32Array;
  /** Distance plus a stable jitter: a dot is live once the front passes it. */
  reveal: Float32Array;
}

/** What the chart draws; written after each render, read by the loop. */
interface ChartData {
  samples: readonly number[];
  limit: number;
  /** Index of the hovered sample, or null. */
  hover: number | null;
}

/** Everything the animation loop mutates. Lives in a ref, never in React state. */
interface RelayMotion {
  /** The relay state the loop last saw. */
  on: boolean;
  phase: "idle" | "pulse" | "drain";
  /** Seconds since the pulse or the drain started. */
  phaseTime: number;
  /** How much of the wire is live, 0 (switch) to 1 (load). */
  front: number;
  /** Where the drain started from. */
  drainFrom: number;
  /** The measured power in watts: the power while on, else 0. */
  target: number;
  over: boolean;
  /** The shown power: the inrush spring after switching on, else the target. */
  reading: { position: number; velocity: number };
  springing: boolean;
  /** Loop time in seconds of the last reading update during the spring. */
  shownAt: number;
  /** Mix toward the warning colour, 0 to 1. */
  warn: number;
  /** Position of the particle train, as a share of the spacing. */
  flowPhase: number;
  speed: number;
  /** Distance between particles in px; 0 until the first flow. */
  spacing: number;
  flowAlpha: number;
  lo: number;
  hi: number;
  domainReady: boolean;
  /** Chart offset in slots: 1 when a new sample arrives, easing to 0. */
  scroll: number;
  inks: RelayInks | null;
  inksFrom: RelayPalette | null;
}

function createMotion(on: boolean, target: number): RelayMotion {
  return {
    on,
    phase: "idle",
    phaseTime: 0,
    front: on ? 1 : 0,
    drainFrom: 0,
    target,
    over: false,
    reading: { position: target, velocity: 0 },
    springing: false,
    shownAt: 0,
    warn: 0,
    flowPhase: 0,
    speed: 0,
    spacing: 0,
    flowAlpha: 0,
    lo: 0,
    hi: 1,
    domainReady: false,
    scroll: 0,
    inks: null,
    inksFrom: null,
  };
}

/** A cubic from the switch's right edge to the glyph's left edge that hangs 14px in the middle, dotted every 3px. */
function buildWire(width: number, height: number): WireLayout | null {
  const startX = SWITCH_WIDTH + WIRE_GAP;
  const endX = width - GLYPH_SIZE - WIRE_GAP;
  const span = endX - startX;
  if (span < 12) return null;
  const middle = height / 2;
  // a cubic with both handles at the same depth hangs three quarters of that depth at its middle
  const sag = middle + WIRE_DIP / 0.75;
  const path = createPathSampler(
    cubicPoints({ x: startX, y: middle }, { x: startX + span * 0.28, y: sag }, { x: endX - span * 0.28, y: sag }, { x: endX, y: middle }, 48),
  );
  const count = Math.max(2, Math.floor(path.length / WIRE_PITCH) + 1);
  const stepLength = path.length / (count - 1);
  const layout: WireLayout = {
    width,
    height,
    path,
    count,
    x: new Float32Array(count),
    y: new Float32Array(count),
    distance: new Float32Array(count),
    reveal: new Float32Array(count),
  };
  for (let i = 0; i < count; i++) {
    const distance = i * stepLength;
    path.at(distance, POINT);
    layout.x[i] = POINT.x;
    layout.y[i] = POINT.y;
    layout.distance[i] = distance;
    layout.reveal[i] = distance + hash(i * 7.31 + 2.3) * REVEAL_JITTER;
  }
  return layout;
}

/* Drawing --------------------------------------------------------------------------------------------- */

/** The dotted wire, the travelling pulse and the current flowing to the load. */
function paintWire(context: CanvasRenderingContext2D, wire: WireLayout, inks: RelayInks, state: RelayMotion, reduced: boolean, batch: DotBatch) {
  context.clearRect(0, 0, wire.width, wire.height);
  const length = wire.path.length;
  const frontDistance = state.front * length;
  const liveEdge = state.front * (length + REVEAL_JITTER);
  const live = mixInto(LIVE, inks.accent, inks.warning, state.warn);
  const head = mixInto(HEAD, inks.headAccent, inks.headWarning, state.warn);
  const liveAlpha = reduced ? REDUCED_LIVE_ALPHA : LIVE_ALPHA;
  const pulsing = state.phase === "pulse" && !reduced;
  const twoSigmaSquared = 2 * PULSE_SIGMA * PULSE_SIGMA;

  for (let i = 0; i < wire.count; i++) {
    const isLive = wire.reveal[i] < liveEdge;
    const base = isLive ? live : inks.idle;
    let alpha = isLive ? liveAlpha : IDLE_ALPHA;
    if (pulsing) {
      const offset = wire.distance[i] - frontDistance;
      const glow = Math.exp(-(offset * offset) / twoSigmaSquared);
      if (glow > 0.02) {
        alpha = Math.min(1, alpha + glow * 0.45);
        batch.add(wire.x[i], wire.y[i], WIRE_DOT + glow * 1.5, mixInto(MIX, base, head, glow), alpha);
        continue;
      }
    }
    batch.add(wire.x[i], wire.y[i], WIRE_DOT, base, alpha);
  }
  // terminals where the wire meets the switch and the load
  const last = wire.count - 1;
  batch.add(wire.x[0], wire.y[0], 3, state.front > 0 ? live : inks.idle, 0.85);
  batch.add(wire.x[last], wire.y[last], 3, state.front >= 1 ? live : inks.idle, 0.85);
  batch.flush(context);

  if (pulsing) {
    wire.path.at(frontDistance, POINT);
    withLight(context, inks.dark, () => drawGlow(context, inks.glow, POINT.x, POINT.y, 14, 0.45));
  }

  if (reduced) {
    // the flow as static chevrons pointing at the load
    if (state.flowAlpha > 0 && frontDistance > 0) drawChevrons(context, wire.path, { color: live, alpha: 0.9, spacing: 18, size: 3, to: frontDistance });
    return;
  }
  if (state.flowAlpha <= 0 || !(state.spacing > 0) || frontDistance <= 0) return;
  // particles: a 2px bright head with two fading dots behind it
  for (let distance = state.flowPhase * state.spacing; distance <= frontDistance; distance += state.spacing) {
    const fade = state.flowAlpha * smoothstep(0, PARTICLE_FADE, distance) * (1 - smoothstep(length - PARTICLE_FADE, length, distance));
    if (fade < 0.03) continue;
    wire.path.at(distance, POINT);
    batch.add(POINT.x, POINT.y, 2, head, fade);
    wire.path.at(distance - 3, POINT);
    batch.add(POINT.x, POINT.y, WIRE_DOT, live, fade * 0.7);
    wire.path.at(distance - 6, POINT);
    batch.add(POINT.x, POINT.y, WIRE_DOT, live, fade * 0.35);
  }
  batch.flush(context);
}

/** The dotted history line, its dithered area, the limit and the hover marker. Returns the limit's y, or null. */
function paintChart(surface: CanvasSurface, data: ChartData, inks: RelayInks, state: RelayMotion, batch: DotBatch): number | null {
  const { context, width, height, dpr } = surface;
  context.clearRect(0, 0, width, height);
  const { samples, limit } = data;
  const count = Math.min(samples.length, SLOTS);
  const first = samples.length - count;
  const top = CHART_TOP;
  const bottom = height - CHART_BOTTOM;
  const range = Math.max(1e-6, state.hi - state.lo);
  const slotWidth = (width - 2 * CHART_PAD_X) / (SLOTS - 1);
  let finite = 0;
  for (let i = 0; i < count; i++) {
    const value = samples[first + i];
    LINE_X[i] = CHART_PAD_X + (SLOTS - count + i + state.scroll) * slotWidth;
    if (Number.isFinite(value)) {
      LINE_V[i] = value;
      LINE_Y[i] = bottom - ((value - state.lo) / range) * (bottom - top);
      finite++;
    } else {
      LINE_V[i] = Number.NaN;
      LINE_Y[i] = Number.NaN;
    }
  }

  if (finite === 0) {
    // empty: a faint dotted baseline under the "No readings yet" note
    for (let x = 1.5; x < width; x += 3) batch.add(x, bottom - 0.5, 1, inks.idle, 0.3);
    batch.flush(context);
    return null;
  }

  let limitY: number | null = null;
  if (limit >= state.lo && limit <= state.hi) {
    limitY = Math.round((bottom - ((limit - state.lo) / range) * (bottom - top)) * dpr) / dpr;
    context.globalAlpha = 0.6;
    context.fillStyle = rgbCss(inks.warning);
    for (let x = 0; x < width; x += 6) context.fillRect(x, limitY, 3, 1);
    context.globalAlpha = 1;
  }

  // Area: screen-fixed dither cells under the line, so the texture stays put while the line scrolls over it.
  if (count >= 2) {
    let segment = 0;
    const columns = Math.ceil(width / AREA_PITCH);
    for (let column = 0; column < columns; column++) {
      const x = column * AREA_PITCH + AREA_PITCH / 2;
      while (segment < count - 2 && LINE_X[segment + 1] < x) segment++;
      const x0 = LINE_X[segment];
      const x1 = LINE_X[segment + 1];
      const y0 = LINE_Y[segment];
      const y1 = LINE_Y[segment + 1];
      if (x < x0 || x > x1 || !Number.isFinite(y0) || !Number.isFinite(y1)) continue;
      const t = (x - x0) / Math.max(1e-6, x1 - x0);
      const lineY = y0 + (y1 - y0) * t;
      const value = LINE_V[segment] + (LINE_V[segment + 1] - LINE_V[segment]) * t;
      const color = value > limit ? inks.warning : inks.accent;
      const depth = Math.max(1, bottom - lineY);
      for (let row = Math.ceil((lineY + 2) / AREA_PITCH); row * AREA_PITCH <= bottom; row++) {
        if (bayer(column, row) >= AREA_THRESHOLD) continue;
        const y = row * AREA_PITCH;
        batch.add(x, y, 1, color, AREA_ALPHA * (1 - 0.55 * ((y - lineY) / depth)));
      }
    }
  }

  // Line: dots every 2px along it, amber where it runs above the limit.
  let carry = 0;
  for (let k = 0; k < count - 1; k++) {
    const y0 = LINE_Y[k];
    const y1 = LINE_Y[k + 1];
    if (!Number.isFinite(y0) || !Number.isFinite(y1)) {
      carry = 0;
      continue;
    }
    const dx = LINE_X[k + 1] - LINE_X[k];
    const dy = y1 - y0;
    const segmentLength = Math.hypot(dx, dy);
    let distance = carry;
    for (; distance < segmentLength; distance += LINE_STEP) {
      const t = distance / segmentLength;
      const value = LINE_V[k] + (LINE_V[k + 1] - LINE_V[k]) * t;
      batch.add(LINE_X[k] + dx * t, y0 + dy * t, LINE_DOT, value > limit ? inks.warning : inks.accent, 1);
    }
    carry = distance - segmentLength;
  }
  let newest = -1;
  for (let k = 0; k < count; k++) {
    if (!Number.isFinite(LINE_Y[k])) continue;
    newest = k;
    const alone = (k === 0 || !Number.isFinite(LINE_Y[k - 1])) && (k === count - 1 || !Number.isFinite(LINE_Y[k + 1]));
    if (alone) batch.add(LINE_X[k], LINE_Y[k], LINE_DOT, LINE_V[k] > limit ? inks.warning : inks.accent, 1);
  }
  // the newest reading gets a larger dot, the live end of the line
  if (newest >= 0) batch.add(LINE_X[newest], LINE_Y[newest], 3, LINE_V[newest] > limit ? inks.warning : inks.accent, 1);

  const hover = data.hover;
  if (hover !== null && hover >= 0 && hover < count) {
    const x = CHART_PAD_X + (SLOTS - count + hover) * slotWidth;
    for (let y = top; y <= bottom; y += 3) batch.add(x, y, 1, inks.idle, 0.6);
    if (Number.isFinite(LINE_Y[hover])) batch.add(x, LINE_Y[hover], 4, LINE_V[hover] > limit ? inks.warning : inks.accent, 1);
  }
  batch.flush(context);
  return limitY;
}

/** Puts the limit's DOM label on the dashed line, or hides it while the limit is out of range. */
function placeLimitLabel(label: HTMLSpanElement | null, limitY: number | null) {
  if (!label) return;
  if (limitY === null) {
    label.style.opacity = "0";
    return;
  }
  label.style.opacity = "1";
  label.style.transform = `translateY(${(limitY - 6.5).toFixed(1)}px)`;
}
