"use client";

import * as React from "react";

import { useCanvas } from "@/lib/lumesec/canvas";
import { usePalette, type ColorToken, type Palette } from "@/lib/lumesec/color";
import {
  approach,
  createPathSampler,
  DotBatch,
  drawChevrons,
  drawGlow,
  finiteOr,
  formatNumber,
  formatPower,
  FX_BLEED,
  HOME_CARD,
  HOME_FX_CANVAS,
  HomeIcon,
  powerFlow,
  powerUnitFor,
  RollDigits,
  StatusChip,
  withLight,
  type HomeIconName,
  type PathPoint,
  type PathSampler,
  type Point,
  type PowerUnit,
  type StatusTone,
} from "@/lib/lumesec/home";
import { clamp, easeOutCubic, hash, mixRgb, smoothstep, TAU, type RGB } from "@/lib/lumesec/math";
import { prefersReducedMotion, springStep, useAnimationLoop, useReducedMotion } from "@/lib/lumesec/motion";
import { RollText } from "@/lib/lumesec/roll-text";
import { Sparks, type SparkOptions } from "@/lib/lumesec/sparks";
import { cn } from "@/lib/utils";

/** A node of the energy flow: the PV system, the grid connection, the home battery or the home itself. */
export type EnergyNode = "solar" | "grid" | "battery" | "home";

/** Props of `HomeEnergyFlow`. */
export interface HomeEnergyFlowProps extends React.ComponentProps<"div"> {
  /**
   * PV production in watts. Negative and non-finite values count as 0. While `solar`, `grid`, `battery` and `home`
   * are all undefined the card shows a demo: 4.2 kW of solar, 1.2 kW used, 1.6 kW charging and 1.4 kW exported.
   */
  solar?: number;
  /** Grid power in watts: positive is import, negative is export. Non-finite values count as 0. */
  grid?: number;
  /** Battery power in watts: positive is discharge, negative is charge. Non-finite values count as 0. */
  battery?: number;
  /** Home consumption in watts. Negative and non-finite values count as 0. */
  home?: number;
  /**
   * Battery charge in percent, 0 to 100. Undefined hides the charge ring and the percentage, except in the demo,
   * which shows 64 %.
   */
  batterySoc?: number;
  /** Shows the battery node and its path. Turn it off for homes without storage; `battery` is then ignored. Default true. */
  showBattery?: boolean;
  /** Overrides the node names: `solar`, `grid`, `battery`, `home`. They are also the nodes' accessible names. */
  labels?: Partial<Record<EnergyNode, string>>;
  /** Heading of the card and the group's accessible name. Default "Energy now". */
  label?: string;
  /** Locale for numbers. Default `en-US`. */
  locale?: string;
}

/**
 * Live power between solar, battery, grid and home. Four nodes sit around a junction, and particles stream along
 * every path that carries 10 W or more: their speed follows the power on a log scale and their spacing its square
 * root, so 5 W and 5 kW both read. Each path moves on a spring that reacts first at its node, so when the grid flips
 * from export to import the particles bunch up, stop and run the other way instead of jumping, and the node kicks
 * out a burst of sparks. Particles take the colour of their source; on the home path the stream mixes colours in
 * proportion to what feeds the home. The junction shows how much of the demand is covered on site, with a ring of
 * dots split by source, and the battery shows its charge as a ring. Node values roll at most once a second.
 *
 * @example
 * <HomeEnergyFlow solar={pv} grid={meter} battery={storage} home={load} batterySoc={soc} />
 */
