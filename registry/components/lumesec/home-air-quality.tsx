"use client";

import * as React from "react";

import { useCanvas, type CanvasSurface } from "@/lib/lumesec/canvas";
import { usePalette, type ColorToken, type Palette } from "@/lib/lumesec/color";
import {
  approach,
  createPathSampler,
  curlNoise,
  DotBatch,
  drawChevrons,
  finiteOr,
  formatDuration,
  formatNumber,
  FX_BLEED,
  HOME_BUTTON,
  HOME_CARD,
  HOME_FX_CANVAS,
  HomeIcon,
  RollDigits,
  StatusChip,
  type PathSampler,
  type Point,
  type StatusTone,
} from "@/lib/lumesec/home";
import { clamp, type RGB } from "@/lib/lumesec/math";
import { prefersReducedMotion, springStep, useAnimationLoop, useReducedMotion } from "@/lib/lumesec/motion";
import { RollText } from "@/lib/lumesec/roll-text";
import { useControllableState } from "@/lib/lumesec/use-controllable-state";
import { cn } from "@/lib/utils";

/** Props of `HomeAirQuality`. */
export interface HomeAirQualityProps extends React.ComponentProps<"div"> {
  /** CO₂ in ppm. Default 1180. A new value replaces the simulated one. */
  co2?: number;
  /** Fine dust PM2.5 in µg/m³. Default 14. A new value replaces the simulated one. */
  pm25?: number;
  /** VOC index, 0-500. Default 160. A new value replaces the simulated one. */
  voc?: number;
  /** Controlled window state: true while the window is open. Use with `onVentilatingChange`. */
  ventilating?: boolean;
  /** Initial window state when uncontrolled. Default false. */
  defaultVentilating?: boolean;
  /** Called when the button is pressed, and with false when the window closes by itself. */
  onVentilatingChange?: (ventilating: boolean) => void;
  /**
   * While ventilating, lowers the shown values with the air-change model until new readings arrive, and closes the
   * window by itself once CO₂ is within 60 ppm of `outdoorCo2`. Default true. Turn it off when the readings come
   * from a live sensor.
   */
  simulate?: boolean;
  /** Outdoor CO₂ level in ppm that the room decays toward. Default 420. */
  outdoorCo2?: number;
  /** Air changes per hour with the window open. Default 8. */
  airChangesPerHour?: number;
  /** Speed of the simulated decay: 60 means one simulated minute per second. Default 60. */
  timeScale?: number;
  /** Heading, and the accessible name of the group. Default "Living room". */
  label?: string;
  /** Locale for numbers. Default `"en-US"`. */
  locale?: string;
}

/**
 * CO₂, fine dust and VOC readings with their bands, beside a room in section where the air is drawn as particles. The
 * number of particles follows the CO₂ level and takes the colour of its band; fine dust shows as larger grains that
 * move at half speed. The air turns over in a slow convection loop, up at the radiator and down at the window.
 *
 * Ventilate opens the window. The particles that the falling CO₂ level no longer needs are carried out through the
 * upper half of the opening and fly on past the edge of the card, while fresh air comes in low and spreads along the
 * floor. With `simulate`, the readings fall like those of a real room, quickly at first and then levelling off toward
 * the outdoor value, and the window closes by itself near it.
 *
 * @example
 * <HomeAirQuality co2={reading.co2} pm25={reading.pm25} voc={reading.voc} simulate={false} onVentilatingChange={openWindow} />
 */
