"use client";

import * as React from "react";

import { useCanvas, type CanvasSurface } from "@/lib/lumesec/canvas";
import { usePalette, type ColorToken, type Palette } from "@/lib/lumesec/color";
import {
  bayer,
  DotBatch,
  finiteOr,
  formatCost,
  formatDuration,
  formatEnergy,
  formatTimeOfDay,
  HOME_BUTTON,
  HOME_CARD,
  HOME_FOCUS_RING,
  HomeStepper,
  minutesOfDay,
  RollDigits,
  seededRandom,
  StatusChip,
  useDragGesture,
  useMounted,
  useNow,
  type StatusTone,
} from "@/lib/lumesec/home";
import { clamp, easeOutCubic, rgba } from "@/lib/lumesec/math";
import { prefersReducedMotion, springStep, useAnimationLoop, useReducedMotion } from "@/lib/lumesec/motion";
import { RollText } from "@/lib/lumesec/roll-text";
import { useControllableState } from "@/lib/lumesec/use-controllable-state";
import { cn } from "@/lib/utils";

/** Props of `HomeTariff`. Times are minutes after midnight; prices are per kWh in `currency`. */
export interface HomeTariffProps
  extends Omit<React.ComponentProps<"div">, "defaultValue" | "onChange" | "onDurationChange" | "children"> {
  /**
   * Price per kWh for each slot, in `currency`, starting at midnight. Non-finite entries are gaps: they are not drawn
   * and no run may cover them. Without it, 96 quarter-hour sample prices are shown. An empty array shows an empty chart.
   */
  prices?: readonly number[];
  /** Length of one slot in minutes. Default 15. */
  slotMinutes?: number;
  /** Controlled start slot of the run. `null` follows the cheapest window. Use with `onValueChange`. */
  value?: number | null;
  /** Initial start slot when uncontrolled. Default `null`, which follows the cheapest window. */
  defaultValue?: number | null;
  /**
   * Called when the window is dropped, moved with the keyboard or reset with Cheapest. A start on the cheapest slot is
   * reported as `null`, so the window keeps following the cheapest stretch.
   */
  onValueChange?: (start: number | null) => void;
  /** Controlled run time in minutes, rounded to whole slots. Use with `onDurationChange`. */
  duration?: number;
  /** Initial run time in minutes when uncontrolled. Default 150. */
  defaultDuration?: number;
  /** Called when the stepper changes the run time, with the new run time in minutes. */
  onDurationChange?: (minutes: number) => void;
  /** Average power of the appliance in kW. Default 2. */
  power?: number;
  /** Latest end of the run, in minutes after midnight. The run must end by then. */
  deadline?: number;
  /** Current time. Read from the clock after mounting when omitted. Only starts at or after it count. */
  now?: Date;
  /** ISO currency code. Default `"EUR"`. */
  currency?: string;
  /** Shows times as `1:15 PM` instead of `13:15`. */
  hour12?: boolean;
  /** The appliance: the heading, and part of the accessible names of the window and the stepper. Default "Dishwasher". */
  label?: string;
  /** Locale for numbers and currency. Default `"en-US"`. */
  locale?: string;
}

/**
 * The start of the cheapest run of `slots` consecutive slots, by the sum of their prices, or -1 when no run fits.
 * Only starts from `from` to `to` (inclusive, both slot indices) count, and a run may not cover a non-finite price.
 * Ties go to the earliest start. It is a sliding-window sum, so it costs O(n).
 *
 * @example
 * findCheapestWindow(prices, 10, { from: 39 }); // the cheapest 2.5 h run of quarter-hour prices from 09:45
 */
export function findCheapestWindow(prices: readonly number[], slots: number, options: { from?: number; to?: number } = {}): number {
  const count = prices.length;
  const length = Math.max(1, Math.round(finiteOr(slots, 1)));
  const first = Math.max(0, Math.ceil(finiteOr(options.from, 0)));
  const last = Math.min(count - length, Math.floor(finiteOr(options.to, count - length)));
  if (first > last) return -1;
  let sum = 0;
  let gaps = 0;
  for (let i = first; i < first + length; i++) {
    if (Number.isFinite(prices[i])) sum += prices[i];
    else gaps++;
  }
  let best = -1;
  let bestSum = Infinity;
  for (let start = first; ; start++) {
    // the small margin keeps float drift in the running sum from breaking ties toward a later start
    if (gaps === 0 && sum < bestSum - 1e-9) {
      best = start;
      bestSum = sum;
    }
    if (start >= last) break;
    const leaving = prices[start];
    const entering = prices[start + length];
    if (Number.isFinite(leaving)) sum -= leaving;
    else gaps--;
    if (Number.isFinite(entering)) sum += entering;
    else gaps++;
  }
  return best;
}

/**
 * A day of electricity prices and the best time to run an appliance. Every slot is a column of dots, coloured by price
 * band. Set how long the appliance runs and a window springs onto the cheapest stretch still ahead, the columns inside
 * lift in a wave from its left edge, and the cost of the run rolls to its new value. Drag the window to compare another
 * start; Cheapest puts it back. Past slots are dimmed and a line marks the current time.
 *
 * @example
 * <HomeTariff prices={prices} label="Washing machine" power={0.9} defaultDuration={120} deadline={18 * 60} />
 */
