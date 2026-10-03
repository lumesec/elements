"use client";

import * as React from "react";

import { useCanvas, type CanvasSurface } from "@/lib/lumesec/canvas";
import { usePalette, type ColorToken, type Palette } from "@/lib/lumesec/color";
import {
  createLattice,
  createPathSampler,
  distanceToPolygon,
  DotBatch,
  drawChevrons,
  finiteOr,
  formatCountdown,
  formatDuration,
  formatNumber,
  FX_BLEED,
  HOME_BUTTON,
  HOME_BUTTON_PRIMARY,
  HOME_CARD,
  HOME_FOCUS_RING,
  HOME_FX_CANVAS,
  HomeIcon,
  pointInPolygon,
  polygonCentroid,
  RollDigits,
  StatusChip,
  valueNoise,
  type HomeIconName,
  type Lattice,
  type PathPoint,
  type PathSampler,
  type Point,
} from "@/lib/lumesec/home";
import { clamp, mixRgb, TAU, type RGB } from "@/lib/lumesec/math";
import { prefersReducedMotion, springStep, useAnimationLoop, useReducedMotion } from "@/lib/lumesec/motion";
import { RollText } from "@/lib/lumesec/roll-text";
import { Sparks, type SparkOptions } from "@/lib/lumesec/sparks";
import { useControllableState } from "@/lib/lumesec/use-controllable-state";
import { cn } from "@/lib/utils";

/** How a zone waters: rotors sweep one jet over their arc, spray heads water their whole arc at once, drip lines seep. */
export type IrrigationKind = "rotor" | "spray" | "drip";

/** A sprinkler head of a rotor or spray zone, in plan units (100 x 75, y down). */
export interface SprinklerHead {
  /** Position of the head in plan units. */
  at: Point;
  /** Throw radius in plan units. */
  radius: number;
  /** Start and end of the watered arc in degrees from north, clockwise, such as `[90, 180]` for east to south. Omitted: a full circle. */
  arc?: readonly [number, number];
}

/** One watering zone of the garden, in plan units of 100 x 75 with the house along the top (y 0 to 8). */
export interface IrrigationZone {
  /** Stable id, used by `value`, `running` and the callbacks. */
  id: string;
  /** Name in the queue, on the plan and in announcements. */
  label: string;
  /** How the zone waters. Rotor and spray zones use `heads`; drip zones use `dripLine`. */
  kind: IrrigationKind;
  /** Outline of the zone. The soil dots fill it. */
  polygon: readonly Point[];
  /** Sprinkler heads of a rotor or spray zone. The first one is where the main line arrives. */
  heads?: readonly SprinklerHead[];
  /** Drip tubing of a drip zone as a polyline. Emitters sit every 6 units along it, and the main line arrives at its first point. */
  dripLine?: readonly Point[];
  /** Run time in minutes. Zones with 0 are skipped by Run all and cannot be started. */
  minutes: number;
  /** Flow rate in litres per minute while the zone waters. */
  flow: number;
  /** Starting soil moisture in percent, 0 to 100. Default 30. */
  moisture?: number;
}

/** Props of `HomeIrrigation`. */
export interface HomeIrrigationProps extends Omit<React.ComponentProps<"div">, "defaultValue"> {
  /**
   * The zones, in queue order. Without it, five sample zones are shown: two rotor lawns, spray beds, a drip hedge and
   * drip-irrigated vegetables, with garden paths. An empty array shows an empty garden and queue.
   */
  zones?: readonly IrrigationZone[];
  /** Controlled ids of the zones included in Run all. Use with `onValueChange`. */
  value?: readonly string[];
  /** Ids of the zones included in Run all when uncontrolled. Default: every zone. */
  defaultValue?: readonly string[];
  /** Called with the new ids, in queue order, when a zone's checkbox changes. */
  onValueChange?: (ids: string[]) => void;
  /** Controlled id of the zone that is watering, or `null`. Use with `onRunningChange`. */
  running?: string | null;
  /** Zone that starts watering on mount when uncontrolled; the run then continues through the included zones after it. */
  defaultRunning?: string | null;
  /** Called when a zone starts, and with `null` when the run ends, is skipped past its last zone or is stopped. */
  onRunningChange?: (id: string | null) => void;
  /** Called when Run all has watered its last zone, also when the last zone is skipped. Not called on Stop. */
  onRunComplete?: () => void;
  /** Reason to hold the run, shown in the rain notice, for example `6 mm rain expected`. `null` or empty: no hold. */
  rainDelay?: string | null;
  /** Litres already used today before this run. The total adds the litres of this run. */
  usedToday?: number;
  /** Speed of the simulated run: 30 means one minute every 2 seconds, 1 is real time. Clamped to 0.1-3600. */
  timeScale?: number;
  /** Heading of the card and the group's accessible name. */
  label?: string;
  /** Locale for numbers. */
  locale?: string;
}

/**
 * A garden from above with its watering zones and the controller that runs them, one zone at a time. When a zone
 * starts, its valve LED lights, water runs from the valve box along the main line to the zone, and its heads start
 * when it arrives: rotor jets sweep their arcs, spray heads pulse over their circles and drip emitters seep. Where
 * the water lands, the soil dots darken with an uneven front, sweep by sweep, and they stay dark after the run.
 *
 * The queue lists every zone with its run time; the running one counts down with a progress line. Run all waters the
 * included zones in order, any zone can be started on its own, and a rain notice holds the run until it is cleared or
 * overridden. The flow rate and the litres used today roll as they change.
 *
 * @example
 * <HomeIrrigation zones={zones} rainDelay={forecast.rain ? "6 mm rain expected" : null} onRunComplete={log} />
 */