export function HomeAirQuality({
  co2 = DEFAULT_READINGS.co2,
  pm25 = DEFAULT_READINGS.pm25,
  voc = DEFAULT_READINGS.voc,
  ventilating,
  defaultVentilating = false,
  onVentilatingChange,
  simulate = true,
  outdoorCo2 = 420,
  airChangesPerHour = 8,
  timeScale = 60,
  label = "Living room",
  locale = "en-US",
  className,
  ...props
}: HomeAirQualityProps) {
  const co2Value = finiteOr(co2, DEFAULT_READINGS.co2, 0, 10000);
  const pm25Value = finiteOr(pm25, DEFAULT_READINGS.pm25, 0, 1000);
  const vocValue = finiteOr(voc, DEFAULT_READINGS.voc, 0, 500);
  const outdoor = finiteOr(outdoorCo2, 420, 0, 5000);
  const airChanges = finiteOr(airChangesPerHour, 8, 0.1, 100);
  const scale = finiteOr(timeScale, 60, 0.01, 3600);

  const [isVentilating, setVentilating] = useControllableState<boolean>({
    value: ventilating,
    defaultValue: defaultVentilating,
    onChange: onVentilatingChange,
  });
  const reducedMotion = useReducedMotion();
  const labelId = React.useId();

  // The shown readings: the props, lowered by the simulation while ventilating. A prop that changes replaces its value.
  const [readings, setReadings] = React.useState<Readings>(() => ({ co2: co2Value, pm25: pm25Value, voc: vocValue }));
  const [source, setSource] = React.useState<Readings>(() => ({ co2: co2Value, pm25: pm25Value, voc: vocValue }));
  if (source.co2 !== co2Value || source.pm25 !== pm25Value || source.voc !== vocValue) {
    setSource({ co2: co2Value, pm25: pm25Value, voc: vocValue });
    setReadings({
      co2: source.co2 !== co2Value ? co2Value : readings.co2,
      pm25: source.pm25 !== pm25Value ? pm25Value : readings.pm25,
      voc: source.voc !== vocValue ? vocValue : readings.voc,
    });
  }

  /** Seconds the window has been open: simulated seconds with `simulate`, real ones without. */
  const [elapsed, setElapsed] = React.useState(0);
  /** Said once by the live region when the window closes by itself. */
  const [notice, setNotice] = React.useState("");

  const bands: Record<MetricKey, number> = {
    co2: bandOf("co2", readings.co2),
    pm25: bandOf("pm25", readings.pm25),
    voc: bandOf("voc", readings.voc),
  };
  const overall = Math.max(bands.co2, bands.pm25, bands.voc);

  // Band names and the status line roll in the direction of the change; band changes are announced.
  const [view, setView] = React.useState<ViewState>(() => ({
    bands,
    overall,
    venting: isVentilating,
    directions: { co2: 1, pm25: 1, voc: 1 },
    statusDirection: 1,
    announcement: "",
  }));
  if (
    view.bands.co2 !== bands.co2 ||
    view.bands.pm25 !== bands.pm25 ||
    view.bands.voc !== bands.voc ||
    view.overall !== overall ||
    view.venting !== isVentilating
  ) {
    const changed = METRIC_KEYS.filter((key) => view.bands[key] !== bands[key]);
    const rollOf = (key: MetricKey): 1 | -1 =>
      bands[key] > view.bands[key] ? 1 : bands[key] < view.bands[key] ? -1 : view.directions[key];
    let statusDirection = view.statusDirection;
    if (view.venting !== isVentilating) statusDirection = isVentilating ? 1 : -1;
    else if (overall !== view.overall) statusDirection = overall > view.overall ? 1 : -1;
    setView({
      bands,
      overall,
      venting: isVentilating,
      directions: { co2: rollOf("co2"), pm25: rollOf("pm25"), voc: rollOf("voc") },
      statusDirection,
      announcement: changed.length
        ? `${label}: ${changed.map((key) => `${METRICS[key].name} ${METRICS[key].bands[bands[key]].name.toLowerCase()}`).join(", ")}`
        : view.announcement,
    });
    if (view.venting !== isVentilating) {
      setElapsed(0);
      if (isVentilating) setNotice("");
    }
  }

  const bodyRef = React.useRef<HTMLDivElement>(null);
  const roomRef = React.useRef<HTMLCanvasElement>(null);
  const fxRef = React.useRef<HTMLCanvasElement>(null);
  const fillRefs = React.useRef<(HTMLDivElement | null)[]>([]);
  const markerRefs = React.useRef<(HTMLDivElement | null)[]>([]);
  const motionRef = React.useRef<AirMotion | null>(null);
  const batchRef = React.useRef<DotBatch | null>(null);
  const readingsRef = React.useRef(readings);
  const openedAt = React.useRef(0);
  const run = React.useRef<SimulationRun>({ active: false, start: 0, from: readings, scale, outdoor, airChanges });
  // The server markup places the bars from these; the loop springs them from there.
  const [barOrigins] = React.useState(() => METRIC_KEYS.map((key) => barPercent(key, readings[key])));

  const loop = useAnimationLoop(bodyRef, frame);
  const colors = usePalette(bodyRef, AIR_COLORS, () => loop.kick());
  const roomSurface = useCanvas(roomRef, (surface) => {
    resizeRoom(motionOf(motionRef, barOrigins), surface.width, surface.height);
    loop.kick();
  });
  const fxSurface = useCanvas(fxRef, (surface) => {
    const state = motionOf(motionRef, barOrigins);
    state.stageWidth = surface.width - FX_BLEED * 2;
    state.stageHeight = surface.height - FX_BLEED * 2;
    state.chevrons = buildChevrons(state.stageWidth, state.stageHeight);
    state.fxDirty = true;
    loop.kick();
  });

  // Mirrors for the loop and the simulation (declared first, so later effects of a commit see the new readings).
  React.useEffect(() => {
    readingsRef.current = readings;
  });

  React.useEffect(() => {
    const state = motionOf(motionRef, barOrigins);
    state.co2Band = bandOf("co2", readings.co2);
    METRIC_KEYS.forEach((key, i) => {
      state.bars[i].target = barPercent(key, readings[key]);
    });
    loop.kick();
  }, [readings, barOrigins, loop]);

  React.useEffect(() => {
    motionOf(motionRef, barOrigins).venting = isVentilating;
    if (isVentilating) openedAt.current = performance.now();
    loop.kick();
  }, [isVentilating, barOrigins, loop]);

  // The draft and the field stop with reduced motion; restart the loop when that changes.
  React.useEffect(() => {
    loop.kick();
  }, [reducedMotion, loop]);

  // While the window is open: count the time, and with `simulate` lower the readings once per second from where they
  // stood when it opened (or when new readings arrived). Near the outdoor CO₂ level the window closes by itself.
  React.useEffect(() => {
    const current = run.current;
    current.active = false;
    if (!isVentilating) return;
    const from = readingsRef.current;
    const startedAt = performance.now();
    const threshold = outdoor + CLOSE_MARGIN;
    const closesItself = simulate && from.co2 > threshold;
    let closed = false;
    Object.assign(current, { active: simulate, start: startedAt, from, scale, outdoor, airChanges });
    loop.kick();
    const id = window.setInterval(() => {
      const now = performance.now();
      setElapsed(Math.floor(((now - openedAt.current) / 1000) * (simulate ? scale : 1)));
      if (!simulate) return;
      const next = roundReadings(decayReadings(from, ((now - startedAt) / 1000) * scale, outdoor, airChanges));
      setReadings(next);
      if (closesItself && !closed && next.co2 <= threshold) {
        closed = true;
        current.active = false;
        setNotice(`Window closed. CO₂ is down to ${formatNumber(next.co2, 0, locale)} ppm.`);
        setVentilating(false);
      }
    }, TICK_MS);
    return () => {
      window.clearInterval(id);
      current.active = false;
    };
  }, [isVentilating, simulate, scale, outdoor, airChanges, co2Value, pm25Value, vocValue, locale, setVentilating, loop]);

  function frame(time: number, delta: number) {
    const state = motionOf(motionRef, barOrigins);
    const reduced = prefersReducedMotion();
    // The air moves at 30 fps while the window is closed; the draft runs at the full frame rate.
    const quiet = !state.venting && state.draft === 0 && state.flecks.count === 0;
    let dt = delta + state.skip;
    if (!reduced && quiet && dt < QUIET_FRAME) {
      state.skip = dt;
      return true;
    }
    state.skip = 0;
    dt = Math.min(dt, MAX_FRAME);

    // The bars spring to new readings, with a small overshoot.
    let barsMoving = false;
    for (let i = 0; i < state.bars.length; i++) {
      const bar = state.bars[i];
      if (reduced) {
        bar.position = bar.target;
        bar.velocity = 0;
      } else springStep(bar, bar.target, dt, BAR_STIFFNESS, BAR_DAMPING);
      if (Math.abs(bar.position - bar.target) < 0.01 && Math.abs(bar.velocity) < 0.01) {
        bar.position = bar.target;
        bar.velocity = 0;
      } else barsMoving = true;
      const shown = clamp(bar.position, 0, 100);
      const key = shown.toFixed(2);
      if (key === bar.key) continue;
      bar.key = key;
      const fill = fillRefs.current[i];
      const marker = markerRefs.current[i];
      if (fill) fill.style.clipPath = `inset(0 ${(100 - shown).toFixed(2)}% 0 0)`;
      if (marker) marker.style.left = `${key}%`;
    }

    const palette = colors.current;
    const room = roomSurface.current;
    if (!palette || !room || !state.roomWidth) return !reduced || barsMoving;

    // The particle counts follow the smooth simulated level, the colours the shown band.
    const simulation = run.current;
    const live = simulation.active
      ? decayReadings(simulation.from, ((time * 1000 - simulation.start) / 1000) * simulation.scale, simulation.outdoor, simulation.airChanges)
      : readingsRef.current;
    updateInk(state, palette, dt, reduced);
    if (!state.seeded) seedRoom(state, co2Count(live.co2), dustCount(live.pm25));
    reconcile(state, CO2, co2Count(live.co2), reduced);
    reconcile(state, DUST, dustCount(live.pm25), reduced);
    if (reduced) settleFades(state.particles);

    if (reduced) {
      state.draft = 0;
      state.flecks.count = 0;
    } else {
      state.draft = state.venting ? Math.min(1, state.draft + dt / DRAFT_RAMP) : Math.max(0, state.draft - dt / DRAFT_FALL);
      stepParticles(state, dt, time);
      if (state.stageWidth > 0) stepFlecks(state, dt, time);
    }

    const batch = (batchRef.current ??= new DotBatch());
    paintRoom(room, state, palette, batch);
    const effects = fxSurface.current;
    if (effects) paintEffects(effects, state, palette, reduced, batch);
    return reduced ? barsMoving : true;
  }

  const statusText = isVentilating ? "Ventilating" : `Air is ${OVERALL_WORDS[overall]}`;
  const durationText = elapsed < 60 ? `${elapsed} s` : formatDuration(Math.floor(elapsed / 60) * 60);

  return (
    <div
      data-slot="home-air-quality"
      data-state={isVentilating ? "ventilating" : "closed"}
      data-air={OVERALL_WORDS[overall]}
      role="group"
      aria-labelledby={labelId}
      className={cn(
        HOME_CARD,
        "@container isolate grid w-full max-w-[660px] min-w-0 gap-4 p-4 text-foreground [-webkit-tap-highlight-color:transparent]",
        className,
      )}
      {...props}
    >
      <div className="flex min-w-0 items-start justify-between gap-3">
        <div className="grid min-w-0 gap-0.5">
          <span id={labelId} className="truncate text-[13.5px] leading-5 font-medium text-foreground">
            {label}
          </span>
          <span className="flex h-4 min-w-0 items-center gap-1 text-[12px] leading-4 whitespace-nowrap">
            <RollText
              text={statusText}
              direction={view.statusDirection}
              className={cn(
                "font-medium transition-colors duration-300 motion-reduce:transition-none",
                isVentilating ? "text-lumesec" : TONE_TEXT[OVERALL_TONES[overall]],
              )}
            />
            {isVentilating ? (
              <>
                <span aria-hidden="true" className="text-muted-foreground">
                  ·
                </span>
                <RollDigits value={durationText} className="font-mono text-[11.5px] text-muted-foreground" />
              </>
            ) : null}
          </span>
        </div>
        <button
          type="button"
          aria-pressed={isVentilating}
          onClick={() => setVentilating((open) => !open)}
          className={cn(
            HOME_BUTTON,
            "aria-pressed:border-[color-mix(in_srgb,var(--lumesec)_65%,var(--border))] aria-pressed:bg-lumesec/10",
          )}
        >
          <HomeIcon name="window" />
          <RollText text={isVentilating ? "Close window" : "Ventilate"} direction={isVentilating ? 1 : -1} reserve={BUTTON_LABELS} />
        </button>
      </div>

      <span aria-live="polite" className="sr-only">
        {view.announcement}
      </span>
      <span aria-live="polite" className="sr-only">
        {notice}
      </span>

      <div ref={bodyRef} className="grid min-w-0 gap-4 @min-[520px]:grid-cols-[minmax(0,42fr)_minmax(0,58fr)]">
        {/* The room in section. Offsets: walls 6px (+1px hairline), 22px of outdoors right of the wall. */}
        <div
          aria-hidden="true"
          className="relative isolate h-[220px] min-w-0 @min-[520px]:col-start-2 @min-[520px]:row-start-1 @min-[520px]:h-auto @min-[520px]:min-h-[220px]"
        >
          <div className="absolute inset-y-0 right-[22px] left-0 rounded-[3px] border border-border bg-muted" />
          <div className="absolute top-[6px] right-[28px] bottom-[6px] left-[6px] border border-border bg-card" />
          <div className="absolute top-[calc(50%-23px)] right-[22px] h-[46px] w-[7px] border-y border-border bg-card" />
          <div className="absolute right-0 bottom-0 h-px w-[22px] bg-border" />
          <svg
            viewBox="0 0 14 32"
            fill="none"
            stroke="currentColor"
            strokeWidth={1}
            className="absolute bottom-[11px] left-[10px] h-[32px] w-[14px] text-muted-foreground"
          >
            <rect x="0.5" y="0.5" width="13" height="31" rx="2" />
            <path d="M4.5 4v24M9.5 4v24" />
          </svg>
          <canvas
            ref={roomRef}
            aria-hidden="true"
            className="absolute top-[7px] left-[7px] z-[1] block h-[calc(100%-14px)] w-[calc(100%-36px)]"
          />
          <canvas ref={fxRef} aria-hidden="true" className={cn(HOME_FX_CANVAS, "z-[2]")} />
          {/* The sash, hinged at its top: the bottom swings out while ventilating. */}
          <div
            className="absolute top-[calc(50%-23px)] right-[24px] z-[3] h-[46px] w-[2px] origin-top rounded-full bg-[color-mix(in_srgb,var(--foreground)_55%,transparent)] transition-transform duration-[420ms] ease-[cubic-bezier(.2,.8,.2,1)] motion-reduce:transition-none"
            style={{ transform: isVentilating ? "rotate(-32deg)" : "rotate(0deg)" }}
          />
        </div>

        <div className="grid min-w-0 content-start gap-2 @min-[520px]:col-start-1 @min-[520px]:row-start-1">
          {METRIC_KEYS.map((key, i) => (
            <AirReadout
              key={key}
              metric={key}
              value={readings[key]}
              band={bands[key]}
              direction={view.directions[key]}
              origin={barOrigins[i]}
              locale={locale}
              fillRef={(node) => {
                fillRefs.current[i] = node;
              }}
              markerRef={(node) => {
                markerRefs.current[i] = node;
              }}
            />
          ))}
        </div>
      </div>
    </div>
  );
}