export function HomeTariff({
  prices,
  slotMinutes = 15,
  value,
  defaultValue = null,
  onValueChange,
  duration,
  defaultDuration = 150,
  onDurationChange,
  power = 2,
  deadline,
  now,
  currency = "EUR",
  hour12 = false,
  label = "Dishwasher",
  locale = "en-US",
  className,
  ...props
}: HomeTariffProps) {
  const series = prices ?? DEMO_PRICES;
  const count = series.length;
  const hasPrices = count > 0;
  const slot = finiteOr(slotMinutes, 15, 1, 1440);
  const kilowatts = finiteOr(power, 2, 0);
  const spanMinutes = count * slot;
  const maxSlots = Math.max(1, Math.min(count, Math.floor(MAX_RUN_MINUTES / slot)));

  const [durationValue, setDuration] = useControllableState<number>({
    value: duration,
    defaultValue: defaultDuration,
    onChange: onDurationChange,
  });
  const runSlots = clamp(Math.round(finiteOr(durationValue, DEFAULT_DURATION) / slot), 1, maxSlots);
  const runMinutes = runSlots * slot;

  // The clock depends on the time zone, so it is read only after mount; the server renders the whole day as ahead.
  const mounted = useMounted();
  const clock = useNow(NOW_INTERVAL, now);
  const nowMinute = mounted && clock ? minutesOfDay(clock) : null;
  const nowKnown = nowMinute !== null;

  // Valid starts: from the first slot that has not begun, so that the run ends within the day and by the deadline.
  const deadlineMinute = deadline === undefined ? null : finiteOr(deadline, spanMinutes, 0);
  const firstStart = nowMinute === null ? 0 : Math.ceil(nowMinute / slot - 1e-9);
  const lastInDay = count - runSlots;
  const lastByDeadline = deadlineMinute === null ? lastInDay : Math.floor(deadlineMinute / slot + 1e-9) - runSlots;
  const lastStart = Math.min(lastInDay, lastByDeadline);
  const roomForRun = hasPrices && firstStart <= lastStart;
  const lowStart = clamp(firstStart, 0, Math.max(0, lastInDay));
  const highStart = roomForRun ? lastStart : Math.max(lowStart, lastInDay);
  const cheapestStart = roomForRun ? findCheapestWindow(series, runSlots, { from: firstStart, to: lastStart }) : -1;
  const followStart = cheapestStart >= 0 ? cheapestStart : lowStart;

  const [startValue, setStartValue] = useControllableState<number | null>({ value, defaultValue, onChange: onValueChange });
  /** The start under the pointer while the window is dragged, else null. */
  const [dragStart, setDragStart] = React.useState<number | null>(null);
  const following = startValue === null;
  const committedStart = clamp(startValue === null ? followStart : Math.round(finiteOr(startValue, followStart)), lowStart, highStart);
  const start = dragStart ?? committedStart;

  const runCost = hasPrices ? windowSum(series, start, runSlots) * kilowatts * (slot / 60) : NaN;
  const nowCost = nowMinute !== null && roomForRun ? costFrom(series, slot, nowMinute, runMinutes) * kilowatts : NaN;
  const chip: ChipState | null = !nowKnown || !hasPrices
    ? null
    : !roomForRun
      ? { tone: "warning", amount: null, text: lastByDeadline < lastInDay ? "No window before the deadline" : "No window left today" }
      : compareWithNow(runCost, nowCost, currency, locale);

  const startText = formatTimeOfDay(start * slot, hour12);
  const endText = formatTimeOfDay((start + runSlots) * slot, hour12);
  const timesText = hasPrices ? `Start ${startText} · ends ${endText}` : "No prices";
  const costText = Number.isFinite(runCost) ? formatCost(runCost, currency, locale, 2) : "–";
  const energy = formatEnergy((kilowatts * runMinutes) / 60, locale);
  const chipText = chip ? (chip.amount === null ? chip.text : `${chip.amount} ${chip.text}`) : "";
  const summary = hasPrices ? [`Start ${startText}`, `ends ${endText}`, costText, chipText].filter(Boolean).join(", ") : "No prices";

  // Times roll forward when the run moves later, back when it moves earlier; the run time rolls up when it grows.
  const [timesRoll, setTimesRoll] = React.useState<{ start: number; direction: 1 | -1 }>({ start, direction: 1 });
  if (timesRoll.start !== start) setTimesRoll({ start, direction: start > timesRoll.start ? 1 : -1 });
  const [durationRoll, setDurationRoll] = React.useState<{ minutes: number; direction: 1 | -1 }>({ minutes: runMinutes, direction: 1 });
  if (durationRoll.minutes !== runMinutes) setDurationRoll({ minutes: runMinutes, direction: runMinutes > durationRoll.minutes ? 1 : -1 });

  /** Whether the live region reads the run out: after the stepper or Cheapest, not while the window has focus. */
  const [announce, setAnnounce] = React.useState(false);
  const [hover, setHover] = React.useState<number | null>(null);
  const reducedMotion = useReducedMotion();
  const headingId = React.useId();

  const scale = React.useMemo(() => priceScale(series), [series]);
  const bands = React.useMemo(() => priceBands(series), [series]);
  const ticks = React.useMemo(() => hourTicks(spanMinutes), [spanMinutes]);

  const plotRef = React.useRef<HTMLDivElement>(null);
  const canvasRef = React.useRef<HTMLCanvasElement>(null);
  const windowRef = React.useRef<HTMLDivElement>(null);
  const motion = React.useRef<TariffMotion>(createMotion(start, runSlots));
  const batch = React.useRef<DotBatch | null>(null);
  const dragSession = React.useRef<{ origin: number; start: number } | null>(null);
  const pressed = React.useRef(false);
  // The server markup places the window with `left` and `width`; the loop moves it from there.
  const [windowOrigin] = React.useState(() => ({ start, slots: runSlots, count: Math.max(1, count) }));

  const loop = useAnimationLoop(plotRef, frame);
  const colors = usePalette(plotRef, TARIFF_COLORS, () => loop.kick());
  const surface = useCanvas(canvasRef, () => loop.kick());

  // A new start or run time springs the window there. It is placed without springing on mount, when the clock first
  // arrives and with reduced motion.
  React.useEffect(() => {
    const state = motion.current;
    state.targetX = start;
    state.targetW = runSlots;
    if (!state.placed || state.nowKnown !== nowKnown || prefersReducedMotion()) {
      snapWindow(state);
      state.quiet = true;
    }
    state.placed = true;
    state.nowKnown = nowKnown;
    loop.kick();
  }, [start, runSlots, nowKnown, loop]);

  // Redraw for anything else the chart shows.
  React.useEffect(() => {
    loop.kick();
  }, [series, slot, nowMinute, reducedMotion, loop]);

  function frame(time: number, delta: number) {
    const state = motion.current;
    const reduced = prefersReducedMotion();
    if (reduced) snapWindow(state);
    else {
      springStep(state.x, state.targetX, delta, WINDOW_STIFFNESS, WINDOW_DAMPING);
      springStep(state.w, state.targetW, delta, WINDOW_STIFFNESS, WINDOW_DAMPING);
    }
    const settled = isSettled(state.x, state.targetX) && isSettled(state.w, state.targetW);
    if (settled) snapWindow(state);
    placeWindow(windowRef.current, state, count);

    // The window lands once it has settled and is not held: the columns inside lift in a wave from its left edge.
    const resting = settled && !state.dragging;
    if (resting && (!state.landed || state.landStart !== state.targetX || state.landSlots !== state.targetW)) {
      state.landed = true;
      state.landTime = time;
      state.landStart = state.targetX;
      state.landSlots = state.targetW;
      if (!state.quiet && !reduced) pulse(windowRef.current);
      state.quiet = false;
    } else if (!resting) state.landed = false;
    const lifting = updateLift(state, count, time, delta, reduced);

    const chart = surface.current;
    const palette = colors.current;
    if (chart && palette) {
      drawChart(
        chart,
        palette,
        { prices: series, bands, scale, slot, nowMinute, hover: state.hover, lift: state.lift, reduced },
        (batch.current ??= new DotBatch()),
      );
    }
    return !settled || lifting;
  }

  function commit(next: number) {
    setAnnounce(false);
    setStartValue(next === cheapestStart ? null : next);
  }

  const gesture = useDragGesture({
    disabled: !hasPrices,
    onStart: (_drag, event) => {
      event.preventDefault();
      event.currentTarget.focus({ preventScroll: true });
      dragSession.current = { origin: start, start };
    },
    onMove: (drag) => {
      const session = dragSession.current;
      const plot = plotRef.current;
      const state = motion.current;
      if (!session || !plot || count === 0) return;
      // a press that has not travelled yet is not a drag, so a click does not drop the lifted columns
      if (!state.dragging && Math.abs(drag.dx) < DRAG_SLOP) return;
      const columnWidth = plot.clientWidth / count;
      if (!columnWidth) return;
      if (!state.dragging) {
        state.dragging = true;
        state.hover = -1;
        setHover(null);
      }
      // snaps to slots while moving; the spring glides from slot to slot
      session.start = clamp(Math.round(session.origin + drag.dx / columnWidth), lowStart, highStart);
      setDragStart(session.start);
      loop.kick();
    },
    onEnd: (_drag, { cancelled }) => {
      const session = dragSession.current;
      const state = motion.current;
      const moved = state.dragging;
      dragSession.current = null;
      state.dragging = false;
      setDragStart(null);
      if (session && moved && !cancelled) commit(session.start);
      loop.kick();
    },
  });

  function handleWindowKeyDown(event: React.KeyboardEvent<HTMLDivElement>) {
    if (!hasPrices || dragSession.current) return;
    const hour = Math.max(1, Math.round(60 / slot));
    let next: number;
    switch (event.key) {
      case "ArrowLeft":
      case "ArrowDown":
        next = start - 1;
        break;
      case "ArrowRight":
      case "ArrowUp":
        next = start + 1;
        break;
      case "PageDown":
        next = start - hour;
        break;
      case "PageUp":
        next = start + hour;
        break;
      case "Home":
        next = lowStart;
        break;
      case "End":
        next = highStart;
        break;
      default:
        return;
    }
    event.preventDefault();
    commit(clamp(next, lowStart, highStart));
  }

  function showColumn(index: number | null) {
    motion.current.hover = index ?? -1;
    setHover(index);
    loop.kick();
  }

  function columnAt(event: React.PointerEvent<HTMLDivElement>) {
    const rect = event.currentTarget.getBoundingClientRect();
    if (!rect.width || count === 0) return null;
    return clamp(Math.floor(((event.clientX - rect.left) / rect.width) * count), 0, count - 1);
  }

  function handlePlotPointerDown(event: React.PointerEvent<HTMLDivElement>) {
    // touch and pen show the price while pressed; a vertical swipe still scrolls the page (pan-y)
    if (dragSession.current || event.pointerType === "mouse") return;
    pressed.current = true;
    showColumn(columnAt(event));
  }

  function handlePlotPointerMove(event: React.PointerEvent<HTMLDivElement>) {
    if (dragSession.current) return;
    if (event.pointerType === "mouse" || pressed.current) showColumn(columnAt(event));
  }

  function handlePlotPointerEnd(event: React.PointerEvent<HTMLDivElement>) {
    if (event.pointerType === "mouse" || !pressed.current) return;
    pressed.current = false;
    showColumn(null);
  }

  function handlePlotPointerLeave(event: React.PointerEvent<HTMLDivElement>) {
    if (event.pointerType === "mouse") showColumn(null);
  }

  const maxY = yOf(scale.max, scale, CHART_HEIGHT);
  const minY = yOf(scale.min, scale, CHART_HEIGHT);
  const showMin = Math.abs(minY - maxY) >= MIN_LABEL_GAP;
  const hovered = hover !== null && dragStart === null && hover < count ? hover : null;
  const hoverPrice = hovered === null ? NaN : series[hovered];
  const hoverTop = Number.isFinite(hoverPrice) ? Math.min(yOf(hoverPrice, scale, CHART_HEIGHT), yOf(0, scale, CHART_HEIGHT)) : CHART_HEIGHT / 2;
  const hoverFraction = hovered === null ? 0 : (hovered + 0.5) / count;
  const hoverText =
    hovered === null
      ? ""
      : `${formatTimeOfDay(hovered * slot, hour12)} · ${Number.isFinite(hoverPrice) ? `${formatCost(hoverPrice, currency, locale, 3)}/kWh` : "no price"}`;
  // Remounts the rolling readouts when the clock arrives, so moving to the first slot ahead does not roll.
  const rollKey = nowKnown ? "live" : "static";

  return (
    <div
      data-slot="home-tariff"
      role="group"
      aria-labelledby={headingId}
      className={cn(HOME_CARD, "grid w-full max-w-[660px] gap-3 p-4 text-foreground", className)}
      {...props}
    >
      <div className="flex min-h-[22px] items-center justify-between gap-3">
        <span id={headingId} className="min-w-0 truncate text-[13px] leading-5 font-medium text-foreground">
          {label}
        </span>
        {chip ? (
          <StatusChip tone={chip.tone} dot>
            {chip.amount === null ? null : <RollDigits key={rollKey} value={chip.amount} />}
            <span>{chip.text}</span>
          </StatusChip>
        ) : null}
      </div>

      <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-3">
        <div className="grid min-w-0 gap-1.5">
          <p className="m-0 flex items-baseline gap-2 leading-none whitespace-nowrap">
            <span className="text-[28px] leading-none font-semibold tracking-[-0.02em] text-foreground">
              <RollDigits key={rollKey} value={costText} />
            </span>
            {hasPrices ? (
              <span className="text-[12px] text-muted-foreground tabular-nums">
                for {energy.value} {energy.unit}
              </span>
            ) : null}
          </p>
          <p className="m-0 text-[12.5px] leading-5 text-muted-foreground tabular-nums">
            <RollText key={rollKey} text={timesText} direction={timesRoll.direction} />
          </p>
        </div>
        <div className="grid gap-1">
          <span aria-hidden="true" className="text-[12px] leading-4 text-muted-foreground">
            Run time
          </span>
          <div className="flex items-center gap-2">
            <HomeStepper
              size="sm"
              label={`${label} run time`}
              value={runMinutes}
              min={slot}
              max={maxSlots * slot}
              step={slot}
              onValueChange={(minutes) => {
                setAnnounce(true);
                setDuration(minutes);
              }}
              valueText={(minutes) => formatDuration(minutes * 60)}
              decrementLabel="Shorter run"
              incrementLabel="Longer run"
              disabled={!hasPrices}
              className="-ml-0.5"
            >
              {(minutes) => (
                <RollText
                  text={formatDuration(minutes * 60)}
                  direction={durationRoll.direction}
                  reserve={DURATION_RESERVE}
                  className="justify-items-center"
                />
              )}
            </HomeStepper>
            <button
              type="button"
              aria-pressed={following}
              disabled={!hasPrices}
              onClick={() => {
                setAnnounce(true);
                setStartValue(null);
              }}
              className={cn(
                HOME_BUTTON,
                "aria-pressed:border-[color-mix(in_srgb,var(--lumesec)_65%,var(--border))] aria-pressed:bg-lumesec/10",
              )}
            >
              Cheapest
            </button>
          </div>
        </div>
      </div>

      <div className="@container grid gap-1.5">
        <div className="relative" style={{ height: CHART_HEIGHT }}>
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-0 left-0 w-11 font-mono text-[10.5px] leading-none text-muted-foreground tabular-nums"
          >
            {hasPrices ? (
              <span className="absolute right-1.5 -translate-y-1/2 whitespace-nowrap" style={{ top: maxY }}>
                {formatCost(scale.max, currency, locale, 2)}
              </span>
            ) : null}
            {hasPrices && showMin ? (
              <span className="absolute right-1.5 -translate-y-1/2 whitespace-nowrap" style={{ top: minY }}>
                {formatCost(scale.min, currency, locale, 2)}
              </span>
            ) : null}
          </div>

          <div
            ref={plotRef}
            onPointerDown={handlePlotPointerDown}
            onPointerMove={handlePlotPointerMove}
            onPointerUp={handlePlotPointerEnd}
            onPointerCancel={handlePlotPointerEnd}
            onPointerLeave={handlePlotPointerLeave}
            className="absolute inset-y-0 right-0 left-11 touch-pan-y select-none [-webkit-tap-highlight-color:transparent]"
          >
            <canvas ref={canvasRef} aria-hidden="true" className="absolute inset-0 block size-full" />

            {deadlineMinute !== null && hasPrices && deadlineMinute < spanMinutes ? (
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-y-0 z-[3] border-l border-dashed border-foreground/35"
                style={{ left: percent(deadlineMinute / spanMinutes) }}
              >
                <span className="absolute top-0 right-1 rounded-[4px] bg-card px-1 font-mono text-[10.5px] leading-[14px] whitespace-nowrap text-muted-foreground tabular-nums">
                  by {formatTimeOfDay(deadlineMinute, hour12)}
                </span>
              </div>
            ) : null}

            {nowMinute !== null && hasPrices && nowMinute <= spanMinutes ? (
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-y-0 z-[1] -ml-px w-px bg-lumesec"
                style={{ left: percent(nowMinute / spanMinutes) }}
              >
                <span className="absolute -top-0.5 left-1/2 size-1 -translate-x-1/2 rounded-full bg-lumesec" />
              </div>
            ) : null}

            <div
              ref={windowRef}
              hidden={!hasPrices}
              role="slider"
              tabIndex={0}
              aria-label={`${label} start time`}
              aria-orientation="horizontal"
              aria-valuemin={lowStart}
              aria-valuemax={highStart}
              aria-valuenow={start}
              aria-valuetext={summary}
              data-dragging={dragStart !== null ? "" : undefined}
              data-following={following ? "" : undefined}
              onKeyDown={handleWindowKeyDown}
              onFocus={() => setAnnounce(false)}
              {...gesture}
              className={cn(
                HOME_FOCUS_RING,
                "absolute inset-y-0 z-[2] cursor-grab touch-none rounded-[8px] border-2 border-lumesec bg-lumesec/8 data-[dragging]:cursor-grabbing",
              )}
              style={{
                left: percent(windowOrigin.start / windowOrigin.count),
                width: percent(windowOrigin.slots / windowOrigin.count),
              }}
            >
              <span aria-hidden="true" className="pointer-events-none absolute top-1/2 left-1/2 grid -translate-x-1/2 -translate-y-1/2 gap-[3px]">
                <span className="size-[2px] bg-lumesec" />
                <span className="size-[2px] bg-lumesec" />
                <span className="size-[2px] bg-lumesec" />
              </span>
            </div>

            {hovered !== null ? (
              <div
                aria-hidden="true"
                className="pointer-events-none absolute z-[4] rounded-md border border-border bg-popover px-2 py-1 font-mono text-[11px] leading-4 whitespace-nowrap text-popover-foreground tabular-nums shadow-[0_6px_16px_-8px_rgb(0_0_0/0.35)]"
                style={{
                  left: percent(hoverFraction),
                  top: hoverTop,
                  transform: `translate(${(-hoverFraction * 100).toFixed(2)}%, ${hoverTop < TOOLTIP_FLIP ? "8px" : "calc(-100% - 8px)"})`,
                }}
              >
                {hoverText}
              </div>
            ) : null}

            {!hasPrices ? (
              <div className="pointer-events-none absolute inset-0 z-[2] grid place-items-center">
                <span className="rounded-md bg-card px-2 py-1 text-[12px] leading-4 text-muted-foreground">No prices yet</span>
              </div>
            ) : null}
          </div>
        </div>

        <div aria-hidden="true" className="relative ml-11 h-3 font-mono text-[10.5px] leading-3 text-muted-foreground tabular-nums">
          {hasPrices
            ? ticks.map((minute, i) => (
                <span
                  key={minute}
                  className={cn("absolute top-0 whitespace-nowrap", i > 0 && "-translate-x-1/2", i % 2 === 1 && "@max-[440px]:hidden")}
                  style={{ left: percent(minute / spanMinutes) }}
                >
                  {formatTimeOfDay(minute, hour12)}
                </span>
              ))
            : null}
        </div>
      </div>

      <span aria-live="polite" className="sr-only">
        {announce ? summary : ""}
      </span>
    </div>
  );
}