export function HomeIrrigation({
  zones,
  value,
  defaultValue,
  onValueChange,
  running,
  defaultRunning = null,
  onRunningChange,
  onRunComplete,
  rainDelay = null,
  usedToday = 0,
  timeScale = 30,
  label = "Garden",
  locale = "en-US",
  ref,
  className,
  ...props
}: HomeIrrigationProps) {
  const demo = zones === undefined;
  const zoneList = React.useMemo(() => normalizeZones(zones ?? DEMO_ZONES), [zones]);
  const geometryKey = React.useMemo(() => geometryKeyOf(zoneList), [zoneList]);
  const plan = React.useMemo(() => planOf(zoneList), [zoneList]);
  const statusReserve = React.useMemo(() => [...STATUS_WORDS, ...zoneList.map((zone) => `Watering · ${zone.label}`)], [zoneList]);
  const scale = finiteOr(timeScale, 30, MIN_TIME_SCALE, MAX_TIME_SCALE);
  const litresBefore = finiteOr(usedToday, 0, 0);
  const rain = typeof rainDelay === "string" && rainDelay.trim() !== "" ? rainDelay.trim() : null;

  const [includedIds, setIncludedIds] = useControllableState<readonly string[]>({
    value,
    defaultValue: defaultValue ?? zoneList.map((zone) => zone.id),
    onChange: (ids) => onValueChange?.(Array.from(ids)),
  });
  const included = React.useMemo(() => new Set(includedIds), [includedIds]);
  const [runningId, setRunningId] = useControllableState<string | null>({ value: running, defaultValue: defaultRunning, onChange: onRunningChange });
  const runningIndex = runningId === null ? -1 : zoneList.findIndex((zone) => zone.id === runningId);
  const runningZone = runningIndex >= 0 ? zoneList[runningIndex] : null;

  const [mode, setMode] = React.useState<RunMode>("all");
  const [userPaused, setUserPaused] = React.useState(false);
  /** The rain notice the user overrode with Run anyway; it holds again once the notice is cleared and set anew. */
  const [rainOverride, setRainOverride] = React.useState<string | null>(null);
  if (rain === null && rainOverride !== null) setRainOverride(null);
  const rainHolds = rain !== null && rainOverride !== rain;
  const active = runningZone !== null && !userPaused && !rainHolds;
  const duration = runningZone ? runningZone.minutes * 60 : 0;
  /** Bumped on every start and end, so the clock re-syncs even when a controlled parent keeps `running` unchanged. */
  const [epoch, setEpoch] = React.useState(0);
  const [shown, setShown] = React.useState<RunDisplay>({ zone: null, elapsed: 0, litres: 0 });
  const [announcement, setAnnouncement] = React.useState("");
  const [highlight, setHighlight] = React.useState<string | null>(null);
  const reducedMotion = useReducedMotion();

  const headingId = React.useId();
  const baseId = React.useId();
  const hatchId = `${baseId.replace(/[^\w-]/g, "")}-hatch`;
  const rootRef = React.useRef<HTMLDivElement>(null);
  const gardenRef = React.useRef<HTMLDivElement>(null);
  const soilRef = React.useRef<HTMLCanvasElement>(null);
  const fxRef = React.useRef<HTMLCanvasElement>(null);
  const progressRef = React.useRef<HTMLSpanElement>(null);
  const primaryRef = React.useRef<HTMLButtonElement>(null);
  const ledRefs = React.useRef<(HTMLSpanElement | null)[]>([]);
  const scene = React.useRef<Scene | null>(null);
  const clock = React.useRef<RunClock>({ zone: null, elapsed: 0, since: null, litres: 0 });
  const latest = React.useRef<LatestRun>({ zones: zoneList, geometryKey, runningIndex, active, scale });
  const actions = React.useRef<RunActions>({ publish: NOOP, finish: NOOP, settle: NOOP });
  React.useImperativeHandle(ref, () => rootRef.current!, []);

  // Timers and the animation loop read the latest render through these refs.
  React.useEffect(() => {
    latest.current = { zones: zoneList, geometryKey, runningIndex, active, scale };
    actions.current = { publish, finish: finishZone, settle: () => leaveZone(false) };
  });

  const loop = useAnimationLoop(gardenRef, step);
  const colors = usePalette(rootRef, GARDEN_COLORS, () => {
    sceneOf(scene).soilDirty = true;
    loop.kick();
  });
  const soil = useCanvas(soilRef, (surface) => {
    applyLayout(sceneOf(scene), latest.current.zones, latest.current.geometryKey, surface.width, surface.height);
    loop.kick();
  });
  const fx = useCanvas(fxRef, () => loop.kick());

  // New zone geometry rebuilds the lattice, the head lists and the main lines.
  React.useEffect(() => {
    const surface = soil.current;
    if (!surface) return;
    applyLayout(sceneOf(scene), latest.current.zones, geometryKey, surface.width, surface.height);
    loop.kick();
  }, [geometryKey, soil, loop]);

  // The run clock: simulated time advances at `timeScale` while the zone is active. The display follows once a second,
  // and the zone ends exactly when its time is up.
  React.useEffect(() => {
    const state = clock.current;
    if (state.zone !== runningId) {
      // the running zone changed from outside: controlled `running`, `defaultRunning`, or a refused change
      actions.current.settle();
      state.zone = runningId;
      state.elapsed = 0;
      state.since = null;
    }
    if (!active) {
      const timer = window.setTimeout(() => actions.current.publish(), 0);
      return () => window.clearTimeout(timer);
    }
    state.since = performance.now();
    let timer = 0;
    const tick = () => {
      const elapsed = elapsedOf(state, performance.now(), scale);
      if (elapsed >= duration - 1e-3) {
        actions.current.finish();
        return;
      }
      actions.current.publish();
      loop.kick();
      const untilEnd = ((duration - elapsed) / scale) * 1000;
      timer = window.setTimeout(tick, Math.max(16, Math.min(TICK_MS, untilEnd + 8)));
    };
    timer = window.setTimeout(tick, 0);
    return () => {
      window.clearTimeout(timer);
      freezeClock(state, scale);
    };
  }, [active, runningId, duration, scale, epoch, loop]);

  // Restart the loop when the run changes or reduced motion swaps the jets for static wedges.
  React.useEffect(() => {
    loop.kick();
  }, [runningIndex, active, reducedMotion, loop]);

  /* Run control -------------------------------------------------------------------------------------- */

  /** Pushes the clock to the display: countdown, litres and the garden's label. */
  function publish() {
    const state = clock.current;
    const zone = latest.current.zones.find((item) => item.id === state.zone);
    const elapsed = zone ? Math.min(zone.minutes * 60, elapsedOf(state, performance.now(), latest.current.scale)) : 0;
    setShown({ zone: state.zone, elapsed, litres: state.litres + (zone ? (zone.flow * elapsed) / 60 : 0) });
  }

  /** Books the litres of the zone the clock times and clears it. `completed` counts its full run time. */
  function leaveZone(completed: boolean) {
    const state = clock.current;
    const zone = latest.current.zones.find((item) => item.id === state.zone);
    if (zone) {
      const total = zone.minutes * 60;
      const elapsed = completed ? total : Math.min(total, elapsedOf(state, performance.now(), latest.current.scale));
      state.litres += (zone.flow * elapsed) / 60;
    }
    state.zone = null;
    state.elapsed = 0;
    state.since = null;
  }

  function enterZone(zone: ZoneModel, nextMode: RunMode) {
    leaveZone(false);
    const state = clock.current;
    state.zone = zone.id;
    state.elapsed = 0;
    state.since = null;
    setMode(nextMode);
    setUserPaused(false);
    setRunningId(zone.id);
    setEpoch((count) => count + 1);
    setAnnouncement(`${zone.label} watering, ${formatDuration(zone.minutes * 60)}.`);
    publish();
  }

  function endRun(complete: boolean, message: string) {
    leaveZone(false);
    setRunningId(null);
    setUserPaused(false);
    setEpoch((count) => count + 1);
    publish();
    const total = formatNumber(litresBefore + clock.current.litres, 0, locale);
    setAnnouncement(complete ? `Run complete. ${total} L used today.` : message);
    if (complete) onRunComplete?.();
  }

  /** After a zone, Run all goes on with the next included zone; a single run ends. */
  function moveOn(current: ZoneModel, message: string) {
    const next = mode === "all" ? nextIncluded(zoneList, included, current.id) : null;
    if (next) enterZone(next, mode);
    else endRun(mode === "all", message);
  }

  function finishZone() {
    const current = zoneList.find((zone) => zone.id === clock.current.zone);
    leaveZone(true);
    if (current) moveOn(current, `${current.label} done.`);
    else endRun(false, "Watering stopped.");
  }

  function runAll() {
    const first = nextIncluded(zoneList, included, null);
    if (!first) return;
    if (rain !== null) setRainOverride(rain);
    enterZone(first, "all");
  }

  function runZone(zone: ZoneModel) {
    if (rain !== null) setRainOverride(rain);
    enterZone(zone, "single");
  }

  function skip() {
    if (!runningZone) return;
    leaveZone(false);
    moveOn(runningZone, `${runningZone.label} skipped.`);
  }

  function handlePrimary() {
    if (!runningZone) {
      runAll();
    } else if (rainHolds) {
      setRainOverride(rain);
      setUserPaused(false);
      setAnnouncement(`${runningZone.label} watering.`);
    } else if (userPaused) {
      setUserPaused(false);
      setAnnouncement(`${runningZone.label} watering.`);
    } else {
      setUserPaused(true);
      setAnnouncement("Paused.");
    }
  }

  function toggleZone(id: string, checked: boolean) {
    setIncludedIds((previous) => {
      const next = new Set(previous);
      if (checked) next.add(id);
      else next.delete(id);
      return zoneList.map((zone) => zone.id).filter((zoneId) => next.has(zoneId));
    });
  }

  /* Animation ---------------------------------------------------------------------------------------- */

  function step(time: number, delta: number) {
    const state = sceneOf(scene);
    const layout = state.layout;
    const palette = colors.current;
    const soilSurface = soil.current;
    const fxSurface = fx.current;
    if (!layout || !palette || !soilSurface || !fxSurface) return false;
    let inks = state.inks;
    if (!inks || state.palette !== palette) {
      inks = inksOf(palette);
      state.inks = inks;
      state.palette = palette;
      state.soilDirty = true;
    }
    const reduced = prefersReducedMotion();
    const run = latest.current;
    const water = state.water;
    const desired = run.active ? run.runningIndex : -1;
    // a paused or held zone keeps the water in its line; any other zone's line drains
    const held = run.active ? -1 : run.runningIndex;
    const runningModel = run.runningIndex >= 0 ? run.zones[run.runningIndex] : undefined;
    const runningTotal = runningModel ? runningModel.minutes * 60 : 0;
    const progress = runningTotal > 0 ? clamp(elapsedOf(clock.current, performance.now(), run.scale) / runningTotal, 0, 1) : 0;
    let busy = false;

    // Close: the jets pull back into their heads, then the line drains toward the zone.
    if (water.zone >= 0 && water.zone !== desired) {
      water.open = false;
      water.reach.position = reduced ? 0 : Math.max(0, water.reach.position - delta / RETRACT_SECONDS);
      water.reach.velocity = 0;
      if (water.reach.position > 0) busy = true;
      else if (water.zone !== held) {
        water.tail = reduced ? water.front : Math.min(water.front, water.tail + LINE_SPEED * delta);
        if (water.tail >= water.front) water.zone = -1;
        else busy = true;
      }
    }

    // Open the next valve once the line is empty.
    if (water.zone < 0 && desired >= 0 && desired < layout.zones.length) openZone(state, layout, desired);

    // Fill the line, then start the heads and wet the soil.
    if (water.zone >= 0 && water.zone === desired) {
      const geometry = layout.zones[water.zone];
      const length = geometry.main.length;
      water.open = true;
      water.front = reduced ? length : Math.min(length, water.front + LINE_SPEED * delta);
      if (water.front >= length) {
        if (!water.arrived) {
          water.arrived = true;
          splash(state, geometry, inks);
        }
        if (reduced) {
          water.reach.position = 1;
          water.reach.velocity = 0;
        } else springStep(water.reach, 1, delta, REACH_STIFFNESS, REACH_DAMPING);
      }
      if (!reduced) {
        water.flow += LINE_SPEED * delta;
        sweepHeads(water, geometry, delta);
        busy = true;
      }
      if (water.arrived && runningModel) {
        const soaked = reduced
          ? soakInSteps(layout, geometry, progress)
          : deposit(layout, geometry, water, delta, runSeconds(runningModel.minutes, run.scale), progress);
        if (soaked) state.soilDirty = true;
      }
    }

    // The valve LED shows the open valve, not the zone the clock already times while the line drains.
    const lit = water.open ? water.zone : -1;
    if (lit !== state.led) {
      state.led = lit;
      ledRefs.current.forEach((led, index) => {
        if (led) led.dataset.state = index === lit ? "open" : "closed";
      });
    }

    const bar = progressRef.current;
    if (bar) bar.style.transform = `scaleX(${progress.toFixed(4)})`;

    if (state.soilDirty) {
      drawSoil(soilSurface, layout, inks, state.batch);
      state.soilDirty = false;
    }
    if (drawEffects(fxSurface, state, layout, inks, time, delta, reduced)) busy = true;
    return busy;
  }

  /* Render ------------------------------------------------------------------------------------------- */

  const remaining = runningZone ? Math.max(0, duration - (shown.zone === runningZone.id ? shown.elapsed : 0)) : 0;
  const flowNow = active && runningZone ? runningZone.flow : 0;
  const litresToday = litresBefore + shown.litres;
  const statusText = runningZone
    ? rainHolds
      ? "Held · rain"
      : userPaused
        ? "Paused"
        : `Watering · ${runningZone.label}`
    : rainHolds
      ? "Held · rain"
      : "Idle";
  const statusDot = active ? "bg-lumesec-info" : rainHolds ? "bg-lumesec-info/45" : runningZone ? "bg-muted-foreground" : "bg-muted-foreground/40";
  const gardenLabel = runningZone
    ? `${runningZone.label} ${rainHolds ? "held for rain" : userPaused ? "paused" : "watering"}, ${spokenDuration(remaining)} left, ${formatNumber(
        runningZone.flow,
        1,
        locale,
      )} L/min`
    : zoneList.length
      ? `${label}: ${zoneList.length} ${zoneList.length === 1 ? "zone" : "zones"}, idle`
      : `${label}: no zones`;
  const firstRunnable = nextIncluded(zoneList, included, null);
  const primary = primaryAction(runningZone !== null, rainHolds, userPaused);
  const summary = runSummary(zoneList, included, runningZone, mode, remaining);

  return (
    <div
      ref={rootRef}
      data-slot="home-irrigation"
      data-state={runningZone ? (rainHolds ? "held" : userPaused ? "paused" : "watering") : rainHolds ? "held" : "idle"}
      role="group"
      aria-labelledby={headingId}
      className={cn(HOME_CARD, "@container grid w-full max-w-[660px] gap-4 p-4 text-foreground", className)}
      {...props}
    >
      <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-3">
        <div className="grid min-w-0 gap-1">
          <span id={headingId} className="truncate text-[13px] leading-5 font-medium text-foreground">
            {label}
          </span>
          <span className="flex min-w-0 items-center gap-1.5 text-[12px] leading-4 text-muted-foreground">
            <span
              aria-hidden="true"
              className={cn("size-1.5 shrink-0 rounded-full transition-colors duration-300 motion-reduce:transition-none", statusDot)}
            />
            <RollText text={statusText} direction={runningZone ? 1 : -1} reserve={statusReserve} />
          </span>
        </div>
        <dl className="m-0 flex items-start gap-5">
          <div className="grid justify-items-end gap-1">
            <dt className="text-[11px] leading-[14px] text-muted-foreground">Flow</dt>
            <dd className="m-0 flex items-baseline gap-1 text-[18px] leading-[22px] font-medium tracking-[-0.01em] text-foreground">
              <RollDigits value={formatNumber(flowNow, 1, locale)} className="font-mono" />
              <span className="text-[11px] font-normal tracking-normal text-muted-foreground">L/min</span>
            </dd>
          </div>
          <div className="grid justify-items-end gap-1">
            <dt className="text-[11px] leading-[14px] text-muted-foreground">Today</dt>
            <dd className="m-0 flex items-baseline gap-1 text-[18px] leading-[22px] font-medium tracking-[-0.01em] text-foreground">
              <RollDigits value={formatNumber(litresToday, 0, locale)} className="font-mono" />
              <span className="text-[11px] font-normal tracking-normal text-muted-foreground">L</span>
            </dd>
          </div>
        </dl>
      </div>

      <div className="grid gap-4 @[560px]:grid-cols-[minmax(0,58fr)_minmax(0,42fr)]">
        <div ref={gardenRef} role="img" aria-label={gardenLabel} className="relative isolate aspect-[4/3] w-full self-start rounded-xl border border-border">
          <canvas ref={soilRef} aria-hidden="true" className="absolute inset-0 block size-full rounded-[11px]" />
          <svg viewBox={`0 0 ${PLAN_WIDTH} ${PLAN_HEIGHT}`} fill="none" aria-hidden="true" className="absolute inset-0 z-[1] block size-full rounded-[11px]">
            <defs>
              <pattern id={hatchId} width="2.4" height="2.4" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
                <line x1="1.2" y1="0" x2="1.2" y2="2.4" strokeWidth="0.32" className="stroke-muted-foreground/30" />
              </pattern>
            </defs>
            <rect x="0" y="0" width={PLAN_WIDTH} height={HOUSE_DEPTH} fill={`url(#${hatchId})`} />
            <line x1="0" y1={HOUSE_DEPTH} x2={PLAN_WIDTH} y2={HOUSE_DEPTH} strokeWidth={1} vectorEffect="non-scaling-stroke" className="stroke-muted-foreground/45" />
            {demo
              ? DEMO_PATHS.map(([x1, y1, x2, y2]) => (
                  <line
                    key={`${x1}-${y1}-${x2}-${y2}`}
                    x1={x1}
                    y1={y1}
                    x2={x2}
                    y2={y2}
                    strokeWidth={1}
                    strokeDasharray="1 3"
                    vectorEffect="non-scaling-stroke"
                    className="stroke-muted-foreground/35"
                  />
                ))
              : null}
            {plan.map((zone, index) => (
              <polygon
                key={zone.id}
                points={zone.points}
                strokeWidth={1}
                vectorEffect="non-scaling-stroke"
                className={cn(
                  "transition-[stroke,fill] duration-200 motion-reduce:transition-none",
                  index === runningIndex
                    ? "fill-lumesec-info/5 stroke-lumesec-info/70"
                    : zone.id === highlight
                      ? "fill-foreground/[0.03] stroke-foreground/55"
                      : "fill-transparent stroke-muted-foreground/40",
                )}
              />
            ))}
            {plan.map((zone) => (
              <path key={zone.id} d={zone.main} strokeWidth={1} strokeDasharray="3 3" vectorEffect="non-scaling-stroke" className="stroke-muted-foreground/35" />
            ))}
            {plan.map((zone) =>
              zone.drip ? (
                <g key={zone.id}>
                  <polyline points={zone.drip} strokeWidth={1} vectorEffect="non-scaling-stroke" className="stroke-muted-foreground/50" />
                  {zone.emitters.map((emitter) => (
                    <circle key={`${emitter.x}-${emitter.y}`} cx={emitter.x} cy={emitter.y} r={0.45} className="fill-muted-foreground/60" />
                  ))}
                </g>
              ) : null,
            )}
            {plan.map((zone) =>
              zone.heads.map((head) => (
                <circle
                  key={`${zone.id}-${head.x}-${head.y}`}
                  cx={head.x}
                  cy={head.y}
                  r={0.9}
                  strokeWidth={1}
                  vectorEffect="non-scaling-stroke"
                  className="fill-card stroke-muted-foreground/70"
                />
              )),
            )}
          </svg>
          <canvas ref={fxRef} aria-hidden="true" className={cn(HOME_FX_CANVAS, "z-[2]")} />
          <span
            aria-hidden="true"
            className="pointer-events-none absolute z-[3] -translate-x-1/2 -translate-y-1/2 rounded-[4px] bg-card/85 px-1 text-[10.5px] leading-[14px] text-muted-foreground"
            style={{ left: percentOf(PLAN_WIDTH / 2, PLAN_WIDTH), top: percentOf(HOUSE_DEPTH / 2, PLAN_HEIGHT) }}
          >
            House
          </span>
          {plan.map((zone, index) => (
            <span
              key={zone.id}
              aria-hidden="true"
              className={cn(
                "pointer-events-none absolute z-[3] max-w-[40%] -translate-x-1/2 -translate-y-1/2 truncate rounded-[4px] bg-card/85 px-1 text-[11px] leading-[15px] whitespace-nowrap transition-colors duration-200 motion-reduce:transition-none",
                index === runningIndex || zone.id === highlight ? "font-medium text-foreground" : "text-muted-foreground",
              )}
              style={{ left: percentOf(zone.centroid.x, PLAN_WIDTH), top: percentOf(zone.centroid.y, PLAN_HEIGHT) }}
            >
              {zone.label}
            </span>
          ))}
          {zoneList.length ? (
            <span
              aria-hidden="true"
              className="absolute z-[3] flex h-[18px] -translate-x-1/2 -translate-y-1/2 items-center gap-[3px] rounded-[5px] border border-border bg-card px-[5px] shadow-[0_1px_2px_rgb(0_0_0/0.12)]"
              style={{ left: percentOf(VALVE.x, PLAN_WIDTH), top: percentOf(VALVE.y, PLAN_HEIGHT) }}
            >
              {zoneList.map((zone, index) => (
                <span
                  key={zone.id}
                  ref={(node) => {
                    ledRefs.current[index] = node;
                  }}
                  className="size-1 shrink-0 rounded-full bg-muted-foreground/35 transition-[background-color,box-shadow] duration-200 motion-reduce:transition-none data-[state=open]:bg-lumesec-info data-[state=open]:shadow-[0_0_5px_var(--lumesec-info)]"
                />
              ))}
            </span>
          ) : (
            <span aria-hidden="true" className="absolute inset-0 z-[3] grid place-items-center text-[12px] text-muted-foreground">
              No zones
            </span>
          )}
        </div>

        <div className="flex min-w-0 flex-col gap-3">
          {zoneList.length ? (
            <ol aria-label="Zones" className="m-0 grid list-none divide-y divide-border p-0">
              {zoneList.map((zone, index) => (
                <ZoneRow
                  key={zone.id}
                  zone={zone}
                  inputId={`${baseId}-zone-${index}`}
                  detailId={`${baseId}-detail-${index}`}
                  included={included.has(zone.id)}
                  running={index === runningIndex}
                  remaining={remaining}
                  locale={locale}
                  progressRef={progressRef}
                  onIncludedChange={toggleZone}
                  onRun={runZone}
                  onSkip={skip}
                  onHighlight={setHighlight}
                />
              ))}
            </ol>
          ) : (
            <p className="m-0 py-3 text-[12.5px] text-muted-foreground">No zones yet.</p>
          )}

          <div className="mt-auto grid gap-2 border-t border-border pt-3">
            {rainHolds ? (
              <StatusChip tone="info" dot role="status" className="justify-self-start">
                <span className="truncate">Held · {rain}</span>
              </StatusChip>
            ) : null}
            <div className="flex flex-wrap items-center gap-2">
              <button
                ref={primaryRef}
                type="button"
                onClick={handlePrimary}
                disabled={runningZone === null && firstRunnable === null}
                className={primary.emphasis ? HOME_BUTTON_PRIMARY : HOME_BUTTON}
              >
                <HomeIcon name={primary.icon} />
                <RollText text={primary.text} reserve={PRIMARY_WORDS} />
              </button>
              {runningZone ? (
                <button
                  type="button"
                  onClick={() => {
                    endRun(false, "Watering stopped.");
                    // Stop goes away with the run; keep focus in the footer
                    primaryRef.current?.focus();
                  }}
                  className={HOME_BUTTON}
                >
                  <HomeIcon name="stop" />
                  Stop
                </button>
              ) : null}
              <span className="ml-auto text-[11.5px] leading-4 text-muted-foreground tabular-nums">{summary}</span>
            </div>
          </div>
        </div>
      </div>

      <span aria-live="polite" className="sr-only">
        {announcement}
      </span>
    </div>
  );
}