export function HomeEnergyFlow({
  solar,
  grid,
  battery,
  home,
  batterySoc,
  showBattery = true,
  labels,
  label = "Energy now",
  locale = "en-US",
  ref,
  className,
  ...props
}: HomeEnergyFlowProps) {
  const demo = solar === undefined && grid === undefined && battery === undefined && home === undefined;
  const solarWatts = demo ? DEMO.solar : finiteOr(solar, 0, 0);
  const gridWatts = demo ? DEMO.grid : finiteOr(grid, 0);
  const batteryWatts = !showBattery ? 0 : demo ? DEMO.battery : finiteOr(battery, 0);
  const homeWatts = demo ? DEMO.home : finiteOr(home, 0, 0);
  const soc = typeof batterySoc === "number" && Number.isFinite(batterySoc) ? clamp(batterySoc, 0, 100) : demo ? DEMO.soc : null;
  const names: Record<EnergyNode, string> = {
    solar: labels?.solar ?? DEFAULT_NAMES.solar,
    grid: labels?.grid ?? DEFAULT_NAMES.grid,
    battery: labels?.battery ?? DEFAULT_NAMES.battery,
    home: labels?.home ?? DEFAULT_NAMES.home,
  };

  const headingId = React.useId();
  const rootRef = React.useRef<HTMLDivElement>(null);
  const fxRef = React.useRef<HTMLCanvasElement>(null);
  const circleRefs = React.useRef<Partial<Record<EnergyNode, HTMLDivElement | null>>>({});
  const rippleRefs = React.useRef<Partial<Record<EnergyNode, HTMLSpanElement | null>>>({});
  const motion = React.useRef<FlowMotion | null>(null);
  /** `performance.now()` of the last update of the shown values. */
  const shownAt = React.useRef(Number.NEGATIVE_INFINITY);
  React.useImperativeHandle(ref, () => rootRef.current!, []);

  const reducedMotion = useReducedMotion();
  const loop = useAnimationLoop(rootRef, step);
  const colors = usePalette(rootRef, FLOW_COLORS, () => loop.kick());
  const fx = useCanvas(fxRef, (surface) => {
    const state = motionOf(motion);
    const previous = state.layout;
    const next = buildLayout(surface.width, surface.height);
    // particles keep their place along their path when the card is resized
    if (previous && next) for (const node of NODES) rescaleEdge(state.edges[node], previous.paths[node].length, next.paths[node].length);
    state.layout = next;
    loop.kick();
  });

  // The readouts follow the props at most once a second; the particles follow them at once.
  const [display, setDisplay] = React.useState<FlowDisplay>(() =>
    createDisplay({ solar: solarWatts, grid: gridWatts, battery: batteryWatts, home: homeWatts }),
  );
  React.useEffect(() => {
    const powers: Powers = { solar: solarWatts, grid: gridWatts, battery: batteryWatts, home: homeWatts };
    const wait = Math.max(0, shownAt.current + DISPLAY_INTERVAL_MS - performance.now());
    const timer = window.setTimeout(() => {
      shownAt.current = performance.now();
      setDisplay((previous) => nextDisplay(previous, powers));
    }, wait);
    return () => window.clearTimeout(timer);
  }, [solarWatts, gridWatts, batteryWatts, homeWatts]);

  React.useEffect(() => {
    const state = motionOf(motion);
    state.targets.solar = solarWatts;
    state.targets.grid = gridWatts;
    state.targets.battery = batteryWatts;
    // every path is signed toward the junction, and the home only draws from it
    state.targets.home = -homeWatts;
    state.showBattery = showBattery;
    loop.kick();
  }, [solarWatts, gridWatts, batteryWatts, homeWatts, showBattery, loop]);

  // Reduced motion swaps the particles for chevrons; redraw when it changes.
  React.useEffect(() => {
    loop.kick();
  }, [reducedMotion, loop]);

  function step(_time: number, delta: number) {
    const state = motionOf(motion);
    const layout = state.layout;
    const palette = colors.current;
    const surface = fx.current;
    if (!layout || !palette || !surface) return false;
    let inks = state.inks;
    if (!inks || state.palette !== palette) {
      inks = buildInks(palette);
      state.inks = inks;
      state.palette = palette;
    }
    const reduced = prefersReducedMotion();
    // The first frame shows the flow already running: no spin-up, the paths prefilled.
    const instant = reduced || !state.primed;
    let busy = false;

    for (const node of NODES) {
      const edge = state.edges[node];
      const enabled = node !== "battery" || state.showBattery;
      const target = enabled ? state.targets[node] : 0;
      edge.watts = instant ? target : approach(edge.watts, target, delta, POWER_HALF_LIFE);
      if (Math.abs(edge.watts - target) < WATT_SNAP) edge.watts = target;
      else busy = true;

      powerFlow(edge.watts, FLOW);
      edge.goal = Math.sign(edge.watts) * FLOW.speed;
      if (Number.isFinite(FLOW.spacing)) {
        edge.spacing = instant || !(edge.spacing > 0) ? FLOW.spacing : approach(edge.spacing, FLOW.spacing, delta, SPACING_HALF_LIFE);
      }

      // The node end reacts first and the junction end follows, so a slowing stream bunches up toward the node and
      // a reversal turns the path around from the node outward.
      if (instant) {
        settleDrive(edge.near, edge.goal);
        settleDrive(edge.far, edge.goal);
      } else {
        springStep(edge.near, edge.goal, delta, NEAR_STIFFNESS, DRIVE_DAMPING);
        springStep(edge.far, edge.near.position, delta, FAR_STIFFNESS, DRIVE_DAMPING);
        const nearDone = driveSettled(edge.near, edge.goal);
        const farDone = driveSettled(edge.far, edge.goal);
        if (nearDone && farDone) {
          settleDrive(edge.near, edge.goal);
          settleDrive(edge.far, edge.goal);
        } else busy = true;
      }

      const live = edge.goal !== 0 ? 1 : 0;
      edge.activity = instant ? live : approach(edge.activity, live, delta, TINT_HALF_LIFE);
      if (Math.abs(edge.activity - live) < 0.004) edge.activity = live;
      else busy = true;
      edge.presence = instant ? live : approach(edge.presence, live, delta, PRESENCE_HALF_LIFE);
      if (Math.abs(edge.presence - live) < 0.004) edge.presence = live;
      else busy = true;

      if (!enabled) {
        edge.count = 0;
        edge.travel = 0;
        edge.heading = 0;
        continue;
      }
      const heading = edge.near.position > TURN_SPEED ? 1 : edge.near.position < -TURN_SPEED ? -1 : 0;
      if (heading !== 0) {
        // the stream at the node has turned around: the node kicks
        if (edge.heading !== 0 && heading !== edge.heading && !instant) fireReversal(node, layout, inks);
        edge.heading = heading;
      }
    }

    updateShares(state);
    const ringTargets = ringBounds(state.homeMix);
    for (let k = 0; k < 3; k++) {
      const bound = state.ring[k];
      if (instant) settleDrive(bound, ringTargets[k]);
      else {
        springStep(bound, ringTargets[k], delta, RING_STIFFNESS, RING_DAMPING);
        if (driveSettled(bound, ringTargets[k], 0.0005)) settleDrive(bound, ringTargets[k]);
        else busy = true;
      }
    }
    state.reveal = reduced ? 1 : Math.min(1, state.reveal + delta / REVEAL_SECONDS);
    if (state.reveal < 1) busy = true;

    for (const node of NODES) {
      const edge = state.edges[node];
      const length = layout.paths[node].length;
      if (reduced || !edgeEnabled(node, state)) edge.count = 0;
      else if (!state.primed) prefillEdge(edge, length, state);
      else advanceEdge(edge, length, delta, state);
      if (edge.count > 0 && (edge.near.position !== 0 || edge.far.position !== 0)) busy = true;
    }
    state.primed = true;

    const { context, width, height, dpr } = surface;
    context.clearRect(0, 0, width, height);
    drawEdges(context, layout, state, inks, dpr);
    drawRing(context, layout, state, inks);
    if (reduced) drawFlowChevrons(context, layout, state, inks);
    else drawParticles(context, layout, state, inks);
    if (state.sparks.step(context, delta)) busy = true;
    return busy;
  }

  /** A path turned around at its node: sparks fly out away from the junction, and the node rings and pops. */
  function fireReversal(node: EnergyNode, layout: FlowLayout, inks: FlowInks) {
    const anchor = layout.anchors[node];
    motionOf(motion).sparks.add(anchor.x, anchor.y, REVERSAL_SPARKS, inks.sparks[node], { ...REVERSAL_SPARK_OPTIONS, angle: anchor.angle });
    play(rippleRefs.current[node], RIPPLE_KEYFRAMES, { duration: 760, easing: "cubic-bezier(.1,.75,.3,1)" });
    play(circleRefs.current[node], POP_KEYFRAMES, { duration: 460, easing: "cubic-bezier(.2,.8,.2,1)" });
  }

  const view = byNode((node) => nodeView(node, display, soc, locale));
  const gridState = flowState("grid", display.powers.grid);
  const chip = GRID_CHIP[gridState];
  const chipText = gridState === "idle" ? `${names.grid} idle` : chip.text;
  const chipReserve = unique([GRID_CHIP.in.text, GRID_CHIP.out.text, `${names.grid} idle`]);
  const batteryWord = STATE_WORDS.battery[flowState("battery", display.powers.battery)];
  const selfText = display.self === null ? "–" : formatNumber(display.self, 0, locale);
  const selfSummary = display.self === null ? "No demand to cover" : `${selfText} % of demand covered on site`;
  const announcement = display.notice ? noticeText(display.notice, names, locale) : "";

  return (
    <div
      ref={rootRef}
      data-slot="home-energy-flow"
      role="group"
      aria-labelledby={headingId}
      data-grid={gridState === "in" ? "import" : gridState === "out" ? "export" : "idle"}
      className={cn(HOME_CARD, "isolate grid w-full max-w-[660px] gap-2 p-4 text-foreground", className)}
      {...props}
    >
      <div className="relative z-[1] flex min-h-[22px] items-center justify-between gap-3">
        <span id={headingId} className="min-w-0 truncate text-[13px] leading-5 font-medium text-foreground">
          {label}
        </span>
        <StatusChip tone={chip.tone} dot>
          {gridState === "idle" ? null : <span className="sr-only">{names.grid}: </span>}
          <RollText text={chipText} reserve={chipReserve} />
        </StatusChip>
      </div>

      <div className="@container relative aspect-[16/10] min-h-[300px] w-full">
        <canvas ref={fxRef} aria-hidden="true" className={cn(HOME_FX_CANVAS, "z-0")} />
        {NODES.map((node) =>
          node === "battery" && !showBattery ? null : (
            <FlowNode
              key={node}
              kind={node}
              name={names[node]}
              active={view[node].active}
              value={view[node].value}
              unit={view[node].unit}
              roll={display.rolls[node]}
              summary={view[node].summary}
              soc={node === "battery" ? soc : null}
              circleRef={(element) => {
                circleRefs.current[node] = element;
              }}
              rippleRef={(element) => {
                rippleRefs.current[node] = element;
              }}
              detail={
                node === "battery" ? (
                  <span className="flex items-baseline gap-1 text-[11px] leading-[14px] whitespace-nowrap text-muted-foreground">
                    {soc !== null ? (
                      <>
                        <RollDigits value={formatNumber(soc, 0, locale)} className="font-mono" />
                        <span>%</span>
                        <span>·</span>
                      </>
                    ) : null}
                    <RollText text={batteryWord} reserve={BATTERY_WORDS} />
                  </span>
                ) : null
              }
            />
          ),
        )}
        <div
          role="group"
          aria-label="On site"
          className="absolute z-[1] grid size-[72px] -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full border border-border bg-card @max-[480px]:size-[60px]"
          style={{ left: percent(JUNCTION_POSITION.x), top: percent(JUNCTION_POSITION.y) }}
        >
          <span className="sr-only">{selfSummary}</span>
          <span aria-hidden="true" className="grid justify-items-center gap-1">
            <span className="flex items-baseline text-[19px] leading-none font-semibold tracking-[-0.01em] text-foreground @max-[480px]:text-[16px]">
              <RollDigits value={selfText} direction={display.selfRoll} />
              {display.self !== null ? <span className="ml-0.5 text-[11px] font-medium tracking-normal text-muted-foreground">%</span> : null}
            </span>
            <span className="text-[10.5px] leading-3 text-muted-foreground">on site</span>
          </span>
        </div>
      </div>

      <span aria-live="polite" className="sr-only">
        {announcement}
      </span>
    </div>
  );
}