/* Constants ------------------------------------------------------------------------------------------- */

const DEFAULT_DURATION = 150;
const MAX_RUN_MINUTES = 12 * 60;
/** The clock refreshes the dimmed past and the valid starts every 30 s. */
const NOW_INTERVAL = 30_000;
/** The stepper readout keeps the width of its widest value, so the buttons never move. */
const DURATION_RESERVE: readonly string[] = ["00 h 00 min"];

/** Chart geometry in CSS px. The chart is a fixed 160 px tall at every width. */
const CHART_HEIGHT = 160;
const PLOT_TOP = 4;
const PLOT_BOTTOM = 2;
/** Room above the dearest price, as a share of the price range. */
const HEADROOM = 0.1;
const DOT_SIZE = 2;
const DOT_PITCH = 3;
/** Columns at least this wide get two dots across. */
const DOUBLE_COLUMN = 5.5;
/** Min and max labels closer than this share one label. */
const MIN_LABEL_GAP = 14;
/** A tooltip over a column top higher than this goes below it. */
const TOOLTIP_FLIP = 30;
/** Slots that have ended are drawn at this opacity. */
const PAST_ALPHA = 0.4;

/** The window's spring, in slot units: a little overshoot when it glides and stretches. */
const WINDOW_STIFFNESS = 260;
const WINDOW_DAMPING = 0.82;
/** Horizontal travel in px before a press on the window becomes a drag. */
const DRAG_SLOP = 3;
/** The lift wave: each column starts 12 ms after its left neighbour and rises over 220 ms. */
const WAVE_STAGGER = 0.012;
const LIFT_SECONDS = 0.22;
const DROP_SECONDS = 0.16;
/** How far lifted columns rise, in px. */
const LIFT_RISE = 2;