/* Queue row --------------------------------------------------------------------------------------------- */

interface ZoneRowProps {
  zone: ZoneModel;
  inputId: string;
  detailId: string;
  included: boolean;
  running: boolean;
  /** Simulated seconds left of the running zone. */
  remaining: number;
  locale: string;
  progressRef: React.Ref<HTMLSpanElement>;
  onIncludedChange: (id: string, included: boolean) => void;
  onRun: (zone: ZoneModel) => void;
  onSkip: () => void;
  onHighlight: (id: string | null) => void;
}

/** One zone in the queue: its checkbox for Run all, name and kind, run time or countdown, and Run or Skip. */
function ZoneRow({ zone, inputId, detailId, included, running, remaining, locale, progressRef, onIncludedChange, onRun, onSkip, onHighlight }: ZoneRowProps) {
  return (
    <li
      aria-current={running ? "step" : undefined}
      data-state={running ? "running" : "idle"}
      onPointerEnter={() => onHighlight(zone.id)}
      onPointerLeave={() => onHighlight(null)}
      onFocus={() => onHighlight(zone.id)}
      onBlur={() => onHighlight(null)}
      className="relative flex min-h-[42px] items-center gap-2.5 py-1"
    >
      <input
        id={inputId}
        type="checkbox"
        checked={included}
        onChange={(event) => onIncludedChange(zone.id, event.currentTarget.checked)}
        aria-describedby={detailId}
        className={cn("m-0 size-3.5 shrink-0 cursor-pointer accent-lumesec", HOME_FOCUS_RING)}
      />
      <div className="grid min-w-0 flex-1 gap-px">
        <label htmlFor={inputId} className={cn("min-w-0 cursor-pointer truncate text-[13px] leading-[18px] text-foreground", running && "font-medium")}>
          {zone.label}
        </label>
        <span id={detailId} className="flex min-w-0 items-center gap-1 text-[11.5px] leading-4 text-muted-foreground">
          <HomeIcon name={KIND_ICONS[zone.kind]} size={12} />
          <span className="truncate">
            {KIND_NAMES[zone.kind]} · {formatNumber(zone.flow, 1, locale)} L/min
          </span>
        </span>
      </div>
      <span className="min-w-[60px] shrink-0 text-right text-[12px] leading-4">
        {running ? (
          <span className="inline-flex items-baseline justify-end gap-1">
            <RollDigits value={formatCountdown(remaining)} direction={-1} className="font-mono font-medium text-foreground" />
            <span className="text-[11.5px] text-muted-foreground">left</span>
          </span>
        ) : (
          <span className="text-muted-foreground tabular-nums">{formatDuration(zone.minutes * 60)}</span>
        )}
      </span>
      <button
        type="button"
        aria-label={running ? `Skip ${zone.label}` : `Run ${zone.label} only`}
        disabled={!running && zone.minutes <= 0}
        onClick={() => (running ? onSkip() : onRun(zone))}
        className={cn(HOME_BUTTON, "h-7 px-2.5")}
      >
        <RollText text={running ? "Skip" : "Run"} direction={running ? 1 : -1} reserve={ROW_WORDS} />
      </button>
      {running ? (
        <span ref={progressRef} aria-hidden="true" className="pointer-events-none absolute -bottom-px left-0 h-0.5 w-full origin-left scale-x-0 bg-lumesec" />
      ) : null}
    </li>
  );
}

