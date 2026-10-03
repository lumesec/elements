"use client";

import * as React from "react";

import { roundRectPath, snap, useCanvas, type CanvasSurface } from "@/lib/lumesec/canvas";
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
  formatDuration,
  formatNumber,
  FX_BLEED,
  HOME_CARD,
  HOME_FX_CANVAS,
  HomeSegmented,
  HomeSlider,
  lightInk,
  powerFlow,
  RollDigits,
  sliderOffset,
  StatusChip,
  withLight,
  type PathPoint,
  type PathSampler,
  type Point,
  type SegmentedOption,
  type StatusTone,
} from "@/lib/lumesec/home";
import { clamp, easeOutCubic, hash, lerp, mixRgb, rgba, smoothstep, type RGB } from "@/lib/lumesec/math";
import { prefersReducedMotion, springStep, useAnimationLoop, useInView, useInterval, useReducedMotion } from "@/lib/lumesec/motion";
import { Sparks, type SparkOptions } from "@/lib/lumesec/sparks";
import { useControllableState } from "@/lib/lumesec/use-controllable-state";
import { cn } from "@/lib/utils";

/** What the charger reports: no car, a car connected but not charging, charging, target reached, or a fault. */
export type EvStatus = "idle" | "plugged" | "charging" | "complete" | "fault";

/** Charging mode: the set current, solar surplus only, or solar surplus with a guaranteed minimum current. */
export type EvMode = "fast" | "solar" | "solar-min";

/** Props of `HomeEvCharger`. */
export interface HomeEvChargerProps extends Omit<React.ComponentProps<"div">, "children"> {
  /** The state the charger reports. Default `"charging"`. A simulated session that reaches `targetSoc` shows as complete until this changes. */
  status?: EvStatus;
  /** Controlled current limit in amperes. Use with `onCurrentChange`. Snaps to the nearest supported step. */
  current?: number;
  /** Initial current limit when uncontrolled. Default 16. */
  defaultCurrent?: number;
  /** Called when the slider settles on a step (release, tap) or a key moves it. */
  onCurrentChange?: (current: number) => void;
  /** Controlled number of phases. Use with `onPhasesChange`. */
  phases?: 1 | 3;
  /** Initial number of phases when uncontrolled. Default 3. */
  defaultPhases?: 1 | 3;
  /** Called when the phase switch changes. */
  onPhasesChange?: (phases: 1 | 3) => void;
  /** Controlled charging mode. Use with `onModeChange`. */
  mode?: EvMode;
  /** Initial mode when uncontrolled. Default `"fast"`. */
  defaultMode?: EvMode;
  /** Called when a mode is picked. */
  onModeChange?: (mode: EvMode) => void;
  /**
   * Car battery charge in percent, 0 to 100. While it is undefined the card shows a demo car at 42 % with 8.6 kWh
   * charged in this session, and simulates the charge.
   */
  soc?: number;
  /** Charge level in percent at which the session ends. Default 80. */
  targetSoc?: number;
  /** Car battery capacity in kWh. Default 64. */
  capacity?: number;
  /** Energy delivered in this session in kWh. Undefined shows `–`, except for the demo car (8.6 kWh). */
  sessionEnergy?: number;
  /** Share of the charging power that comes from solar, 0 to 1, in the solar modes. Default 0.6. */
  solarShare?: number;
  /** Phase voltage for the power calculation. Default 230. */
  voltage?: number;
  /** Lowest current limit in amperes. Default 6. */
  minCurrent?: number;
  /** Highest current limit in amperes. Default 32. */
  maxCurrent?: number;
  /** Text shown in the fault state. Default "Ground fault". */
  faultMessage?: string;
  /**
   * Advances the charge and the session energy once a second while charging, starting from `soc` and
   * `sessionEnergy`. Default: true while `soc` is undefined (the demo car), false otherwise.
   */
  simulate?: boolean;
  /** Simulated seconds per real second. Default 60. */
  timeScale?: number;
  /** Price per kWh in `currency`. Shows the session cost when set. */
  price?: number;
  /** ISO 4217 currency code for the cost. Default `EUR`. */
  currency?: string;
  /** Called when the simulated charge reaches `targetSoc`. */
  onComplete?: () => void;
  /** Heading and the group's accessible name. Default "Garage charger". */
  label?: string;
  /** Locale for numbers and currency. Default `en-US`. */
  locale?: string;
}

/**
 * A wall charger and the car it is charging. Packets of energy run down the cable from the wallbox, through the
 * charge port and along the floor of the car into its battery, where each arrival lights a dot of the cell that is
 * filling; the ten cells fill with ordered dither. In the solar modes a share of the packets takes the solar colour.
 * The current limit snaps to the steps a charger supports, and the phase switch changes the power with it. When the
 * target is reached a sweep runs along the pack from front to rear, the cells settle to the success colour and sparks
 * leave the port. Unplugging swings the plug back to its holster on a spring; a fault makes the cable flicker and
 * then turn dashed.
 *
 * @example
 * <HomeEvCharger status={charger.status} soc={car.soc} sessionEnergy={charger.energy} current={amps} onCurrentChange={setAmps} />
 */