/** Band of a slot: the cheapest third, the middle third, the dearest third, or a gap without a price. */
const BAND_CHEAP = 0;
const BAND_MIDDLE = 1;
const BAND_DEAR = 2;
const BAND_GAP = 3;

const TARIFF_COLORS = {
  success: ["--lumesec-success", "#00a14b"],
  warning: ["--lumesec-warning", "#d97706"],
  muted: ["--muted-foreground", "#71717b"],
} as const satisfies Record<string, ColorToken>;

type TariffInks = Palette<keyof typeof TARIFF_COLORS>;

/** A soft ring spreads from the window when it lands somewhere new. */
const LAND_KEYFRAMES: Keyframe[] = [
  { boxShadow: "0 0 0 0 color-mix(in srgb, var(--lumesec) 45%, transparent)" },
  { boxShadow: "0 0 0 8px color-mix(in srgb, var(--lumesec) 0%, transparent)" },
];

const DEMO_SEED = 1415;
const DEMO_SLOTS = 96;

/* Model ----------------------------------------------------------------------------------------------- */

interface ChipState {
  tone: StatusTone;
  /** The rolling number before the text, such as `42` or `€0.12`; null for a sentence on its own. */
  amount: string | null;
  text: string;
}

interface PriceScale {
  min: number;
  max: number;
  /** Bottom and top of the value axis, with headroom. */
  low: number;
  high: number;
  negative: boolean;
}

