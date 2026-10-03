"use client";

import * as React from "react";

import { useCanvas, type CanvasSurface } from "@/lib/lumesec/canvas";
import { usePalette, type ColorToken, type Palette } from "@/lib/lumesec/color";
import {
  approach,
  bayer,
  DotBatch,
  drawGlow,
  finiteOr,
  formatNumber,
  formatTemperature,
  formatTimeOfDay,
  FX_BLEED,
  HOME_CARD,
  HOME_FOCUS_RING,
  HOME_FX_CANVAS,
  minutesOfDay,
  mixOklab,
  RollDigits,
  seededRandom,
  StatusChip,
  temperatureSymbol,
  toDisplayTemperature,
  useMounted,
  useNow,
  withLight,
  type Point,
  type StatusTone,
  type TemperatureUnit,
} from "@/lib/lumesec/home";
import { clamp, easeOutCubic, hash, smoothstep, TAU, type RGB } from "@/lib/lumesec/math";
import { prefersReducedMotion, springStep, useAnimationLoop, useReducedMotion } from "@/lib/lumesec/motion";
import { RollText } from "@/lib/lumesec/roll-text";
import { cn } from "@/lib/utils";

/** One reading of a climate sensor. */
export interface ClimateSample {
  /** When the reading was taken: a Date or epoch milliseconds. */
  time: Date | number;
  /** Temperature in °C. */
  temperature: number;
  /** Relative humidity in percent, 0-100. */
  humidity: number;
}

/** The comfortable range: temperature in °C and relative humidity in percent, each as `[low, high]`. */
export interface ComfortZone {
  /** Lowest and highest comfortable temperature in °C. */
  temperature: readonly [number, number];
  /** Lowest and highest comfortable relative humidity in percent. */
  humidity: readonly [number, number];
}

/** How a reading compares with the comfort zone. `unknown` when there is no reading. */
export type ClimateComfort = "comfortable" | "too-cold" | "too-warm" | "too-dry" | "too-humid" | "unknown";

/** Props of `HomeClimate`. Temperatures are in °C whatever the display unit. */
export interface HomeClimateProps extends Omit<React.ComponentProps<"div">, "children"> {
  /**
   * Current temperature in °C: the head of the comet. Default: the newest sample of `history`, or 21.4 with the
   * built-in demo data.
   */
  temperature?: number;
  /** Current relative humidity in percent. Default: the newest sample of `history`, or 47 with the built-in demo data. */
  humidity?: number;
  /**
   * Readings to draw as the trail, oldest first. Without it, 24 hourly demo samples ending at the current hour are
   * generated after mount. An empty array shows an empty chart.
   */
  history?: readonly ClimateSample[];
  /** The comfortable range, drawn as the dithered area. Default `{ temperature: [20, 26], humidity: [30, 60] }`. */
  comfortZone?: ComfortZone;
  /** Temperature span of the chart in °C, at least 2 degrees wide. Default `[14, 30]`. */
  temperatureRange?: readonly [number, number];
  /** Display unit, `"C"` or `"F"`. Values stay in Celsius. Default `"C"`. */
  unit?: TemperatureUnit;
  /** Room name in the heading, and part of the accessible names. Default "Bedroom". */
  label?: string;
  /** Shows times as `2:00 PM` instead of `14:00`. */
  hour12?: boolean;
  /** Locale for numbers. Default `"en-US"`. */
  locale?: string;
}

/**
 * The dew point in °C for a temperature in °C and a relative humidity in percent (Magnus formula with the
 * constants 17.62 and 243.12 °C). Humidity is clamped to 1-100 %.
 */
export function dewPoint(temperature: number, humidity: number): number {
  const relative = clamp(humidity, 1, 100) / 100;
  const gamma = Math.log(relative) + (MAGNUS_B * temperature) / (MAGNUS_C + temperature);
  return (MAGNUS_C * gamma) / (MAGNUS_B - gamma);
}

/**
 * How a reading compares with a comfort zone. When both temperature and humidity are outside it, the larger
 * deviation wins, with 1 °C weighing as much as 6.25 % relative humidity (the proportions of the default chart).
 */
export function climateComfort(temperature: number, humidity: number, zone: ComfortZone = DEFAULT_COMFORT_ZONE): ClimateComfort {
  if (!Number.isFinite(temperature) || !Number.isFinite(humidity)) return "unknown";
  const bounds = zoneBounds(zone);
  const temperatureOff = offRange(temperature, bounds.temperatureLow, bounds.temperatureHigh);
  const humidityOff = offRange(humidity, bounds.humidityLow, bounds.humidityHigh);
  if (temperatureOff === 0 && humidityOff === 0) return "comfortable";
  if (Math.abs(temperatureOff) * HUMIDITY_PER_DEGREE >= Math.abs(humidityOff)) return temperatureOff < 0 ? "too-cold" : "too-warm";
  return humidityOff < 0 ? "too-dry" : "too-humid";
}

/**
 * The built-in demo data: 24 hourly samples ending at the start of the hour of `end` (local time), from a fixed seed.
 * Nights are cooler and more humid, afternoons warmer and drier, and a shower raises the humidity around 07:00. The
 * last six hours bend toward `current`, so the newest sample equals it. It depends on the time zone: call it after
 * mount only.
 */
export function createDemoClimateHistory(
  end: Date | number,
  current: { temperature: number; humidity: number } = { temperature: DEFAULT_TEMPERATURE, humidity: DEFAULT_HUMIDITY },
): ClimateSample[] {
  const endDate = new Date(typeof end === "number" ? end : end.getTime());
  endDate.setMinutes(0, 0, 0);
  const endTime = endDate.getTime();
  const random = seededRandom(DEMO_SEED);
  const raw: { time: number; temperature: number; humidity: number }[] = [];
  let driftTemperature = 0;
  let driftHumidity = 0;
  for (let i = 0; i < DEMO_HOURS; i++) {
    const time = endTime - (DEMO_HOURS - 1 - i) * HOUR_MS;
    const hour = new Date(time).getHours();
    // 1 at 15:00, -1 at 03:00
    const day = Math.cos(((hour - 15) / 24) * TAU);
    const fromShower = ((hour - 7 + 36) % 24) - 12;
    const shower = Math.exp(-(fromShower * fromShower) / (2 * 0.7 * 0.7));
    driftTemperature = driftTemperature * 0.6 + (random() - 0.5) * 0.5;
    driftHumidity = driftHumidity * 0.6 + (random() - 0.5) * 4;
    raw.push({
      time,
      temperature: 21.1 + 2.3 * day + 0.5 * shower + driftTemperature,
      humidity: 49 - 9 * day + 20 * shower + driftHumidity,
    });
  }
  const last = raw[raw.length - 1];
  const offsetTemperature = finiteOr(current.temperature, DEFAULT_TEMPERATURE) - last.temperature;
  const offsetHumidity = finiteOr(current.humidity, DEFAULT_HUMIDITY, 0, 100) - last.humidity;
  return raw.map((sample, i) => {
    const k = clamp((i - (DEMO_HOURS - 1 - DEMO_BLEND_HOURS)) / DEMO_BLEND_HOURS, 0, 1);
    const weight = k * k * (3 - 2 * k);
    return {
      time: sample.time,
      temperature: Math.round((sample.temperature + offsetTemperature * weight) * 10) / 10,
      humidity: Math.round(clamp(sample.humidity + offsetHumidity * weight, 0, 100)),
    };
  });
}