export function HomeEvCharger({
  status = "charging",
  current,
  defaultCurrent = 16,
  onCurrentChange,
  phases,
  defaultPhases = 3,
  onPhasesChange,
  mode,
  defaultMode = "fast",
  onModeChange,
  soc,
  targetSoc = 80,
  capacity = 64,
  sessionEnergy,
  solarShare = 0.6,
  voltage = 230,
  minCurrent = 6,
  maxCurrent = 32,
  faultMessage = "Ground fault",
  simulate,
  timeScale = 60,
  price,
  currency = "EUR",
  onComplete,
  label = "Garage charger",
  locale = "en-US",
  className,
  ref,
  ...props
}: HomeEvChargerProps) {
  const reducedMotion = useReducedMotion();
  const statusValue: EvStatus = status in STATUS_TEXT ? status : "charging";

  // Current: the slider commits charger steps; while dragging, the readouts follow the step under the pointer.
  const low = Math.max(0, finiteOr(minCurrent, 6));
  const high = Math.max(low, finiteOr(maxCurrent, 32));
  const span = high - low;
  const stops = React.useMemo(() => currentStops(low, high), [low, high]);
  const tickStops = stops.filter((_, i) => i % 2 === 0 || i === stops.length - 1);
  const [currentValue, setCurrent] = useControllableState<number>({ value: current, defaultValue: defaultCurrent, onChange: onCurrentChange });
  const committedCurrent = nearestStop(stops, finiteOr(currentValue, 16));
  const [liveCurrent, setLiveCurrent] = React.useState<number | null>(null);
  const shownCurrent = liveCurrent ?? committedCurrent;

  const [phaseValue, setPhases] = useControllableState<1 | 3>({ value: phases, defaultValue: defaultPhases, onChange: onPhasesChange });
  const phaseCount: 1 | 3 = phaseValue === 1 ? 1 : 3;
  const [modeValue, setMode] = useControllableState<EvMode>({ value: mode, defaultValue: defaultMode, onChange: onModeChange });
  const modeKey: EvMode = modeValue in MODE_LINES ? modeValue : "fast";

  const volts = Math.max(0, finiteOr(voltage, 230));
  const committedKw = (phaseCount * volts * committedCurrent) / 1000;
  const shownKw = (phaseCount * volts * shownCurrent) / 1000;
  const target = finiteOr(targetSoc, 80, 1, 100);
  const capacityKwh = Math.max(1, finiteOr(capacity, 64));
  const scale = Math.max(0, finiteOr(timeScale, 60));
  const share = finiteOr(solarShare, 0.6, 0, 1);

  // Readings: the demo car only while `soc` is undefined; real readings never get demo values mixed in.
  const demo = soc === undefined;
  const socInput = demo ? DEMO_SOC : finiteOr(soc, 0, 0, 100);
  const energyInput = sessionEnergy !== undefined ? Math.max(0, finiteOr(sessionEnergy, 0)) : demo ? DEMO_ENERGY : null;
  const simulating = simulate ?? demo;
  const [sim, setSim] = React.useState<SimState>(() => freshSim(socInput, energyInput));
  if (sim.fromSoc !== socInput || sim.fromEnergy !== energyInput) setSim(freshSim(socInput, energyInput));

  const [prevStatus, setPrevStatus] = React.useState(statusValue);
  const [reached, setReached] = React.useState(false);
  const [faultReady, setFaultReady] = React.useState(statusValue === "fault");
  if (prevStatus !== statusValue) {
    setPrevStatus(statusValue);
    setReached(false);
    setFaultReady(false);
    // plugging a car in starts a new session: the simulation restarts from the readings
    if (prevStatus === "idle") setSim(freshSim(socInput, energyInput));
  }
  const shown: EvStatus = statusValue === "charging" && reached ? "complete" : statusValue;
  const shownSoc = simulating ? sim.soc : socInput;
  const shownEnergy = simulating ? sim.energy : energyInput;
  // the fault message follows the cable's one-second flicker
  const faultVisible = statusValue === "fault" && (faultReady || reducedMotion);

  const labelId = React.useId();
  const rootRef = React.useRef<HTMLDivElement>(null);
  const stageCanvasRef = React.useRef<HTMLCanvasElement>(null);
  const fxCanvasRef = React.useRef<HTMLCanvasElement>(null);
  const ringRef = React.useRef<SVGSVGElement>(null);
  const targetLabelRef = React.useRef<HTMLSpanElement>(null);
  const layoutRef = React.useRef<StageLayout | null>(null);
  const batchRef = React.useRef<DotBatch | null>(null);
  const sparksRef = React.useRef<Sparks | null>(null);
  const motion = React.useRef(createMotion(shown, shownSoc, target));
  const setRootRef = React.useCallback((node: HTMLDivElement | null) => attachRef(node, rootRef, ref), [ref]);

  const loop = useAnimationLoop(rootRef, step);
  const colors = usePalette(rootRef, EV_COLORS, () => loop.kick());
  const stage = useCanvas(stageCanvasRef, (surface) => {
    layoutRef.current = buildLayout(surface.width, surface.height);
    loop.kick();
  });
  const fx = useCanvas(fxCanvasRef, () => loop.kick());

  // The simulation: once a second while the card is on screen and the car is charging.
  const inView = useInView(rootRef);
  useInterval(
    () => {
      const added = (committedKw * scale) / 3600;
      const next = sim.soc + (added / capacityKwh) * 100;
      if (next < target) {
        setSim({ ...sim, soc: next, energy: sim.energy + added });
        return;
      }
      const needed = Math.max(0, ((target - sim.soc) / 100) * capacityKwh);
      setSim({ ...sim, soc: Math.max(sim.soc, target), energy: sim.energy + needed });
      setReached(true);
      onComplete?.();
    },
    1000,
    inView && simulating && statusValue === "charging" && !reached && committedKw > 0 && scale > 0,
  );

  React.useEffect(() => {
    if (statusValue !== "fault" || faultReady || reducedMotion) return;
    const timer = window.setTimeout(() => setFaultReady(true), FAULT_FLICKER_SECONDS * 1000);
    return () => window.clearTimeout(timer);
  }, [statusValue, faultReady, reducedMotion]);

  // A drag that ends without a commit (Escape, release on the same step) drops the live value.
  const dragging = liveCurrent !== null;
  React.useEffect(() => {
    if (!dragging) return;
    const end = () => setLiveCurrent(null);
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") end();
    };
    window.addEventListener("pointerup", end, true);
    window.addEventListener("pointercancel", end, true);
    window.addEventListener("keydown", handleKey, true);
    return () => {
      window.removeEventListener("pointerup", end, true);
      window.removeEventListener("pointercancel", end, true);
      window.removeEventListener("keydown", handleKey, true);
    };
  }, [dragging]);

  // Status changes reach the loop here: the plug swings, a fault starts its flicker, completion sweeps the pack.
  React.useEffect(() => {
    const state = motion.current;
    if (state.status === shown) return;
    state.status = shown;
    const now = performance.now() / 1000;
    state.sweepStart = -1;
    if (shown === "complete" && !prefersReducedMotion()) {
      state.sweepStart = now;
      state.burstPending = true;
    }
    if (shown === "fault") state.faultStart = now;
    loop.kick();
  }, [shown, loop]);

  const flowWatts = shown === "charging" ? shownKw * 1000 : 0;
  const solarProbability = modeKey === "fast" ? 0 : share;
  React.useEffect(() => {
    const state = motion.current;
    state.watts = flowWatts;
    state.solarShare = solarProbability;
    state.socTarget = shownSoc;
    state.target = target;
    loop.kick();
  }, [flowWatts, solarProbability, shownSoc, target, loop]);

  React.useEffect(() => {
    loop.kick();
  }, [reducedMotion, loop]);

  // The status ring breathes while charging.
  React.useEffect(() => {
    const ring = ringRef.current;
    if (shown !== "charging" || reducedMotion || !ring || typeof ring.animate !== "function") return;
    const animation = ring.animate(BREATHE_KEYFRAMES, { duration: 1600, iterations: Infinity, easing: "ease-in-out" });
    return () => animation.cancel();
  }, [shown, reducedMotion]);

  function step(time: number, delta: number) {
    const state = motion.current;
    const layout = layoutRef.current;
    const palette = colors.current;
    const surface = stage.current;
    if (!layout || !palette || !surface) return false;
    if (!state.inks || state.inksFrom !== palette) {
      state.inks = buildInks(palette);
      state.inksFrom = palette;
    }
    const inks = state.inks;
    const reduced = prefersReducedMotion();
    const status = state.status;

    // The plug swings between its holster and the port on a slightly under-damped spring.
    const plugGoal = status === "idle" ? 0 : 1;
    const plug = state.plug;
    if (reduced) {
      plug.position = plugGoal;
      plug.velocity = 0;
    } else springStep(plug, plugGoal, delta, PLUG_STIFFNESS, PLUG_DAMPING);
    const plugMoving = Math.abs(plug.position - plugGoal) > 0.0015 || Math.abs(plug.velocity) > 0.004;
    if (!plugMoving) {
      plug.position = plugGoal;
      plug.velocity = 0;
    }
    const seated = plugGoal === 1 && (state.seated || plug.position > 0.97);
    if (seated && !state.seated && !reduced) state.portFlash = 1;
    state.seated = seated;
    state.portFlash = Math.max(0, state.portFlash - delta / PORT_FLASH_SECONDS);

    // The cells ease toward the charge; the readouts change once a second, the dots in between.
    state.soc = reduced ? state.socTarget : approach(state.soc, state.socTarget, delta, SOC_HALF_LIFE);
    if (Math.abs(state.soc - state.socTarget) < 0.02) state.soc = state.socTarget;

    // Packets: speed from the shared power scale, spacing from it at a twentieth of the power (see SPACING_DIVISOR).
    const spawning = status === "charging" && seated && !reduced && state.watts >= 10;
    if (spawning) {
      powerFlow(state.watts, FLOW);
      const speedGoal = FLOW.speed;
      powerFlow(state.watts / SPACING_DIVISOR, FLOW);
      const spacingGoal = FLOW.spacing;
      if (state.speed > 0) {
        state.speed = approach(state.speed, speedGoal, delta, FLOW_HALF_LIFE);
        state.spacing = approach(state.spacing, spacingGoal, delta, FLOW_HALF_LIFE);
      } else {
        state.speed = speedGoal;
        state.spacing = spacingGoal;
      }
    }
    if (reduced || status === "fault" || !seated) state.packets.length = 0;

    const cellIndex = clamp(Math.floor(state.soc / 10), 0, CELLS - 1);
    if (!state.flow || state.flow.layout !== layout || state.flow.cell !== cellIndex) state.flow = buildFlow(layout, cellIndex);
    const flow = state.flow;

    if (spawning && state.spacing > 1) {
      state.sinceSpawn += state.speed * delta;
      while (state.sinceSpawn >= state.spacing) {
        state.sinceSpawn -= state.spacing;
        state.packets.push({ distance: state.sinceSpawn, solar: Math.random() < state.solarShare });
      }
    }
    if (state.packets.length > 0) {
      // packets already on their way still arrive after charging stops
      const travel = state.speed * delta;
      let kept = 0;
      for (const packet of state.packets) {
        // eslint-disable-next-line react-hooks/immutability -- packets live in the animation state ref and move every frame
        packet.distance += travel;
        if (packet.distance >= flow.path.length) {
          lightDot(state, layout.pack, cellIndex);
          continue;
        }
        state.packets[kept++] = packet;
      }
      state.packets.length = kept;
    }
    if (state.flashes.length > 0) {
      for (const flash of state.flashes) flash.age += delta;
      state.flashes = state.flashes.filter((flash) => flash.age < FLASH_SECONDS);
    }

    const plugValue = clamp(plug.position, -0.15, 1.15);
    if (!state.cable || state.cable.layout !== layout || Math.abs(state.cable.t - plugValue) > 1e-4) state.cable = buildCable(layout, plugValue);

    const batch = (batchRef.current ??= new DotBatch());
    paintStage(surface, layout, inks, state, state.cable, flow, time, reduced, batch);

    // Sparks leave the port when the target is reached, on the canvas that reaches past the stage.
    const sparks = (sparksRef.current ??= new Sparks());
    const effects = fx.current;
    if (state.burstPending) {
      state.burstPending = false;
      sparks.add(layout.port.x + FX_BLEED, layout.port.y + FX_BLEED, 14, [inks.success, inks.spark], COMPLETE_SPARKS);
    }
    let sparking = false;
    if (effects) {
      if (sparks.active) {
        effects.context.clearRect(0, 0, effects.width, effects.height);
        sparking = sparks.step(effects.context, delta);
        state.fxDirty = true;
      } else if (state.fxDirty) {
        effects.context.clearRect(0, 0, effects.width, effects.height);
        state.fxDirty = false;
      }
    }

    placeTargetLabel(targetLabelRef.current, layout.pack, state);

    const socMoving = state.soc !== state.socTarget;
    const flowing = spawning || state.packets.length > 0 || state.flashes.length > 0;
    const sweeping = !reduced && state.sweepStart >= 0 && time - state.sweepStart < SWEEP_SECONDS + 0.1;
    const flickering = !reduced && status === "fault" && time - state.faultStart < FAULT_FLICKER_SECONDS + 0.05;
    return plugMoving || socMoving || flowing || sweeping || flickering || sparking || state.fxDirty || state.portFlash > 0;
  }

  const kwText = formatNumber(shown === "charging" ? shownKw : 0, 1, locale);
  const socText = formatNumber(Math.floor(shownSoc + 1e-6), 0, locale);
  const targetText = formatNumber(target, 0, locale);
  const remainingKwh = Math.max(0, ((target - shownSoc) / 100) * capacityKwh);
  const etaText =
    shown === "complete" || ((shown === "charging" || shown === "plugged") && remainingKwh <= 0)
      ? "Done"
      : (shown === "charging" || shown === "plugged") && shownKw > 0
        ? formatDuration((remainingKwh / shownKw) * 3600)
        : "–";
  const energyText = shownEnergy === null ? "–" : formatNumber(shownEnergy, shownEnergy < 100 ? 1 : 0, locale);
  const costText =
    price === undefined ? null : shownEnergy === null ? "–" : formatCost(shownEnergy * Math.max(0, finiteOr(price, 0)), currency, locale);
  const detail = shown === "fault" ? "Charging stopped" : shown === "charging" ? modeLine(modeKey, low, locale) : DETAIL_TEXT[shown](targetText);
  const stageLabel = `${STATUS_TEXT[shown]}${shown === "fault" ? `: ${faultMessage}` : ""}, ${socText} % of ${targetText} %`;
  const announcement = shown === "charging" ? "Charging" : shown === "complete" ? `Charging complete at ${targetText} %` : "";
  const solarShown = modeKey !== "fast";
  const solarPercent = Math.round(share * 100);

  return (
    <div
      ref={setRootRef}
      data-slot="home-ev-charger"
      role="group"
      aria-labelledby={labelId}
      data-state={shown}
      data-mode={modeKey}
      className={cn(
        HOME_CARD,
        "@container grid w-full max-w-[660px] min-w-0 gap-4 p-4 text-foreground [-webkit-tap-highlight-color:transparent]",
        className,
      )}
      {...props}
    >
      <div className="flex min-w-0 items-start justify-between gap-3">
        <div className="grid min-w-0 gap-1">
          <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
            <span id={labelId} className="truncate text-[13.5px] leading-5 font-medium">
              {label}
            </span>
            <StatusChip tone={STATUS_TONE[shown]} dot>
              {STATUS_TEXT[shown]}
            </StatusChip>
          </div>
          <p className="m-0 min-h-4 truncate text-[12px] leading-4 text-muted-foreground">
            <span role="alert" className="text-destructive">
              {faultVisible ? faultMessage : ""}
            </span>
            {faultVisible ? null : detail}
          </p>
        </div>
        <p className="m-0 flex shrink-0 items-baseline gap-1 whitespace-nowrap">
          <span className="text-[22px] leading-none font-semibold tracking-[-0.01em]">
            <RollDigits value={kwText} />
          </span>
          <span className="text-[12.5px] leading-none font-medium text-muted-foreground">kW</span>
        </p>
      </div>

      <span aria-live="polite" className="sr-only">
        {announcement}
      </span>

      <div className="grid min-w-0 gap-4 @min-[520px]:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <div className="grid min-w-0 content-start gap-3">
          <div role="img" aria-label={stageLabel} className="relative h-[200px] min-w-0">
            <canvas ref={stageCanvasRef} aria-hidden="true" className="absolute inset-0 block size-full" />
            <Wallbox status={shown} ringRef={ringRef} />
            <span
              ref={targetLabelRef}
              aria-hidden="true"
              className="pointer-events-none absolute top-0 left-0 z-[2] rounded-[3px] bg-card px-1 font-mono text-[10.5px] leading-[14px] whitespace-nowrap text-muted-foreground tabular-nums opacity-0"
            >
              {targetText} %
            </span>
            <canvas ref={fxCanvasRef} aria-hidden="true" className={cn(HOME_FX_CANVAS, "z-[3]")} />
          </div>

          <div className="flex min-w-0 flex-wrap items-end justify-between gap-x-5 gap-y-2">
            <div className="grid gap-1.5">
              <p className="m-0 flex items-baseline gap-1 whitespace-nowrap">
                <span className="text-[30px] leading-none font-semibold tracking-[-0.02em]">
                  <RollDigits value={socText} />
                </span>
                <span className="text-[14px] leading-none font-medium text-muted-foreground">%</span>
                <span className="ml-1.5 font-mono text-[12px] leading-none text-muted-foreground tabular-nums">
                  <span className="sr-only">, target </span>
                  <span aria-hidden="true">→ </span>
                  {targetText} %
                </span>
              </p>
              <p className="m-0 flex h-4 items-center gap-3 text-[11.5px] leading-4 whitespace-nowrap text-muted-foreground">
                <span className="inline-flex items-center gap-1.5">
                  <span aria-hidden="true" className="size-[5px] bg-lumesec" />
                  Grid
                  {solarShown ? <span className="font-mono tabular-nums">{100 - solarPercent} %</span> : null}
                </span>
                {solarShown ? (
                  <span className="inline-flex items-center gap-1.5">
                    <span aria-hidden="true" className="size-[5px] bg-lumesec-warning" />
                    Solar
                    <span className="font-mono tabular-nums">{solarPercent} %</span>
                  </span>
                ) : null}
              </p>
            </div>
            <dl className="m-0 grid min-w-[150px] flex-1 gap-1 text-[12px] leading-4 @min-[520px]:max-w-[220px]">
              <ReadoutRow term="Session">
                <RollDigits value={energyText} />
                {shownEnergy === null ? null : <span className="text-muted-foreground">kWh</span>}
              </ReadoutRow>
              <ReadoutRow term={`To ${targetText} %`}>
                <RollDigits value={etaText} />
              </ReadoutRow>
              {costText !== null ? (
                <ReadoutRow term="Cost">
                  <RollDigits value={costText} />
                </ReadoutRow>
              ) : null}
            </dl>
          </div>
        </div>

        <div className="grid min-w-0 content-start gap-4">
          <div className="grid gap-1.5">
            <div className="flex items-baseline justify-between gap-2 text-[12px] leading-4">
              <span aria-hidden="true" className="text-muted-foreground">
                Current
              </span>
              <span className="flex items-baseline gap-1 font-mono whitespace-nowrap tabular-nums">
                <RollDigits value={String(shownCurrent)} />
                <span className="text-muted-foreground">A</span>
                <span aria-hidden="true" className="px-0.5 text-muted-foreground">
                  ·
                </span>
                <RollDigits value={formatNumber(shownKw, 1, locale)} />
                <span className="text-muted-foreground">kW</span>
              </span>
            </div>
            <HomeSlider
              label="Charging current"
              value={committedCurrent}
              onValueChange={(value) => {
                setLiveCurrent(null);
                setCurrent(value);
              }}
              onValueInput={setLiveCurrent}
              min={low}
              max={high}
              stops={stops}
              valueText={(value) => `${value} A, ${formatNumber((phaseCount * volts * value) / 1000, 1, locale)} kW`}
            />
            <div aria-hidden="true" className="relative h-3.5 font-mono text-[10.5px] leading-[14px] text-muted-foreground tabular-nums">
              {tickStops.map((stop) => (
                <span key={stop} className="absolute top-0 -translate-x-1/2" style={{ left: sliderOffset(span > 0 ? (stop - low) / span : 0) }}>
                  {stop}
                </span>
              ))}
            </div>
          </div>
          <div className="grid gap-1.5">
            <span aria-hidden="true" className="text-[12px] leading-4 text-muted-foreground">
              Phases
            </span>
            <HomeSegmented<PhaseKey>
              label="Phases"
              value={phaseCount === 1 ? "1" : "3"}
              defaultValue={phaseCount === 1 ? "1" : "3"}
              onValueChange={(value) => setPhases(value === "1" ? 1 : 3)}
              options={PHASE_OPTIONS}
            />
          </div>
          <div className="grid gap-1.5">
            <span aria-hidden="true" className="text-[12px] leading-4 text-muted-foreground">
              Mode
            </span>
            <HomeSegmented<EvMode> label="Charging mode" size="sm" value={modeKey} defaultValue={modeKey} onValueChange={setMode} options={MODE_OPTIONS} />
          </div>
        </div>
      </div>
    </div>
  );
}