/* Constants --------------------------------------------------------------------------------------------- */

/** The plan's coordinate system: 100 x 75 units, y down, with the house along the top. */
const PLAN_WIDTH = 100;
const PLAN_HEIGHT = 75;
const HOUSE_DEPTH = 8;
/** The valve box sits on the house wall; the main line leaves it along the house and runs down the middle. */
const VALVE: Point = { x: 8, y: 11 };
const MAIN_Y = 12;
const TRUNK_X = 50;

// Soil lattice in CSS px
const DOT_PITCH = 4;
const DOT_SIZE = 1.75;
const DRY_ALPHA = 0.14;

// Water in the main line, px and seconds
const LINE_SPEED = 140;
const LINE_SPACING = 7;
const RETRACT_SECONDS = 0.3;
/** The jets reach out on a slightly under-damped spring, like water coming up to pressure. */
const REACH_STIFFNESS = 160;
const REACH_DAMPING = 0.55;

// Heads
const SWEEP_SPEED = 40;
/** Dots within this many degrees of a rotor's jet get wet. */
const JET_WINDOW = 4;
const ROTOR_DROPLETS = 14;
const SPRAY_JETS = 16;
const SPRAY_DROPLETS = 6;
const DRIP_SPACING = 6;
/** How far the wet band of a drip line spreads on each side, in plan units, by the end of the run. */
const DRIP_SPREAD = 3.2;
/** Falling droplets per second along each rotor jet, and from the tips of each spray head. */
const ROTOR_DROPLET_RATE = 180;
const SPRAY_DROPLET_RATE = 60;
const MAX_DROPLETS = 640;
const DROPLET_SIZE = 1.5;

/** Moisture a full run adds to its zone, on average. Rates are calibrated to the run's length on screen. */
const RUN_GAIN = 0.45;
/** Seconds a dot spends in a rotor's jet per degree of arc per second: 2 x window x the mean of the grain weight. */
const ROTOR_EXPOSURE = 2 * JET_WINDOW * 0.8;
const MIN_RUN_SECONDS = 3;

const MIN_TIME_SCALE = 0.1;
const MAX_TIME_SCALE = 3600;
const TICK_MS = 1000;

const SPLASH_SPARKS = 9;
const SPLASH_OPTIONS: SparkOptions = { speed: [40, 150], life: [0.3, 0.7], spread: TAU, drag: 3, size: [1.5, 2], jitter: 2 };

const STATUS_WORDS: readonly string[] = ["Idle", "Paused", "Held · rain"];
const PRIMARY_WORDS: readonly string[] = ["Run all", "Run anyway", "Pause", "Resume"];
const ROW_WORDS: readonly string[] = ["Run", "Skip"];

const KIND_NAMES: Record<IrrigationKind, string> = { rotor: "Rotor", spray: "Spray", drip: "Drip" };
const KIND_ICONS: Record<IrrigationKind, HomeIconName> = { rotor: "sprinkler", spray: "sprinkler", drip: "droplet" };

