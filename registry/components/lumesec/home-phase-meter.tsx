"use client";

import * as React from "react";

import { useCanvas, type CanvasSurface } from "@/lib/lumesec/canvas";
import { usePalette, type ColorToken, type Palette } from "@/lib/lumesec/color";
import {
  approach,
  DotBatch,
  drawGlow,
  finiteOr,
  formatNumber,
  HOME_CARD,
  lightInk,
  RollDigits,
  shortestArc,
  StatusChip,
  withLight,
} from "@/lib/lumesec/home";
import { clamp, rgba, TAU, type RGB } from "@/lib/lumesec/math";
import { prefersReducedMotion, springStep, useAnimationLoop, useInView, useInterval, useReducedMotion } from "@/lib/lumesec/motion";
import { BurstLayer, useBurst, type BurstOptions } from "@/lib/lumesec/sparks";
import { useControllableState } from "@/lib/lumesec/use-controllable-state";
import { cn } from "@/lib/utils";

/** The reading of one phase. */
export interface PhaseReading {
  /** Voltage between the phase and neutral, in volts. */
  voltage: number;
  /** Current in amperes. */
  current: number;
  /** Power factor from 0 to 1, taken as lagging (the current lags its voltage, as with motors and power supplies). */
  powerFactor: number;
  /** Active power in watts. Computed as `voltage × current × powerFactor` when omitted. */
  power?: number;
}

/** The readings of L1, L2 and L3, in that order. */
export type PhaseReadings = readonly [PhaseReading, PhaseReading, PhaseReading];

/** A row of the table and the vector it belongs to: a phase, or `total` for the neutral, the phasor sum of the three. */
export type PhaseMeterRow = "L1" | "L2" | "L3" | "total";

/** Props of `HomePhaseMeter`. */
export interface HomePhaseMeterProps extends React.ComponentProps<"div"> {
  /**
   * One reading per phase. While it is undefined the meter shows demo readings of about 6 A per phase that drift by
   * up to ±0.3 A once a second.
   */
  phases?: PhaseReadings;
  /** Current at the outer ring, in amperes. Derived from the readings when omitted. */
  maxCurrent?: number;
  /** Turns the diagram slowly, like a live phasor display. The animation then runs continuously. Default false. */
  rotate?: boolean;
  /** Rotation in degrees per second; negative values turn clockwise. Default 20. */
  rotationSpeed?: number;
  /**
   * Neutral current, as a share of the mean phase current, above which the meter counts as imbalanced: the neutral
   * turns amber and a warning chip appears. Default 0.25.
   */
  imbalanceThreshold?: number;
  /** The highlighted row and vector (controlled). `null` highlights nothing. Use with `onHighlightChange`. */
  highlight?: PhaseMeterRow | null;
  /** The row highlighted at first when uncontrolled. Default null. */
  defaultHighlight?: PhaseMeterRow | null;
  /** Called when hovering or focusing a row, or hovering a vector, changes the highlight. */
  onHighlightChange?: (row: PhaseMeterRow | null) => void;
  /** Heading of the card, and part of the diagram's accessible name. Default "Main meter". */
  label?: string;
  /** Locale for numbers. Default `en-US`. */
  locale?: string;
}

/**
 * A three-phase power meter drawn as a phasor diagram. The three current vectors sit 120 degrees apart, each as long
 * as its phase current and turned from its voltage marker by the angle of its power factor. When the readings change
 * the vectors glide on an easing curve and leave a short dotted afterglow, like a phosphor scope trace. The neutral
 * current, the phasor sum of the three, grows from the centre: it stays short while the phases are balanced and turns
 * amber, with a pulsing tip, once it passes `imbalanceThreshold` of the mean current. A table of voltage, current,
 * power and power factor per phase rolls its figures underneath; hovering or focusing a row picks out its vector, and
 * the Total row draws how the three currents add up to the neutral.
 *
 * @example
 * <HomePhaseMeter label="Workshop" phases={[l1, l2, l3]} maxCurrent={32} />
 */