interface Spring {
  position: number;
  velocity: number;
}

/** Everything the animation loop mutates. Lives in a ref, never in React state. */
interface TariffMotion {
  /** Window start and length in slots, on springs. */
  x: Spring;
  w: Spring;
  targetX: number;
  targetW: number;
  /** Whether the window has been placed once. */
  placed: boolean;
  /** Whether the clock was known at the last placement. */
  nowKnown: boolean;
  /** The next landing plays no ring: the window was placed, not moved. */
  quiet: boolean;
  /** Set once a press on the window has moved past the slop. */
  dragging: boolean;
  landed: boolean;
  /** Loop time of the landing in seconds, and where the window landed. */
  landTime: number;
  landStart: number;
  landSlots: number;
  /** Per-column lift, 0 (resting) to 1 (lifted). */
  lift: Float32Array;
  /** The hovered column, or -1. */
  hover: number;
}

interface ChartModel {
  prices: readonly number[];
  bands: Uint8Array;
  scale: PriceScale;
  slot: number;
  nowMinute: number | null;
  hover: number;
  lift: Float32Array;
  reduced: boolean;
}

function createMotion(start: number, slots: number): TariffMotion {
  return {
    x: { position: start, velocity: 0 },
    w: { position: slots, velocity: 0 },
    targetX: start,
    targetW: slots,
    placed: false,
    nowKnown: false,
    quiet: true,
    dragging: false,
    landed: false,
    landTime: 0,
    landStart: start,
    landSlots: slots,
    lift: new Float32Array(0),
    hover: -1,
  };
}