/* Node -------------------------------------------------------------------------------------------------- */

interface FlowNodeProps {
  kind: EnergyNode;
  name: string;
  /** Carries 10 W or more: the node takes its colour. */
  active: boolean;
  value: string;
  unit: string;
  roll: 1 | -1;
  /** What a screen reader hears after the name, for example "Exporting 1.4 kW". */
  summary: string;
  /** Battery charge in percent for the ring, or null. */
  soc: number | null;
  /** A second line under the name. */
  detail: React.ReactNode;
  circleRef: React.Ref<HTMLDivElement>;
  rippleRef: React.Ref<HTMLSpanElement>;
}

/** One node: a circle with its icon and power, and its name beside or under it, away from its path. */
function FlowNode({ kind, name, active, value, unit, roll, summary, soc, detail, circleRef, rippleRef }: FlowNodeProps) {
  const position = NODE_POSITIONS[kind];
  const tone = NODE_TONES[kind];
  const beside = kind === "solar" || kind === "battery";
  return (
    <div
      role="group"
      aria-label={name}
      data-node={kind}
      data-state={active ? "active" : "idle"}
      className="absolute z-[1] -translate-x-1/2 -translate-y-1/2"
      style={{ left: percent(position.x), top: percent(position.y) }}
    >
      <span className="sr-only">{summary}</span>
      <div
        ref={circleRef}
        aria-hidden="true"
        className={cn(
          "relative grid size-16 place-items-center rounded-full border-2 bg-card transition-[border-color] duration-300 motion-reduce:transition-none @max-[480px]:size-[52px]",
          // the battery's border is the track of its charge ring
          active && kind !== "battery" ? tone.border : "border-border",
        )}
      >
        <span ref={rippleRef} className={cn("pointer-events-none absolute -top-[2px] -left-[2px] size-[calc(100%+4px)] rounded-full border-2 opacity-0", tone.border)} />
        {soc !== null ? <ChargeRing soc={soc} /> : null}
        <span className="grid justify-items-center gap-[3px]">
          <HomeIcon
            name={NODE_ICONS[kind]}
            size={20}
            className={cn("size-5 transition-colors duration-300 motion-reduce:transition-none @max-[480px]:size-[18px]", active ? tone.text : "text-muted-foreground")}
          />
          <span
            className={cn(
              "flex items-baseline gap-0.5 leading-none whitespace-nowrap transition-colors duration-300 motion-reduce:transition-none",
              active ? "text-foreground" : "text-muted-foreground",
            )}
          >
            <RollDigits value={value} direction={roll} className="font-mono text-[13px] font-medium @max-[480px]:text-[12px]" />
            <span className="text-[10px] font-medium text-muted-foreground">{unit}</span>
          </span>
        </span>
      </div>
      <div
        aria-hidden="true"
        className={cn(
          "pointer-events-none absolute grid whitespace-nowrap",
          beside ? "top-1/2 left-full ml-2.5 -translate-y-1/2 justify-items-start text-left" : "top-full left-1/2 mt-1.5 -translate-x-1/2 justify-items-center text-center",
        )}
      >
        <span className="block max-w-[8.5rem] truncate text-[12px] leading-4 font-medium text-foreground">{name}</span>
        {detail}
      </div>
    </div>
  );
}