/* Parts ----------------------------------------------------------------------------------------------- */

/** The wallbox: a status ring, two vents, a holster for the plug on its right and a cable gland underneath. */
function Wallbox({ status, ringRef }: { status: EvStatus; ringRef: React.Ref<SVGSVGElement> }) {
  return (
    <div
      aria-hidden="true"
      className="absolute top-[30px] left-2 z-[1] h-[88px] w-14 rounded-xl border border-border bg-muted shadow-[0_8px_18px_-12px_rgb(0_0_0/0.4)]"
    >
      <svg
        ref={ringRef}
        viewBox="0 0 18 18"
        fill="none"
        className={cn("absolute top-3 left-1/2 size-[18px] -translate-x-1/2 transition-colors duration-300 motion-reduce:transition-none", RING_TONE[status])}
      >
        <circle cx="9" cy="9" r="7" stroke="currentColor" strokeWidth={1.75} />
        <circle
          cx="9"
          cy="9"
          r="2.5"
          fill="currentColor"
          className={cn("transition-opacity duration-300 motion-reduce:transition-none", status === "idle" ? "opacity-0" : "opacity-100")}
        />
      </svg>
      <span className="absolute inset-x-3 top-[42px] h-px bg-border" />
      <span className="absolute inset-x-3 top-[46px] h-px bg-border" />
      <span className="absolute top-[50px] -right-[6px] h-4 w-[6px] rounded-r-[3px] border border-l-0 border-border bg-muted" />
      <span className="absolute -bottom-[5px] left-1/2 h-[5px] w-3 -translate-x-1/2 rounded-b-[3px] border border-t-0 border-border bg-muted" />
    </div>
  );
}