const GARDEN_COLORS = {
  info: ["--lumesec-info", "#1e40af"],
  muted: ["--muted-foreground", "#71717b"],
  foreground: ["--foreground", "#09090b"],
} as const satisfies Record<string, ColorToken>;

type GardenPalette = Palette<keyof typeof GARDEN_COLORS>;

const NOOP = () => {};

const rect = (left: number, top: number, right: number, bottom: number): Point[] => [
  { x: left, y: top },
  { x: right, y: top },
  { x: right, y: bottom },
  { x: left, y: bottom },
];

/** The sample garden: lawns either side of a central path, beds and a hedge on the right, vegetables on the left. */
const DEMO_ZONES: readonly IrrigationZone[] = [
  {
    id: "lawn-front",
    label: "Lawn front",
    kind: "rotor",
    polygon: rect(55, 17, 97, 43),
    heads: [
      { at: { x: 56, y: 18 }, radius: 24, arc: [90, 180] },
      { at: { x: 96, y: 18 }, radius: 24, arc: [180, 270] },
      { at: { x: 96, y: 42 }, radius: 24, arc: [270, 360] },
      { at: { x: 56, y: 42 }, radius: 24, arc: [0, 90] },
    ],
    minutes: 12,
    flow: 14,
    moisture: 26,
  },
  {
    id: "lawn-back",
    label: "Lawn back",
    kind: "rotor",
    polygon: rect(3, 17, 45, 49),
    heads: [
      { at: { x: 44, y: 18 }, radius: 26, arc: [180, 270] },
      { at: { x: 4, y: 18 }, radius: 26, arc: [90, 180] },
      { at: { x: 4, y: 48 }, radius: 26, arc: [0, 90] },
      { at: { x: 44, y: 48 }, radius: 26, arc: [270, 360] },
    ],
    minutes: 15,
    flow: 16,
    moisture: 34,
  },
  {
    id: "beds",
    label: "Beds",
    kind: "spray",
    polygon: rect(55, 47, 97, 59),
    heads: [
      { at: { x: 62, y: 53 }, radius: 7.5 },
      { at: { x: 76, y: 53 }, radius: 7.5 },
      { at: { x: 90, y: 53 }, radius: 7.5 },
    ],
    minutes: 8,
    flow: 9.5,
    moisture: 41,
  },
  {
    id: "hedge",
    label: "Hedge",
    kind: "drip",
    polygon: rect(55, 63, 97, 71),
    dripLine: [
      { x: 56, y: 67 },
      { x: 96, y: 67 },
    ],
    minutes: 20,
    flow: 4,
    moisture: 22,
  },
  {
    id: "vegetables",
    label: "Vegetables",
    kind: "drip",
    polygon: rect(3, 53, 45, 71),
    dripLine: [
      { x: 44, y: 56 },
      { x: 4, y: 56 },
      { x: 4, y: 62 },
      { x: 44, y: 62 },
      { x: 44, y: 68 },
      { x: 4, y: 68 },
    ],
    minutes: 25,
    flow: 6,
    moisture: 47,
  },
];

/** Edges of the sample garden's paths: along the house and down the middle. Drawn only with the sample zones. */
const DEMO_PATHS: readonly (readonly [number, number, number, number])[] = [
  [0, 14, 47.5, 14],
  [52.5, 14, 100, 14],
  [47.5, 14, 47.5, 75],
  [52.5, 14, 52.5, 75],
];

/* Zones and the run ------------------------------------------------------------------------------------- */

type RunMode = "all" | "single";

/** A sprinkler head with its arc normalised: `from` in [0, 360), `span` in (0, 360]. */
interface HeadModel {
  at: Point;
  radius: number;
  from: number;
  span: number;
}

/** A zone with every number checked and defaulted. */
interface ZoneModel {
  id: string;
  label: string;
  kind: IrrigationKind;
  polygon: readonly Point[];
  heads: readonly HeadModel[];
  dripLine: readonly Point[];
  minutes: number;
  flow: number;
  /** Starting moisture, 0 to 1. */
  moisture: number;
}

/** The simulated clock of the running zone. Mutated by handlers and timers, never read during render. */
interface RunClock {
  /** The zone it times, or null. */
  zone: string | null;
  /** Simulated seconds of that zone up to `since`. */
  elapsed: number;
  /** `performance.now()` when the clock last resumed, or null while it stands. */
  since: number | null;
  /** Litres of the zones watered or left this session. */
  litres: number;
}

/** What the readouts show; updated at most once a second while a zone runs. */
interface RunDisplay {
  zone: string | null;
  elapsed: number;
  litres: number;
}

interface LatestRun {
  zones: readonly ZoneModel[];
  geometryKey: string;
  runningIndex: number;
  active: boolean;
  scale: number;
}

interface RunActions {
  publish: () => void;
  finish: () => void;
  settle: () => void;
}

const finitePoint = (point: Point) => Number.isFinite(point.x) && Number.isFinite(point.y);

const wrapDegrees = (degrees: number) => ((degrees % 360) + 360) % 360;

/** Signed difference of two angles in degrees, in [-180, 180). */
const angleGap = (a: number, b: number) => wrapDegrees(a - b + 180) - 180;

function normalizeZones(zones: readonly IrrigationZone[]): ZoneModel[] {
  return zones.map((zone) => ({
    id: zone.id,
    label: zone.label,
    kind: zone.kind,
    polygon: zone.polygon.filter(finitePoint),
    heads:
      zone.kind === "drip"
        ? []
        : (zone.heads ?? [])
            .filter((head) => finitePoint(head.at))
            .map((head) => ({ at: head.at, radius: finiteOr(head.radius, 0, 0), ...arcOf(head.arc) })),
    dripLine: zone.kind === "drip" ? (zone.dripLine ?? []).filter(finitePoint) : [],
    minutes: finiteOr(zone.minutes, 0, 0),
    flow: finiteOr(zone.flow, 0, 0),
    moisture: finiteOr(zone.moisture, 30, 0, 100) / 100,
  }));
}

function arcOf(arc: readonly [number, number] | undefined): { from: number; span: number } {
  if (!arc || !Number.isFinite(arc[0]) || !Number.isFinite(arc[1])) return { from: 0, span: 360 };
  const span = wrapDegrees(arc[1] - arc[0]);
  return { from: wrapDegrees(arc[0]), span: span === 0 ? 360 : span };
}

/** Everything the canvases are built from; numbers such as minutes and flow are left out, so they do not rebuild it. */
function geometryKeyOf(zones: readonly ZoneModel[]): string {
  return JSON.stringify(zones.map((zone) => [zone.id, zone.kind, zone.polygon, zone.heads, zone.dripLine]));
}

/** Where the main line reaches a zone: its first head, the start of its drip line, or its centre. */
function inletOf(zone: ZoneModel): Point {
  if (zone.heads.length) return zone.heads[0].at;
  if (zone.dripLine.length) return zone.dripLine[0];
  return polygonCentroid(zone.polygon);
}

/**
 * The main line from the valve box to a zone, in right angles: along the house, then straight down to the inlet when
 * that is nearer than the middle of the plan, otherwise down the middle and across.
 */
function mainRoute(target: Point): Point[] {
  const points: Point[] = [VALVE, { x: VALVE.x, y: MAIN_Y }];
  if (Math.abs(target.x - VALVE.x) <= Math.abs(target.x - TRUNK_X)) points.push({ x: target.x, y: MAIN_Y }, target);
  else points.push({ x: TRUNK_X, y: MAIN_Y }, { x: TRUNK_X, y: target.y }, target);
  return points;
}

/** Emitters of a drip line, every `DRIP_SPACING` units starting half a spacing in. */
function emittersOf(line: readonly Point[], scale: number): Point[] {
  if (line.length < 2) return [];
  const path = createPathSampler(line.map((point) => ({ x: point.x * scale, y: point.y * scale })));
  const spacing = DRIP_SPACING * scale;
  const emitters: Point[] = [];
  for (let distance = spacing / 2; distance <= path.length; distance += spacing) {
    const point = path.at(distance);
    emitters.push({ x: point.x, y: point.y });
  }
  return emitters;
}

/** The static plan for the SVG, in plan units. */
interface PlanZone {
  id: string;
  label: string;
  points: string;
  centroid: Point;
  main: string;
  heads: readonly Point[];
  drip: string | null;
  emitters: readonly Point[];
}

const pointList = (points: readonly Point[]) => points.map((point) => `${point.x},${point.y}`).join(" ");

function planOf(zones: readonly ZoneModel[]): PlanZone[] {
  return zones.map((zone) => {
    const route = mainRoute(inletOf(zone));
    return {
      id: zone.id,
      label: zone.label,
      points: pointList(zone.polygon),
      centroid: polygonCentroid(zone.polygon),
      main: route.map((point, index) => `${index ? "L" : "M"}${point.x} ${point.y}`).join(""),
      heads: zone.heads.map((head) => head.at),
      drip: zone.dripLine.length >= 2 ? pointList(zone.dripLine) : null,
      emitters: emittersOf(zone.dripLine, 1),
    };
  });
}