/** The battery's charge as a 2px ring over the circle's border, from the top clockwise. */
function ChargeRing({ soc }: { soc: number }) {
  const tone = soc < 10 ? "stroke-destructive" : soc < 20 ? "stroke-lumesec-warning" : "stroke-lumesec-success";
  return (
    <svg viewBox="0 0 100 100" aria-hidden="true" className="pointer-events-none absolute -top-[2px] -left-[2px] size-[calc(100%+4px)] -rotate-90 overflow-visible">
      <circle
        cx="50"
        cy="50"
        r={CHARGE_RING_RADIUS}
        fill="none"
        pathLength={100}
        strokeWidth={2}
        vectorEffect="non-scaling-stroke"
        strokeDasharray={`${soc.toFixed(1)} 100`}
        className={cn(tone, "[transition:stroke-dasharray_.7s_cubic-bezier(.2,.8,.2,1),stroke_.3s_ease] motion-reduce:transition-none")}
      />
    </svg>
  );
}

/* Constants --------------------------------------------------------------------------------------------- */

const NODES: readonly EnergyNode[] = ["solar", "grid", "battery", "home"];

const DEFAULT_NAMES: Record<EnergyNode, string> = { solar: "Solar", grid: "Grid", battery: "Battery", home: "Home" };

const NODE_ICONS: Record<EnergyNode, HomeIconName> = { solar: "solar", grid: "grid", battery: "battery", home: "home" };

const NODE_TONES: Record<EnergyNode, { border: string; text: string }> = {
  solar: { border: "border-lumesec-warning", text: "text-lumesec-warning" },
  grid: { border: "border-lumesec-info", text: "text-lumesec-info" },
  battery: { border: "border-lumesec-success", text: "text-lumesec-success" },
  home: { border: "border-lumesec", text: "text-lumesec" },
};

/** Node centres as fractions of the stage. Names sit beside the top and bottom nodes and under the side ones, off their paths. */
const NODE_POSITIONS: Record<EnergyNode, Point> = {
  solar: { x: 0.5, y: 0.12 },
  grid: { x: 0.11, y: 0.5 },
  battery: { x: 0.5, y: 0.88 },
  home: { x: 0.89, y: 0.5 },
};
const JUNCTION_POSITION: Point = { x: 0.5, y: 0.5 };

/** The demo shown while all four powers are undefined. It balances: 4.2 kW in, 1.2 used, 1.6 charged, 1.4 exported. */
const DEMO = { solar: 4200, grid: -1400, battery: -1600, home: 1200, soc: 64 } as const;

/** Paths below this power carry no particles, and nodes below it read as idle. */
const ACTIVE_WATTS = 10;
const DISPLAY_INTERVAL_MS = 1000;

// Geometry in CSS px. Below 480px of stage width the circles shrink (the `@max-[480px]` classes match).
const COMPACT_WIDTH = 480;
const NODE_SIZE = 64;
const NODE_SIZE_COMPACT = 52;
const JUNCTION_SIZE = 72;
const JUNCTION_SIZE_COMPACT = 60;
/** Gap between a node's circle and the start of its path. */
const EDGE_GAP = 3;
/** The supply ring: two rows of dots 4 and 7px outside the junction's circle. */
const RING_INNER = 4;
const RING_PITCH = 3;
/** Paths stop this far outside the junction's circle, clear of the ring. */
const RING_CLEARANCE = 11;
const RING_DOT = 1.5;
/** How far the seams between sources are dithered, as a share of the ring. */
const RING_DITHER = 0.03;
const RING_ALPHA = 0.9;
const RING_IDLE_ALPHA = 0.3;
const REVEAL_SECONDS = 0.9;
/** Radius in viewBox units that puts a 2px stroke on the circle's 2px border. */
const CHARGE_RING_RADIUS = 48.3;

// Motion
const POWER_HALF_LIFE = 0.4;
const SPACING_HALF_LIFE = 0.3;
const TINT_HALF_LIFE = 0.2;
const PRESENCE_HALF_LIFE = 0.22;
/** The node end of a path: about 600 ms from one speed to another. */
const NEAR_STIFFNESS = 24;
/** The junction end follows the node end a little later. */
const FAR_STIFFNESS = 40;
const DRIVE_DAMPING = 1;
const RING_STIFFNESS = 90;
const RING_DAMPING = 0.9;
const WATT_SNAP = 0.5;
/** Speed in px/s at the node end above which a path counts as running one way. */
const TURN_SPEED = 6;

// Particles
const MAX_PARTICLES = 64;
const PARTICLE_SIZE = 2.5;
const TAIL_DOT = 1.5;
/** Tails grow with speed up to this speed in px/s, and are at most 8px or 60 % of the spacing. */
const TAIL_SPEED = 70;
const TAIL_MAX = 8;
/** Particles fade in and out over this many px at the ends of a path. */
const END_FADE = 6;
const GLOW_RADIUS = 6;
const GLOW_ALPHA = 0.35;
/** Idle hairlines sit 12 % of the way from the card to the text colour, like `--border` but safe with translucent borders. */
const HAIRLINE_MIX = 0.12;
/** Active hairlines move 35 % toward their source's colour. */
const HAIRLINE_TINT = 0.35;
const REVERSAL_SPARKS = 22;
const REVERSAL_SPARK_OPTIONS: SparkOptions = { spread: 1.8, speed: [110, 330], life: [0.45, 1], drag: 3.2, size: [1.5, 2.5], jitter: 3 };

const FLOW_COLORS = {
  foreground: ["--foreground", "#09090b"],
  muted: ["--muted-foreground", "#71717b"],
  card: ["--card", "#ffffff"],
  solar: ["--lumesec-warning", "#d97706"],
  grid: ["--lumesec-info", "#1e40af"],
  battery: ["--lumesec-success", "#00a14b"],
  home: ["--lumesec", "#6219f3"],
} as const satisfies Record<string, ColorToken>;

type FlowPalette = Palette<keyof typeof FLOW_COLORS>;

/** Particle colours by source: 0 solar, 1 grid, 2 battery, 3 home (only as a fallback). */
const OWN_SOURCE: Record<EnergyNode, number> = { solar: 0, grid: 1, battery: 2, home: 3 };

const RIPPLE_KEYFRAMES: Keyframe[] = [
  { opacity: 0.9, transform: "scale(1)" },
  { opacity: 0, transform: "scale(1.75)" },
];
const POP_KEYFRAMES: Keyframe[] = [{ transform: "scale(1)" }, { transform: "scale(1.09)", offset: 0.35 }, { transform: "scale(1)" }];

/** Scratch objects for the loop, so a frame allocates nothing per particle. */
const FLOW = { speed: 0, spacing: 0 };
const POINT: PathPoint = { x: 0, y: 0, angle: 0 };
const LINE: RGB = [0, 0, 0];
const RING_TARGETS: [number, number, number] = [0, 0, 0];