/**
 * A climate sensor: temperature, humidity and dew point, over a comfort chart of humidity against temperature. The
 * last 24 hours are a comet: its head is the current reading, and the tail fades into the past. The comfort zone is
 * a dithered area. While the reading is outside it, a dotted line marches from the head to the nearest comfortable
 * point and that edge of the zone brightens; back inside, a few sparks fly and the chart is plain again. Hover the
 * chart, or focus it and use the arrow keys, to read any hour.
 *
 * @example
 * <HomeClimate label="Bedroom" temperature={21.4} humidity={47} history={samples} />
 */
export function HomeClimate({
  temperature,
  humidity,
  history,
  comfortZone = DEFAULT_COMFORT_ZONE,
  temperatureRange = DEFAULT_RANGE,
  unit = "C",
  label = "Bedroom",
  hour12 = false,
  locale = "en-US",
  className,
  ...props
}: HomeClimateProps) {
  const displayUnit: TemperatureUnit = unit === "F" ? "F" : "C";
  const rangeLow = finiteOr(Math.min(temperatureRange[0], temperatureRange[1]), DEFAULT_RANGE[0]);
  const rangeHigh = Math.max(rangeLow + MIN_RANGE, finiteOr(Math.max(temperatureRange[0], temperatureRange[1]), DEFAULT_RANGE[1]));
  const { temperatureLow, temperatureHigh, humidityLow, humidityHigh } = zoneBounds(comfortZone);

  // The demo data needs the local clock, so it exists only after mount. Real data never starts the clock.
  const usesDemo = history === undefined;
  const now = useNow(MINUTE_MS, usesDemo ? undefined : NO_CLOCK);
  const hourStart = usesDemo && now ? startOfHour(now) : null;
  const demoTemperature = finiteOr(temperature, DEFAULT_TEMPERATURE);
  const demoHumidity = finiteOr(humidity, DEFAULT_HUMIDITY, 0, 100);
  const demo = React.useMemo(
    () => (hourStart === null ? null : createDemoClimateHistory(hourStart, { temperature: demoTemperature, humidity: demoHumidity })),
    [hourStart, demoTemperature, demoHumidity],
  );
  const samples = React.useMemo(() => normalizeSamples(history ?? demo ?? NO_SAMPLES), [history, demo]);
  const latest = samples.length > 0 ? samples[samples.length - 1] : undefined;
  const readingTemperature = finiteOr(temperature, latest ? latest.temperature : usesDemo ? DEFAULT_TEMPERATURE : NaN);
  const readingHumidity = finiteOr(humidity, latest ? latest.humidity : usesDemo ? DEFAULT_HUMIDITY : NaN, 0, 100);
  const hasReading = Number.isFinite(readingTemperature) && Number.isFinite(readingHumidity);

  const comfort = climateComfort(readingTemperature, readingHumidity, comfortZone);
  const outside = comfort !== "comfortable" && comfort !== "unknown";
  const symbol = temperatureSymbol(displayUnit);
  const temperatureText = formatTemperature(readingTemperature, displayUnit, { locale });
  const humidityText = formatNumber(readingHumidity, 0, locale);
  const dewText = formatTemperature(hasReading ? dewPoint(readingTemperature, readingHumidity) : NaN, displayUnit, { locale });

  // The status rolls up toward warm and humid, down toward cold and dry.
  const [chipRoll, setChipRoll] = React.useState<{ comfort: ClimateComfort; direction: 1 | -1 }>({ comfort, direction: 1 });
  if (chipRoll.comfort !== comfort) {
    setChipRoll({ comfort, direction: COMFORT_RANK[comfort] >= COMFORT_RANK[chipRoll.comfort] ? 1 : -1 });
  }

  const xTicks = React.useMemo(() => temperatureTicks(rangeLow, rangeHigh, displayUnit, locale), [rangeLow, rangeHigh, displayUnit, locale]);
  const zoneRect = React.useMemo<ZoneRect>(
    () => ({
      x0: xFraction(temperatureLow, rangeLow, rangeHigh),
      x1: xFraction(temperatureHigh, rangeLow, rangeHigh),
      y0: yFraction(humidityHigh),
      y1: yFraction(humidityLow),
    }),
    [temperatureLow, temperatureHigh, humidityLow, humidityHigh, rangeLow, rangeHigh],
  );
  const model = React.useMemo(
    () => buildModel(samples, rangeLow, rangeHigh, readingTemperature, readingHumidity),
    [samples, rangeLow, rangeHigh, readingTemperature, readingHumidity],
  );
  const headX = hasReading ? xFraction(readingTemperature, rangeLow, rangeHigh) : NaN;
  const headY = hasReading ? yFraction(readingHumidity) : NaN;

  /** The selected sample, by its time, so the selection stays on it while new samples arrive. */
  const [selectedTime, setSelectedTime] = React.useState<number | null>(null);
  const selectedIndex = selectedTime === null ? -1 : samples.findIndex((sample) => sample.time === selectedTime);
  const selected = selectedIndex >= 0 ? samples[selectedIndex] : null;
  const selectedPoint = selectedIndex >= 0 ? model.points[selectedIndex] : null;
  const mounted = useMounted();
  const reducedMotion = useReducedMotion();
  const headingId = React.useId();

  const plotRef = React.useRef<HTMLDivElement>(null);
  const zoneRef = React.useRef<HTMLCanvasElement>(null);
  const trailRef = React.useRef<HTMLCanvasElement>(null);
  const motion = React.useRef<ClimateMotion>(createMotion(headX, headY));
  const batch = React.useRef<DotBatch | null>(null);
  const pressed = React.useRef(false);

  const loop = useAnimationLoop(plotRef, frame);
  const colors = usePalette(plotRef, CHART_COLORS, () => loop.kick());
  const zone = useCanvas(zoneRef, () => {
    motion.current.zoneDirty = true;
    loop.kick();
  });
  const trail = useCanvas(trailRef, () => loop.kick());

  // A new reading springs the head to it with a ripple where it lands; coming back into the zone throws sparks.
  React.useEffect(() => {
    const state = motion.current;
    if (!hasReading) {
      state.ready = false;
      loop.kick();
      return;
    }
    const reduced = prefersReducedMotion();
    state.targetX = headX;
    state.targetY = headY;
    if (!state.ready || reduced) snapHead(state);
    if (state.ready && !reduced && state.reveal >= 1) {
      const changed = state.readingTemperature !== readingTemperature || state.readingHumidity !== readingHumidity;
      if (changed) state.ripples.push({ x: headX, y: headY, age: 0 });
      if (state.ripples.length > MAX_RIPPLES) state.ripples.shift();
      if (state.wasOutside && !outside) state.sparkAt = { x: headX, y: headY };
    }
    state.ready = true;
    state.readingTemperature = readingTemperature;
    state.readingHumidity = readingHumidity;
    state.wasOutside = outside;
    loop.kick();
  }, [hasReading, headX, headY, readingTemperature, readingHumidity, outside, loop]);

  // The zone and the grid are a static layer, painted again only when they change.
  React.useEffect(() => {
    motion.current.zoneDirty = true;
    loop.kick();
  }, [zoneRect, xTicks, loop]);

  React.useEffect(() => {
    loop.kick();
  }, [model, reducedMotion, loop]);

  function frame(time: number, delta: number) {
    const state = motion.current;
    const reduced = prefersReducedMotion();
    const palette = colors.current;
    if (palette && state.inksFrom !== palette) {
      state.inks = buildInks(palette);
      state.inksFrom = palette;
      state.zoneDirty = true;
    }
    const inks = state.inks;
    const plot = zone.current;
    const effects = trail.current;
    if (!inks || !plot || !effects) return false;
    if (state.zoneDirty) {
      paintZone(plot, zoneRect, xTicks, inks);
      state.zoneDirty = false;
    }

    // The trail draws in from its oldest end, then the head appears.
    const hasData = model.points.length > 0 || hasReading;
    if (hasData && state.reveal < 1) state.reveal = reduced ? 1 : Math.min(1, state.reveal + delta / REVEAL_SECONDS);

    const head = state.head;
    if (reduced) snapHead(state);
    else {
      springStep(head.x, state.targetX, delta, HEAD_STIFFNESS, HEAD_DAMPING);
      springStep(head.y, state.targetY, delta, HEAD_STIFFNESS, HEAD_DAMPING);
    }
    const headSettled =
      Math.abs(head.x.position - state.targetX) < SETTLE_DISTANCE &&
      Math.abs(head.y.position - state.targetY) < SETTLE_DISTANCE &&
      Math.abs(head.x.velocity) < SETTLE_SPEED &&
      Math.abs(head.y.velocity) < SETTLE_SPEED;
    if (headSettled) snapHead(state);

    const guideGoal = outside && hasReading && state.reveal >= 1 ? 1 : 0;
    if (reduced) state.guide = guideGoal;
    else {
      state.guide = approach(state.guide, guideGoal, delta, GUIDE_HALF_LIFE);
      if (Math.abs(state.guide - guideGoal) < 0.01) state.guide = guideGoal;
    }
    if (reduced) {
      state.ripples.length = 0;
      state.sparks.length = 0;
      state.sparkAt = null;
    }

    const live = paintTrail(
      effects,
      {
        model,
        zone: zoneRect,
        inks,
        state,
        width: plot.width,
        height: plot.height,
        hasHead: hasReading && state.ready,
        time,
        delta,
        reduced,
        revealed: easeOutCubic(state.reveal),
      },
      (batch.current ??= new DotBatch()),
    );

    const revealing = hasData && state.reveal < 1;
    const guiding = guideGoal === 1 && !reduced; // the dots keep marching
    return revealing || !headSettled || state.guide !== guideGoal || guiding || live;
  }

  function select(index: number) {
    const sample = samples[clamp(index, 0, samples.length - 1)];
    if (sample) setSelectedTime(sample.time);
  }

  /** The sample nearest to the pointer, by distance on screen. */
  function selectAt(event: React.PointerEvent<HTMLDivElement>) {
    const rect = event.currentTarget.getBoundingClientRect();
    const x = event.clientX - rect.left;
    const y = event.clientY - rect.top;
    let best = -1;
    let bestDistance = Infinity;
    for (let i = 0; i < model.points.length; i++) {
      const point = model.points[i];
      const distance = (point.x * rect.width - x) ** 2 + (point.y * rect.height - y) ** 2;
      // ties go to the newer sample
      if (distance <= bestDistance) {
        best = i;
        bestDistance = distance;
      }
    }
    if (best >= 0) select(best);
  }

  function handlePointerDown(event: React.PointerEvent<HTMLDivElement>) {
    if (!samples.length) return;
    if (event.pointerType !== "mouse") {
      // touch and pen show the reading while pressed; a vertical swipe still scrolls the page (pan-y)
      pressed.current = true;
      try {
        event.currentTarget.setPointerCapture(event.pointerId);
      } catch {
        // the pointer is already gone
      }
    }
    selectAt(event);
  }

  function handlePointerMove(event: React.PointerEvent<HTMLDivElement>) {
    if (!samples.length) return;
    if (event.pointerType === "mouse" || pressed.current) selectAt(event);
  }

  function handlePointerEnd(event: React.PointerEvent<HTMLDivElement>) {
    if (event.pointerType === "mouse" || !pressed.current) return;
    pressed.current = false;
    setSelectedTime(null);
  }

  function handlePointerLeave(event: React.PointerEvent<HTMLDivElement>) {
    if (event.pointerType === "mouse") setSelectedTime(null);
  }

  function handleKeyDown(event: React.KeyboardEvent<HTMLDivElement>) {
    const count = samples.length;
    if (!count) return;
    const last = count - 1;
    const from = selectedIndex;
    let next: number | null;
    switch (event.key) {
      case "ArrowLeft":
      case "ArrowDown":
        next = from < 0 ? last : from - 1;
        break;
      case "ArrowRight":
      case "ArrowUp":
        next = from < 0 ? last : from + 1;
        break;
      case "PageDown":
        next = from < 0 ? last : from - PAGE_SAMPLES;
        break;
      case "PageUp":
        next = from < 0 ? last : from + PAGE_SAMPLES;
        break;
      case "Home":
        next = 0;
        break;
      case "End":
        next = last;
        break;
      case "Escape":
        // only consumed when there is something to clear
        if (from < 0) return;
        next = null;
        break;
      default:
        return;
    }
    event.preventDefault();
    if (next === null) setSelectedTime(null);
    else select(next);
  }

  const interactive = samples.length > 0;
  const comfortText = COMFORT_TEXT[comfort];
  const spanText = usesDemo ? `Last ${DEMO_HOURS} h` : spanLabel(samples, model.interval);
  const selectedTimeText = selected && mounted ? formatTimeOfDay(minutesOfDay(new Date(selected.time)), hour12) : null;
  const selectedTemperatureText = selected ? `${formatTemperature(selected.temperature, displayUnit, { locale })} ${symbol}` : "";
  const selectedHumidityText = selected ? `${formatNumber(selected.humidity, 0, locale)} %` : "";
  const valueText = selected
    ? [selectedTimeText, selectedTemperatureText, selectedHumidityText].filter(Boolean).join(", ")
    : hasReading
      ? `Now ${temperatureText} ${symbol}, ${humidityText} %, ${comfortText.toLowerCase()}`
      : "No current reading";
  const tooltipBelow = selectedPoint ? selectedPoint.y < TOOLTIP_FLIP : false;

  return (
    <div
      data-slot="home-climate"
      data-comfort={comfort}
      role="group"
      aria-labelledby={headingId}
      className={cn(HOME_CARD, "isolate grid w-full max-w-[400px] gap-3 p-4 text-foreground", className)}
      {...props}
    >
      <div className="flex min-h-[22px] items-center justify-between gap-3">
        <span id={headingId} className="min-w-0 truncate text-[13px] leading-5 font-medium text-foreground">
          {label}
        </span>
        <StatusChip tone={COMFORT_TONE[comfort]} dot role="status">
          <RollText text={comfortText} direction={chipRoll.direction} reserve={COMFORT_RESERVE} className="justify-items-center" />
        </StatusChip>
      </div>

      <div className="flex items-end justify-between gap-4">
        <p className="m-0 flex items-start text-[44px] leading-none font-semibold tracking-[-0.02em] text-foreground">
          <RollDigits value={temperatureText} />
          <span className="mt-[0.2em] ml-0.5 text-[18px] leading-none font-medium tracking-normal text-muted-foreground">{symbol}</span>
        </p>
        <div className="grid justify-items-end gap-2 pb-[3px] text-right">
          <p className="m-0 flex items-baseline gap-1.5 leading-none whitespace-nowrap">
            <span className="text-[12px] text-muted-foreground">Humidity</span>
            <span className="flex items-baseline text-[20px] font-semibold tracking-[-0.01em] text-foreground">
              <RollDigits value={humidityText} />
              <span className="ml-1 text-[13px] font-medium tracking-normal text-muted-foreground">%</span>
            </span>
          </p>
          <p className="m-0 flex items-baseline gap-1 text-[12px] leading-none whitespace-nowrap text-muted-foreground">
            <span>Dew point</span>
            <RollDigits value={dewText} className="font-mono text-foreground" />
            <span>{symbol}</span>
          </p>
        </div>
      </div>

      <div className="grid gap-1.5">
        <div className="flex items-center justify-between gap-3 text-[12px] leading-4 text-muted-foreground">
          <span className="truncate">{spanText}</span>
          <span aria-hidden="true" className="flex shrink-0 items-center gap-3">
            <span className="flex items-center gap-1.5">
              <span className="size-2.5 rounded-[2px] border border-[color-mix(in_srgb,var(--lumesec-success)_60%,transparent)] bg-[radial-gradient(color-mix(in_srgb,var(--lumesec-success)_70%,transparent)_0.8px,transparent_1px)] bg-[length:3px_3px]" />
              Comfort
            </span>
            <span className="flex items-center gap-1.5">
              <span className="size-[7px] rounded-full bg-lumesec shadow-[0_0_0_1.5px_var(--card),0_0_0_3px_var(--lumesec-soft)]" />
              Now
            </span>
          </span>
        </div>

        <div className="@container relative h-[184px]">
          <div
            ref={plotRef}
            role={interactive ? "slider" : "img"}
            tabIndex={interactive ? 0 : undefined}
            aria-label={`${label} temperature and humidity, ${spanText.toLowerCase()}`}
            aria-orientation={interactive ? "horizontal" : undefined}
            aria-valuemin={interactive ? 0 : undefined}
            aria-valuemax={interactive ? samples.length - 1 : undefined}
            aria-valuenow={interactive ? (selectedIndex >= 0 ? selectedIndex : samples.length - 1) : undefined}
            aria-valuetext={interactive ? valueText : undefined}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerEnd}
            onPointerCancel={handlePointerEnd}
            onPointerLeave={handlePointerLeave}
            onKeyDown={handleKeyDown}
            onBlur={() => setSelectedTime(null)}
            className={cn(
              HOME_FOCUS_RING,
              "absolute top-1.5 right-2 bottom-[18px] left-8 touch-pan-y rounded-[2px] select-none [-webkit-tap-highlight-color:transparent]",
              interactive && "cursor-crosshair",
            )}
          >
            <canvas ref={zoneRef} aria-hidden="true" className="absolute inset-0 block size-full" />
            <canvas ref={trailRef} aria-hidden="true" className={cn(HOME_FX_CANVAS, "z-[1]")} />

            <div aria-hidden="true" className="pointer-events-none absolute inset-0 z-[2] font-mono text-[10.5px] leading-none text-muted-foreground tabular-nums">
              {xTicks.map((tick, i) => (
                <span
                  key={tick.value}
                  className={cn("absolute top-[calc(100%+5px)] -translate-x-1/2 whitespace-nowrap", i % 2 === 1 && "@max-[320px]:hidden")}
                  style={{ left: percent(tick.fraction) }}
                >
                  {tick.label}
                </span>
              ))}
              {HUMIDITY_LABELS.map((value) => (
                <span key={value} className="absolute right-[calc(100%+6px)] -translate-y-1/2 whitespace-nowrap" style={{ top: percent(yFraction(value)) }}>
                  {value}%
                </span>
              ))}
            </div>

            {selectedPoint ? (
              <>
                <div aria-hidden="true" className="pointer-events-none absolute inset-0 z-[2]">
                  <span className="absolute inset-y-0 w-px bg-foreground/25" style={{ left: `calc(${percent(selectedPoint.x)} - 0.5px)` }} />
                  <span className="absolute inset-x-0 h-px bg-foreground/25" style={{ top: `calc(${percent(selectedPoint.y)} - 0.5px)` }} />
                  <span
                    className="absolute size-[11px] -translate-x-1/2 -translate-y-1/2 rounded-full border-[1.5px] border-foreground bg-card/40"
                    style={{ left: percent(selectedPoint.x), top: percent(selectedPoint.y) }}
                  />
                </div>
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute z-[3] rounded-md border border-border bg-popover px-2 py-1 font-mono text-[11px] leading-4 whitespace-nowrap text-popover-foreground tabular-nums shadow-[0_6px_16px_-8px_rgb(0_0_0/0.35)]"
                  style={{
                    left: percent(selectedPoint.x),
                    top: percent(selectedPoint.y),
                    transform: `translate(${(-selectedPoint.x * 100).toFixed(2)}%, ${tooltipBelow ? "10px" : "calc(-100% - 10px)"})`,
                  }}
                >
                  {[selectedTimeText, selectedTemperatureText, selectedHumidityText].filter(Boolean).join(" · ")}
                </div>
              </>
            ) : null}

            {!usesDemo && !interactive ? (
              <div className="pointer-events-none absolute inset-0 z-[2] grid place-items-center">
                <span className="rounded-md bg-card px-2 py-1 text-[12px] leading-4 text-muted-foreground">No history yet</span>
              </div>
            ) : null}
          </div>
        </div>
      </div>
    </div>
  );
}