/* Readout tile ----------------------------------------------------------------------------------------- */

interface AirReadoutProps {
  metric: MetricKey;
  value: number;
  band: number;
  direction: 1 | -1;
  /** Bar position in percent that the server markup draws; the loop springs it from there. */
  origin: number;
  locale: string;
  fillRef: (node: HTMLDivElement | null) => void;
  markerRef: (node: HTMLDivElement | null) => void;
}

/** One reading: its name, the value, the band as a chip, and a dotted bar with the band boundaries as hairlines. */
function AirReadout({ metric, value, band, direction, origin, locale, fillRef, markerRef }: AirReadoutProps) {
  const info = METRICS[metric];
  const current = info.bands[band];
  const nameId = React.useId();
  return (
    <div
      role="group"
      aria-labelledby={nameId}
      data-band={current.name.toLowerCase().replace(/\s+/g, "-")}
      className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 rounded-xl border border-border px-3 pt-2.5 pb-3"
    >
      <div className="grid min-w-0">
        <span id={nameId} className="truncate text-[12px] leading-4 text-muted-foreground">
          {info.name}
        </span>
        <span className="flex items-baseline gap-1 text-[22px] leading-[26px] font-semibold tracking-[-0.01em] whitespace-nowrap text-foreground">
          <RollDigits value={formatNumber(value, 0, locale)} />
          {info.unit ? <span className="text-[12px] font-medium tracking-normal text-muted-foreground">{info.unit}</span> : null}
        </span>
      </div>
      <StatusChip tone={current.tone} dot>
        <RollText text={current.name} direction={direction} />
      </StatusChip>
      <div aria-hidden="true" className="relative col-span-2 mt-2.5 h-[6px]">
        <div className="absolute inset-0 text-[color-mix(in_srgb,var(--muted-foreground)_32%,transparent)]" style={DOT_PATTERN} />
        <div
          ref={fillRef}
          className={cn("absolute inset-0 transition-colors duration-300 motion-reduce:transition-none", TONE_TEXT[current.tone])}
          style={{ ...DOT_PATTERN, clipPath: `inset(0 ${(100 - origin).toFixed(2)}% 0 0)` }}
        />
        {info.bands.slice(0, -1).map((boundary) => (
          <div
            key={boundary.limit}
            className="absolute -top-0.5 h-[10px] w-px bg-[color-mix(in_srgb,var(--foreground)_32%,transparent)]"
            style={{ left: `${barPercent(metric, boundary.limit).toFixed(2)}%` }}
          />
        ))}
        <div
          ref={markerRef}
          className="absolute -top-[3px] h-3 w-[2px] -translate-x-1/2 rounded-full bg-foreground"
          style={{ left: `${origin.toFixed(2)}%` }}
        />
      </div>
    </div>
  );
}