/* Values ------------------------------------------------------------------------------------------------ */

/** The four powers as given: solar production, grid (+ import), battery (+ discharge) and home consumption, in W. */
interface Powers {
  solar: number;
  grid: number;
  battery: number;
  home: number;
}

/** Which way a node's power runs: toward the junction, away from it, or under 10 W. */
type FlowState = "in" | "out" | "idle";

/** What the readouts show; it changes at most once a second. */
interface FlowDisplay {
  powers: Powers;
  units: Record<EnergyNode, PowerUnit>;
  /** Roll direction of each value: 1 when it grew, -1 when it shrank. */
  rolls: Record<EnergyNode, 1 | -1>;
  /** Share of the demand covered on site in percent, or null without demand. */
  self: number | null;
  selfRoll: 1 | -1;
  /** The last change of direction of the grid or the battery, for the live region. */
  notice: { nodes: readonly EnergyNode[]; powers: Powers } | null;
}

const STATE_WORDS: Record<EnergyNode, Record<FlowState, string>> = {
  solar: { in: "Producing", out: "Drawing", idle: "Idle" },
  grid: { in: "Importing", out: "Exporting", idle: "Idle" },
  battery: { in: "Discharging", out: "Charging", idle: "Idle" },
  home: { in: "Feeding in", out: "Using", idle: "Idle" },
};

const BATTERY_WORDS: readonly string[] = ["Charging", "Discharging", "Idle"];

const GRID_CHIP: Record<FlowState, { tone: StatusTone; text: string }> = {
  in: { tone: "info", text: "Importing" },
  out: { tone: "info", text: "Exporting" },
  idle: { tone: "neutral", text: "Grid idle" },
};

function byNode<T>(make: (node: EnergyNode) => T): Record<EnergyNode, T> {
  return { solar: make("solar"), grid: make("grid"), battery: make("battery"), home: make("home") };
}

const unique = (values: readonly string[]) => Array.from(new Set(values));

const percent = (fraction: number) => `${(fraction * 100).toFixed(2)}%`;

/** A node's power signed toward the junction. */
const toward = (node: EnergyNode, watts: number) => (node === "home" ? -watts : watts);

function flowState(node: EnergyNode, watts: number): FlowState {
  const signed = toward(node, watts);
  return signed >= ACTIVE_WATTS ? "in" : signed <= -ACTIVE_WATTS ? "out" : "idle";
}

/** Share of the demand not drawn from the grid, in whole percent: 100 only when nothing is imported. */
function selfSufficiency(powers: Powers): number | null {
  if (powers.home < ACTIVE_WATTS) return null;
  const share = clamp(1 - Math.max(0, powers.grid) / powers.home, 0, 1);
  return share >= 1 ? 100 : Math.min(99, Math.round(share * 100));
}

/** The magnitude in its unit: W without decimals, kW with one (none from 100 kW), MW with two. */
function powerText(watts: number, unit: PowerUnit, locale: string) {
  const size = Math.abs(watts);
  const digits = unit === "W" ? 0 : unit === "kW" ? (size < 100_000 ? 1 : 0) : 2;
  return formatPower(size, { unit, locale, digits });
}

function createDisplay(powers: Powers): FlowDisplay {
  return {
    powers,
    units: byNode((node) => powerUnitFor(powers[node])),
    rolls: byNode((): 1 | -1 => 1),
    self: selfSufficiency(powers),
    selfRoll: 1,
    notice: null,
  };
}

function nextDisplay(previous: FlowDisplay, powers: Powers): FlowDisplay {
  const before = previous.powers;
  if (NODES.every((node) => Object.is(before[node], powers[node]))) return previous;
  const changed = (["grid", "battery"] as const).filter((node) => flowState(node, before[node]) !== flowState(node, powers[node]));
  const self = selfSufficiency(powers);
  const selfBefore = previous.self ?? 0;
  return {
    powers,
    units: byNode((node) => powerUnitFor(powers[node], previous.units[node])),
    rolls: byNode((node): 1 | -1 => {
      const now = Math.abs(powers[node]);
      const then = Math.abs(before[node]);
      return now > then ? 1 : now < then ? -1 : previous.rolls[node];
    }),
    self,
    selfRoll: self === null || self === selfBefore ? previous.selfRoll : self > selfBefore ? 1 : -1,
    notice: changed.length > 0 ? { nodes: changed, powers } : previous.notice,
  };
}

function nodeView(node: EnergyNode, display: FlowDisplay, soc: number | null, locale: string) {
  const watts = display.powers[node];
  const power = powerText(watts, display.units[node], locale);
  const state = flowState(node, watts);
  const word = STATE_WORDS[node][state];
  let summary = state === "idle" ? word : `${word} ${power.value} ${power.unit}`;
  if (node === "battery" && soc !== null) summary += `, ${formatNumber(soc, 0, locale)} % charged`;
  return { value: power.value, unit: power.unit, active: state !== "idle", summary };
}

function noticeText(notice: NonNullable<FlowDisplay["notice"]>, names: Record<EnergyNode, string>, locale: string) {
  return notice.nodes
    .map((node) => {
      const watts = notice.powers[node];
      const state = flowState(node, watts);
      if (state === "idle") return `${names[node]}: idle.`;
      const power = powerText(watts, powerUnitFor(watts), locale);
      return `${names[node]}: ${STATE_WORDS[node][state].toLowerCase()} ${power.value} ${power.unit}.`;
    })
    .join(" ");
}

function play(element: Element | null | undefined, keyframes: Keyframe[], options: KeyframeAnimationOptions) {
  if (element && typeof element.animate === "function") element.animate(keyframes, options);
}

/* Motion state ------------------------------------------------------------------------------------------ */

/** A spring value: a speed in px/s on a path, or a seam on the supply ring. */
interface Drive {
  position: number;
  velocity: number;
}

/** One path between a node and the junction. Distance 0 is at the node, positive speeds run toward the junction. */
interface FlowEdge {
  readonly node: EnergyNode;
  /** The eased power, signed toward the junction. */
  watts: number;
  /** Target speed from `powerFlow`, signed; 0 below 10 W. */
  goal: number;
  /** Speed at the node end; it follows `goal` first. */
  near: Drive;
  /** Speed at the junction end; it follows `near`. Speeds in between are linear along the path. */
  far: Drive;
  /** Eased distance between new particles in px. */
  spacing: number;
  /** How far the upstream end has moved since the last particle entered. */
  travel: number;
  count: number;
  /** Particle distances along the path. */
  readonly distance: Float32Array;
  /** Particle colours, as `OWN_SOURCE` indices. */
  readonly source: Uint8Array;
  /** Fades particles out when the path goes idle. */
  presence: number;
  /** Tints the hairline toward the source colour. */
  activity: number;
  /** The direction the node end last ran, -1, 0 (never) or 1. */
  heading: number;
}