/** One line of the readouts: the term on the left, the value in mono on the right. */
function ReadoutRow({ term, children }: { term: string; children: React.ReactNode }) {
  return (
    <div className="flex min-w-0 items-baseline justify-between gap-3">
      <dt className="truncate text-muted-foreground">{term}</dt>
      <dd className="m-0 flex items-baseline gap-1 font-mono whitespace-nowrap text-foreground tabular-nums">{children}</dd>
    </div>
  );
}

/* Constants ------------------------------------------------------------------------------------------- */

type PhaseKey = "1" | "3";

const STATUS_TEXT: Record<EvStatus, string> = {
  idle: "Idle",
  plugged: "Plugged in",
  charging: "Charging",
  complete: "Complete",
  fault: "Fault",
};

const STATUS_TONE: Record<EvStatus, StatusTone> = {
  idle: "neutral",
  plugged: "info",
  charging: "accent",
  complete: "success",
  fault: "destructive",
};

const RING_TONE: Record<EvStatus, string> = {
  idle: "text-muted-foreground",
  plugged: "text-lumesec-info",
  charging: "text-lumesec",
  complete: "text-lumesec-success",
  fault: "text-destructive",
};

const DETAIL_TEXT: Record<Exclude<EvStatus, "charging" | "fault">, (target: string) => string> = {
  idle: () => "No car connected",
  plugged: () => "Car connected, not charging",
  complete: (target) => `Charged to ${target} %`,
};

const MODE_LINES: Record<EvMode, string> = {
  fast: "Fast charging at the set current",
  solar: "Charging from solar surplus",
  "solar-min": "Solar surplus, at least",
};

function modeLine(mode: EvMode, minimum: number, locale: string) {
  return mode === "solar-min" ? `${MODE_LINES[mode]} ${formatNumber(minimum, 0, locale)} A` : MODE_LINES[mode];
}

const PHASE_OPTIONS: readonly SegmentedOption<PhaseKey>[] = [
  { value: "1", label: "1 phase" },
  { value: "3", label: "3 phases" },
];

const MODE_OPTIONS: readonly SegmentedOption<EvMode>[] = [
  { value: "fast", label: "Fast" },
  { value: "solar", label: "Solar" },
  { value: "solar-min", label: "Solar + min" },
];

/** The current steps a charger supports, in amperes. */
const CURRENT_STOPS: readonly number[] = [6, 8, 10, 13, 16, 20, 25, 32];

// Demo car
const DEMO_SOC = 42;
const DEMO_ENERGY = 8.6;