/* Readings, bands and the decay model ------------------------------------------------------------------ */

type MetricKey = "co2" | "pm25" | "voc";

/** The three readings: CO₂ in ppm, PM2.5 in µg/m³ and the VOC index. */
type Readings = Record<MetricKey, number>;

interface MetricBand {
  /** Upper bound of the band, inclusive. */
  limit: number;
  name: string;
  tone: StatusTone;
}

interface MetricInfo {
  name: string;
  unit: string;
  /** Range of the bar. */
  min: number;
  max: number;
  bands: readonly MetricBand[];
}

const METRIC_KEYS: readonly MetricKey[] = ["co2", "pm25", "voc"];

const METRICS: Record<MetricKey, MetricInfo> = {
  co2: {
    name: "CO₂",
    unit: "ppm",
    min: 400,
    max: 2000,
    bands: [
      { limit: 800, name: "Good", tone: "success" },
      { limit: 1000, name: "Fair", tone: "warning" },
      { limit: 1400, name: "Poor", tone: "destructive" },
      { limit: Infinity, name: "Bad", tone: "destructive" },
    ],
  },
  pm25: {
    name: "Fine dust PM2.5",
    unit: "µg/m³",
    min: 0,
    max: 75,
    bands: [
      { limit: 9, name: "Good", tone: "success" },
      { limit: 35.4, name: "Moderate", tone: "warning" },
      { limit: 55.4, name: "Sensitive groups", tone: "destructive" },
      { limit: Infinity, name: "Unhealthy", tone: "destructive" },
    ],
  },
  voc: {
    name: "VOC index",
    unit: "",
    min: 0,
    max: 500,
    bands: [
      { limit: 100, name: "Good", tone: "success" },
      { limit: 200, name: "Fair", tone: "warning" },
      { limit: Infinity, name: "Poor", tone: "destructive" },
    ],
  },
};

const DEFAULT_READINGS: Readings = { co2: 1180, pm25: 14, voc: 160 };

/** The overall status is the worst band of the three. */
const OVERALL_WORDS = ["good", "fair", "poor", "bad"] as const;
const OVERALL_TONES: readonly StatusTone[] = ["success", "warning", "destructive", "destructive"];

/** Text in a status colour, mixed toward the foreground like the chips so it stays readable on light themes. */
const TONE_TEXT: Record<StatusTone, string> = {
  neutral: "text-muted-foreground",
  accent: "text-[color-mix(in_srgb,var(--lumesec)_78%,var(--foreground))]",
  success: "text-[color-mix(in_srgb,var(--lumesec-success)_78%,var(--foreground))]",
  warning: "text-[color-mix(in_srgb,var(--lumesec-warning)_78%,var(--foreground))]",
  info: "text-[color-mix(in_srgb,var(--lumesec-info)_78%,var(--foreground))]",
  destructive: "text-[color-mix(in_srgb,var(--destructive)_78%,var(--foreground))]",
};

const BUTTON_LABELS = ["Ventilate", "Close window"] as const;

/** 2px square dots on a 4px grid, in the current text colour: two rows in the 6px bar. */
const DOT_PATTERN: React.CSSProperties = {
  backgroundImage: "conic-gradient(at 2px 2px, transparent 75%, currentColor 0)",
  backgroundSize: "4px 4px",
};

/** Index of the band a reading falls in, judged on the shown (whole-number) value. */
function bandOf(metric: MetricKey, value: number) {
  const shown = Math.round(value);
  const bands = METRICS[metric].bands;
  const index = bands.findIndex((band) => shown <= band.limit);
  return index < 0 ? bands.length - 1 : index;
}

function barPercent(metric: MetricKey, value: number) {
  const { min, max } = METRICS[metric];
  return clamp((value - min) / (max - min), 0, 1) * 100;
}

/** The window closes by itself this close to the outdoor CO₂ level, in ppm. */
const CLOSE_MARGIN = 60;
/** PM2.5 and VOC fall at this share of the CO₂ rate. */
const SECONDARY_RATE = 0.8;
/** What PM2.5 and the VOC index level off at with the window open. */
const OUTDOOR_PM25 = 5;
const VOC_FLOOR = 80;
/** The shown values update once per second. */
const TICK_MS = 1000;

/**
 * The well-mixed room model: `C(t) = Cout + (C0 - Cout) · e^(-ACH · t / 3600)` for CO₂, with `t` in simulated seconds.
 * PM2.5 and VOC fall toward their floors at 0.8 times that rate, and never rise toward them.
 */