/** The next included zone with a run time after `fromId` (or the first one when `fromId` is null). */
function nextIncluded(zones: readonly ZoneModel[], included: ReadonlySet<string>, fromId: string | null): ZoneModel | null {
  const start = fromId === null ? 0 : zones.findIndex((zone) => zone.id === fromId) + 1;
  if (fromId !== null && start === 0) return null;
  for (let i = start; i < zones.length; i++) {
    if (included.has(zones[i].id) && zones[i].minutes > 0) return zones[i];
  }
  return null;
}

function primaryAction(running: boolean, rainHolds: boolean, paused: boolean): { text: string; icon: HomeIconName; emphasis: boolean } {
  if (rainHolds) return { text: "Run anyway", icon: "play", emphasis: true };
  if (!running) return { text: "Run all", icon: "play", emphasis: true };
  if (paused) return { text: "Resume", icon: "play", emphasis: true };
  return { text: "Pause", icon: "pause", emphasis: false };
}

/** The footer line: what Run all would water, or where the run stands. */
function runSummary(zones: readonly ZoneModel[], included: ReadonlySet<string>, current: ZoneModel | null, mode: RunMode, remaining: number): string {
  if (!zones.length) return "No zones";
  if (!current) {
    const queued = zones.filter((zone) => included.has(zone.id) && zone.minutes > 0);
    if (!queued.length) return "No zones selected";
    const total = queued.reduce((sum, zone) => sum + zone.minutes * 60, 0);
    return `${queued.length} ${queued.length === 1 ? "zone" : "zones"} · ${formatDuration(total)}`;
  }
  if (mode === "single") return `${formatDuration(remaining)} left`;
  const run = zones.filter((zone) => zone.id === current.id || (included.has(zone.id) && zone.minutes > 0));
  const position = run.indexOf(current);
  const after = run.slice(position + 1).reduce((sum, zone) => sum + zone.minutes * 60, 0);
  return `${position + 1} of ${run.length} · ${formatDuration(remaining + after)} left`;
}

/** "4 min 12 s", for the garden's accessible name. */
function spokenDuration(seconds: number): string {
  const total = Math.max(0, Math.ceil(seconds - 1e-6));
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const rest = total % 60;
  if (hours) return minutes ? `${hours} h ${minutes} min` : `${hours} h`;
  if (minutes) return rest ? `${minutes} min ${rest} s` : `${minutes} min`;
  return `${rest} s`;
}

const percentOf = (value: number, total: number) => `${(value / total) * 100}%`;

function elapsedOf(state: RunClock, now: number, scale: number): number {
  return state.elapsed + (state.since === null ? 0 : ((now - state.since) / 1000) * scale);
}

function freezeClock(state: RunClock, scale: number) {
  if (state.since === null) return;
  state.elapsed = elapsedOf(state, performance.now(), scale);
  state.since = null;
}

/** A zone's run in real seconds on screen, which the wetting rates are calibrated to. */
const runSeconds = (minutes: number, scale: number) => Math.max(MIN_RUN_SECONDS, (minutes * 60) / scale);

/* Garden layout ----------------------------------------------------------------------------------------- */

interface HeadGeometry {
  /** Centre and radius in garden px. */
  x: number;
  y: number;
  radius: number;
  from: number;
  span: number;
  /** The zone's dots this head reaches, with their bearing in degrees and distance in px. */
  dots: Int32Array;
  angle: Float32Array;
  distance: Float32Array;
}

interface DripGeometry {
  /** Emitter positions as x, y pairs in garden px. */
  emitters: Float32Array;
  /** The zone's dots near the tubing, with their distance to it in px. */
  dots: Int32Array;
  distance: Float32Array;
}

interface ZoneGeometry {
  kind: IrrigationKind;
  dots: Int32Array;
  heads: HeadGeometry[];
  drip: DripGeometry | null;
  /** The main line from the valve box, in garden px. */
  main: PathSampler;
}

interface GardenLayout {
  key: string;
  width: number;
  height: number;
  /** CSS px per plan unit. */
  scale: number;
  lattice: Lattice;
  moisture: Float32Array;
  /** Moisture of each dot when its zone last opened, for the stepped reduced-motion picture. */
  start: Float32Array;
  /** Per-dot weight 0-1 for uneven wetting: smooth noise mixed with the lattice's jitter. */
  grain: Float32Array;
  zones: ZoneGeometry[];
}

function zoneAt(zones: readonly ZoneModel[], x: number, y: number): number {
  for (let i = 0; i < zones.length; i++) {
    if (zones[i].polygon.length >= 3 && pointInPolygon(x, y, zones[i].polygon)) return i;
  }
  return -1;
}

/** Averages a layout's moisture into a grid of plan units, so a resize keeps the wet areas. */
function moistureGrid(layout: GardenLayout) {
  const sums = new Float32Array(PLAN_WIDTH * PLAN_HEIGHT);
  const counts = new Uint16Array(PLAN_WIDTH * PLAN_HEIGHT);
  const { lattice, scale } = layout;
  for (let i = 0; i < lattice.count; i++) {
    const cell = gridCell(lattice.x[i] / scale, lattice.y[i] / scale);
    sums[cell] += layout.moisture[i];
    counts[cell]++;
  }
  return { sums, counts };
}

function gridCell(x: number, y: number) {
  return clamp(Math.floor(y), 0, PLAN_HEIGHT - 1) * PLAN_WIDTH + clamp(Math.floor(x), 0, PLAN_WIDTH - 1);
}

/** Mean moisture of the 3 x 3 plan units around a point, or `fallback` where the old lattice had no dots. */
function sampleGrid(grid: { sums: Float32Array; counts: Uint16Array }, x: number, y: number, fallback: number) {
  let sum = 0;
  let count = 0;
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      const cell = gridCell(x + dx, y + dy);
      sum += grid.sums[cell];
      count += grid.counts[cell];
    }
  }
  return count ? sum / count : fallback;
}

function buildHead(head: HeadModel, dots: Int32Array, lattice: Lattice, scale: number): HeadGeometry {
  const x = head.at.x * scale;
  const y = head.at.y * scale;
  const radius = head.radius * scale;
  const index: number[] = [];
  const angle: number[] = [];
  const distance: number[] = [];
  for (let k = 0; k < dots.length; k++) {
    const i = dots[k];
    const dx = lattice.x[i] - x;
    const dy = lattice.y[i] - y;
    const d = Math.hypot(dx, dy);
    if (d > radius) continue;
    const bearing = wrapDegrees((Math.atan2(dx, -dy) * 180) / Math.PI);
    if (head.span < 360 && wrapDegrees(bearing - head.from) > head.span && d > 1) continue;
    index.push(i);
    angle.push(bearing);
    distance.push(d);
  }
  return {
    x,
    y,
    radius,
    from: head.from,
    span: head.span,
    dots: Int32Array.from(index),
    angle: Float32Array.from(angle),
    distance: Float32Array.from(distance),
  };
}

function buildDrip(line: readonly Point[], dots: Int32Array, lattice: Lattice, scale: number): DripGeometry {
  const points = line.map((point) => ({ x: point.x * scale, y: point.y * scale }));
  const emitters = emittersOf(line, scale);
  const reach = DRIP_SPREAD * scale * 1.25;
  const index: number[] = [];
  const distance: number[] = [];
  for (let k = 0; k < dots.length; k++) {
    const i = dots[k];
    const d = distanceToPolygon(lattice.x[i], lattice.y[i], points, false);
    if (d > reach) continue;
    index.push(i);
    distance.push(d);
  }
  return {
    emitters: Float32Array.from(emitters.flatMap((point) => [point.x, point.y])),
    dots: Int32Array.from(index),
    distance: Float32Array.from(distance),
  };
}

/** The soil lattice masked to the zones, each head's dots and each zone's main line, for a garden of this size. */
function buildLayout(zones: readonly ZoneModel[], key: string, width: number, height: number, previous: GardenLayout | null): GardenLayout {
  const scale = width / PLAN_WIDTH;
  const lattice = createLattice(width, height, {
    pitch: DOT_PITCH,
    inset: 2,
    seed: 1,
    mask: (x, y) => zoneAt(zones, x / scale, y / scale) >= 0,
  });
  const count = lattice.count;
  const moisture = new Float32Array(count);
  const grain = new Float32Array(count);
  const members: number[][] = zones.map(() => []);
  const transfer = previous && previous.key === key ? moistureGrid(previous) : null;
  for (let i = 0; i < count; i++) {
    const px = lattice.x[i] / scale;
    const py = lattice.y[i] / scale;
    const zone = zoneAt(zones, px, py);
    if (zone < 0) continue;
    members[zone].push(i);
    grain[i] = 0.65 * valueNoise(px * 0.9, py * 0.9, 11) + 0.35 * lattice.jitter[i];
    const base = zones[zone].moisture + (valueNoise(px * 0.2, py * 0.2, 5) - 0.5) * 0.16;
    moisture[i] = clamp(transfer ? sampleGrid(transfer, px, py, base) : base, 0, 1);
  }
  return {
    key,
    width,
    height,
    scale,
    lattice,
    moisture,
    start: Float32Array.from(moisture),
    grain,
    zones: zones.map((zone, index) => {
      const dots = Int32Array.from(members[index]);
      return {
        kind: zone.kind,
        dots,
        heads: zone.heads.map((head) => buildHead(head, dots, lattice, scale)),
        drip: zone.dripLine.length >= 2 ? buildDrip(zone.dripLine, dots, lattice, scale) : null,
        main: createPathSampler(mainRoute(inletOf(zone)).map((point) => ({ x: point.x * scale, y: point.y * scale }))),
      };
    }),
  };
}