/** Sum of the prices of `slots` slots from `start`; NaN when the run leaves the day or covers a gap. */
function windowSum(prices: readonly number[], start: number, slots: number): number {
  if (start < 0 || start + slots > prices.length) return NaN;
  let sum = 0;
  for (let i = start; i < start + slots; i++) sum += prices[i];
  return sum;
}

/** Cost per kW of a run of `minutes` from `startMinute`, prorating the slots it covers in part. NaN past the data. */
function costFrom(prices: readonly number[], slot: number, startMinute: number, minutes: number): number {
  const end = startMinute + minutes;
  let total = 0;
  let time = startMinute;
  while (time < end - 1e-9) {
    const index = Math.floor(time / slot + 1e-9);
    const price = prices[index];
    if (index < 0 || index >= prices.length || !Number.isFinite(price)) return NaN;
    const until = Math.min(end, (index + 1) * slot);
    total += (price * (until - time)) / 60;
    time = until;
  }
  return total;
}

/** The chip: how the run compares with starting now. Percent while the run starting now costs something, else money. */
function compareWithNow(cost: number, nowCost: number, currency: string, locale: string): ChipState | null {
  if (!Number.isFinite(cost) || !Number.isFinite(nowCost)) return null;
  const saving = nowCost - cost;
  if (Math.abs(saving) < 0.005) return { tone: "neutral", amount: null, text: "Same as starting now" };
  const word = saving > 0 ? "cheaper" : "dearer";
  const tone: StatusTone = saving > 0 ? "success" : "warning";
  if (nowCost > 0.01) {
    const share = Math.round((Math.abs(saving) / nowCost) * 100);
    if (share > 0 && share <= 100) return { tone, amount: String(share), text: `% ${word} than now` };
  }
  return { tone, amount: formatCost(Math.abs(saving), currency, locale, 2), text: `${word} than now` };
}