/* Constants ------------------------------------------------------------------------------------------- */

const DEFAULT_TEMPERATURE = 21.4;
const DEFAULT_HUMIDITY = 47;
const DEFAULT_COMFORT_ZONE: ComfortZone = { temperature: [20, 26], humidity: [30, 60] };
const DEFAULT_RANGE: readonly [number, number] = [14, 30];
/** The chart spans at least this many °C. */
const MIN_RANGE = 2;
/** 1 °C outside the zone weighs as much as this much relative humidity when picking the status. */
const HUMIDITY_PER_DEGREE = 100 / 16;

/** Magnus formula constants over water (Sonntag 1990). */
const MAGNUS_B = 17.62;
const MAGNUS_C = 243.12;

const HOUR_MS = 3_600_000;
const MINUTE_MS = 60_000;
/** Passed to `useNow` with real data, so the component does not subscribe to the clock. */
const NO_CLOCK = new Date(0);
const NO_SAMPLES: readonly ClimateSample[] = [];
const DEMO_SEED = 7;
const DEMO_HOURS = 24;
const DEMO_BLEND_HOURS = 6;
/** A step between samples longer than this many typical steps is a gap in the data and is not joined. */
const GAP_FACTOR = 3;
const PAGE_SAMPLES = 6;

const COMFORT_TEXT: Record<ClimateComfort, string> = {
  comfortable: "Comfortable",
  "too-cold": "Too cold",
  "too-warm": "Too warm",
  "too-dry": "Too dry",
  "too-humid": "Too humid",
  unknown: "No reading",
};
const COMFORT_RESERVE: readonly string[] = Object.values(COMFORT_TEXT);
const COMFORT_TONE: Record<ClimateComfort, StatusTone> = {
  comfortable: "success",
  "too-cold": "info",
  "too-warm": "warning",
  "too-dry": "warning",
  "too-humid": "info",
  unknown: "neutral",
};
/** Order for the roll direction of the status: up toward warm and humid, down toward cold and dry. */
const COMFORT_RANK: Record<ClimateComfort, number> = {
  "too-cold": 0,
  "too-dry": 1,
  unknown: 2,
  comfortable: 2,
  "too-humid": 3,
  "too-warm": 4,
};