/** Builds the layout for a new size or new zones. A resize keeps the moisture and the water in the line. */
function applyLayout(state: Scene, zones: readonly ZoneModel[], key: string, width: number, height: number) {
  const previous = state.layout;
  if (previous && previous.key === key && previous.width === width && previous.height === height) return;
  const next = buildLayout(zones, key, width, height, previous);
  const water = state.water;
  if (previous && previous.key === key) {
    const ratio = next.scale / previous.scale;
    water.front *= ratio;
    water.tail *= ratio;
    water.flow *= ratio;
  } else {
    resetWater(water);
  }
  state.droplets.count = 0;
  state.sparks.clear();
  state.layout = next;
  state.soilDirty = true;
  state.led = -2;
}

/* Motion state ------------------------------------------------------------------------------------------ */

/** The water the loop draws: which zone's line holds it, how far it has run and how far the jets reach. */
interface WaterState {
  /** Zone whose line holds water, or -1. */
  zone: number;
  /** Water front and drained tail along the main line, in px. */
  front: number;
  tail: number;
  /** Distance the water has moved, for the dots in the line. */
  flow: number;
  /** Whether the zone's valve is open (the water moves and the heads run). */
  open: boolean;
  /** Whether the water has reached the heads since the valve opened. */
  arrived: boolean;
  /** Jet length, 0 to 1 (overshooting on the spring). */
  reach: { position: number; velocity: number };
  /** Each rotor's position in its arc in degrees, and its sweep direction. */
  sweep: number[];
  direction: number[];
}

interface Droplets {
  x: Float32Array;
  y: Float32Array;
  vx: Float32Array;
  vy: Float32Array;
  age: Float32Array;
  life: Float32Array;
  count: number;
}

interface GardenInks {
  info: RGB;
  /** The leading water dots and the heads: the info colour moved toward the text colour. */
  lead: RGB;
  muted: RGB;
}

/** Everything the loop mutates. Lives in a ref, never in React state. */
interface Scene {
  layout: GardenLayout | null;
  water: WaterState;
  droplets: Droplets;
  sparks: Sparks;
  batch: DotBatch;
  palette: GardenPalette | null;
  inks: GardenInks | null;
  soilDirty: boolean;
  /** Index of the lit valve LED; -2 forces a sync. */
  led: number;
}

function createWater(): WaterState {
  return { zone: -1, front: 0, tail: 0, flow: 0, open: false, arrived: false, reach: { position: 0, velocity: 0 }, sweep: [], direction: [] };
}

function resetWater(water: WaterState) {
  Object.assign(water, createWater());
}

function createScene(): Scene {
  const buffer = () => new Float32Array(MAX_DROPLETS);
  return {
    layout: null,
    water: createWater(),
    droplets: { x: buffer(), y: buffer(), vx: buffer(), vy: buffer(), age: buffer(), life: buffer(), count: 0 },
    sparks: new Sparks(),
    batch: new DotBatch(),
    palette: null,
    inks: null,
    soilDirty: true,
    led: -2,
  };
}

function sceneOf(ref: React.RefObject<Scene | null>): Scene {
  ref.current ??= createScene();
  return ref.current;
}

const inksOf = (palette: GardenPalette): GardenInks => ({
  info: palette.info,
  lead: mixRgb(palette.info, palette.foreground, 0.4),
  muted: palette.muted,
});

/** A valve opens: the line starts empty, rotors start spread over their arcs, and the soil's starting point is kept. */
function openZone(state: Scene, layout: GardenLayout, index: number) {
  const water = state.water;
  const geometry = layout.zones[index];
  water.zone = index;
  water.front = 0;
  water.tail = 0;
  water.open = true;
  water.arrived = false;
  water.reach.position = 0;
  water.reach.velocity = 0;
  water.sweep = geometry.heads.map((head, i) => (head.span >= 360 ? (i * 97) % 360 : head.span * ((i * 0.37) % 1)));
  water.direction = geometry.heads.map((_, i) => (i % 2 === 0 ? 1 : -1));
  for (let k = 0; k < geometry.dots.length; k++) layout.start[geometry.dots[k]] = layout.moisture[geometry.dots[k]];
}

/** Water reaches the heads: each one spits a few droplets, which may fly past the garden's edge. */
function splash(state: Scene, geometry: ZoneGeometry, inks: GardenInks) {
  const colors: readonly RGB[] = [inks.info, inks.lead];
  for (const head of geometry.heads) state.sparks.add(head.x, head.y, SPLASH_SPARKS, colors, SPLASH_OPTIONS);
  const drip = geometry.drip;
  if (drip && drip.emitters.length >= 2) state.sparks.add(drip.emitters[0], drip.emitters[1], SPLASH_SPARKS, colors, SPLASH_OPTIONS);
}

/** Rotors sweep their arc back and forth at a constant 40°/s, or round and round on a full circle. */
function sweepHeads(water: WaterState, geometry: ZoneGeometry, delta: number) {
  if (geometry.kind !== "rotor" || water.reach.position <= 0) return;
  geometry.heads.forEach((head, h) => {
    if (head.span >= 360) {
      water.sweep[h] = (water.sweep[h] + SWEEP_SPEED * delta) % 360;
      return;
    }
    let offset = water.sweep[h] + water.direction[h] * SWEEP_SPEED * delta;
    if (offset > head.span) {
      offset = 2 * head.span - offset;
      water.direction[h] = -1;
    } else if (offset < 0) {
      offset = -offset;
      water.direction[h] = 1;
    }
    water.sweep[h] = clamp(offset, 0, head.span);
  });
}

/**
 * Wets the soil where the water lands this frame. Rates are calibrated so a full run adds about `RUN_GAIN` on average,
 * whatever `timeScale` is: rotors wet the dots within a few degrees of their jet, spray heads their whole circle, and
 * drip lines a band that widens with the run. The grain makes the wet front uneven.
 */
function deposit(layout: GardenLayout, geometry: ZoneGeometry, water: WaterState, delta: number, seconds: number, progress: number): boolean {
  const reach = clamp(water.reach.position, 0, 1);
  if (reach <= 0.02) return false;
  const { moisture, grain } = layout;
  let changed = false;
  if (geometry.kind === "drip") {
    const drip = geometry.drip;
    if (!drip) return false;
    const rate = (RUN_GAIN / (0.5 * seconds)) * delta;
    const spread = DRIP_SPREAD * layout.scale * (0.3 + 0.7 * Math.sqrt(progress)) * reach;
    for (let k = 0; k < drip.dots.length; k++) {
      const i = drip.dots[k];
      if (drip.distance[k] > spread * (0.8 + 0.4 * grain[i])) continue;
      moisture[i] = Math.min(1, moisture[i] + rate * (0.6 + 0.4 * grain[i]));
      changed = true;
    }
    return changed;
  }
  geometry.heads.forEach((head, h) => {
    const limit = head.radius * reach;
    const rotor = geometry.kind === "rotor";
    const jet = head.from + water.sweep[h];
    const rate = (rotor ? (RUN_GAIN * head.span) / (ROTOR_EXPOSURE * seconds) : RUN_GAIN / (0.8 * seconds)) * delta;
    for (let k = 0; k < head.dots.length; k++) {
      if (head.distance[k] > limit) continue;
      if (rotor && Math.abs(angleGap(head.angle[k], jet)) > JET_WINDOW) continue;
      const i = head.dots[k];
      moisture[i] = Math.min(1, moisture[i] + rate * (0.6 + 0.4 * grain[i]));
      changed = true;
    }
  });
  return changed;
}

/** Reduced motion: the zone's soil darkens in 10 % steps of its run instead of under the jets. */
function soakInSteps(layout: GardenLayout, geometry: ZoneGeometry, progress: number): boolean {
  const gain = (Math.floor(progress * 10 + 1e-6) / 10) * RUN_GAIN;
  let changed = false;
  for (let k = 0; k < geometry.dots.length; k++) {
    const i = geometry.dots[k];
    const target = Math.min(1, layout.start[i] + gain * (0.6 + 0.4 * layout.grain[i]) * 1.25);
    if (target > layout.moisture[i] + 1e-4) {
      layout.moisture[i] = target;
      changed = true;
    }
  }
  return changed;
}

/* Drawing ----------------------------------------------------------------------------------------------- */

const POINT: PathPoint = { x: 0, y: 0, angle: 0 };

/** The soil: dry dots faint, wet dots in the info colour, denser and stronger the wetter they are. */
function drawSoil(surface: CanvasSurface, layout: GardenLayout, inks: GardenInks, batch: DotBatch) {
  const { context, width, height } = surface;
  context.clearRect(0, 0, width, height);
  const { lattice, moisture } = layout;
  for (let i = 0; i < lattice.count; i++) {
    const m = moisture[i];
    if (lattice.bayer[i] < 0.25 + 0.6 * m) batch.add(lattice.x[i], lattice.y[i], DOT_SIZE, inks.info, 0.2 + 0.5 * m);
    else batch.add(lattice.x[i], lattice.y[i], DOT_SIZE, inks.muted, DRY_ALPHA);
  }
  batch.flush(context);
}