function decayReadings(from: Readings, seconds: number, outdoor: number, airChanges: number): Readings {
  const exchanged = (airChanges * Math.max(0, seconds)) / 3600;
  const fast = Math.exp(-exchanged);
  const slow = Math.exp(-exchanged * SECONDARY_RATE);
  return {
    co2: outdoor + (from.co2 - outdoor) * fast,
    pm25: from.pm25 > OUTDOOR_PM25 ? OUTDOOR_PM25 + (from.pm25 - OUTDOOR_PM25) * slow : from.pm25,
    voc: from.voc > VOC_FLOOR ? VOC_FLOOR + (from.voc - VOC_FLOOR) * slow : from.voc,
  };
}

const roundReadings = (values: Readings): Readings => ({
  co2: Math.round(values.co2),
  pm25: Math.round(values.pm25 * 10) / 10,
  voc: Math.round(values.voc),
});

/** One CO₂ particle per 6 ppm above 380, at least 8 and at most 520. */
const co2Count = (ppm: number) => clamp(Math.round((ppm - 380) / 6), 8, 520);
/** Four grains per µg/m³, at most 160. */
const dustCount = (pm25: number) => clamp(Math.round(pm25 * 4), 0, 160);

interface ViewState {
  bands: Record<MetricKey, number>;
  overall: number;
  venting: boolean;
  directions: Record<MetricKey, 1 | -1>;
  statusDirection: 1 | -1;
  announcement: string;
}

/** The running simulation, read by the interval and the animation loop. */
interface SimulationRun {
  active: boolean;
  /** `performance.now()` when the decay started, in ms. */
  start: number;
  from: Readings;
  scale: number;
  outdoor: number;
  airChanges: number;
}

/* Particles and drawing -------------------------------------------------------------------------------- */

// Geometry in CSS pixels, matching the classes of the section
/** Outdoors to the right of the room. */
const OUTSIDE = 22;
/** The room canvas starts this far in from the left, top and bottom of the stage (6px wall plus its hairline). */
const ROOM_INSET = 7;
/** And ends this far from the right: outdoors, the wall and its hairline. */
const ROOM_RIGHT = 29;
/** The opening is 46px high, centred in the wall. */
const WINDOW_HALF = 23;

const CO2 = 0;
const DUST = 1;
const FRESH = 2;
const ROOM_CAPACITY = 760;
const FLECK_CAPACITY = 640;

// Air motion
/** Speed of the convection loop in px/s, and how much the draft adds to it. */
const CONVECTION_SPEED = 11;
const CONVECTION_BOOST = 1.6;
/** Curl-noise turbulence: inputs scaled 0.012 per px, strength 14 px/s, the field drifting slowly. */
const NOISE_SCALE = 0.012;
const NOISE_DRIFT = 0.06;
const NOISE_SEED = 7;
const TURBULENCE = 14;
const TURBULENCE_BOOST = 0.6;
/** How fast a particle takes on the speed of the air around it, per second. */
const RELAX_RATE = 1.8;
/** Brownian jitter in px/s per square root of a second. */
const BROWNIAN = 9;
/** Fine dust moves at half speed. */
const DUST_PACE = 0.5;
const BOUNCE = 0.5;
const FADE_IN_SECONDS = 0.6;
const FADE_OUT_SECONDS = 0.6;
/** The count eases toward its target by at most this many particles per frame. */
const MAX_COUNT_STEP = 8;

// Ventilation
/** Seconds for the draft to build up after the window opens, and to die down after it closes. */
const DRAFT_RAMP = 0.6;
const DRAFT_FALL = 0.4;
/** Pull toward the opening on particles that leave, in px/s², and their top speed in px/s. */
const DRAFT_ACCELERATION = 260;
const DRAFT_SPEED = 110;
const ESCAPE_MIN_SPEED = 45;
/** Stale air rises a little once outside, slows, and fades over this run past the wall. */
const ESCAPE_LIFT = 14;
const ESCAPE_DRAG = 0.6;
const ESCAPE_RUN = OUTSIDE + FX_BLEED - 6;
const ESCAPE_MAX_AGE = 2.5;
/** Fresh air: particles per second through the lower half of the opening, and how it sinks and spreads. */
const FRESH_RATE = 150;
const FRESH_LIFE = 2;
const FRESH_SINK = 40;
const FRESH_SWIRL = 30;
const FRESH_DRAG = 0.7;

// Frame pacing and the readout bars
const QUIET_FRAME = 1 / 30 - 0.002;
const MAX_FRAME = 0.06;
const BAR_STIFFNESS = 220;
const BAR_DAMPING = 0.82;
const INK_HALF_LIFE = 0.25;

const AIR_COLORS = {
  foreground: ["--foreground", "#09090b"],
  muted: ["--muted-foreground", "#71717b"],
  warning: ["--lumesec-warning", "#d97706"],
  destructive: ["--destructive", "#e5484d"],
  info: ["--lumesec-info", "#1e40af"],
} as const satisfies Record<string, ColorToken>;

type AirColor = keyof typeof AIR_COLORS;
type AirPalette = Palette<AirColor>;

/** CO₂ particles by band: quiet grey while good, then the warning and destructive colours. */
const CO2_INK: readonly AirColor[] = ["muted", "warning", "destructive", "destructive"];
const CO2_ALPHA = [0.5, 0.8, 0.85, 0.9];
const DUST_ALPHA = 0.45;
const FRESH_ALPHA = 0.75;

/** The CO₂ and dust particles in the room, in typed arrays; slots are filled from the front. */
interface RoomParticles {
  count: number;
  x: Float32Array;
  y: Float32Array;
  vx: Float32Array;
  vy: Float32Array;
  /** Opacity factor, 0-1. */
  life: Float32Array;
  /** 1 fading in, 0 steady, -1 fading out. */
  fade: Int8Array;
  kind: Uint8Array;
  /** 1 while the draft carries the particle to the window. */
  leaving: Uint8Array;
  /** Where in the upper half of the opening the particle heads, 0-1. */
  aim: Float32Array;
}

/** Particles on the effects canvas: stale air leaving through the window, and fresh air coming in. */
interface Flecks {
  count: number;
  x: Float32Array;
  y: Float32Array;
  vx: Float32Array;
  vy: Float32Array;
  age: Float32Array;
  kind: Uint8Array;
}

interface BarSpring {
  position: number;
  velocity: number;
  target: number;
  /** The last written position, so the DOM is touched only on change. */
  key: string;
}