/** Humidity grid lines, and the ones that get a label (0 % would collide with the temperature labels). */
const HUMIDITY_TICKS = [0, 20, 40, 60, 80, 100] as const;
const HUMIDITY_LABELS = [20, 40, 60, 80, 100] as const;
/** Temperature tick steps in the display unit; the first that gives at most nine ticks wins. */
const TICK_STEPS = [1, 2, 5, 10, 20, 50, 100] as const;
const MAX_TICKS = 9;
/** Points in the top 30 % of the plot get their tooltip below them. */
const TOOLTIP_FLIP = 0.3;

// Geometry in CSS pixels
/** The comfort zone: a lattice with this pitch, dots of this size where the 4x4 dither threshold is below the density. */
const ZONE_PITCH = 3;
const ZONE_DOT = 1.5;
const ZONE_DENSITY = 0.35;
const ZONE_ALPHA = 0.55;
const ZONE_EDGE_ALPHA = 0.6;
/** Trail dots every 3px along the path, 1.5px at the oldest end and 2.5px at the newest. */
const TRAIL_SPACING = 3;
const TRAIL_DOT = 1.5;
/** No trail dots this close to the head, so its ring stays clean. */
const HEAD_CLEAR = 7.5;
/** The head: a 7px dot inside a 2px ring. */
const HEAD_RADIUS = 3.5;
const RING_RADIUS = 5.5;
const RING_WIDTH = 2;
/** The guide: 2px dots every 6px, starting outside the head's ring and stopping short of the landing mark. */
const GUIDE_PITCH = 6;
const GUIDE_DOT = 2;
const GUIDE_START = 9;
const GUIDE_END_GAP = 5;
const GUIDE_SPEED = 18;
const GUIDE_RAMP_STEPS = 9;
const EDGE_WIDTH = 2;
const EDGE_ALPHA = 0.9;
const LANDING_RADIUS = 3.5;