function priceScale(prices: readonly number[]): PriceScale {
  let min = Infinity;
  let max = -Infinity;
  for (const price of prices) {
    if (!Number.isFinite(price)) continue;
    min = Math.min(min, price);
    max = Math.max(max, price);
  }
  if (min > max) return { min: 0, max: 0, low: 0, high: 1, negative: false };
  // columns grow from zero, so the axis always includes it
  const bottom = Math.min(0, min);
  const top = Math.max(0, max);
  const span = top - bottom || 1;
  return { min, max, low: bottom < 0 ? bottom - span * 0.04 : 0, high: top + span * HEADROOM, negative: bottom < 0 };
}

/** Price bands by tercile: below the 1/3 quantile is cheap, from the 2/3 quantile up is dear. */
function priceBands(prices: readonly number[]): Uint8Array {
  const bands = new Uint8Array(prices.length).fill(BAND_GAP);
  const sorted = prices.filter((price) => Number.isFinite(price)).sort((a, b) => a - b);
  if (sorted.length === 0) return bands;
  const flat = sorted[0] === sorted[sorted.length - 1];
  const cheapBelow = sorted[Math.floor(sorted.length / 3)];
  const dearFrom = sorted[Math.floor((sorted.length * 2) / 3)];
  prices.forEach((price, i) => {
    if (!Number.isFinite(price)) return;
    bands[i] = flat ? BAND_MIDDLE : price < cheapBelow ? BAND_CHEAP : price < dearFrom ? BAND_MIDDLE : BAND_DEAR;
  });
  return bands;
}

/** y in CSS px of a price on a chart `height` px tall. */
function yOf(value: number, scale: PriceScale, height: number): number {
  return PLOT_TOP + ((scale.high - value) / (scale.high - scale.low)) * (height - PLOT_TOP - PLOT_BOTTOM);
}

/** Minutes of the hour labels: every 3 h (the narrow layout hides every other one). */
function hourTicks(spanMinutes: number): number[] {
  const ticks: number[] = [];
  for (let minute = 0; minute < spanMinutes; minute += 180) ticks.push(minute);
  return ticks;
}

const percent = (fraction: number) => `${(fraction * 100).toFixed(4)}%`;

/** Ease-out with a small overshoot, for the 2px rise of a lifted column. */
function easeOutBack(t: number) {
  const overshoot = 1.0;
  const x = clamp(t, 0, 1) - 1;
  return 1 + (overshoot + 1) * x * x * x + overshoot * x * x;
}

/* Motion and drawing ---------------------------------------------------------------------------------- */

function snapWindow(state: TariffMotion) {
  state.x.position = state.targetX;
  state.x.velocity = 0;
  state.w.position = state.targetW;
  state.w.velocity = 0;
}

function isSettled(spring: Spring, target: number) {
  return Math.abs(spring.position - target) < 0.004 && Math.abs(spring.velocity) < 0.02;
}

function placeWindow(element: HTMLDivElement | null, state: TariffMotion, count: number) {
  if (!element || count === 0) return;
  element.style.left = percent(state.x.position / count);
  element.style.width = percent(Math.max(0, state.w.position) / count);
}

function pulse(element: HTMLDivElement | null) {
  if (element && typeof element.animate === "function") {
    element.animate(LAND_KEYFRAMES, { duration: 560, easing: "cubic-bezier(.2,.8,.2,1)" });
  }
}