/** Everything the animation loop mutates. Lives in a ref, never in React state. */
interface AirMotion {
  particles: RoomParticles;
  flecks: Flecks;
  /** Size of the room canvas (the inside of the room). */
  roomWidth: number;
  roomHeight: number;
  /** Size of the stage, from the effects canvas. */
  stageWidth: number;
  stageHeight: number;
  seeded: boolean;
  venting: boolean;
  /** Strength of the draft, 0-1. */
  draft: number;
  /** Fresh-air particles owed to the next frames. */
  freshDebt: number;
  /** Time carried over by the 30 fps pacing, in seconds. */
  skip: number;
  fxDirty: boolean;
  co2Band: number;
  co2Ink: RGB;
  co2Alpha: number;
  inkReady: boolean;
  bars: BarSpring[];
  chevrons: { out: PathSampler; inflow: PathSampler } | null;
  curl: Point;
}

/** The animation state behind `ref`, created on first use (from effects and the loop, never during render). */
function motionOf(ref: React.RefObject<AirMotion | null>, barOrigins: readonly number[]): AirMotion {
  return (ref.current ??= createMotion(barOrigins));
}

function createMotion(barOrigins: readonly number[]): AirMotion {
  return {
    particles: {
      count: 0,
      x: new Float32Array(ROOM_CAPACITY),
      y: new Float32Array(ROOM_CAPACITY),
      vx: new Float32Array(ROOM_CAPACITY),
      vy: new Float32Array(ROOM_CAPACITY),
      life: new Float32Array(ROOM_CAPACITY),
      fade: new Int8Array(ROOM_CAPACITY),
      kind: new Uint8Array(ROOM_CAPACITY),
      leaving: new Uint8Array(ROOM_CAPACITY),
      aim: new Float32Array(ROOM_CAPACITY),
    },
    flecks: {
      count: 0,
      x: new Float32Array(FLECK_CAPACITY),
      y: new Float32Array(FLECK_CAPACITY),
      vx: new Float32Array(FLECK_CAPACITY),
      vy: new Float32Array(FLECK_CAPACITY),
      age: new Float32Array(FLECK_CAPACITY),
      kind: new Uint8Array(FLECK_CAPACITY),
    },
    roomWidth: 0,
    roomHeight: 0,
    stageWidth: 0,
    stageHeight: 0,
    seeded: false,
    venting: false,
    draft: 0,
    freshDebt: 0,
    skip: 0,
    fxDirty: false,
    co2Band: 0,
    co2Ink: [0, 0, 0],
    co2Alpha: 0,
    inkReady: false,
    bars: barOrigins.map((origin) => ({ position: origin, velocity: 0, target: origin, key: origin.toFixed(2) })),
    chevrons: null,
    curl: { x: 0, y: 0 },
  };
}

/** A new room size: particles keep their relative place. */
function resizeRoom(state: AirMotion, width: number, height: number) {
  const p = state.particles;
  if (state.roomWidth > 0 && state.roomHeight > 0) {
    const sx = width / state.roomWidth;
    const sy = height / state.roomHeight;
    for (let i = 0; i < p.count; i++) {
      p.x[i] *= sx;
      p.y[i] *= sy;
    }
  }
  state.roomWidth = width;
  state.roomHeight = height;
}

/** Static arrows for reduced motion: stale air out through the upper half, fresh air in low along the floor. */
function buildChevrons(stageWidth: number, stageHeight: number) {
  if (stageWidth <= 0 || stageHeight <= 0) return null;
  const outer = stageWidth - OUTSIDE;
  const inner = stageWidth - ROOM_RIGHT;
  const middle = stageHeight / 2;
  const floor = stageHeight - ROOM_INSET;
  const roomWidth = inner - ROOM_INSET;
  const shift = (points: Point[]) => points.map((point) => ({ x: point.x + FX_BLEED, y: point.y + FX_BLEED }));
  return {
    out: createPathSampler(
      shift([
        { x: ROOM_INSET + roomWidth * 0.5, y: middle - 40 },
        { x: inner - 16, y: middle - 16 },
        { x: outer + 2, y: middle - 11 },
        { x: outer + 18, y: middle - 18 },
      ]),
    ),
    inflow: createPathSampler(
      shift([
        { x: outer + 14, y: middle + 12 },
        { x: inner - 6, y: middle + 13 },
        { x: ROOM_INSET + roomWidth * 0.68, y: floor - 9 },
        { x: ROOM_INSET + roomWidth * 0.22, y: floor - 6 },
      ]),
    ),
  };
}

function updateInk(state: AirMotion, palette: AirPalette, dt: number, reduced: boolean) {
  const goal = palette[CO2_INK[state.co2Band] ?? "muted"];
  const goalAlpha = CO2_ALPHA[state.co2Band] ?? CO2_ALPHA[0];
  const ink = state.co2Ink;
  if (!state.inkReady || reduced) {
    ink[0] = goal[0];
    ink[1] = goal[1];
    ink[2] = goal[2];
    state.co2Alpha = goalAlpha;
    state.inkReady = true;
    return;
  }
  for (let c = 0; c < 3; c++) ink[c] = approach(ink[c], goal[c], dt, INK_HALF_LIFE);
  state.co2Alpha = approach(state.co2Alpha, goalAlpha, dt, INK_HALF_LIFE);
}

function addParticle(state: AirMotion, kind: number, x: number, y: number, life: number, fade: number) {
  const p = state.particles;
  if (p.count >= ROOM_CAPACITY) return;
  const i = p.count++;
  p.x[i] = x;
  p.y[i] = y;
  p.vx[i] = 0;
  p.vy[i] = 0;
  p.life[i] = life;
  p.fade[i] = fade;
  p.kind[i] = kind;
  p.leaving[i] = 0;
  p.aim[i] = Math.random();
}

function addRandomParticle(state: AirMotion, kind: number, life: number, fade: number) {
  const margin = kind === DUST ? 1.25 : 0.75;
  const x = margin + Math.random() * Math.max(0, state.roomWidth - margin * 2);
  const y = margin + Math.random() * Math.max(0, state.roomHeight - margin * 2);
  addParticle(state, kind, x, y, life, fade);
}

/** Fills the room at once on the first frame, so the field reads at its density from the start. */
function seedRoom(state: AirMotion, co2Target: number, dustTarget: number) {
  for (let i = 0; i < co2Target; i++) addRandomParticle(state, CO2, 1, 0);
  for (let i = 0; i < dustTarget; i++) addRandomParticle(state, DUST, 1, 0);
  state.seeded = true;
}

function removeParticle(p: RoomParticles, i: number) {
  const last = --p.count;
  if (i === last) return;
  p.x[i] = p.x[last];
  p.y[i] = p.y[last];
  p.vx[i] = p.vx[last];
  p.vy[i] = p.vy[last];
  p.life[i] = p.life[last];
  p.fade[i] = p.fade[last];
  p.kind[i] = p.kind[last];
  p.leaving[i] = p.leaving[last];
  p.aim[i] = p.aim[last];
}