// Motion
const HEAD_STIFFNESS = 260;
const HEAD_DAMPING = 0.8;
/** In fractions of the plot. */
const SETTLE_DISTANCE = 0.0005;
const SETTLE_SPEED = 0.003;
const REVEAL_SECONDS = 1.1;
const GUIDE_HALF_LIFE = 0.12;
const RIPPLE_SECONDS = 0.8;
const MAX_RIPPLES = 3;
const SPARK_COUNT = 28;

const CHART_COLORS = {
  muted: ["--muted-foreground", "#71717b"],
  card: ["--card", "#ffffff"],
  accent: ["--lumesec", "#6219f3"],
  soft: ["--lumesec-soft", "#a685ff"],
  glint: ["--lumesec-glint", "#c9bdff"],
  success: ["--lumesec-success", "#00a14b"],
} as const satisfies Record<string, ColorToken>;

type ChartPalette = Palette<keyof typeof CHART_COLORS>;

/** Scratch colour for the loop, so a frame allocates no arrays per spark. */
const MIX: RGB = [0, 0, 0];

/* Values ---------------------------------------------------------------------------------------------- */

/** A sample with its time as epoch milliseconds. */
interface NormalizedSample {
  time: number;
  temperature: number;
  humidity: number;
}

/** A temperature tick in the display unit. */
interface AxisTick {
  value: number;
  /** Place on the x axis, 0-1. */
  fraction: number;
  label: string;
}

/** The comfort zone as fractions of the plot, y down: `y0` is the top (the humidity high). */
interface ZoneRect {
  x0: number;
  x1: number;
  y0: number;
  y1: number;
}

/** What the chart draws, as fractions of the plot. */
interface ChartModel {
  /** Every sample, oldest first: hit testing and the selection. */
  points: Point[];
  /** Whether the step to sample `i` spans a gap in the data. */
  gaps: boolean[];
  /** How many of `points` are trail vertices: all of them, or all but the newest when it is the current reading. */
  vertexCount: number;
  /** The typical (median) step between samples in ms, 0 with fewer than two. */
  interval: number;
}

function zoneBounds(zone: ComfortZone) {
  const temperatureLow = finiteOr(Math.min(zone.temperature[0], zone.temperature[1]), DEFAULT_COMFORT_ZONE.temperature[0]);
  const temperatureHigh = Math.max(temperatureLow, finiteOr(Math.max(zone.temperature[0], zone.temperature[1]), DEFAULT_COMFORT_ZONE.temperature[1]));
  const humidityLow = finiteOr(Math.min(zone.humidity[0], zone.humidity[1]), DEFAULT_COMFORT_ZONE.humidity[0], 0, 100);
  const humidityHigh = Math.max(humidityLow, finiteOr(Math.max(zone.humidity[0], zone.humidity[1]), DEFAULT_COMFORT_ZONE.humidity[1], 0, 100));
  return { temperatureLow, temperatureHigh, humidityLow, humidityHigh };
}

/** How far `value` lies outside `low`-`high`: negative below, positive above, 0 inside. */
const offRange = (value: number, low: number, high: number) => (value < low ? value - low : value > high ? value - high : 0);