/** Everything the animation loop mutates. Lives in a ref, never in React state. */
interface FlowMotion {
  /** The props, signed toward the junction. */
  targets: Record<EnergyNode, number>;
  showBattery: boolean;
  edges: Record<EnergyNode, FlowEdge>;
  layout: FlowLayout | null;
  /** False until the first frame has prefilled the paths. */
  primed: boolean;
  /** What flows into the junction: solar, grid import, battery discharge, in W. */
  readonly supply: Float32Array;
  /** What feeds the home: solar, grid and battery shares of its demand. */
  readonly homeMix: Float32Array;
  /** The supply ring's seams: end of solar, end of battery, end of grid (fractions of the ring from the top). */
  readonly ring: [Drive, Drive, Drive];
  /** The ring's first appearance, 0 to 1. */
  reveal: number;
  readonly sparks: Sparks;
  readonly batch: DotBatch;
  inks: FlowInks | null;
  palette: FlowPalette | null;
}

function createEdge(node: EnergyNode): FlowEdge {
  return {
    node,
    watts: 0,
    goal: 0,
    near: { position: 0, velocity: 0 },
    far: { position: 0, velocity: 0 },
    spacing: 0,
    travel: 0,
    count: 0,
    distance: new Float32Array(MAX_PARTICLES),
    source: new Uint8Array(MAX_PARTICLES),
    presence: 0,
    activity: 0,
    heading: 0,
  };
}

function createMotion(): FlowMotion {
  return {
    targets: { solar: 0, grid: 0, battery: 0, home: 0 },
    showBattery: true,
    edges: byNode(createEdge),
    layout: null,
    primed: false,
    supply: new Float32Array(3),
    homeMix: new Float32Array(3),
    ring: [
      { position: 0, velocity: 0 },
      { position: 0, velocity: 0 },
      { position: 0, velocity: 0 },
    ],
    reveal: 0,
    sparks: new Sparks(),
    batch: new DotBatch(),
    inks: null,
    palette: null,
  };
}

/** The loop state, created on first use. */
function motionOf(ref: React.RefObject<FlowMotion | null>): FlowMotion {
  ref.current ??= createMotion();
  return ref.current;
}

function settleDrive(drive: Drive, target: number) {
  drive.position = target;
  drive.velocity = 0;
}

function driveSettled(drive: Drive, target: number, tolerance = 0.05) {
  return Math.abs(drive.position - target) < tolerance && Math.abs(drive.velocity) < tolerance;
}

/** What flows into the junction, and how the home's demand splits between solar, grid and battery. */
function updateShares(state: FlowMotion) {
  const { edges, supply, homeMix } = state;
  const solarIn = Math.max(0, edges.solar.watts);
  const gridIn = Math.max(0, edges.grid.watts);
  const batteryIn = state.showBattery ? Math.max(0, edges.battery.watts) : 0;
  const demand = Math.max(0, -edges.home.watts);
  supply[0] = solarIn;
  supply[1] = gridIn;
  supply[2] = batteryIn;
  if (demand < ACTIVE_WATTS) {
    homeMix.fill(0);
    return;
  }
  // the grid covers what it imports; the rest is on site, split between solar and battery (inputs are taken as given)
  const gridPart = clamp(gridIn / demand, 0, 1);
  const onSite = 1 - gridPart;
  const local = solarIn + batteryIn;
  const solarPart = local > 0 ? (onSite * solarIn) / local : 0;
  const batteryPart = local > 0 ? onSite - solarPart : 0;
  homeMix[0] = solarPart;
  homeMix[1] = gridPart;
  homeMix[2] = batteryPart;
}

/** Seams of the supply ring, clockwise from the top: solar, then battery (both on site), then grid. */
function ringBounds(mix: Float32Array) {
  RING_TARGETS[0] = mix[0];
  RING_TARGETS[1] = mix[0] + mix[2];
  RING_TARGETS[2] = mix[0] + mix[2] + mix[1];
  return RING_TARGETS;
}

/** The source a new particle leaving the junction stands for, picked in proportion to what feeds that node. */
function pickSource(node: EnergyNode, state: FlowMotion): number {
  const weights = node === "home" ? state.homeMix : state.supply;
  const own = OWN_SOURCE[node];
  let total = 0;
  for (let k = 0; k < 3; k++) if (k !== own) total += weights[k];
  if (!(total > 0)) return own;
  let pick = Math.random() * total;
  let last = own;
  for (let k = 0; k < 3; k++) {
    if (k === own || !(weights[k] > 0)) continue;
    last = k;
    pick -= weights[k];
    if (pick <= 0) return k;
  }
  return last;
}

/** The colour a path's hairline and chevrons lean toward: its own node when it feeds the junction, else its main source. */
function edgeSource(node: EnergyNode, edge: FlowEdge, state: FlowMotion): number {
  const own = OWN_SOURCE[node];
  if (edge.watts > 0) return own;
  const weights = node === "home" ? state.homeMix : state.supply;
  let best = own;
  let bestWeight = 0;
  for (let k = 0; k < 3; k++) {
    if (k === own || !(weights[k] > bestWeight)) continue;
    best = k;
    bestWeight = weights[k];
  }
  return best;
}

function addParticle(edge: FlowEdge, distance: number, source: number) {
  if (edge.count >= MAX_PARTICLES) return;
  edge.distance[edge.count] = distance;
  edge.source[edge.count] = source;
  edge.count++;
}

/** The speed at a distance along the path: linear from the node end to the junction end. */
const localSpeed = (edge: FlowEdge, distance: number, length: number) =>
  edge.near.position + (edge.far.position - edge.near.position) * (length > 0 ? distance / length : 0);

/** Fills a running path evenly at its spacing, so the first frame already shows the flow. */
function prefillEdge(edge: FlowEdge, length: number, state: FlowMotion) {
  edge.count = 0;
  edge.travel = 0;
  const spacing = edge.spacing;
  if (edge.goal === 0 || !(spacing > 0) || !Number.isFinite(spacing) || !(length > 0)) return;
  const inbound = edge.goal > 0;
  const own = OWN_SOURCE[edge.node];
  const phase = hash(own * 3.17 + 0.5) * spacing;
  for (let distance = phase; distance < length; distance += spacing) {
    addParticle(edge, inbound ? distance : length - distance, inbound ? own : pickSource(edge.node, state));
  }
  // the gap at the upstream end counts as travel already made
  edge.travel = phase;
}