/** With reduced motion nothing fades: newcomers are there and leavers are gone. */
function settleFades(p: RoomParticles) {
  for (let i = 0; i < p.count; ) {
    if (p.fade[i] < 0) {
      removeParticle(p, i);
      continue;
    }
    p.fade[i] = 0;
    p.life[i] = 1;
    i++;
  }
}

/** A random steady particle of a kind, or -1. */
function randomMember(p: RoomParticles, kind: number) {
  if (p.count === 0) return -1;
  const start = Math.floor(Math.random() * p.count);
  for (let n = 0; n < p.count; n++) {
    const i = (start + n) % p.count;
    if (p.kind[i] === kind && p.fade[i] >= 0 && !p.leaving[i]) return i;
  }
  return -1;
}

/** The steady particle of a kind closest to the upper half of the opening, or -1. */
function nearestToWindow(state: AirMotion, kind: number) {
  const p = state.particles;
  const targetX = state.roomWidth;
  const targetY = state.roomHeight / 2 - WINDOW_HALF / 2;
  let best = -1;
  let bestDistance = Infinity;
  for (let i = 0; i < p.count; i++) {
    if (p.kind[i] !== kind || p.fade[i] < 0 || p.leaving[i]) continue;
    const dx = targetX - p.x[i];
    const dy = targetY - p.y[i];
    const distance = dx * dx + dy * dy;
    if (distance < bestDistance) {
      bestDistance = distance;
      best = i;
    }
  }
  return best;
}

/**
 * Eases the number of particles of a kind toward its target, at most 8 per frame (all at once with reduced motion).
 * Newcomers fade in at random places. Extras fade out where they are, or, while the window is open, the ones nearest
 * to it are carried out by the draft.
 */
function reconcile(state: AirMotion, kind: number, target: number, reduced: boolean) {
  const p = state.particles;
  const venting = state.venting && !reduced;
  let alive = 0;
  let leaving = 0;
  for (let i = 0; i < p.count; i++) {
    if (p.kind[i] !== kind) continue;
    if (p.leaving[i]) {
      if (venting) leaving++;
      else {
        // the window closed: what was on its way out fades where it is
        p.leaving[i] = 0;
        p.fade[i] = -1;
      }
    } else if (p.fade[i] >= 0) alive++;
  }

  if (alive < target) {
    let missing = target - alive;
    // particles on their way out turn back first
    for (let i = 0; i < p.count && missing > 0 && leaving > 0; i++) {
      if (p.kind[i] !== kind || !p.leaving[i]) continue;
      p.leaving[i] = 0;
      leaving--;
      missing--;
    }
    const budget = reduced ? missing : Math.min(missing, MAX_COUNT_STEP);
    for (let n = 0; n < budget; n++) addRandomParticle(state, kind, reduced ? 1 : 0, reduced ? 0 : 1);
  } else if (alive > target) {
    const budget = reduced ? alive - target : Math.min(alive - target, MAX_COUNT_STEP);
    for (let n = 0; n < budget; n++) {
      const index = venting ? nearestToWindow(state, kind) : randomMember(p, kind);
      if (index < 0) break;
      if (venting) p.leaving[index] = 1;
      else if (reduced) removeParticle(p, index);
      else p.fade[index] = -1;
    }
  }
}

/**
 * Moves the room's particles: a single convection cell from a stream function (up at the radiator, along the ceiling,
 * down at the window, back along the floor), curl-noise turbulence and Brownian jitter, with bounces at the walls.
 * The draft speeds the loop up and pulls the leaving particles to the upper half of the opening; those that reach it
 * move to the effects canvas.
 */
function stepParticles(state: AirMotion, dt: number, time: number) {
  const p = state.particles;
  const width = state.roomWidth;
  const height = state.roomHeight;
  const draft = state.draft;
  const convection = CONVECTION_SPEED * (1 + CONVECTION_BOOST * draft);
  const turbulence = TURBULENCE * (1 + TURBULENCE_BOOST * draft);
  const relax = 1 - Math.exp(-dt * RELAX_RATE);
  const jitter = BROWNIAN * Math.sqrt(dt);
  const aspect = height / width;
  const windowTop = height / 2 - WINDOW_HALF;
  const windowBottom = height / 2 + WINDOW_HALF;
  const drift = time * NOISE_DRIFT;
  const curl = state.curl;

  for (let i = 0; i < p.count; ) {
    if (p.fade[i] > 0) {
      p.life[i] = Math.min(1, p.life[i] + dt / FADE_IN_SECONDS);
      if (p.life[i] >= 1) p.fade[i] = 0;
    } else if (p.fade[i] < 0) {
      p.life[i] -= dt / FADE_OUT_SECONDS;
      if (p.life[i] <= 0) {
        removeParticle(p, i);
        continue;
      }
    }

    const kind = p.kind[i];
    const pace = kind === DUST ? DUST_PACE : 1;
    let x = p.x[i];
    let y = p.y[i];
    // stream function ψ ∝ sin(πx/w)·sin(πy/h): divergence-free, so the density stays even
    const u = (Math.PI * x) / width;
    const v = (Math.PI * y) / height;
    curlNoise(x * NOISE_SCALE + drift, y * NOISE_SCALE, NOISE_SEED, curl);
    const flowX = convection * Math.sin(u) * Math.cos(v) + curl.x * turbulence;
    const flowY = -convection * aspect * Math.cos(u) * Math.sin(v) + curl.y * turbulence;
    let vx = p.vx[i] + (flowX * pace - p.vx[i]) * relax + (Math.random() - 0.5) * 2 * jitter * pace;
    let vy = p.vy[i] + (flowY * pace - p.vy[i]) * relax + (Math.random() - 0.5) * 2 * jitter * pace;

    const leaving = p.leaving[i] === 1 && draft > 0;
    if (leaving) {
      const dx = width + 6 - x;
      const dy = windowTop + 4 + p.aim[i] * WINDOW_HALF - y;
      const distance = Math.hypot(dx, dy) || 1;
      const push = (DRAFT_ACCELERATION * draft * pace * dt) / distance;
      vx += dx * push;
      vy += dy * push;
      const speed = Math.hypot(vx, vy);
      const cap = DRAFT_SPEED * pace;
      if (speed > cap) {
        vx *= cap / speed;
        vy *= cap / speed;
      }
    }

    x += vx * dt;
    y += vy * dt;
    const margin = kind === DUST ? 1.25 : 0.75;
    if (x > width - margin) {
      if (leaving && y > windowTop + 1 && y < windowBottom - 1) {
        addFleck(state.flecks, kind, x + ROOM_INSET + FX_BLEED, y + ROOM_INSET + FX_BLEED, Math.max(vx, ESCAPE_MIN_SPEED * pace), vy);
        removeParticle(p, i);
        continue;
      }
      x = width - margin;
      vx = -Math.abs(vx) * BOUNCE;
    } else if (x < margin) {
      x = margin;
      vx = Math.abs(vx) * BOUNCE;
    }
    if (y < margin) {
      y = margin;
      vy = Math.abs(vy) * BOUNCE;
    } else if (y > height - margin) {
      y = height - margin;
      vy = -Math.abs(vy) * BOUNCE;
    }

    p.x[i] = x;
    p.y[i] = y;
    p.vx[i] = vx;
    p.vy[i] = vy;
    i++;
  }
}