const xFraction = (celsius: number, low: number, high: number) => clamp((celsius - low) / (high - low), 0, 1);
const yFraction = (humidity: number) => 1 - clamp(humidity, 0, 100) / 100;
const percent = (fraction: number) => `${(fraction * 100).toFixed(3)}%`;

/** The local start of the hour of `date`, read from the date's own fields. */
const startOfHour = (date: Date) => date.getTime() - date.getMinutes() * MINUTE_MS - date.getSeconds() * 1000 - date.getMilliseconds();

/** Valid samples with epoch times, sorted oldest first. Humidity is clamped to 0-100. */
function normalizeSamples(history: readonly ClimateSample[]): NormalizedSample[] {
  const samples: NormalizedSample[] = [];
  for (const sample of history) {
    const time = typeof sample.time === "number" ? sample.time : sample.time instanceof Date ? sample.time.getTime() : NaN;
    if (!Number.isFinite(time) || !Number.isFinite(sample.temperature) || !Number.isFinite(sample.humidity)) continue;
    samples.push({ time, temperature: sample.temperature, humidity: clamp(sample.humidity, 0, 100) });
  }
  return samples.sort((a, b) => a.time - b.time);
}

function medianInterval(samples: readonly NormalizedSample[]): number {
  if (samples.length < 2) return 0;
  const steps: number[] = [];
  for (let i = 1; i < samples.length; i++) steps.push(samples[i].time - samples[i - 1].time);
  steps.sort((a, b) => a - b);
  return steps[Math.floor(steps.length / 2)];
}

function buildModel(samples: readonly NormalizedSample[], low: number, high: number, temperature: number, humidity: number): ChartModel {
  const interval = medianInterval(samples);
  const points = samples.map((sample) => ({ x: xFraction(sample.temperature, low, high), y: yFraction(sample.humidity) }));
  const gaps = samples.map((sample, i) => i > 0 && interval > 0 && sample.time - samples[i - 1].time > interval * GAP_FACTOR);
  const last = samples[samples.length - 1];
  // when the newest sample is the current reading, the head stands on it
  const headOnLast =
    last !== undefined &&
    Number.isFinite(temperature) &&
    Number.isFinite(humidity) &&
    Math.abs(last.temperature - temperature) < 0.05 &&
    Math.abs(last.humidity - humidity) < 0.5;
  return { points, gaps, vertexCount: headOnLast ? points.length - 1 : points.length, interval };
}

/** "Last 24 h": the time the samples cover, including one typical step for the newest. */
function spanLabel(samples: readonly NormalizedSample[], interval: number): string {
  if (samples.length === 0) return "No history";
  if (samples.length === 1) return "1 reading";
  const span = samples[samples.length - 1].time - samples[0].time + interval;
  const hours = Math.round(span / HOUR_MS);
  if (hours < 1) return `Last ${Math.max(1, Math.round(span / MINUTE_MS))} min`;
  if (hours <= 48) return `Last ${hours} h`;
  return `Last ${Math.round(hours / 24)} d`;
}

/** Ticks in the display unit at the first step from `TICK_STEPS` that gives at most nine of them. */
function temperatureTicks(low: number, high: number, unit: TemperatureUnit, locale: string): AxisTick[] {
  const displayLow = toDisplayTemperature(low, unit);
  const displayHigh = toDisplayTemperature(high, unit);
  const span = displayHigh - displayLow;
  const step = TICK_STEPS.find((candidate) => span / candidate <= MAX_TICKS) ?? TICK_STEPS[TICK_STEPS.length - 1];
  const first = Math.ceil(displayLow / step - 1e-9) * step;
  const ticks: AxisTick[] = [];
  for (let i = 0; ; i++) {
    const value = first + i * step;
    if (value > displayHigh + 1e-9) break;
    ticks.push({ value, fraction: (value - displayLow) / span, label: `${formatNumber(value, 0, locale)}°` });
  }
  return ticks;
}

/* Motion state ---------------------------------------------------------------------------------------- */

interface Spring {
  position: number;
  velocity: number;
}

/** A ring spreading out where a new reading lands. Position in fractions of the plot. */
interface Ripple {
  x: number;
  y: number;
  age: number;
}

/** A spark in effects-canvas px. */
interface Spark {
  x: number;
  y: number;
  vx: number;
  vy: number;
  age: number;
  life: number;
  size: number;
  /** How far toward the hot colour this spark is tinted. */
  mix: number;
}

/** Everything the animation loop mutates. Lives in a ref, never in React state. */
interface ClimateMotion {
  /** Whether the head has been placed on a reading. */
  ready: boolean;
  /** The head in fractions of the plot, on a 2D spring. */
  head: { x: Spring; y: Spring };
  targetX: number;
  targetY: number;
  /** The reading the head was last sent to, so a ripple marks only new readings. */
  readingTemperature: number;
  readingHumidity: number;
  wasOutside: boolean;
  /** The trail's reveal, 0 (hidden) to 1 (drawn in). */
  reveal: number;
  /** The guide and the lit zone edge, 0 (off) to 1. */
  guide: number;
  ripples: Ripple[];
  sparks: Spark[];
  /** Where to throw sparks on the next frame, in fractions of the plot. */
  sparkAt: Point | null;
  /** Whether the static zone layer needs painting. */
  zoneDirty: boolean;
  inks: ChartInks | null;
  /** The palette `inks` were built from. */
  inksFrom: ChartPalette | null;
}

function createMotion(x: number, y: number): ClimateMotion {
  const startX = Number.isFinite(x) ? x : 0.5;
  const startY = Number.isFinite(y) ? y : 0.5;
  return {
    ready: false,
    head: { x: { position: startX, velocity: 0 }, y: { position: startY, velocity: 0 } },
    targetX: startX,
    targetY: startY,
    readingTemperature: NaN,
    readingHumidity: NaN,
    wasOutside: false,
    reveal: 0,
    guide: 0,
    ripples: [],
    sparks: [],
    sparkAt: null,
    zoneDirty: true,
    inks: null,
    inksFrom: null,
  };
}

function snapHead(state: ClimateMotion) {
  state.head.x.position = state.targetX;
  state.head.y.position = state.targetY;
  state.head.x.velocity = 0;
  state.head.y.velocity = 0;
}

/* Drawing --------------------------------------------------------------------------------------------- */

/** The colours of a frame, resolved once per theme. */
interface ChartInks {
  dark: boolean;
  gridStyle: string;
  accent: RGB;
  accentStyle: string;
  /** The head's ring: the glint on dark themes, the soft accent on light ones, where the glint would vanish. */
  ringStyle: string;
  rippleStyle: string;
  success: RGB;
  successStyle: string;
  /** Where sparks start: toward the glint on dark themes, plain success on light ones. */
  sparkHot: RGB;
  /** The guide's colours from the head (accent) to the zone (success). */
  guideRamp: RGB[];
}

interface TrailFrame {
  model: ChartModel;
  zone: ZoneRect;
  inks: ChartInks;
  state: ClimateMotion;
  /** Plot size in CSS px. */
  width: number;
  height: number;
  hasHead: boolean;
  /** Seconds of `performance.now()`. */
  time: number;
  delta: number;
  reduced: boolean;
  /** The eased reveal, 0-1. */
  revealed: number;
}