/** Water in the line, the jets and droplets, and the splash sparks, on the canvas that reaches past the garden. */
function drawEffects(surface: CanvasSurface, state: Scene, layout: GardenLayout, inks: GardenInks, time: number, delta: number, reduced: boolean): boolean {
  const { context, width, height } = surface;
  context.clearRect(0, 0, width, height);
  context.save();
  context.translate(FX_BLEED, FX_BLEED);
  const { water, batch, droplets } = state;
  const geometry = water.zone >= 0 ? layout.zones[water.zone] : undefined;
  if (geometry) {
    drawLine(context, batch, geometry.main, water, inks, reduced);
    const reach = clamp(water.reach.position, 0, 1.15);
    if (reach > 0.01) {
      if (geometry.drip) drawEmitters(batch, geometry.drip, inks, reach, time, reduced);
      geometry.heads.forEach((head, h) => {
        if (reduced) drawWedge(batch, head, inks);
        else if (geometry.kind === "rotor") drawRotor(batch, droplets, head, head.from + water.sweep[h], reach, inks, time, delta);
        else drawSpray(batch, droplets, head, reach, inks, time, delta);
      });
    }
    for (const head of geometry.heads) batch.add(head.x, head.y, 2.5, inks.lead, water.open ? 1 : 0.6);
  }
  let falling = false;
  if (reduced) droplets.count = 0;
  else falling = stepDroplets(droplets, delta, batch, inks.info);
  batch.flush(context);
  const sparking = state.sparks.step(context, delta);
  context.restore();
  return falling || sparking;
}

/** The main line: moving dots from the drained tail to the front, three bright dots leading while it fills. */
function drawLine(context: CanvasRenderingContext2D, batch: DotBatch, path: PathSampler, water: WaterState, inks: GardenInks, reduced: boolean) {
  if (water.front <= water.tail) return;
  if (reduced && water.open) {
    drawChevrons(context, path, { color: inks.info, alpha: 0.85, spacing: 12, size: 3, from: water.tail, to: water.front });
    return;
  }
  const alpha = water.open ? 0.85 : 0.4;
  const phase = ((water.flow % LINE_SPACING) + LINE_SPACING) % LINE_SPACING;
  for (let d = phase + Math.ceil((water.tail - phase) / LINE_SPACING) * LINE_SPACING; d <= water.front; d += LINE_SPACING) {
    path.at(d, POINT);
    batch.add(POINT.x, POINT.y, 2, inks.info, alpha);
  }
  if (water.open && water.front < path.length) {
    for (let k = 0; k < 3; k++) {
      const d = water.front - k * 2.5;
      if (d < water.tail) break;
      path.at(d, POINT);
      batch.add(POINT.x, POINT.y, 2.5, inks.lead, 1 - k * 0.25);
    }
  }
}

/** A rotor's jet: 14 droplets thinning out toward its throw, with falling droplets shed along it. */
function drawRotor(batch: DotBatch, droplets: Droplets, head: HeadGeometry, bearing: number, reach: number, inks: GardenInks, time: number, delta: number) {
  const angle = (bearing * Math.PI) / 180;
  const dx = Math.sin(angle);
  const dy = -Math.cos(angle);
  const length = head.radius * reach;
  for (let i = 1; i <= ROTOR_DROPLETS; i++) {
    const t = i / ROTOR_DROPLETS;
    const r = length * Math.pow(t, 0.8);
    const wobble = Math.sin(time * 37 + i * 1.9) * 0.6 * t;
    batch.add(head.x + dx * r - dy * wobble, head.y + dy * r + dx * wobble, i === ROTOR_DROPLETS ? 2.25 : 1.75, inks.info, 0.95 - 0.4 * t);
  }
  const spawn = countThisFrame(ROTOR_DROPLET_RATE * delta);
  for (let n = 0; n < spawn; n++) {
    const r = length * Math.pow(0.25 + 0.75 * Math.random(), 0.8);
    const side = (Math.random() - 0.5) * 30;
    const speed = 15 + Math.random() * 35;
    spawnDroplet(droplets, head.x + dx * r, head.y + dy * r, dx * speed - dy * side, dy * speed + dx * side, 0.28 + Math.random() * 0.24);
  }
}

/** A spray head: radial jets of six droplets whose length pulses ±10 % at 3 Hz. */
function drawSpray(batch: DotBatch, droplets: Droplets, head: HeadGeometry, reach: number, inks: GardenInks, time: number, delta: number) {
  const full = head.span >= 360;
  const jets = full ? SPRAY_JETS : Math.max(3, Math.round((SPRAY_JETS * head.span) / 360));
  for (let j = 0; j < jets; j++) {
    const bearing = head.from + (full ? (j * 360) / jets : (head.span * (j + 0.5)) / jets);
    const angle = (bearing * Math.PI) / 180;
    const dx = Math.sin(angle);
    const dy = -Math.cos(angle);
    const length = head.radius * reach * (1 + 0.1 * Math.sin(TAU * 3 * time + j * 1.7));
    for (let k = 1; k <= SPRAY_DROPLETS; k++) {
      const r = (length * k) / SPRAY_DROPLETS;
      batch.add(head.x + dx * r, head.y + dy * r, 1.5, inks.info, 0.85 - 0.08 * k);
    }
  }
  const spawn = countThisFrame(SPRAY_DROPLET_RATE * delta);
  for (let n = 0; n < spawn; n++) {
    const angle = ((head.from + Math.random() * head.span) * Math.PI) / 180;
    const dx = Math.sin(angle);
    const dy = -Math.cos(angle);
    const r = head.radius * reach;
    const speed = 12 + Math.random() * 24;
    spawnDroplet(droplets, head.x + dx * r, head.y + dy * r, dx * speed, dy * speed, 0.25 + Math.random() * 0.2);
  }
}

/** Drip emitters pulse slowly, each on its own phase; with reduced motion they hold still. */
function drawEmitters(batch: DotBatch, drip: DripGeometry, inks: GardenInks, reach: number, time: number, reduced: boolean) {
  const strength = Math.min(1, reach);
  for (let e = 0; e < drip.emitters.length; e += 2) {
    const pulse = 0.5 + 0.5 * Math.sin(time * 2.2 + e * 0.85);
    batch.add(drip.emitters[e], drip.emitters[e + 1], 2, inks.info, (reduced ? 0.7 : 0.3 + 0.6 * pulse) * strength);
  }
}

/** Reduced motion: a head's coverage as a static dotted wedge (or circle) instead of a jet. */
function drawWedge(batch: DotBatch, head: HeadGeometry, inks: GardenInks) {
  const full = head.span >= 360;
  const arcLength = ((head.span * Math.PI) / 180) * head.radius;
  const steps = Math.max(6, Math.round(arcLength / 6));
  for (let k = 0; k <= steps; k++) {
    if (full && k === steps) break;
    const angle = ((head.from + (head.span * k) / steps) * Math.PI) / 180;
    batch.add(head.x + Math.sin(angle) * head.radius, head.y - Math.cos(angle) * head.radius, 1.5, inks.info, 0.6);
  }
  if (full) return;
  for (const bearing of [head.from, head.from + head.span]) {
    const angle = (bearing * Math.PI) / 180;
    for (let r = 6; r < head.radius; r += 6) batch.add(head.x + Math.sin(angle) * r, head.y - Math.cos(angle) * r, 1.5, inks.info, 0.45);
  }
}

/** Whole droplets to spawn this frame for a fractional expected count. */
function countThisFrame(expected: number) {
  const whole = Math.floor(expected);
  return whole + (Math.random() < expected - whole ? 1 : 0);
}

function spawnDroplet(pool: Droplets, x: number, y: number, vx: number, vy: number, life: number) {
  if (pool.count >= MAX_DROPLETS) return;
  const i = pool.count++;
  pool.x[i] = x;
  pool.y[i] = y;
  pool.vx[i] = vx;
  pool.vy[i] = vy;
  pool.age[i] = 0;
  pool.life[i] = life;
}

/** Moves, fades and draws the falling droplets, compacting the pool. Returns whether any are left. */
function stepDroplets(pool: Droplets, delta: number, batch: DotBatch, color: RGB): boolean {
  const damping = Math.exp(-delta * 4);
  let kept = 0;
  for (let i = 0; i < pool.count; i++) {
    const life = pool.life[i];
    const age = pool.age[i] + delta;
    if (age >= life) continue;
    const vx = pool.vx[i] * damping;
    const vy = pool.vy[i] * damping;
    const x = pool.x[i] + vx * delta;
    const y = pool.y[i] + vy * delta;
    pool.x[kept] = x;
    pool.y[kept] = y;
    pool.vx[kept] = vx;
    pool.vy[kept] = vy;
    pool.age[kept] = age;
    pool.life[kept] = life;
    batch.add(x, y, DROPLET_SIZE, color, 0.8 * (1 - age / life));
    kept++;
  }
  pool.count = kept;
  return kept > 0;
}