/**
 * Moves the particles with the speed at their place, drops the ones that leave the path, and lets new ones in at the
 * upstream end once it has moved one spacing. While the upstream end still runs against the new direction (a
 * reversal in progress) nothing enters.
 */
function advanceEdge(edge: FlowEdge, length: number, delta: number, state: FlowMotion) {
  if (edge.goal === 0 && edge.presence < 0.01) {
    edge.count = 0;
    edge.travel = 0;
    return;
  }
  let kept = 0;
  for (let i = 0; i < edge.count; i++) {
    const distance = edge.distance[i] + localSpeed(edge, edge.distance[i], length) * delta;
    if (distance < 0 || distance > length) continue;
    edge.distance[kept] = distance;
    edge.source[kept] = edge.source[i];
    kept++;
  }
  edge.count = kept;

  const spacing = edge.spacing;
  const inbound = edge.goal > 0;
  const upstream = inbound ? edge.near.position : edge.far.position;
  if (edge.goal === 0 || upstream * edge.goal <= 0 || !(spacing > 0) || !Number.isFinite(spacing)) {
    edge.travel = 0;
    return;
  }
  edge.travel += Math.abs(upstream) * delta;
  const own = OWN_SOURCE[edge.node];
  while (edge.travel >= spacing) {
    edge.travel -= spacing;
    const offset = Math.min(edge.travel, length);
    addParticle(edge, inbound ? offset : length - offset, inbound ? own : pickSource(edge.node, state));
  }
}

function rescaleEdge(edge: FlowEdge, from: number, to: number) {
  if (!(from > 0) || !(to > 0)) {
    edge.count = 0;
    return;
  }
  const factor = to / from;
  for (let i = 0; i < edge.count; i++) edge.distance[i] = Math.min(to, edge.distance[i] * factor);
}

/* Layout ------------------------------------------------------------------------------------------------ */

/** Paths and the supply ring in effects-canvas px (the stage starts at `FX_BLEED`). Built once per resize. */
interface FlowLayout {
  paths: Record<EnergyNode, PathSampler>;
  /** Ends of each path, for the crisp hairline. */
  ends: Record<EnergyNode, { from: Point; to: Point }>;
  /** Where reversal sparks leave each node: its rim facing away from the junction, and that direction in radians. */
  anchors: Record<EnergyNode, { x: number; y: number; angle: number }>;
  ringCount: number;
  ringX: Float32Array;
  ringY: Float32Array;
  /** Position of each ring dot clockwise from the top, 0 to 1. */
  ringFraction: Float32Array;
  /** Stable per-dot noise for the dithered seams and the reveal front. */
  ringJitter: Float32Array;
}

function buildLayout(width: number, height: number): FlowLayout | null {
  const stageWidth = width - 2 * FX_BLEED;
  const stageHeight = height - 2 * FX_BLEED;
  if (stageWidth < 60 || stageHeight < 60) return null;
  const compact = stageWidth < COMPACT_WIDTH;
  const nodeRadius = (compact ? NODE_SIZE_COMPACT : NODE_SIZE) / 2;
  const junctionRadius = (compact ? JUNCTION_SIZE_COMPACT : JUNCTION_SIZE) / 2;
  const place = (point: Point): Point => ({ x: FX_BLEED + point.x * stageWidth, y: FX_BLEED + point.y * stageHeight });
  const junction = place(JUNCTION_POSITION);

  const geometry = byNode((node) => {
    const center = place(NODE_POSITIONS[node]);
    const dx = junction.x - center.x;
    const dy = junction.y - center.y;
    const distance = Math.max(1e-6, Math.hypot(dx, dy));
    const ux = dx / distance;
    const uy = dy / distance;
    const from = { x: center.x + ux * (nodeRadius + EDGE_GAP), y: center.y + uy * (nodeRadius + EDGE_GAP) };
    const reach = distance - nodeRadius - EDGE_GAP - junctionRadius - RING_CLEARANCE;
    // a stage too small to separate the circles leaves a zero-length path that carries nothing
    const to = reach > 0 ? { x: junction.x - ux * (junctionRadius + RING_CLEARANCE), y: junction.y - uy * (junctionRadius + RING_CLEARANCE) } : from;
    return {
      path: createPathSampler([from, to]),
      ends: { from, to },
      anchor: { x: center.x - ux * nodeRadius, y: center.y - uy * nodeRadius, angle: Math.atan2(-uy, -ux) },
    };
  });

  const radii = [junctionRadius + RING_INNER, junctionRadius + RING_INNER + RING_PITCH];
  const counts = radii.map((radius) => Math.max(12, Math.round((TAU * radius) / RING_PITCH)));
  const ringCount = counts[0] + counts[1];
  const ringX = new Float32Array(ringCount);
  const ringY = new Float32Array(ringCount);
  const ringFraction = new Float32Array(ringCount);
  const ringJitter = new Float32Array(ringCount);
  let i = 0;
  for (let row = 0; row < radii.length; row++) {
    for (let k = 0; k < counts[row]; k++) {
      // the outer row sits half a step round, so the two rows interleave
      const fraction = (k + row * 0.5) / counts[row];
      const angle = -Math.PI / 2 + fraction * TAU;
      ringX[i] = junction.x + Math.cos(angle) * radii[row];
      ringY[i] = junction.y + Math.sin(angle) * radii[row];
      ringFraction[i] = fraction;
      ringJitter[i] = hash(k * 12.9898 + row * 78.233 + 0.5);
      i++;
    }
  }

  return {
    paths: byNode((node) => geometry[node].path),
    ends: byNode((node) => geometry[node].ends),
    anchors: byNode((node) => geometry[node].anchor),
    ringCount,
    ringX,
    ringY,
    ringFraction,
    ringJitter,
  };
}

/* Drawing ----------------------------------------------------------------------------------------------- */

interface FlowInks {
  dark: boolean;
  hairline: RGB;
  idle: RGB;
  /** By `OWN_SOURCE` index: solar, grid, battery, home. */
  sources: readonly RGB[];
  sparks: Record<EnergyNode, readonly RGB[]>;
}