// Stage geometry in CSS px; the wallbox matches the classes of `Wallbox`.
const GROUND_OFFSET = 20;
const WALLBOX_X = 8;
const WALLBOX_Y = 30;
const WALLBOX_WIDTH = 56;
const WALLBOX_HEIGHT = 88;
/** The cable leaves the gland under the wallbox. */
const GLAND = 4;
/** The parked plug's tip sits in the holster on the wallbox's right side. */
const HOLSTER_X = 66.5;
const HOLSTER_TIP_Y = 91;
/** Room left of the car for the wallbox and the cable, and right of it. */
const CAR_LEFT_ROOM = 110;
const CAR_RIGHT_MARGIN = 8;
const CAR_MIN_LENGTH = 200;
const CAR_MAX_LENGTH = 300;
/** The car is drawn at 220 x 78 and scaled to the stage. */
const CAR_BASE_LENGTH = 220;
const CAR_BASE_HEIGHT = 78;
const WHEEL_RADIUS = 15;
const ARCH_RADIUS = 19;
const SILL_HEIGHT = 17;
const REAR_WHEEL = 0.18;
const FRONT_WHEEL = 0.8;

// Battery pack
const CELLS = 10;
const CELL_GAP = 2;
const CELL_HEIGHT = 10;
const CELL_PITCH = 3;
const CELL_DOT = 1.5;
/** Space between the pack and the wheel arches. */
const PACK_MARGIN = 3;
/** The conductor runs this far above the pack. */
const BUS_GAP = 3;
const BUS_PITCH = 3;
const LIT_ALPHA = 0.75;
const EMPTY_ALPHA = 0.2;

// Cable
const CABLE_SAG = 40;
const IDLE_SLACK = 34;
const CABLE_CLEARANCE = 8;
const CABLE_PITCH = 3;
const CABLE_DOT = 2;
const PLUG_LENGTH = 12;
const IDLE_DIRECTION: Point = { x: 0, y: -1 };
/** The plug meets the port from below and behind, about 61 degrees above horizontal. */
const PLUGGED_DIRECTION: Point = normalize({ x: 0.48, y: -0.88 });
const PLUG_STIFFNESS = 150;
const PLUG_DAMPING = 0.68;
const PORT_FLASH_SECONDS = 0.45;

// Flow
const PACKET_SIZE = 3;
const PACKET_GLOW = 7;
/**
 * A car charger draws about twenty times what a household load does, so `powerFlow`'s spacing would sit at its 7px
 * floor for every setting. Spacing from a twentieth of the power keeps 1.4 kW and 22 kW visibly apart.
 */
const SPACING_DIVISOR = 20;
const FLOW_HALF_LIFE = 0.12;
const SOC_HALF_LIFE = 0.18;
const FLASH_SECONDS = 0.2;
const MAX_FLASHES = 24;

// Completion and fault
const SWEEP_SECONDS = 0.7;
const SWEEP_SIGMA = 7;
const FAULT_FLICKER_SECONDS = 1;

const COMPLETE_SPARKS: SparkOptions = {
  speed: [70, 210],
  life: [0.4, 0.9],
  angle: -Math.PI * 0.62,
  spread: 2.1,
  gravity: 170,
  drag: 2.2,
  size: [1.5, 2.5],
};

const BREATHE_KEYFRAMES: Keyframe[] = [{ opacity: 1 }, { opacity: 0.35, offset: 0.5 }, { opacity: 1 }];

const EV_COLORS = {
  foreground: ["--foreground", "#09090b"],
  muted: ["--muted-foreground", "#71717b"],
  card: ["--card", "#ffffff"],
  border: ["--border", "#e4e4e7"],
  accent: ["--lumesec", "#6219f3"],
  glint: ["--lumesec-glint", "#c9bdff"],
  success: ["--lumesec-success", "#00a14b"],
  warning: ["--lumesec-warning", "#d97706"],
  info: ["--lumesec-info", "#1e40af"],
  destructive: ["--destructive", "#e5484d"],
} as const satisfies Record<string, ColorToken>;

type EvPalette = Palette<keyof typeof EV_COLORS>;

/** Scratch objects for the loop, so a frame allocates nothing per dot. */
const FLOW = { speed: 0, spacing: 0 };
const POINT: PathPoint = { x: 0, y: 0, angle: 0 };
const INK: RGB = [0, 0, 0];
const INK_HOT: RGB = [0, 0, 0];

/* Values ---------------------------------------------------------------------------------------------- */

interface SimState {
  /** Simulated charge in percent. */
  soc: number;
  /** Simulated session energy in kWh. */
  energy: number;
  /** The readings the simulation started from; new readings restart it. */
  fromSoc: number;
  fromEnergy: number | null;
}

const freshSim = (soc: number, energy: number | null): SimState => ({ soc, energy: energy ?? 0, fromSoc: soc, fromEnergy: energy });

/** The supported steps inside the range, or the range's ends when fewer than two steps fall inside it. */
function currentStops(low: number, high: number): number[] {
  const inside = CURRENT_STOPS.filter((stop) => stop >= low && stop <= high);
  if (inside.length >= 2) return inside;
  return [...new Set([low, ...inside, high])].sort((a, b) => a - b);
}

function nearestStop(stops: readonly number[], value: number): number {
  let best = stops[0] ?? value;
  for (const stop of stops) if (Math.abs(stop - value) < Math.abs(best - value)) best = stop;
  return best;
}

function normalize(vector: Point): Point {
  const length = Math.hypot(vector.x, vector.y) || 1;
  return { x: vector.x / length, y: vector.y / length };
}

const rgbCss = (color: RGB) => `rgb(${color[0] | 0},${color[1] | 0},${color[2] | 0})`;

function mixInto(out: RGB, from: RGB, to: RGB, t: number): RGB {
  out[0] = from[0] + (to[0] - from[0]) * t;
  out[1] = from[1] + (to[1] - from[1]) * t;
  out[2] = from[2] + (to[2] - from[2]) * t;
  return out;
}

/** Hands the root node to the caller's ref and to the internal one; returns the React 19 callback-ref cleanup. */
function attachRef<T>(node: T | null, own: React.RefObject<T | null>, ref: React.Ref<T> | undefined) {
  own.current = node;
  if (typeof ref === "function") {
    const cleanup = ref(node);
    return () => {
      own.current = null;
      if (typeof cleanup === "function") cleanup();
      else ref(null);
    };
  }
  if (ref) ref.current = node;
  return () => {
    own.current = null;
    if (ref) ref.current = null;
  };
}

/* Layout ---------------------------------------------------------------------------------------------- */

/** The cable as a cubic: it leaves the wallbox gland and ends where the plug's handle starts. */
interface CableShape {
  p1: Point;
  p2: Point;
  p3: Point;
  /** Unit direction of the plug, from its handle to its tip. */
  direction: Point;
}

interface PackLayout {
  left: number;
  right: number;
  top: number;
  bottom: number;
  cellWidth: number;
  cellHeight: number;
  /** Left edge of each cell. */
  cellX: Float32Array;
  /** Height of the conductor along the top of the pack. */
  busY: number;
  /** Dots per cell; the dots are stored cell by cell. */
  perCell: number;
  count: number;
  x: Float32Array;
  y: Float32Array;
  /** Ordered-dither threshold: the dot is lit where it is below the cell's fill. */
  threshold: Float32Array;
  cell: Uint8Array;
}

/** Everything on the stage that depends on its size. Built once per resize. */
interface StageLayout {
  width: number;
  height: number;
  ground: number;
  body: Path2D;
  /** Side windows and the B-pillar. */
  windows: Path2D;
  wheels: Path2D;
  hubs: Path2D;
  port: Point;
  exit: Point;
  idle: CableShape;
  plugged: CableShape;
  /** The car's conductor: from the port over the rear arch to the pack and along its top. */
  busX: Float32Array;
  busY: Float32Array;
  /** The conductor from the port to the rear top corner of the pack, which packets follow. */
  route: Point[];
  pack: PackLayout;
}