const rgbCss = (color: RGB) => `rgb(${color[0] | 0},${color[1] | 0},${color[2] | 0})`;

function mixInto(out: RGB, from: RGB, to: RGB, t: number): RGB {
  out[0] = from[0] + (to[0] - from[0]) * t;
  out[1] = from[1] + (to[1] - from[1]) * t;
  out[2] = from[2] + (to[2] - from[2]) * t;
  return out;
}

function buildInks(palette: ChartPalette): ChartInks {
  // --border is often translucent, which a canvas cannot read back; mix an opaque hairline from the card instead
  const grid = mixOklab(palette.card, palette.muted, 0.24);
  return {
    dark: palette.dark,
    gridStyle: rgbCss(grid),
    accent: palette.accent,
    accentStyle: rgbCss(palette.accent),
    ringStyle: rgbCss(palette.dark ? palette.glint : palette.soft),
    rippleStyle: rgbCss(palette.dark ? palette.glint : palette.accent),
    success: palette.success,
    successStyle: rgbCss(palette.success),
    sparkHot: palette.dark ? palette.glint : palette.success,
    guideRamp: Array.from({ length: GUIDE_RAMP_STEPS }, (_, i) => mixOklab(palette.accent, palette.success, i / (GUIDE_RAMP_STEPS - 1))),
  };
}

/** Left or top edge of a 1px hairline centred on `position`, on the device pixel grid and inside `extent`. */
const hairline = (position: number, extent: number, dpr: number) => clamp(Math.round((position - 0.5) * dpr) / dpr, 0, extent - 1);

/** The static layer: grid hairlines, the dithered comfort zone and its hairline edge. */
function paintZone(surface: CanvasSurface, zone: ZoneRect, ticks: readonly AxisTick[], inks: ChartInks) {
  const { context, width, height, dpr } = surface;
  context.clearRect(0, 0, width, height);
  context.globalAlpha = 1;
  context.fillStyle = inks.gridStyle;
  for (const tick of ticks) context.fillRect(hairline(tick.fraction * width, width, dpr), 0, 1, height);
  for (const value of HUMIDITY_TICKS) context.fillRect(0, hairline(yFraction(value) * height, height, dpr), width, 1);

  const x0 = zone.x0 * width;
  const x1 = zone.x1 * width;
  const y0 = zone.y0 * height;
  const y1 = zone.y1 * height;
  if (x1 - x0 < 1 || y1 - y0 < 1) return;

  // the lattice is anchored to the plot, so the dither pattern stays put when the zone changes
  context.fillStyle = inks.successStyle;
  context.globalAlpha = ZONE_ALPHA;
  const half = ZONE_PITCH / 2;
  const firstColumn = Math.ceil((x0 - half) / ZONE_PITCH);
  const lastColumn = Math.floor((x1 - half) / ZONE_PITCH);
  const firstRow = Math.ceil((y0 - half) / ZONE_PITCH);
  const lastRow = Math.floor((y1 - half) / ZONE_PITCH);
  for (let row = firstRow; row <= lastRow; row++) {
    for (let column = firstColumn; column <= lastColumn; column++) {
      if (bayer(column, row) >= ZONE_DENSITY) continue;
      context.fillRect(column * ZONE_PITCH + half - ZONE_DOT / 2, row * ZONE_PITCH + half - ZONE_DOT / 2, ZONE_DOT, ZONE_DOT);
    }
  }

  context.globalAlpha = ZONE_EDGE_ALPHA;
  const left = hairline(x0, width, dpr);
  const right = hairline(x1, width, dpr);
  const top = hairline(y0, height, dpr);
  const bottom = hairline(y1, height, dpr);
  context.fillRect(left, top, right - left + 1, 1);
  context.fillRect(left, bottom, right - left + 1, 1);
  context.fillRect(left, top, 1, bottom - top + 1);
  context.fillRect(right, top, 1, bottom - top + 1);
  context.globalAlpha = 1;
}

/** Fills the sides of a rectangle as bars `thickness` px wide, centred on its edges. */
function fillSides(
  context: CanvasRenderingContext2D,
  rect: { x0: number; y0: number; x1: number; y1: number },
  sides: { left: boolean; right: boolean; top: boolean; bottom: boolean },
  thickness: number,
) {
  const half = thickness / 2;
  const width = rect.x1 - rect.x0 + thickness;
  const height = rect.y1 - rect.y0 + thickness;
  if (sides.left) context.fillRect(rect.x0 - half, rect.y0 - half, thickness, height);
  if (sides.right) context.fillRect(rect.x1 - half, rect.y0 - half, thickness, height);
  if (sides.top) context.fillRect(rect.x0 - half, rect.y0 - half, width, thickness);
  if (sides.bottom) context.fillRect(rect.x0 - half, rect.y1 - half, width, thickness);
}

/**
 * The animated layer, on a canvas that reaches `FX_BLEED` px past the plot: the comet trail, the guide to the zone
 * with the lit edge, the head, ripples and sparks. Returns whether a ripple or a spark is still alive.
 */