function buildInks(palette: FlowPalette): FlowInks {
  const white: RGB = [255, 255, 255];
  // spark tips: lighter on dark cards, deeper on light ones
  const tip = (color: RGB) => (palette.dark ? mixRgb(color, white, 0.55) : mixRgb(color, palette.foreground, 0.3));
  const spark = (color: RGB): readonly RGB[] => [color, tip(color)];
  return {
    dark: palette.dark,
    hairline: mixRgb(palette.card, palette.foreground, HAIRLINE_MIX),
    idle: palette.muted,
    sources: [palette.solar, palette.grid, palette.battery, palette.home],
    sparks: { solar: spark(palette.solar), grid: spark(palette.grid), battery: spark(palette.battery), home: spark(palette.home) },
  };
}

const rgbCss = (color: RGB) => `rgb(${color[0] | 0},${color[1] | 0},${color[2] | 0})`;

function mixInto(out: RGB, from: RGB, to: RGB, t: number): RGB {
  out[0] = from[0] + (to[0] - from[0]) * t;
  out[1] = from[1] + (to[1] - from[1]) * t;
  out[2] = from[2] + (to[2] - from[2]) * t;
  return out;
}

/** Puts a 1px line on whole device pixels, so axis-aligned hairlines stay sharp. */
const crisp = (value: number, dpr: number) => (Math.round(value * dpr - dpr / 2) + dpr / 2) / dpr;

const edgeEnabled = (node: EnergyNode, state: FlowMotion) => node !== "battery" || state.showBattery;

/** One hairline per path, tinted toward its source while it carries power. */
function drawEdges(context: CanvasRenderingContext2D, layout: FlowLayout, state: FlowMotion, inks: FlowInks, dpr: number) {
  context.lineWidth = 1;
  for (const node of NODES) {
    if (!edgeEnabled(node, state)) continue;
    const edge = state.edges[node];
    const { from, to } = layout.ends[node];
    let x0 = from.x;
    let y0 = from.y;
    let x1 = to.x;
    let y1 = to.y;
    if (Math.abs(x0 - x1) < 0.5) {
      x0 = crisp(x0, dpr);
      x1 = x0;
    }
    if (Math.abs(y0 - y1) < 0.5) {
      y0 = crisp(y0, dpr);
      y1 = y0;
    }
    mixInto(LINE, inks.hairline, inks.sources[edgeSource(node, edge, state)], HAIRLINE_TINT * edge.activity);
    context.strokeStyle = rgbCss(LINE);
    context.beginPath();
    context.moveTo(x0, y0);
    context.lineTo(x1, y1);
    context.stroke();
  }
}

/** The supply ring: two rows of dots around the junction, split by what feeds the home, revealed clockwise once. */
function drawRing(context: CanvasRenderingContext2D, layout: FlowLayout, state: FlowMotion, inks: FlowInks) {
  const batch = state.batch;
  const grow = easeOutCubic(state.reveal);
  const solarEnd = state.ring[0].position;
  const batteryEnd = state.ring[1].position;
  const gridEnd = state.ring[2].position;
  const [solarInk, gridInk, batteryInk] = inks.sources;
  for (let i = 0; i < layout.ringCount; i++) {
    const fraction = layout.ringFraction[i];
    const jitter = layout.ringJitter[i];
    // a jittered front, so the ring grows in like a reveal rather than a ruler
    if (fraction * 0.82 + jitter * 0.18 > grow) continue;
    const t = fraction + (jitter - 0.5) * RING_DITHER;
    const x = layout.ringX[i];
    const y = layout.ringY[i];
    if (t < solarEnd) batch.add(x, y, RING_DOT, solarInk, RING_ALPHA);
    else if (t < batteryEnd) batch.add(x, y, RING_DOT, batteryInk, RING_ALPHA);
    else if (t < gridEnd) batch.add(x, y, RING_DOT, gridInk, RING_ALPHA);
    else batch.add(x, y, RING_DOT, inks.idle, RING_IDLE_ALPHA);
  }
  batch.flush(context);
}

const particleFade = (edge: FlowEdge, distance: number, length: number) =>
  edge.presence * smoothstep(0, END_FADE, distance) * smoothstep(0, END_FADE, length - distance);

/** Particles: a 2.5px square with a short tail behind it that grows with speed, and a soft glow on dark themes. */
function drawParticles(context: CanvasRenderingContext2D, layout: FlowLayout, state: FlowMotion, inks: FlowInks) {
  if (inks.dark) {
    withLight(context, true, () => {
      for (const node of NODES) {
        const edge = state.edges[node];
        const path = layout.paths[node];
        for (let i = 0; i < edge.count; i++) {
          const distance = edge.distance[i];
          const alpha = particleFade(edge, distance, path.length);
          if (alpha < 0.03) continue;
          path.at(distance, POINT);
          drawGlow(context, inks.sources[edge.source[i]], POINT.x, POINT.y, GLOW_RADIUS, GLOW_ALPHA * alpha);
        }
      }
    });
  }
  const batch = state.batch;
  for (const node of NODES) {
    const edge = state.edges[node];
    const path = layout.paths[node];
    const length = path.length;
    const tailMax = Math.min(TAIL_MAX, (Number.isFinite(edge.spacing) ? edge.spacing : TAIL_MAX) * 0.6);
    for (let i = 0; i < edge.count; i++) {
      const distance = edge.distance[i];
      const alpha = particleFade(edge, distance, length);
      if (alpha < 0.03) continue;
      const color = inks.sources[edge.source[i]];
      path.at(distance, POINT);
      batch.add(POINT.x, POINT.y, PARTICLE_SIZE, color, alpha);
      const speed = localSpeed(edge, distance, length);
      const tail = clamp(Math.abs(speed) / TAIL_SPEED, 0, 1) * tailMax;
      if (tail < 1.5) continue;
      const back = speed > 0 ? -1 : 1;
      path.at(distance + back * tail * 0.5, POINT);
      batch.add(POINT.x, POINT.y, TAIL_DOT, color, alpha * 0.5);
      path.at(distance + back * tail, POINT);
      batch.add(POINT.x, POINT.y, TAIL_DOT, color, alpha * 0.22);
    }
  }
  batch.flush(context);
}

/** Reduced motion: static chevrons every 16px on each path that carries power, pointing the way it flows. */
function drawFlowChevrons(context: CanvasRenderingContext2D, layout: FlowLayout, state: FlowMotion, inks: FlowInks) {
  for (const node of NODES) {
    const edge = state.edges[node];
    if (!edgeEnabled(node, state) || edge.goal === 0) continue;
    drawChevrons(context, layout.paths[node], {
      color: inks.sources[edgeSource(node, edge, state)],
      alpha: 0.9,
      spacing: 16,
      size: 3,
      direction: edge.watts > 0 ? 1 : -1,
    });
  }
}