/** The cable at one plug position, with its dots. */
interface CableDots {
  layout: StageLayout;
  /** Plug position it was built for: 0 holstered, 1 in the port. */
  t: number;
  count: number;
  x: Float32Array;
  y: Float32Array;
  end: Point;
  angle: number;
}

/** The path packets take: the plugged cable, the port, the conductor and the drop into the filling cell. */
interface FlowPath {
  layout: StageLayout;
  cell: number;
  path: PathSampler;
}

function buildLayout(width: number, height: number): StageLayout | null {
  if (width < 160 || height < 120) return null;
  const ground = height - GROUND_OFFSET;
  const length = clamp(width - CAR_LEFT_ROOM - CAR_RIGHT_MARGIN, CAR_MIN_LENGTH, CAR_MAX_LENGTH);
  const x0 = width - CAR_RIGHT_MARGIN - length;
  const scale = length / CAR_BASE_LENGTH;
  const carHeight = CAR_BASE_HEIGHT * scale;
  const X = (u: number) => x0 + u * length;
  const Y = (v: number) => ground - v * carHeight;
  const sill = ground - SILL_HEIGHT * scale;
  const archRadius = ARCH_RADIUS * scale;
  const wheelRadius = WHEEL_RADIUS * scale;
  const rearWheel = X(REAR_WHEEL);
  const frontWheel = X(FRONT_WHEEL);

  // A generic hatchback facing right: its rear, with the charge port, faces the wallbox.
  const body = new Path2D();
  body.moveTo(rearWheel + archRadius, sill);
  body.lineTo(frontWheel - archRadius, sill);
  body.arc(frontWheel, sill, archRadius, Math.PI, 0);
  body.lineTo(X(0.97), sill);
  body.quadraticCurveTo(X(0.998), sill, X(0.998), Y(0.34));
  body.lineTo(X(0.99), Y(0.48));
  body.quadraticCurveTo(X(0.965), Y(0.57), X(0.86), Y(0.6));
  body.lineTo(X(0.67), Y(0.655));
  body.quadraticCurveTo(X(0.57), Y(0.93), X(0.47), Y(0.98));
  body.lineTo(X(0.22), Y(0.99));
  body.quadraticCurveTo(X(0.1), Y(0.99), X(0.05), Y(0.8));
  body.lineTo(X(0.015), Y(0.6));
  body.quadraticCurveTo(X(0.002), Y(0.52), X(0.002), Y(0.4));
  body.lineTo(X(0.006), Y(0.27));
  body.quadraticCurveTo(X(0.01), sill, X(0.04), sill);
  body.lineTo(rearWheel - archRadius, sill);
  body.arc(rearWheel, sill, archRadius, Math.PI, 0);
  body.closePath();

  const windows = new Path2D();
  windows.moveTo(X(0.115), Y(0.655));
  windows.lineTo(X(0.635), Y(0.655));
  windows.quadraticCurveTo(X(0.56), Y(0.88), X(0.48), Y(0.925));
  windows.lineTo(X(0.22), Y(0.93));
  windows.quadraticCurveTo(X(0.135), Y(0.93), X(0.115), Y(0.78));
  windows.closePath();
  windows.moveTo(X(0.4), Y(0.655));
  windows.lineTo(X(0.4), Y(0.928));

  const wheelY = ground - wheelRadius;
  const wheels = new Path2D();
  const hubs = new Path2D();
  for (const x of [rearWheel, frontWheel]) {
    wheels.moveTo(x + wheelRadius, wheelY);
    wheels.arc(x, wheelY, wheelRadius, 0, Math.PI * 2);
    hubs.moveTo(x + wheelRadius * 0.42, wheelY);
    hubs.arc(x, wheelY, wheelRadius * 0.42, 0, Math.PI * 2);
  }

  const port: Point = { x: X(0.07), y: Y(0.6) };
  const exit: Point = { x: WALLBOX_X + WALLBOX_WIDTH / 2, y: WALLBOX_Y + WALLBOX_HEIGHT + GLAND };
  const floor = ground - CABLE_CLEARANCE;
  const idle = cableShape(exit, { x: HOLSTER_X, y: HOLSTER_TIP_Y }, IDLE_DIRECTION, IDLE_SLACK, floor);
  const plugged = cableShape(exit, port, PLUGGED_DIRECTION, CABLE_SAG, floor);

  const pack = buildPack(rearWheel + archRadius + PACK_MARGIN, frontWheel - archRadius - PACK_MARGIN, sill - 2, scale);
  const route: Point[] = [port, { x: rearWheel, y: sill - archRadius - 5 * scale }, { x: pack.left, y: pack.busY }];
  const bus = createPathSampler([...route, { x: pack.right, y: pack.busY }]);
  const busCount = Math.max(2, Math.floor(bus.length / BUS_PITCH) + 1);
  const busX = new Float32Array(busCount);
  const busY = new Float32Array(busCount);
  for (let i = 0; i < busCount; i++) {
    bus.at((i * bus.length) / (busCount - 1), POINT);
    busX[i] = POINT.x;
    busY[i] = POINT.y;
  }

  return { width, height, ground, body, windows, wheels, hubs, port, exit, idle, plugged, busX, busY, route, pack };
}

/** A cable to a plug whose tip is at `tip`: it drops `drop` px under the gland and arrives along `direction`. */
function cableShape(exit: Point, tip: Point, direction: Point, drop: number, floor: number): CableShape {
  const p3 = { x: tip.x - direction.x * PLUG_LENGTH, y: tip.y - direction.y * PLUG_LENGTH };
  const p2 = { x: p3.x - direction.x * drop, y: Math.min(p3.y - direction.y * drop, floor) };
  const p1 = { x: exit.x, y: Math.min(exit.y + drop, floor) };
  return { p1, p2, p3, direction };
}

/** Ten cells in a row between the wheel arches, each a pitch-3 lattice with ordered-dither thresholds. */
function buildPack(left: number, right: number, bottom: number, scale: number): PackLayout {
  const cellWidth = Math.max(4, (right - left - (CELLS - 1) * CELL_GAP) / CELLS);
  const cellHeight = Math.round(clamp(CELL_HEIGHT * scale, 9, 12));
  const top = bottom - cellHeight;
  const columns = Math.max(1, Math.floor((cellWidth - 3) / CELL_PITCH) + 1);
  const rows = Math.max(1, Math.floor((cellHeight - 3) / CELL_PITCH) + 1);
  const perCell = columns * rows;
  const count = perCell * CELLS;
  const pack: PackLayout = {
    left,
    right: left + CELLS * cellWidth + (CELLS - 1) * CELL_GAP,
    top,
    bottom,
    cellWidth,
    cellHeight,
    cellX: new Float32Array(CELLS),
    busY: top - BUS_GAP,
    perCell,
    count,
    x: new Float32Array(count),
    y: new Float32Array(count),
    threshold: new Float32Array(count),
    cell: new Uint8Array(count),
  };
  const insetX = (cellWidth - (columns - 1) * CELL_PITCH) / 2;
  const insetY = (cellHeight - (rows - 1) * CELL_PITCH) / 2;
  let i = 0;
  for (let k = 0; k < CELLS; k++) {
    const cellLeft = left + k * (cellWidth + CELL_GAP);
    pack.cellX[k] = cellLeft;
    for (let row = 0; row < rows; row++) {
      for (let column = 0; column < columns; column++) {
        pack.x[i] = cellLeft + insetX + column * CELL_PITCH;
        pack.y[i] = top + insetY + row * CELL_PITCH;
        // thresholds run on across cells, so neighbouring partial cells do not repeat one pattern
        pack.threshold[i] = bayer(k * columns + column, row);
        pack.cell[i] = k;
        i++;
      }
    }
  }
  return pack;
}