function paintTrail(surface: CanvasSurface, frame: TrailFrame, batch: DotBatch): boolean {
  const { context } = surface;
  const { model, inks, state, width, height, revealed } = frame;
  context.clearRect(0, 0, surface.width, surface.height);
  const headAlpha = frame.hasHead ? smoothstep(0.8, 1, revealed) : 0;
  const hx = FX_BLEED + state.head.x.position * width;
  const hy = FX_BLEED + state.head.y.position * height;

  // Trail: the samples joined by straight segments, then the head. Age runs 0 (oldest) to 1 (the head).
  const xs: number[] = [];
  const ys: number[] = [];
  for (let i = 0; i < model.vertexCount; i++) {
    xs.push(FX_BLEED + model.points[i].x * width);
    ys.push(FX_BLEED + model.points[i].y * height);
  }
  if (frame.hasHead) {
    xs.push(hx);
    ys.push(hy);
  }
  const total = xs.length;
  const isGap = (i: number) => i < model.vertexCount && model.gaps[i];
  if (total >= 2) {
    let pathLength = 0;
    for (let i = 1; i < total; i++) if (!isGap(i)) pathLength += Math.hypot(xs[i] - xs[i - 1], ys[i] - ys[i - 1]);
    let travelled = 0;
    let carry = 0;
    let dotIndex = 0;
    for (let i = 1; i < total; i++) {
      const ax = xs[i - 1];
      const ay = ys[i - 1];
      const length = Math.hypot(xs[i] - ax, ys[i] - ay);
      if (isGap(i)) {
        carry = 0;
        continue;
      }
      if (length < 0.01) continue;
      const ageFrom = (i - 1) / (total - 1);
      const ageTo = i / (total - 1);
      let s = carry;
      for (; s <= length; s += TRAIL_SPACING) {
        const u = s / length;
        const x = ax + (xs[i] - ax) * u;
        const y = ay + (ys[i] - ay) * u;
        const index = dotIndex++;
        if (headAlpha > 0 && (x - hx) ** 2 + (y - hy) ** 2 < HEAD_CLEAR * HEAD_CLEAR) continue;
        // procedural reveal from the oldest end, with jitter so the front is uneven
        const along = pathLength > 0 ? (travelled + s) / pathLength : 1;
        const shown = clamp((revealed * 1.2 - along - hash(index * 7.13 + 0.5) * 0.15) / 0.05, 0, 1);
        if (shown <= 0) continue;
        const age = ageFrom + (ageTo - ageFrom) * u;
        batch.add(Math.round(x * 2) / 2, Math.round(y * 2) / 2, TRAIL_DOT + age, inks.accent, (0.08 + 0.7 * age * age) * shown);
      }
      carry = s - length;
      travelled += length;
    }
    batch.flush(context);
  }

  // Guide: from the head to the nearest point of the zone, dots marching toward it, and the edge it lands on lit.
  if (state.guide > 0.005 && headAlpha > 0) {
    const rect = {
      x0: FX_BLEED + frame.zone.x0 * width,
      x1: FX_BLEED + frame.zone.x1 * width,
      y0: FX_BLEED + frame.zone.y0 * height,
      y1: FX_BLEED + frame.zone.y1 * height,
    };
    const nx = clamp(hx, rect.x0, rect.x1);
    const ny = clamp(hy, rect.y0, rect.y1);
    const sides = { left: hx < rect.x0 - 0.5, right: hx > rect.x1 + 0.5, top: hy < rect.y0 - 0.5, bottom: hy > rect.y1 + 0.5 };
    const strength = state.guide * headAlpha;
    context.fillStyle = inks.successStyle;
    if (inks.dark) {
      withLight(context, true, () => {
        context.globalAlpha = 0.16 * strength;
        fillSides(context, rect, sides, EDGE_WIDTH * 3);
      });
    }
    context.globalAlpha = EDGE_ALPHA * strength;
    fillSides(context, rect, sides, EDGE_WIDTH);

    const dx = nx - hx;
    const dy = ny - hy;
    const distance = Math.hypot(dx, dy);
    const end = distance - GUIDE_END_GAP;
    if (end > GUIDE_START) {
      const ux = dx / distance;
      const uy = dy / distance;
      // with reduced motion the dots stand still, half a pitch in so the first one shows
      const offset = frame.reduced ? GUIDE_PITCH / 2 : (frame.time * GUIDE_SPEED) % GUIDE_PITCH;
      for (let s = GUIDE_START + offset; s < end; s += GUIDE_PITCH) {
        const fade = smoothstep(GUIDE_START, GUIDE_START + GUIDE_PITCH, s) * (1 - smoothstep(end - GUIDE_PITCH, end, s));
        const tint = inks.guideRamp[Math.round(clamp(s / distance, 0, 1) * (GUIDE_RAMP_STEPS - 1))];
        batch.add(Math.round((hx + ux * s) * 2) / 2, Math.round((hy + uy * s) * 2) / 2, GUIDE_DOT, tint, 0.95 * fade * strength);
      }
      batch.flush(context);
    }
    if (distance > HEAD_RADIUS) {
      context.globalAlpha = strength;
      context.strokeStyle = inks.successStyle;
      context.lineWidth = 1.5;
      context.beginPath();
      context.arc(nx, ny, LANDING_RADIUS, 0, TAU);
      context.stroke();
    }
    context.globalAlpha = 1;
  }

  // Head: a 7px dot in a 2px ring, with a little light around it on dark themes.
  if (headAlpha > 0) {
    if (inks.dark) withLight(context, true, () => drawGlow(context, inks.accent, hx, hy, 16, 0.4 * headAlpha));
    context.globalAlpha = headAlpha;
    context.lineWidth = RING_WIDTH;
    context.strokeStyle = inks.ringStyle;
    context.beginPath();
    context.arc(hx, hy, RING_RADIUS, 0, TAU);
    context.stroke();
    context.fillStyle = inks.accentStyle;
    context.beginPath();
    context.arc(hx, hy, HEAD_RADIUS, 0, TAU);
    context.fill();
    context.globalAlpha = 1;
  }

  return paintEffects(context, frame, batch);
}

/** Ripples where new readings land and sparks when the reading comes back into the zone. Returns whether any is alive. */
function paintEffects(context: CanvasRenderingContext2D, frame: TrailFrame, batch: DotBatch): boolean {
  const { state, inks, width, height, delta } = frame;

  if (state.ripples.length) {
    context.lineWidth = 1.5;
    context.strokeStyle = inks.rippleStyle;
    let kept = 0;
    for (const ripple of state.ripples) {
      ripple.age += delta;
      if (ripple.age >= RIPPLE_SECONDS) continue;
      const k = ripple.age / RIPPLE_SECONDS;
      context.globalAlpha = 0.5 * (1 - k) * (1 - k);
      context.beginPath();
      context.arc(FX_BLEED + ripple.x * width, FX_BLEED + ripple.y * height, RING_RADIUS + 22 * easeOutCubic(k), 0, TAU);
      context.stroke();
      state.ripples[kept++] = ripple;
    }
    state.ripples.length = kept;
    context.globalAlpha = 1;
  }

  if (state.sparkAt) {
    spawnSparks(state, FX_BLEED + state.sparkAt.x * width, FX_BLEED + state.sparkAt.y * height);
    state.sparkAt = null;
  }
  if (state.sparks.length) {
    const drag = Math.exp(-delta * 3.2);
    let kept = 0;
    for (const spark of state.sparks) {
      spark.age += delta;
      if (spark.age >= spark.life) continue;
      spark.vx *= drag;
      spark.vy *= drag;
      spark.x += spark.vx * delta;
      spark.y += spark.vy * delta;
      const hot = Math.max(0, 1 - spark.age / 0.15);
      mixInto(MIX, inks.success, inks.sparkHot, Math.min(1, spark.mix * 0.5 + hot));
      batch.add(Math.round(spark.x * 2) / 2, Math.round(spark.y * 2) / 2, spark.size, MIX, Math.pow(1 - spark.age / spark.life, 1.3));
      state.sparks[kept++] = spark;
    }
    state.sparks.length = kept;
    withLight(context, inks.dark, () => batch.flush(context));
  }

  return state.ripples.length > 0 || state.sparks.length > 0;
}

/** Square sparks in every direction, fast enough that some leave the plot. */
function spawnSparks(state: ClimateMotion, x: number, y: number) {
  for (let i = 0; i < SPARK_COUNT; i++) {
    const angle = Math.random() * TAU;
    const speed = 70 + Math.random() * 190;
    state.sparks.push({
      x,
      y,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      age: 0,
      life: 0.5 + Math.random() * 0.6,
      size: Math.random() < 0.3 ? 2.5 : 1.5,
      mix: Math.random(),
    });
  }
}