export function HomePhaseMeter({
  phases,
  maxCurrent,
  rotate = false,
  rotationSpeed = 20,
  imbalanceThreshold = 0.25,
  highlight,
  defaultHighlight = null,
  onHighlightChange,
  label = "Main meter",
  locale = "en-US",
  className,
  ...props
}: HomePhaseMeterProps) {
  const [active, setActive] = useControllableState<PhaseMeterRow | null>({
    value: highlight,
    defaultValue: defaultHighlight,
    onChange: onHighlightChange,
  });
  const reducedMotion = useReducedMotion();

  // Demo readings drift once a second while no readings are passed.
  const demo = phases === undefined;
  const [demoPhases, setDemoPhases] = React.useState<PhaseReadings>(DEMO_PHASES);
  const readings = React.useMemo(() => normalizeReadings(phases ?? demoPhases), [phases, demoPhases]);

  // The table and the chip follow the readings at most once a second, so the digits finish rolling.
  const [shown, setShown] = React.useState(readings);
  const shownAt = React.useRef(0);
  React.useEffect(() => {
    if (shown === readings) return;
    const wait = Math.max(0, ROLL_INTERVAL_MS - (performance.now() - shownAt.current));
    const timer = window.setTimeout(() => {
      shownAt.current = performance.now();
      setShown(readings);
    }, wait);
    return () => window.clearTimeout(timer);
  }, [readings, shown]);

  // The outer ring: a larger scale applies at once, so no vector overflows; a smaller one only after 2 s.
  const explicitScale = maxCurrent !== undefined;
  const wantedScale = explicitScale ? finiteOr(maxCurrent, 16, 0.1) : autoScale(readings);
  const [scale, setScale] = React.useState(wantedScale);
  if (wantedScale > scale || (explicitScale && wantedScale !== scale)) setScale(wantedScale);
  React.useEffect(() => {
    if (wantedScale >= scale) return;
    const timer = window.setTimeout(() => setScale(wantedScale), SCALE_HOLD_MS);
    return () => window.clearTimeout(timer);
  }, [wantedScale, scale]);

  // Imbalance, from the shown readings, with a little hysteresis so the chip does not flicker at the threshold.
  const summary = summarize(shown);
  const threshold = finiteOr(imbalanceThreshold, 0.25, 0);
  const ratio = summary.meanCurrent > MIN_CURRENT ? summary.neutral / summary.meanCurrent : 0;
  const [imbalanced, setImbalanced] = React.useState(ratio > threshold);
  const nextImbalanced = ratio > threshold || (imbalanced && ratio > threshold * IMBALANCE_RELEASE);
  if (nextImbalanced !== imbalanced) setImbalanced(nextImbalanced);

  const labelId = React.useId();
  const rootRef = React.useRef<HTMLDivElement>(null);
  const scopeRef = React.useRef<HTMLDivElement>(null);
  const backRef = React.useRef<HTMLCanvasElement>(null);
  const sceneRef = React.useRef<HTMLCanvasElement>(null);
  const chipRef = React.useRef<HTMLSpanElement>(null);
  const phaseLabelRefs = React.useRef<(HTMLSpanElement | null)[]>([]);
  const rowRefs = React.useRef<(HTMLTableRowElement | null)[]>([]);
  /** The row that has keyboard focus, so leaving the diagram with the pointer returns to it. */
  const focusedRow = React.useRef<PhaseMeterRow | null>(null);
  const wasImbalanced = React.useRef(imbalanced);
  const batchRef = React.useRef<DotBatch | null>(null);
  const motion = React.useRef(createMotion(readings, scale));
  const { ref: burstRef, fire } = useBurst();

  const loop = useAnimationLoop(scopeRef, step);
  const colors = usePalette(scopeRef, METER_COLORS, () => {
    // eslint-disable-next-line react-hooks/immutability -- the palette callback runs after mount, when paintBack exists
    paintBack();
    loop.kick();
  });
  const back = useCanvas(backRef, () => paintBack());
  const scene = useCanvas(sceneRef, () => {
    // the trail was recorded at the old size
    resetTrail(motion.current.trail);
    motion.current.labelsAt = Number.NaN;
    loop.kick();
  });

  const inView = useInView(rootRef);
  useInterval(() => setDemoPhases(driftDemo()), 1000, demo && inView);

  // Readings, scale and highlight reach the loop here.
  React.useEffect(() => {
    const goal = motion.current.goal;
    for (let k = 0; k < 3; k++) {
      goal.currents[k] = readings[k].current;
      goal.lags[k] = readings[k].lag;
    }
    goal.scale = scale;
    goal.rotate = rotate;
    goal.speed = finiteOr(rotationSpeed, 20, -360, 360) * DEG;
    goal.imbalanced = imbalanced;
    goal.highlight = active === null ? -1 : ROWS.indexOf(active);
    loop.kick();
  }, [readings, scale, rotate, rotationSpeed, imbalanced, active, loop]);

  // With reduced motion the loop snaps everything into place; restart it when that changes.
  React.useEffect(() => {
    loop.kick();
  }, [reducedMotion, loop]);

  // Turning imbalanced pops the chip and throws a few amber sparks past the card. Not on mount: that is not news.
  React.useEffect(() => {
    const onset = imbalanced && !wasImbalanced.current;
    wasImbalanced.current = imbalanced;
    const chip = chipRef.current;
    if (!onset || !chip) return;
    fire(chip, WARN_BURST);
    if (!prefersReducedMotion() && typeof chip.animate === "function") {
      chip.animate(CHIP_POP_KEYFRAMES, { duration: 460, easing: "cubic-bezier(.2,.8,.2,1)" });
    }
  }, [imbalanced, fire]);

  function paintBack() {
    const surface = back.current;
    const palette = colors.current;
    if (surface && palette) paintBackground(surface, palette, (batchRef.current ??= new DotBatch()));
  }

  function step(time: number, delta: number) {
    const state = motion.current;
    const goal = state.goal;
    const reduced = prefersReducedMotion();
    let settling = false;

    // Currents and power factors glide between readings (half-life 250 ms); the scale follows a little slower.
    for (let k = 0; k < 3; k++) {
      state.current[k] = ease(state.current[k], goal.currents[k], delta, SMOOTH_HALF_LIFE, reduced, 0.002);
      state.lag[k] = ease(state.lag[k], goal.lags[k], delta, SMOOTH_HALF_LIFE, reduced, 0.0005);
      if (state.current[k] !== goal.currents[k] || state.lag[k] !== goal.lags[k]) settling = true;
    }
    state.scale = ease(state.scale, goal.scale, delta, SCALE_HALF_LIFE, reduced, 0.002);
    if (state.scale !== goal.scale) settling = true;

    // The reference angle: spins up to the rotation speed, or springs back so L1 points up.
    const base = state.base;
    if (goal.rotate && !reduced) {
      base.velocity = approach(base.velocity, goal.speed, delta, SPIN_HALF_LIFE);
      base.position = wrapAngle(base.position + base.velocity * delta);
      settling = true;
    } else if (reduced) {
      base.position = REST_ANGLE;
      base.velocity = 0;
    } else if (base.position !== REST_ANGLE || base.velocity !== 0) {
      springStep(base, base.position + shortestArc(base.position, REST_ANGLE), delta, BASE_STIFFNESS, BASE_DAMPING);
      if (Math.abs(shortestArc(base.position, REST_ANGLE)) < 1e-4 && Math.abs(base.velocity) < 1e-3) {
        base.position = REST_ANGLE;
        base.velocity = 0;
      } else {
        base.position = wrapAngle(base.position);
        settling = true;
      }
    }

    state.warn = ease(state.warn, goal.imbalanced ? 1 : 0, delta, WARN_HALF_LIFE, reduced, 0.004);
    if (state.warn !== (goal.imbalanced ? 1 : 0)) settling = true;
    for (let i = 0; i < 4; i++) {
      const dim = dimGoal(goal.highlight, i);
      const focus = goal.highlight === i ? 1 : 0;
      state.dim[i] = ease(state.dim[i], dim, delta, DIM_HALF_LIFE, reduced, 0.004);
      state.focus[i] = ease(state.focus[i], focus, delta, DIM_HALF_LIFE, reduced, 0.004);
      if (state.dim[i] !== dim || state.focus[i] !== focus) settling = true;
    }

    const surface = scene.current;
    const palette = colors.current;
    if (!surface || !palette) return settling;
    if (state.inksFrom !== palette) {
      state.inks = buildInks(palette);
      state.inksFrom = palette;
    }

    placeVectors(state, surface);
    if (reduced) resetTrail(state.trail);
    else recordTrail(state.trail, state.tips, time);
    placePhaseLabels(state, surface.width, phaseLabelRefs.current);

    const pulse = goal.imbalanced && !reduced ? 0.5 - 0.5 * Math.cos((TAU * time) / PULSE_SECONDS) : 0;
    paintScene(surface, state, state.inks, time, pulse, (batchRef.current ??= new DotBatch()));

    const pulsing = goal.imbalanced && !reduced;
    return settling || pulsing || state.trail.count > 0;
  }

  function handleScopePointer(event: React.PointerEvent<HTMLDivElement>) {
    const rect = event.currentTarget.getBoundingClientRect();
    const index = vectorAt(motion.current, event.clientX - rect.left, event.clientY - rect.top);
    setActive(index >= 0 ? ROWS[index] : focusedRow.current);
  }

  function handleRowBlur(event: React.FocusEvent<HTMLTableRowElement>) {
    const next = event.relatedTarget;
    // focus moving to another row sets its own highlight
    if (next !== null && rowRefs.current.some((row) => row === next)) return;
    focusedRow.current = null;
    setActive(null);
  }

  function handleRowKeyDown(event: React.KeyboardEvent<HTMLTableRowElement>, index: number) {
    let next: number;
    switch (event.key) {
      case "ArrowDown":
        next = Math.min(ROWS.length - 1, index + 1);
        break;
      case "ArrowUp":
        next = Math.max(0, index - 1);
        break;
      case "Home":
        next = 0;
        break;
      case "End":
        next = ROWS.length - 1;
        break;
      default:
        return;
    }
    event.preventDefault();
    rowRefs.current[next]?.focus();
  }

  const rows = rowTexts(shown, summary, locale);
  const neutralText = formatNumber(summary.neutral, 1, locale);
  const unbalanceText = formatNumber(summary.unbalance * 100, 0, locale);
  const scopeLabel = `${label}, phasor diagram: ${PHASE_NAMES.map((name, k) => `${name} ${rows[k].current} A`).join(", ")}, neutral ${neutralText} A`;
  const status = summary.meanCurrent > MIN_CURRENT ? "Balanced" : "No load";

  return (
    <div
      ref={rootRef}
      data-slot="home-phase-meter"
      role="group"
      aria-labelledby={labelId}
      data-imbalanced={imbalanced ? "" : undefined}
      className={cn(HOME_CARD, "@container relative grid w-full max-w-[400px] gap-3 p-4 text-foreground [-webkit-tap-highlight-color:transparent]", className)}
      {...props}
    >
      <div className="flex min-h-[22px] items-center justify-between gap-3">
        <span id={labelId} className="min-w-0 truncate text-[13px] leading-4 font-medium">
          {label}
        </span>
        {imbalanced ? (
          <StatusChip
            ref={chipRef}
            tone="warning"
            dot
            onPointerEnter={() => setActive("total")}
            onPointerLeave={() => setActive(focusedRow.current)}
          >
            <span>Neutral</span>
            <RollDigits value={neutralText} />
            <span>A ·</span>
            <RollDigits value={unbalanceText} />
            <span>% imbalance</span>
          </StatusChip>
        ) : (
          <span className="shrink-0 text-[12px] leading-4 text-muted-foreground">{status}</span>
        )}
      </div>

      <div
        ref={scopeRef}
        role="img"
        aria-label={scopeLabel}
        onPointerMove={handleScopePointer}
        onPointerDown={handleScopePointer}
        onPointerLeave={() => setActive(focusedRow.current)}
        className="relative mx-auto aspect-square w-full max-w-[216px] select-none"
      >
        <canvas ref={backRef} aria-hidden="true" className="absolute inset-0 block size-full" />
        <canvas ref={sceneRef} aria-hidden="true" className="absolute inset-0 block size-full" />
        {RING_FRACTIONS.map((fraction) => (
          <span
            key={fraction}
            aria-hidden="true"
            className="pointer-events-none absolute left-[calc(50%+4px)] flex -translate-y-1/2 items-baseline gap-0.5 rounded-[3px] bg-card px-0.5 font-mono text-[10px] leading-3 text-muted-foreground tabular-nums"
            style={{ top: `calc(50% + (50% - ${RING_INSET}px) * ${fraction})` }}
          >
            <RollDigits value={ringText(scale * fraction, locale)} />
            <span>A</span>
          </span>
        ))}
        {PHASE_NAMES.map((name, k) => (
          <span
            key={name}
            ref={(node) => {
              phaseLabelRefs.current[k] = node;
            }}
            aria-hidden="true"
            className={cn(
              "pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 font-mono text-[10px] leading-3 font-medium transition-opacity duration-200 motion-reduce:transition-none",
              PHASE_TEXT[k],
              active !== null && active !== "total" && active !== name && "opacity-35",
            )}
            style={PHASE_LABEL_STYLES[k]}
          >
            {name}
          </span>
        ))}
      </div>

      <table
        onPointerLeave={() => setActive(focusedRow.current)}
        className="w-full table-fixed border-collapse text-[12px] leading-4 @min-[360px]:text-[12.5px]"
      >
        <caption className="sr-only">{label}: readings per phase</caption>
        <colgroup>
          <col className="w-[60px]" />
          <col />
          <col />
          <col />
          <col />
        </colgroup>
        <thead>
          <tr className="border-b border-border text-[11px] leading-4 text-muted-foreground">
            <th scope="col" className="pb-1 pl-1.5 text-left font-medium">
              <span className="sr-only">Phase</span>
            </th>
            {COLUMNS.map((column) => (
              <th key={column.unit} scope="col" className="pr-1.5 pb-1 text-right font-medium">
                <abbr title={column.title} className="no-underline">
                  {column.unit}
                </abbr>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {ROWS.map((row, index) => {
            const text = rows[index];
            const isTotal = row === "total";
            return (
              <tr
                key={row}
                ref={(node) => {
                  rowRefs.current[index] = node;
                }}
                tabIndex={0}
                data-highlighted={active === row ? "" : undefined}
                onFocus={() => {
                  focusedRow.current = row;
                  setActive(row);
                }}
                onBlur={handleRowBlur}
                onPointerEnter={() => setActive(row)}
                onKeyDown={(event) => handleRowKeyDown(event, index)}
                className={cn(
                  "h-5 cursor-default outline-none focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-solid focus-visible:outline-lumesec [&>*]:transition-colors [&>*]:duration-150 [&>*:first-child]:rounded-l-md [&>*:last-child]:rounded-r-md [&[data-highlighted]>*]:bg-muted motion-reduce:[&>*]:transition-none",
                  isTotal && "border-t border-border",
                )}
              >
                <th scope="row" className="pl-1.5 text-left font-medium">
                  <span className="flex items-center gap-1.5">
                    <span
                      aria-hidden="true"
                      className={cn(
                        "h-0.5 w-2.5 shrink-0 rounded-full transition-colors duration-300 motion-reduce:transition-none",
                        isTotal ? (imbalanced ? "bg-lumesec-warning" : "bg-muted-foreground") : PHASE_SWATCH[index],
                      )}
                    />
                    {isTotal ? "Total" : row}
                  </span>
                </th>
                <td className="pr-1.5 text-right font-mono tabular-nums">
                  <RollDigits value={text.voltage} />
                </td>
                <td className="pr-1.5 text-right font-mono tabular-nums">
                  {isTotal ? (
                    <span className={cn("transition-colors duration-300 motion-reduce:transition-none", imbalanced && "text-lumesec-warning")}>
                      <span className="font-sans text-[10.5px] text-muted-foreground">N </span>
                      <RollDigits value={text.current} />
                    </span>
                  ) : (
                    <RollDigits value={text.current} />
                  )}
                </td>
                <td className="pr-1.5 text-right font-mono tabular-nums">
                  <RollDigits value={text.power} />
                </td>
                <td className="pr-1.5 text-right font-mono tabular-nums">
                  <RollDigits value={text.powerFactor} />
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>

      <span role="status" className="sr-only">
        {imbalanced ? `${label}: the phases are imbalanced.` : ""}
      </span>
      <BurstLayer ref={burstRef} />
    </div>
  );
}

/* Constants ------------------------------------------------------------------------------------------- */

const PHASE_NAMES = ["L1", "L2", "L3"] as const;
const ROWS: readonly PhaseMeterRow[] = ["L1", "L2", "L3", "total"];
/** Index of the neutral in the motion arrays, and of the Total row. */
const NEUTRAL = 3;

const COLUMNS = [
  { unit: "V", title: "Voltage in volts" },
  { unit: "A", title: "Current in amperes" },
  { unit: "W", title: "Active power in watts" },
  { unit: "PF", title: "Power factor" },
] as const;

const PHASE_SWATCH = ["bg-foreground", "bg-lumesec", "bg-lumesec-info"] as const;
const PHASE_TEXT = ["text-foreground", "text-lumesec", "text-lumesec-info"] as const;

// Demo readings: about 6 A per phase, a little out of balance, as in a home with a few loads running.
const DEMO_PHASES: PhaseReadings = [
  { voltage: 230.8, current: 6.3, powerFactor: 0.95 },
  { voltage: 229.6, current: 6.0, powerFactor: 0.93 },
  { voltage: 231.4, current: 6.4, powerFactor: 0.96 },
];
/** Each second the demo currents move to within ±0.3 A of their base, and the voltages to within ±0.4 V. */
const DEMO_CURRENT_DRIFT = 0.3;
const DEMO_VOLTAGE_DRIFT = 0.4;

const DEG = Math.PI / 180;
const PHASE_STEP = TAU / 3;
/** L1's voltage points straight up at rest. Angles are counter-clockwise, as in phasor diagrams. */
const REST_ANGLE = Math.PI / 2;
/** Below this mean current the meter counts as unloaded. */
const MIN_CURRENT = 0.05;
const IMBALANCE_RELEASE = 0.9;
const ROLL_INTERVAL_MS = 1000;
const SCALE_HOLD_MS = 2000;

// Scope geometry, in CSS px
/** The outer ring sits this far inside the scope, leaving room for the voltage markers and the phase labels. */
const RING_INSET = 24;
/** Phase labels are centred this far inside the scope's edge. */
const PHASE_LABEL_INSET = 8;
const RING_FRACTIONS = [0.25, 0.5, 0.75, 1] as const;
const SHAFT_PITCH = 3;
const SHAFT_DOT = 1.75;
const TIP_DOT = 2.25;
/** Shafts start this far from the centre, leaving the hub clear. */
const HUB_GAP = 5;
/** Below this length the arrowhead shrinks with the vector. */
const HEAD_FULL = 16;
/** Arrowhead flank dots: distance back from the tip and to each side. */
const HEAD_DOTS = [
  [3, 2.4],
  [6, 4.8],
] as const;
const LAG_ARC_RADIUS = 20;
const HIT_RADIUS = 10;
const HIT_HUB = 8;

// Motion
const SMOOTH_HALF_LIFE = 0.25;
const SCALE_HALF_LIFE = 0.3;
const WARN_HALF_LIFE = 0.15;
const DIM_HALF_LIFE = 0.09;
const SPIN_HALF_LIFE = 0.3;
/** A soft spring for the reference angle when rotation stops: it coasts back to L1-up with a small overshoot. */
const BASE_STIFFNESS = 60;
const BASE_DAMPING = 0.78;
const PULSE_SECONDS = 1.2;
/** Vectors not highlighted fade to this alpha while a row is highlighted. */
const DIM = 0.35;
/** With the Total row highlighted the phases stay a little brighter, since the construction is drawn from them. */
const TOTAL_DIM = 0.6;

// Afterglow
const TRAIL_SECONDS = 0.55;
const TRAIL_ALPHA = 0.5;
const TRAIL_CAPACITY = 48;
/** A new afterglow snapshot is taken once some tip has moved this far, in px. */
const TRAIL_STEP = 0.75;

const METER_COLORS = {
  foreground: ["--foreground", "#09090b"],
  accent: ["--lumesec", "#6219f3"],
  info: ["--lumesec-info", "#1e40af"],
  muted: ["--muted-foreground", "#71717b"],
  warning: ["--lumesec-warning", "#d97706"],
} as const satisfies Record<string, ColorToken>;

type MeterPalette = Palette<keyof typeof METER_COLORS>;

const WARN_BURST: BurstOptions = { count: 16, colors: ["--lumesec-warning", "--lumesec-glint"], speed: [60, 210], life: [0.3, 0.75] };

const CHIP_POP_KEYFRAMES: Keyframe[] = [
  { opacity: 0, transform: "scale(.82)" },
  { opacity: 1, transform: "scale(1.06)", offset: 0.45 },
  { opacity: 1, transform: "scale(1)" },
];

/** Rest positions of the phase labels, around the outer ring at their voltage angles. Fixed decimals keep SSR and the client identical. */
const PHASE_LABEL_STYLES: React.CSSProperties[] = PHASE_NAMES.map((_, k) => {
  const angle = REST_ANGLE - k * PHASE_STEP;
  return {
    left: `calc(50% + (50% - ${PHASE_LABEL_INSET}px) * ${Math.cos(angle).toFixed(4)})`,
    top: `calc(50% - (50% - ${PHASE_LABEL_INSET}px) * ${Math.sin(angle).toFixed(4)})`,
  };
});

/** Scratch colour for the neutral, so a frame allocates nothing. */
const NEUTRAL_INK: RGB = [0, 0, 0];

/* Values ---------------------------------------------------------------------------------------------- */

/** A phase reading with every number made finite, plus its lag angle in radians. */
interface Phase {
  voltage: number;
  current: number;
  powerFactor: number;
  power: number;
  lag: number;
}

function normalizeReadings(list: readonly PhaseReading[]): Phase[] {
  return PHASE_NAMES.map((_, k) => {
    const reading = list[k];
    const voltage = Math.max(0, finiteOr(reading?.voltage, 0));
    const current = Math.max(0, finiteOr(reading?.current, 0));
    const powerFactor = finiteOr(reading?.powerFactor, 1, 0, 1);
    const power = finiteOr(reading?.power, voltage * current * powerFactor);
    return { voltage, current, powerFactor, power, lag: Math.acos(powerFactor) };
  });
}

/** Demo readings for the next second: each value within its drift of the base reading. */
function driftDemo(): PhaseReadings {
  const jitter = (reading: PhaseReading): PhaseReading => ({
    ...reading,
    voltage: Math.round((reading.voltage + (Math.random() - 0.5) * 2 * DEMO_VOLTAGE_DRIFT) * 10) / 10,
    current: Math.round((reading.current + (Math.random() - 0.5) * 2 * DEMO_CURRENT_DRIFT) * 100) / 100,
  });
  return [jitter(DEMO_PHASES[0]), jitter(DEMO_PHASES[1]), jitter(DEMO_PHASES[2])];
}

/** The next multiple of 4 A above the largest current, at least 16 A. */
function autoScale(phases: readonly Phase[]): number {
  let largest = 0;
  for (const phase of phases) largest = Math.max(largest, phase.current);
  return Math.max(16, Math.floor(largest / 4) * 4 + 4);
}

interface MeterSummary {
  /** The neutral current: the magnitude of the phasor sum of the three currents. */
  neutral: number;
  meanCurrent: number;
  meanVoltage: number;
  totalPower: number;
  /** Total active power over total apparent power; NaN without load. */
  totalPowerFactor: number;
  /** The largest deviation of a phase current from the mean, as a share of the mean (0 without load). */
  unbalance: number;
}

function summarize(phases: readonly Phase[]): MeterSummary {
  let x = 0;
  let y = 0;
  let currents = 0;
  let voltages = 0;
  let power = 0;
  let apparent = 0;
  phases.forEach((phase, k) => {
    // the frame of L1's voltage: the magnitude of the sum does not depend on the reference angle
    const angle = -k * PHASE_STEP - phase.lag;
    x += phase.current * Math.cos(angle);
    y += phase.current * Math.sin(angle);
    currents += phase.current;
    voltages += phase.voltage;
    power += phase.power;
    apparent += phase.voltage * phase.current;
  });
  const meanCurrent = currents / 3;
  let deviation = 0;
  for (const phase of phases) deviation = Math.max(deviation, Math.abs(phase.current - meanCurrent));
  return {
    neutral: Math.hypot(x, y),
    meanCurrent,
    meanVoltage: voltages / 3,
    totalPower: power,
    totalPowerFactor: apparent >= 1 ? clamp(power / apparent, 0, 1) : Number.NaN,
    unbalance: meanCurrent > MIN_CURRENT ? deviation / meanCurrent : 0,
  };
}

interface RowText {
  voltage: string;
  current: string;
  power: string;
  powerFactor: string;
}

/** The table's figures: three phase rows, then Total with the mean voltage, the neutral current and the sums. */
function rowTexts(phases: readonly Phase[], summary: MeterSummary, locale: string): RowText[] {
  const rows: RowText[] = phases.map((phase) => ({
    voltage: formatNumber(phase.voltage, 1, locale),
    current: formatNumber(phase.current, 1, locale),
    power: formatNumber(phase.power, 0, locale),
    powerFactor: formatNumber(phase.powerFactor, 2, locale),
  }));
  rows.push({
    voltage: formatNumber(summary.meanVoltage, 1, locale),
    current: formatNumber(summary.neutral, 1, locale),
    power: formatNumber(summary.totalPower, 0, locale),
    powerFactor: formatNumber(summary.totalPowerFactor, 2, locale),
  });
  return rows;
}

/** A ring's current, without decimals unless the scale needs them (2.5 A on a 10 A scale). */
function ringText(amps: number, locale: string): string {
  const rounded = Math.round(amps * 10) / 10;
  return formatNumber(rounded, Number.isInteger(rounded) ? 0 : 1, locale);
}

/** Alpha of vector `index` (0-2 phases, 3 neutral) for a highlighted row (-1 none). */
function dimGoal(highlight: number, index: number): number {
  if (highlight < 0 || highlight === index) return 1;
  if (highlight === NEUTRAL) return TOTAL_DIM;
  return DIM;
}

/** Eases toward the target and snaps within `epsilon`; jumps with reduced motion. */
function ease(value: number, target: number, delta: number, halfLife: number, reduced: boolean, epsilon: number): number {
  if (reduced) return target;
  const next = approach(value, target, delta, halfLife);
  return Math.abs(next - target) < epsilon ? target : next;
}

const wrapAngle = (angle: number) => ((angle % TAU) + TAU) % TAU;

/** The scope's centre on the device pixel grid, so the 1px rings and spokes stay crisp. */
function centerOf(size: number, dpr: number): number {
  const device = Math.round((size * dpr) / 2);
  return (device + (Math.round(dpr) % 2 === 1 ? 0.5 : 0)) / dpr;
}

const ringRadius = (width: number) => width / 2 - RING_INSET;

/* Motion state ---------------------------------------------------------------------------------------- */

interface MeterInks {
  phase: readonly [RGB, RGB, RGB];
  /** Tip glow colours: the phase colours on dark themes, `lightInk` versions on light ones. */
  glow: readonly [RGB, RGB, RGB];
  glowAlpha: readonly [number, number, number];
  muted: RGB;
  warning: RGB;
  warningGlow: RGB;
  dark: boolean;
}

function buildInks(palette: MeterPalette): MeterInks {
  const ink = (color: RGB) => (palette.dark ? color : lightInk(color, palette));
  const alpha = palette.dark ? 0.32 : 0.16;
  return {
    phase: [palette.foreground, palette.accent, palette.info],
    glow: [ink(palette.foreground), ink(palette.accent), ink(palette.info)],
    // on a light card a glow around the dark L1 would read as a smudge, so it stays faint
    glowAlpha: [palette.dark ? alpha : alpha * 0.5, alpha, alpha],
    muted: palette.muted,
    warning: palette.warning,
    warningGlow: ink(palette.warning),
    dark: palette.dark,
  };
}

/** What the loop eases toward; written after each render. */
interface MeterGoal {
  currents: number[];
  lags: number[];
  scale: number;
  rotate: boolean;
  /** Rotation speed in radians per second. */
  speed: number;
  imbalanced: boolean;
  /** Index into ROWS, or -1. */
  highlight: number;
}

/** Recent tip positions for the afterglow, in a ring buffer. */
interface TrailHistory {
  /** Eight floats per snapshot: x and y of L1, L2, L3 and the neutral. */
  tips: Float32Array;
  /** Loop time of each snapshot, in seconds. */
  times: Float64Array;
  start: number;
  count: number;
  /** The tips at the last snapshot. */
  last: Float32Array;
  primed: boolean;
}

/** Everything the animation loop mutates. Lives in a ref, never in React state. */
interface MeterMotion {
  goal: MeterGoal;
  /** Shown currents and lag angles: they grow out of the centre on first view, then glide between readings. */
  current: number[];
  lag: number[];
  scale: number;
  /** Reference angle (L1's voltage) in radians, counter-clockwise from the right. */
  base: { position: number; velocity: number };
  /** Mix of the neutral toward the warning colour. */
  warn: number;
  /** Alpha of each vector (L1, L2, L3, neutral) under the highlight. */
  dim: number[];
  /** How far each vector is highlighted: lag arcs for phases, the sum construction for the neutral. */
  focus: number[];
  /** Tip positions (x, y per vector) in scope px, and the centre, from the last frame. */
  tips: Float32Array;
  cx: number;
  cy: number;
  /** The neutral's tip before it is clamped to the outer ring, for the construction. */
  neutralX: number;
  neutralY: number;
  trail: TrailHistory;
  inks: MeterInks | null;
  inksFrom: MeterPalette | null;
  /** The reference angle the phase labels were last placed for (NaN forces a placement). */
  labelsAt: number;
}

function createMotion(phases: readonly Phase[], scale: number): MeterMotion {
  return {
    goal: {
      currents: phases.map((phase) => phase.current),
      lags: phases.map((phase) => phase.lag),
      scale,
      rotate: false,
      speed: 0,
      imbalanced: false,
      highlight: -1,
    },
    // the vectors grow out of the centre along their final directions the first time the meter is seen
    current: [0, 0, 0],
    lag: phases.map((phase) => phase.lag),
    scale,
    base: { position: REST_ANGLE, velocity: 0 },
    warn: 0,
    dim: [1, 1, 1, 1],
    focus: [0, 0, 0, 0],
    tips: new Float32Array(8),
    cx: 0,
    cy: 0,
    neutralX: 0,
    neutralY: 0,
    trail: {
      tips: new Float32Array(TRAIL_CAPACITY * 8),
      times: new Float64Array(TRAIL_CAPACITY),
      start: 0,
      count: 0,
      last: new Float32Array(8),
      primed: false,
    },
    inks: null,
    inksFrom: null,
    labelsAt: Number.NaN,
  };
}

/** The angle of phase `k`'s voltage marker. */
const voltageAngle = (base: number, k: number) => base - k * PHASE_STEP;

/** Works out every tip from the shown currents: each phase's current lags its voltage by acos(PF). */
function placeVectors(state: MeterMotion, surface: CanvasSurface) {
  const cx = centerOf(surface.width, surface.dpr);
  const cy = centerOf(surface.height, surface.dpr);
  const radius = Math.max(0, ringRadius(surface.width));
  const pixelsPerAmp = state.scale > 0 ? radius / state.scale : 0;
  let sumX = 0;
  let sumY = 0;
  for (let k = 0; k < 3; k++) {
    const angle = voltageAngle(state.base.position, k) - state.lag[k];
    const length = Math.min(state.current[k] * pixelsPerAmp, radius);
    state.tips[k * 2] = cx + length * Math.cos(angle);
    state.tips[k * 2 + 1] = cy - length * Math.sin(angle);
    sumX += state.current[k] * Math.cos(angle);
    sumY += state.current[k] * Math.sin(angle);
  }
  state.neutralX = cx + sumX * pixelsPerAmp;
  state.neutralY = cy - sumY * pixelsPerAmp;
  const neutralLength = Math.hypot(sumX, sumY) * pixelsPerAmp;
  const shrink = neutralLength > radius ? radius / neutralLength : 1;
  state.tips[6] = cx + sumX * pixelsPerAmp * shrink;
  state.tips[7] = cy - sumY * pixelsPerAmp * shrink;
  state.cx = cx;
  state.cy = cy;
}

function resetTrail(trail: TrailHistory) {
  trail.start = 0;
  trail.count = 0;
  trail.primed = false;
}

/** Drops expired snapshots and takes a new one once a tip has moved far enough. Nothing is recorded at rest. */
function recordTrail(trail: TrailHistory, tips: Float32Array, time: number) {
  while (trail.count > 0 && time - trail.times[trail.start] >= TRAIL_SECONDS) {
    trail.start = (trail.start + 1) % TRAIL_CAPACITY;
    trail.count--;
  }
  if (!trail.primed) {
    trail.last.set(tips);
    trail.primed = true;
    return;
  }
  let moved = 0;
  for (let i = 0; i < 8; i += 2) moved = Math.max(moved, Math.hypot(tips[i] - trail.last[i], tips[i + 1] - trail.last[i + 1]));
  if (moved < TRAIL_STEP) return;
  trail.last.set(tips);
  if (trail.count === TRAIL_CAPACITY) {
    trail.start = (trail.start + 1) % TRAIL_CAPACITY;
    trail.count--;
  }
  const slot = (trail.start + trail.count) % TRAIL_CAPACITY;
  trail.tips.set(tips, slot * 8);
  trail.times[slot] = time;
  trail.count++;
}

/** Moves the L1-L3 labels around the ring with the reference angle, as an offset from their rest positions. */
function placePhaseLabels(state: MeterMotion, width: number, labels: readonly (HTMLSpanElement | null)[]) {
  const base = state.base.position;
  if (base === state.labelsAt) return;
  state.labelsAt = base;
  const radius = width / 2 - PHASE_LABEL_INSET;
  for (let k = 0; k < 3; k++) {
    const label = labels[k];
    if (!label) continue;
    const rest = voltageAngle(REST_ANGLE, k);
    const now = voltageAngle(base, k);
    const dx = radius * (Math.cos(now) - Math.cos(rest));
    const dy = -radius * (Math.sin(now) - Math.sin(rest));
    label.style.transform = Math.abs(dx) < 0.01 && Math.abs(dy) < 0.01 ? "" : `translate3d(${dx.toFixed(2)}px,${dy.toFixed(2)}px,0)`;
  }
}

/** The vector under a point of the scope (0-2 phases, 3 neutral), or -1. */
function vectorAt(state: MeterMotion, x: number, y: number): number {
  const px = x - state.cx;
  const py = y - state.cy;
  if (Math.hypot(px, py) < HIT_HUB) return -1;
  let best = -1;
  let bestDistance = HIT_RADIUS;
  for (let k = 0; k < 4; k++) {
    const tx = state.tips[k * 2] - state.cx;
    const ty = state.tips[k * 2 + 1] - state.cy;
    const lengthSquared = tx * tx + ty * ty;
    if (lengthSquared < 1) continue;
    const t = clamp((px * tx + py * ty) / lengthSquared, 0, 1);
    const distance = Math.hypot(px - tx * t, py - ty * t);
    if (distance < bestDistance) {
      bestDistance = distance;
      best = k;
    }
  }
  return best;
}

/* Drawing --------------------------------------------------------------------------------------------- */

/** The static graticule: dotted spokes every 30°, hairline rings at a quarter steps of the scale, degree marks. */
function paintBackground(surface: CanvasSurface, palette: MeterPalette, batch: DotBatch) {
  const { context, width, height, dpr } = surface;
  context.clearRect(0, 0, width, height);
  const cx = centerOf(width, dpr);
  const cy = centerOf(height, dpr);
  const radius = ringRadius(width);
  if (radius <= 8) return;

  for (let i = 0; i < 12; i++) {
    const angle = (i * TAU) / 12;
    const ux = Math.cos(angle);
    const uy = -Math.sin(angle);
    for (let d = HUB_GAP + 3; d <= radius - 2; d += 3) batch.add(cx + ux * d, cy + uy * d, 1, palette.muted, 0.2);
  }
  // minor marks every 10° just outside the ring
  for (let i = 0; i < 36; i++) {
    if (i % 3 === 0) continue;
    const angle = (i * TAU) / 36;
    batch.add(cx + (radius + 3.5) * Math.cos(angle), cy - (radius + 3.5) * Math.sin(angle), 1, palette.muted, 0.35);
  }
  batch.flush(context);

  context.lineWidth = 1;
  for (const fraction of RING_FRACTIONS) {
    context.strokeStyle = rgba(palette.muted, fraction === 1 ? 0.36 : 0.22);
    context.beginPath();
    context.arc(cx, cy, radius * fraction, 0, TAU);
    context.stroke();
  }
  // degree marks every 30°
  context.strokeStyle = rgba(palette.muted, 0.45);
  context.beginPath();
  for (let i = 0; i < 12; i++) {
    const angle = (i * TAU) / 12;
    context.moveTo(cx + (radius + 2) * Math.cos(angle), cy - (radius + 2) * Math.sin(angle));
    context.lineTo(cx + (radius + 6) * Math.cos(angle), cy - (radius + 6) * Math.sin(angle));
  }
  context.stroke();
}

/** One frame: afterglow, voltage markers, highlight guides, tip glows, the crisp vectors and the neutral. */
function paintScene(surface: CanvasSurface, state: MeterMotion, inks: MeterInks | null, time: number, pulse: number, batch: DotBatch) {
  const { context, width, height } = surface;
  context.clearRect(0, 0, width, height);
  if (!inks) return;
  const { cx, cy, tips, dim, focus } = state;
  const radius = ringRadius(width);
  if (radius <= 8) return;
  const neutralInk = mixInto(NEUTRAL_INK, inks.muted, inks.warning, state.warn);

  // Afterglow: earlier positions fade out over about half a second, oldest first so newer ones sit on top.
  const trail = state.trail;
  for (let n = 0; n < trail.count; n++) {
    const slot = (trail.start + n) % TRAIL_CAPACITY;
    const life = 1 - (time - trail.times[slot]) / TRAIL_SECONDS;
    if (life <= 0) continue;
    const fade = TRAIL_ALPHA * life * life;
    for (let k = 0; k < 4; k++) {
      const offset = slot * 8 + k * 2;
      addVector(batch, cx, cy, trail.tips[offset], trail.tips[offset + 1], k < 3 ? inks.phase[k] : neutralInk, fade * dim[k]);
    }
  }
  batch.flush(context);

  // Voltage markers: small triangles on the outer ring, pointing in.
  for (let k = 0; k < 3; k++) {
    const angle = voltageAngle(state.base.position, k);
    const ux = Math.cos(angle);
    const uy = -Math.sin(angle);
    context.globalAlpha = 0.85 * dim[k];
    context.fillStyle = rgba(inks.phase[k]);
    context.beginPath();
    context.moveTo(cx + ux * (radius + 2), cy + uy * (radius + 2));
    context.lineTo(cx + ux * (radius + 9) - uy * 3.5, cy + uy * (radius + 9) + ux * 3.5);
    context.lineTo(cx + ux * (radius + 9) + uy * 3.5, cy + uy * (radius + 9) - ux * 3.5);
    context.closePath();
    context.fill();
  }
  context.globalAlpha = 1;

  // A highlighted phase shows its voltage direction and the lag angle as a dotted arc.
  for (let k = 0; k < 3; k++) {
    const amount = focus[k];
    if (amount < 0.02) continue;
    const from = voltageAngle(state.base.position, k);
    const lag = state.lag[k];
    for (let d = HUB_GAP + 3; d < radius; d += 4) batch.add(cx + Math.cos(from) * d, cy - Math.sin(from) * d, 1, inks.phase[k], 0.4 * amount);
    const steps = Math.max(1, Math.ceil((lag * LAG_ARC_RADIUS) / 2.5));
    for (let i = 0; i <= steps; i++) {
      const angle = from - (lag * i) / steps;
      batch.add(cx + Math.cos(angle) * LAG_ARC_RADIUS, cy - Math.sin(angle) * LAG_ARC_RADIUS, 1.25, inks.phase[k], 0.75 * amount);
    }
  }

  // The Total row draws the sum: L2 and L3 laid tip to tail after L1 end where the neutral ends.
  const construction = focus[NEUTRAL];
  if (construction > 0.02) {
    let x = tips[0];
    let y = tips[1];
    for (let k = 1; k < 3; k++) {
      const nextX = k === 2 ? state.neutralX : x + (tips[k * 2] - cx);
      const nextY = k === 2 ? state.neutralY : y + (tips[k * 2 + 1] - cy);
      addDotted(batch, x, y, nextX, nextY, inks.phase[k], 0.7 * construction);
      x = nextX;
      y = nextY;
    }
  }
  batch.flush(context);

  withLight(context, inks.dark, () => {
    for (let k = 0; k < 3; k++) {
      if (Math.hypot(tips[k * 2] - cx, tips[k * 2 + 1] - cy) < 3) continue;
      drawGlow(context, inks.glow[k], tips[k * 2], tips[k * 2 + 1], 10, inks.glowAlpha[k] * dim[k]);
    }
    if (state.warn > 0.01) drawGlow(context, inks.warningGlow, tips[6], tips[7], 14, inks.glowAlpha[1] * 1.4 * state.warn * dim[NEUTRAL]);
  });

  for (let k = 0; k < 3; k++) addVector(batch, cx, cy, tips[k * 2], tips[k * 2 + 1], inks.phase[k], dim[k]);
  addVector(batch, cx, cy, tips[6], tips[7], neutralInk, dim[NEUTRAL]);
  if (state.warn > 0.01) {
    // the neutral's tip pulses from 3 to 5 px while the phases are imbalanced
    const ring = 3 + 2 * pulse;
    for (let i = 0; i < 10; i++) {
      const angle = (i * TAU) / 10;
      batch.add(tips[6] + Math.cos(angle) * ring, tips[7] + Math.sin(angle) * ring, 1.25, inks.warning, state.warn * (0.9 - 0.5 * pulse) * dim[NEUTRAL]);
    }
  }
  batch.add(cx, cy, 3, inks.muted, 0.9);
  batch.flush(context);
}

/** A vector from the centre: 1.75px dots every 3px and a five-dot arrowhead that shrinks on short vectors. */
function addVector(batch: DotBatch, cx: number, cy: number, tipX: number, tipY: number, color: RGB, alpha: number) {
  if (alpha < 0.03) return;
  const dx = tipX - cx;
  const dy = tipY - cy;
  const length = Math.hypot(dx, dy);
  if (length < 0.75) return;
  const ux = dx / length;
  const uy = dy / length;
  for (let d = HUB_GAP; d < length - 1.5; d += SHAFT_PITCH) batch.add(cx + ux * d, cy + uy * d, SHAFT_DOT, color, alpha);
  batch.add(tipX, tipY, TIP_DOT, color, alpha);
  const head = Math.min(1, length / HEAD_FULL);
  for (const [back, side] of HEAD_DOTS) {
    const bx = tipX - ux * back * head;
    const by = tipY - uy * back * head;
    batch.add(bx - uy * side * head, by + ux * side * head, SHAFT_DOT, color, alpha);
    batch.add(bx + uy * side * head, by - ux * side * head, SHAFT_DOT, color, alpha);
  }
}

/** A fine dotted guide line between two points. */
function addDotted(batch: DotBatch, x0: number, y0: number, x1: number, y1: number, color: RGB, alpha: number) {
  const length = Math.hypot(x1 - x0, y1 - y0);
  if (length < 1) return;
  const steps = Math.ceil(length / 3.5);
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    batch.add(x0 + (x1 - x0) * t, y0 + (y1 - y0) * t, 1.25, color, alpha);
  }
}

function mixInto(out: RGB, from: RGB, to: RGB, t: number): RGB {
  out[0] = from[0] + (to[0] - from[0]) * t;
  out[1] = from[1] + (to[1] - from[1]) * t;
  out[2] = from[2] + (to[2] - from[2]) * t;
  return out;
}