/** The x of a charge level on the pack: cell k spans k·10 % to (k + 1)·10 %; whole tens sit in the gaps. */
function packX(pack: PackLayout, percent: number) {
  const position = clamp(percent / 10, 0, CELLS);
  const k = Math.min(CELLS - 1, Math.floor(position));
  const fraction = position - k;
  if (fraction < 1e-6 && k > 0) return pack.cellX[k] - CELL_GAP / 2;
  return pack.cellX[k] + fraction * pack.cellWidth;
}

function buildCable(layout: StageLayout, t: number): CableDots {
  const { idle, plugged, exit } = layout;
  const p1 = { x: lerp(idle.p1.x, plugged.p1.x, t), y: lerp(idle.p1.y, plugged.p1.y, t) };
  const p2 = { x: lerp(idle.p2.x, plugged.p2.x, t), y: lerp(idle.p2.y, plugged.p2.y, t) };
  const p3 = { x: lerp(idle.p3.x, plugged.p3.x, t), y: lerp(idle.p3.y, plugged.p3.y, t) };
  const direction = normalize({ x: lerp(idle.direction.x, plugged.direction.x, t), y: lerp(idle.direction.y, plugged.direction.y, t) });
  const path = createPathSampler(cubicPoints(exit, p1, p2, p3, 28));
  const count = Math.max(2, Math.floor(path.length / CABLE_PITCH) + 1);
  const x = new Float32Array(count);
  const y = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    path.at((i * path.length) / (count - 1), POINT);
    x[i] = POINT.x;
    y[i] = POINT.y;
  }
  return { layout, t, count, x, y, end: p3, angle: Math.atan2(direction.y, direction.x) };
}

function buildFlow(layout: StageLayout, cell: number): FlowPath {
  const { exit, plugged, port, route, pack } = layout;
  const centre = pack.cellX[cell] + pack.cellWidth / 2;
  const points: Point[] = [
    ...cubicPoints(exit, plugged.p1, plugged.p2, plugged.p3, 28),
    port,
    ...route.slice(1),
    { x: centre, y: pack.busY },
    { x: centre, y: pack.top + pack.cellHeight / 2 },
  ];
  return { layout, cell, path: createPathSampler(points) };
}