/** Moves each column's lift toward 1 inside the landed window (in a wave from its left edge) and toward 0 elsewhere. */
function updateLift(state: TariffMotion, count: number, time: number, delta: number, reduced: boolean): boolean {
  if (state.lift.length !== count) state.lift = new Float32Array(count);
  const lift = state.lift;
  let moving = false;
  for (let column = 0; column < count; column++) {
    const inside = state.landed && column >= state.landStart && column < state.landStart + state.landSlots;
    const reached = inside && (reduced || time >= state.landTime + (column - state.landStart) * WAVE_STAGGER);
    const goal = reached ? 1 : 0;
    const current = lift[column];
    if (reduced) lift[column] = goal;
    else if (current < goal) lift[column] = Math.min(goal, current + delta / LIFT_SECONDS);
    else if (current > goal) lift[column] = Math.max(goal, current - delta / DROP_SECONDS);
    if (lift[column] !== goal || inside !== reached) moving = true;
  }
  return moving;
}

/**
 * The price columns: each slot is a stack of 2px dots at a 3px pitch from the zero line, one or two dots across. The
 * top dot is solid and the lower ones are dithered at about 55 %. Lifted columns brighten to full opacity and rise.
 */
function drawChart(surface: CanvasSurface, inks: TariffInks, model: ChartModel, batch: DotBatch) {
  const { context, width, height, dpr } = surface;
  context.clearRect(0, 0, width, height);
  const { prices, bands, scale, slot, nowMinute, hover, lift, reduced } = model;
  const count = prices.length;
  if (count === 0) return;
  const columnWidth = width / count;
  const across = columnWidth >= DOUBLE_COLUMN ? 2 : 1;
  const base = Math.round(yOf(0, scale, height));

  if (scale.negative) {
    // the zero line sits in the 1px gap between positive and negative columns
    context.globalAlpha = 0.5;
    context.fillStyle = rgba(inks.muted);
    context.fillRect(0, base, width, 1);
    context.globalAlpha = 1;
  }

  for (let column = 0; column < count; column++) {
    const price = prices[column];
    const band = bands[column];
    if (!Number.isFinite(price) || band === BAND_GAP || price === 0) continue;
    const color = band === BAND_CHEAP ? inks.success : band === BAND_DEAR ? inks.warning : inks.muted;
    const bandAlpha = band === BAND_MIDDLE ? 0.6 : 1;
    const past = nowMinute !== null && (column + 1) * slot <= nowMinute;
    const lifted = lift[column];
    const glow = easeOutCubic(lifted);
    const rise = reduced ? 0 : LIFT_RISE * easeOutBack(lifted);
    const up = price > 0;
    const dots = Math.max(1, Math.round(Math.abs(base - yOf(price, scale, height)) / DOT_PITCH));
    const center = (column + 0.5) * columnWidth;

    for (let row = 0; row < dots; row++) {
      const top = row === dots - 1;
      // positive dots sit above the zero line, negative ones below it, each with a 1px gap
      const y = up ? base - 2 - row * DOT_PITCH - rise : base + 3 + row * DOT_PITCH + rise;
      for (let side = 0; side < across; side++) {
        const x = across === 1 ? center : center + (side === 0 ? -DOT_PITCH / 2 : DOT_PITCH / 2);
        let alpha = (top ? 1 : 0.42 + 0.26 * bayer(column * 2 + side, row)) * bandAlpha;
        alpha += (1 - alpha) * glow;
        if (column === hover) alpha = 1;
        if (past) alpha *= column === hover ? 0.75 : PAST_ALPHA;
        batch.add(Math.round(x * dpr) / dpr, y, DOT_SIZE, color, alpha);
      }
    }
  }
  batch.flush(context);
}

/* Demo data ------------------------------------------------------------------------------------------- */

const bump = (x: number, center: number, width: number) => Math.exp(-((x - center) ** 2) / (2 * width * width));
const toTenthCent = (price: number) => Math.round(price * 1000) / 1000;

/**
 * 96 quarter-hour prices per kWh from a fixed seed: a night plateau, a morning and a higher evening peak, and a deep
 * midday dip from solar with two slightly negative slots at 13:00 and 13:15.
 */
function createDemoPrices(): number[] {
  const random = seededRandom(DEMO_SEED);
  const prices: number[] = [];
  let drift = 0;
  for (let i = 0; i < DEMO_SLOTS; i++) {
    const hour = (i + 0.5) / 4;
    drift = drift * 0.55 + (random() - 0.5) * 0.012;
    const night = -0.018 * bump(hour, 3, 1.6);
    const morning = 0.095 * bump(hour, 7.75, 1.1);
    const evening = 0.14 * bump(hour, 19, 1.5);
    const solar = -0.2 * bump(hour, 13, 1.9);
    prices.push(toTenthCent(0.222 + night + morning + evening + solar + drift));
  }
  prices[52] = -toTenthCent(0.003 + random() * 0.005);
  prices[53] = -toTenthCent(0.008 + random() * 0.006);
  return prices;
}

/** Defined last: it reads constants declared above at module load. */
const DEMO_PRICES: readonly number[] = createDemoPrices();