function addFleck(f: Flecks, kind: number, x: number, y: number, vx: number, vy: number) {
  if (f.count >= FLECK_CAPACITY) return;
  const i = f.count++;
  f.x[i] = x;
  f.y[i] = y;
  f.vx[i] = vx;
  f.vy[i] = vy;
  f.age[i] = 0;
  f.kind[i] = kind;
}

function removeFleck(f: Flecks, i: number) {
  const last = --f.count;
  if (i === last) return;
  f.x[i] = f.x[last];
  f.y[i] = f.y[last];
  f.vx[i] = f.vx[last];
  f.vy[i] = f.vy[last];
  f.age[i] = f.age[last];
  f.kind[i] = f.kind[last];
}

/**
 * The effects canvas: stale air keeps its speed through the wall, rises a little outside and fades past the edge of
 * the card; fresh air comes in through the lower half of the opening, sinks and spreads along the floor for 2 s.
 * Coordinates are stage pixels plus `FX_BLEED`.
 */
function stepFlecks(state: AirMotion, dt: number, time: number) {
  const f = state.flecks;
  const outer = state.stageWidth - OUTSIDE + FX_BLEED;
  const inner = state.stageWidth - ROOM_RIGHT + FX_BLEED;
  const middle = state.stageHeight / 2 + FX_BLEED;
  const floor = state.stageHeight - ROOM_INSET + FX_BLEED - 1;
  const wall = ROOM_INSET + FX_BLEED + 1;

  if (state.draft > 0) {
    state.freshDebt += FRESH_RATE * state.draft * dt;
    while (state.freshDebt >= 1) {
      state.freshDebt -= 1;
      addFleck(f, FRESH, outer + Math.random() * 5, middle + 3 + Math.random() * (WINDOW_HALF - 6), -(36 + Math.random() * 44), Math.random() * 12 - 3);
    }
  } else state.freshDebt = 0;

  const curl = state.curl;
  for (let i = 0; i < f.count; ) {
    const age = (f.age[i] += dt);
    let x = f.x[i];
    let y = f.y[i];
    let vx = f.vx[i];
    let vy = f.vy[i];
    if (f.kind[i] === FRESH) {
      if (age >= FRESH_LIFE) {
        removeFleck(f, i);
        continue;
      }
      if (x < inner) {
        // inside the room: cold air sinks and spreads
        curlNoise(x * NOISE_SCALE, y * NOISE_SCALE + time * NOISE_DRIFT, NOISE_SEED + 1, curl);
        vx = vx * Math.exp(-dt * FRESH_DRAG) + curl.x * FRESH_SWIRL * dt;
        vy += (FRESH_SINK + curl.y * FRESH_SWIRL) * dt;
      }
      x += vx * dt;
      y += vy * dt;
      if (y > floor) {
        y = floor;
        vy = -Math.abs(vy) * 0.2;
      }
      if (x < wall) {
        x = wall;
        vx = Math.abs(vx) * 0.3;
      }
    } else {
      if (x > outer) {
        vy -= ESCAPE_LIFT * dt;
        vx *= Math.exp(-dt * ESCAPE_DRAG);
      }
      x += vx * dt;
      y += vy * dt;
      if (x - outer >= ESCAPE_RUN || age >= ESCAPE_MAX_AGE) {
        removeFleck(f, i);
        continue;
      }
    }
    f.x[i] = x;
    f.y[i] = y;
    f.vx[i] = vx;
    f.vy[i] = vy;
    i++;
  }
}

function paintRoom(surface: CanvasSurface, state: AirMotion, palette: AirPalette, batch: DotBatch) {
  const { context, width, height } = surface;
  context.clearRect(0, 0, width, height);
  const p = state.particles;
  for (let i = 0; i < p.count; i++) {
    const dust = p.kind[i] === DUST;
    const alpha = (dust ? DUST_ALPHA : state.co2Alpha) * p.life[i];
    batch.add(Math.round(p.x[i] * 2) / 2, Math.round(p.y[i] * 2) / 2, dust ? 2.5 : 1.5, dust ? palette.foreground : state.co2Ink, alpha);
  }
  batch.flush(context);
}

function paintEffects(surface: CanvasSurface, state: AirMotion, palette: AirPalette, reduced: boolean, batch: DotBatch) {
  const { context, width, height } = surface;
  const chevrons = reduced && state.venting ? state.chevrons : null;
  const f = state.flecks;
  if (f.count === 0 && !chevrons) {
    if (state.fxDirty) {
      context.clearRect(0, 0, width, height);
      state.fxDirty = false;
    }
    return;
  }
  context.clearRect(0, 0, width, height);
  state.fxDirty = true;
  if (chevrons) {
    drawChevrons(context, chevrons.out, { color: state.co2Ink, alpha: 0.85, spacing: 12 });
    drawChevrons(context, chevrons.inflow, { color: palette.info, alpha: 0.85, spacing: 12 });
  }
  const outer = state.stageWidth - OUTSIDE + FX_BLEED;
  for (let i = 0; i < f.count; i++) {
    const kind = f.kind[i];
    const age = f.age[i];
    const x = Math.round(f.x[i] * 2) / 2;
    const y = Math.round(f.y[i] * 2) / 2;
    if (kind === FRESH) {
      const alpha = FRESH_ALPHA * Math.min(1, age / 0.2) * (1 - clamp((age - 1.1) / (FRESH_LIFE - 1.1), 0, 1));
      batch.add(x, y, 1.5, palette.info, alpha);
      continue;
    }
    const run = Math.max(0, f.x[i] - outer) / ESCAPE_RUN;
    const fade = Math.pow(1 - clamp(run, 0, 1), 1.4) * (1 - clamp((age - ESCAPE_MAX_AGE + 0.5) / 0.5, 0, 1));
    const dust = kind === DUST;
    batch.add(x, y, dust ? 2.5 : 1.5, dust ? palette.foreground : state.co2Ink, (dust ? DUST_ALPHA : state.co2Alpha) * fade);
  }
  batch.flush(context);
}