/** Puts the target's DOM label above the dashed marker. Writes the style only when the position changes. */
function placeTargetLabel(label: HTMLSpanElement | null, pack: PackLayout, state: ChargerMotion) {
  if (!label) return;
  const x = packX(pack, state.target);
  const y = pack.top - 9 - 14;
  const key = `${x.toFixed(1)},${y.toFixed(1)}`;
  if (key === state.labelKey) return;
  state.labelKey = key;
  label.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translateX(-50%)`;
  label.style.opacity = "1";
}

/* Motion state ---------------------------------------------------------------------------------------- */

interface Packet {
  /** Distance along the flow path in px. */
  distance: number;
  /** Whether it carries solar energy, drawn in the solar colour. */
  solar: boolean;
}

interface DotFlash {
  x: number;
  y: number;
  age: number;
}

interface ChargerInks {
  dark: boolean;
  line: RGB;
  muted: RGB;
  card: RGB;
  border: RGB;
  accent: RGB;
  success: RGB;
  warning: RGB;
  info: RGB;
  destructive: RGB;
  /** Arrivals, the sweep and the sparks: the glint on dark themes, the glint through `lightInk` on light ones. */
  spark: RGB;
  /** Packet cores: brighter than the accent on dark themes, the accent itself on light ones. */
  head: RGB;
  solarHead: RGB;
}

function buildInks(palette: EvPalette): ChargerInks {
  return {
    dark: palette.dark,
    line: palette.foreground,
    muted: palette.muted,
    card: palette.card,
    border: palette.border,
    accent: palette.accent,
    success: palette.success,
    warning: palette.warning,
    info: palette.info,
    destructive: palette.destructive,
    spark: palette.dark ? palette.glint : lightInk(palette.glint, palette),
    head: palette.dark ? mixRgb(palette.accent, palette.glint, 0.6) : palette.accent,
    solarHead: palette.dark ? mixRgb(palette.warning, palette.foreground, 0.35) : palette.warning,
  };
}

/** Everything the animation loop mutates. Lives in a ref, never in React state. */
interface ChargerMotion {
  /** The shown status the loop last saw. */
  status: EvStatus;
  /** Plug spring: 0 in the holster, 1 in the port. */
  plug: { position: number; velocity: number };
  /** Whether the plug has reached the port (packets only flow then). */
  seated: boolean;
  /** Flash of the port when the plug seats, 1 to 0. */
  portFlash: number;
  /** Charge the cells show, easing toward `socTarget`. */
  soc: number;
  socTarget: number;
  /** Target charge in percent, for the marker. */
  target: number;
  /** Charging power in watts, 0 unless charging. */
  watts: number;
  /** Probability that a new packet is solar. */
  solarShare: number;
  speed: number;
  spacing: number;
  /** Distance travelled since the last packet left the wallbox, in px. */
  sinceSpawn: number;
  packets: Packet[];
  flashes: DotFlash[];
  /** Loop time in seconds when the completion sweep started, or -1. */
  sweepStart: number;
  burstPending: boolean;
  /** Loop time in seconds when the fault started. */
  faultStart: number;
  fxDirty: boolean;
  labelKey: string;
  cable: CableDots | null;
  flow: FlowPath | null;
  inks: ChargerInks | null;
  inksFrom: EvPalette | null;
}

function createMotion(status: EvStatus, soc: number, target: number): ChargerMotion {
  const plugged = status !== "idle";
  return {
    status,
    plug: { position: plugged ? 1 : 0, velocity: 0 },
    seated: plugged,
    portFlash: 0,
    soc,
    socTarget: soc,
    target,
    watts: 0,
    solarShare: 0,
    speed: 0,
    spacing: 0,
    sinceSpawn: 0,
    packets: [],
    flashes: [],
    sweepStart: -1,
    burstPending: false,
    // a card that mounts in the fault state shows the dashed cable at once
    faultStart: -10,
    fxDirty: false,
    labelKey: "",
    cable: null,
    flow: null,
    inks: null,
    inksFrom: null,
  };
}

/** A packet arrived: one unlit dot of the filling cell lights in the glint for 200 ms. */
function lightDot(state: ChargerMotion, pack: PackLayout, cell: number) {
  if (state.flashes.length >= MAX_FLASHES) return;
  const fill = state.soc / 10 - cell;
  const start = cell * pack.perCell;
  const end = start + pack.perCell;
  let unlit = 0;
  for (let i = start; i < end; i++) if (pack.threshold[i] >= fill) unlit++;
  let pick = Math.floor(Math.random() * (unlit || pack.perCell));
  for (let i = start; i < end; i++) {
    if (unlit > 0 && pack.threshold[i] < fill) continue;
    if (pick-- === 0) {
      state.flashes.push({ x: pack.x[i], y: pack.y[i], age: 0 });
      return;
    }
  }
}

/* Drawing --------------------------------------------------------------------------------------------- */

/** A 1px rectangle outline on the device pixel grid. */
function hairlineRect(context: CanvasRenderingContext2D, x: number, y: number, width: number, height: number, dpr: number) {
  const left = snap(x, dpr);
  const top = snap(y, dpr);
  const right = snap(x + width, dpr) - 1;
  const bottom = snap(y + height, dpr) - 1;
  context.fillRect(left, top, right - left + 1, 1);
  context.fillRect(left, bottom, right - left + 1, 1);
  context.fillRect(left, top + 1, 1, Math.max(0, bottom - top - 1));
  context.fillRect(right, top + 1, 1, Math.max(0, bottom - top - 1));
}

function portInk(inks: ChargerInks, status: EvStatus): RGB {
  if (status === "plugged") return inks.info;
  if (status === "complete") return inks.success;
  if (status === "fault") return inks.destructive;
  return inks.accent;
}

/** The ground, the car, its pack and conductor, the cable and plug, the packets and the port. */
function paintStage(
  surface: CanvasSurface,
  layout: StageLayout,
  inks: ChargerInks,
  state: ChargerMotion,
  cable: CableDots,
  flow: FlowPath,
  time: number,
  reduced: boolean,
  batch: DotBatch,
) {
  const { context, dpr } = surface;
  const { width, height, ground, pack } = layout;
  const status = state.status;
  context.clearRect(0, 0, width, height);

  context.fillStyle = rgbCss(inks.border);
  context.fillRect(0, snap(ground, dpr), width, 1);

  context.lineJoin = "round";
  context.lineCap = "round";
  context.lineWidth = 1.5;
  context.strokeStyle = rgba(inks.line, 0.55);
  context.stroke(layout.body);
  context.stroke(layout.wheels);
  context.lineWidth = 1;
  context.strokeStyle = rgba(inks.line, 0.3);
  context.stroke(layout.windows);
  context.stroke(layout.hubs);

  context.fillStyle = rgba(inks.line, 0.26);
  for (let k = 0; k < CELLS; k++) hairlineRect(context, pack.cellX[k], pack.top, pack.cellWidth, pack.cellHeight, dpr);

  const busAlpha = state.seated ? 0.32 : 0.18;
  for (let i = 0; i < layout.busX.length; i++) batch.add(layout.busX[i], layout.busY[i], 1, inks.muted, busAlpha);

  // Cells: full cells lit, the filling one dithered. On completion a glint band sweeps from the front to the rear,
  // and the cells behind it take the success colour.
  const fillLevel = state.soc / 10;
  const sweepT = state.sweepStart >= 0 ? (time - state.sweepStart) / SWEEP_SECONDS : 2;
  const sweeping = !reduced && status === "complete" && sweepT >= 0 && sweepT < 1;
  const bandX = sweeping ? lerp(pack.right + SWEEP_SIGMA * 3, pack.left - SWEEP_SIGMA * 3, easeOutCubic(sweepT)) : 0;
  const complete = status === "complete";
  for (let i = 0; i < pack.count; i++) {
    const x = pack.x[i];
    const lit = pack.threshold[i] < fillLevel - pack.cell[i];
    let color: RGB = inks.muted;
    let alpha = EMPTY_ALPHA;
    if (lit) {
      const success = complete ? (sweeping ? smoothstep(bandX - 3, bandX + 3, x) : 1) : 0;
      color = mixInto(INK, inks.accent, inks.success, success);
      alpha = LIT_ALPHA;
    }
    if (sweeping) {
      const offset = x - bandX;
      const glow = Math.exp(-(offset * offset) / (2 * SWEEP_SIGMA * SWEEP_SIGMA)) * (1 - 0.5 * sweepT);
      if (glow > 0.02) {
        color = mixInto(INK_HOT, color, inks.spark, glow);
        alpha = Math.min(1, alpha + glow * 0.8);
      }
    }
    batch.add(x, pack.y[i], CELL_DOT, color, alpha);
  }

  // The target: a dotted marker above the pack (its label is DOM text).
  const markerX = packX(pack, state.target);
  for (let y = pack.top - 2; y >= pack.top - 8; y -= 2) batch.add(markerX, y, 1, inks.line, 0.55);

  // The cable: muted dots; a fault flickers them for a second at 30 fps, then dashes them.
  const fault = status === "fault";
  const faultAge = time - state.faultStart;
  const flicker = fault && !reduced && faultAge < FAULT_FLICKER_SECONDS;
  const frame = Math.floor(faultAge * 30);
  const flowing = status === "charging" && state.seated;
  const cableAlpha = reduced && flowing ? 0.3 : 0.45;
  for (let i = 0; i < cable.count; i++) {
    if (!fault) batch.add(cable.x[i], cable.y[i], CABLE_DOT, inks.muted, cableAlpha);
    else if (flicker) batch.add(cable.x[i], cable.y[i], CABLE_DOT, inks.destructive, 0.12 + 0.8 * hash(i * 1.37 + frame * 17.11));
    else if (i % 5 < 3) batch.add(cable.x[i], cable.y[i], CABLE_DOT, inks.destructive, 0.8);
  }
  batch.flush(context);

  paintPlug(context, cable, inks);

  if (reduced) {
    // the flow as static chevrons from the wallbox to the filling cell
    if (flowing) drawChevrons(context, flow.path, { color: inks.accent, alpha: 0.85, spacing: 14, size: 3 });
  } else if (state.packets.length > 0) {
    if (inks.dark) {
      withLight(context, true, () => {
        for (const packet of state.packets) {
          flow.path.at(packet.distance, POINT);
          drawGlow(context, packet.solar ? inks.warning : inks.accent, POINT.x, POINT.y, PACKET_GLOW, 0.35 * smoothstep(0, 10, packet.distance));
        }
      });
    }
    for (const packet of state.packets) {
      flow.path.at(packet.distance, POINT);
      batch.add(POINT.x, POINT.y, PACKET_SIZE, packet.solar ? inks.solarHead : inks.head, smoothstep(0, 10, packet.distance));
    }
  }
  for (const flash of state.flashes) batch.add(flash.x, flash.y, 2, inks.spark, 1 - flash.age / FLASH_SECONDS);
  batch.flush(context);

  paintPort(context, layout.port, inks, state, dpr);

  if (sweeping && inks.dark) {
    withLight(context, true, () => drawGlow(context, inks.spark, bandX, (pack.top + pack.bottom) / 2, 16, 0.45 * (1 - sweepT)));
  }
}

/** The plug at the cable's end: a handle in the card colour with a hairline outline and two pins. */
function paintPlug(context: CanvasRenderingContext2D, cable: CableDots, inks: ChargerInks) {
  context.save();
  context.translate(cable.end.x, cable.end.y);
  context.rotate(cable.angle);
  roundRectPath(context, -1, -3.5, 10, 7, 2);
  context.fillStyle = rgbCss(inks.card);
  context.fill();
  context.lineWidth = 1;
  context.strokeStyle = rgba(inks.line, 0.55);
  context.stroke();
  context.fillStyle = rgba(inks.line, 0.55);
  context.fillRect(9, -2.25, 3, 1.25);
  context.fillRect(9, 1, 3, 1.25);
  context.restore();
}

/** The charge port: dim while no plug is seated, else a 6px square in the status colour that flashes when the plug seats. */
function paintPort(context: CanvasRenderingContext2D, port: Point, inks: ChargerInks, state: ChargerMotion, dpr: number) {
  const half = 3;
  if (!state.seated) {
    context.fillStyle = rgba(inks.muted, 0.45);
    hairlineRect(context, port.x - half, port.y - half, half * 2, half * 2, dpr);
    return;
  }
  const color = portInk(inks, state.status);
  const glow = (state.status === "charging" ? 0.3 : 0) + state.portFlash * 0.7;
  if (inks.dark && glow > 0) withLight(context, true, () => drawGlow(context, color, port.x, port.y, 12, glow));
  if (!inks.dark && state.portFlash > 0) {
    // light themes: a ring that opens out instead of additive light
    const size = half * 2 + 10 * (1 - state.portFlash);
    context.fillStyle = rgba(color, 0.6 * state.portFlash);
    hairlineRect(context, port.x - size / 2, port.y - size / 2, size, size, dpr);
  }
  context.fillStyle = rgbCss(color);
  context.fillRect(port.x - half, port.y - half, half * 2, half * 2);
}
