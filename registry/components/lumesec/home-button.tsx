"use client";

import * as React from "react";

import { roundRectPath, snap, useCanvas } from "@/lib/lumesec/canvas";
import { usePalette, type ColorToken } from "@/lib/lumesec/color";
import {
  approach,
  BatteryChip,
  drawGlow,
  finiteOr,
  formatRelativeTime,
  FX_BLEED,
  HOME_CARD,
  HOME_FOCUS_RING,
  HOME_FX_CANVAS,
  HomeIcon,
  useNow,
  withLight,
} from "@/lib/lumesec/home";
import { clamp, easeOutCubic, lerp, mixRgb, rgba, smoothstep, TAU, type RGB } from "@/lib/lumesec/math";
import { prefersReducedMotion, springStep, useAnimationLoop } from "@/lib/lumesec/motion";
import { RollText } from "@/lib/lumesec/roll-text";
import { Sparks, type SparkOptions } from "@/lib/lumesec/sparks";
import { cn } from "@/lib/utils";

/** A decoded press pattern: one, two or three short presses, or one press held for at least `longPressMs`. */
export type ButtonGesture = "single" | "double" | "triple" | "long";

/** An action bound to a gesture of the button. */
export interface ButtonBinding {
  /** The gesture that runs the action. */
  gesture: ButtonGesture;
  /** What the action does, such as "All lights off". */
  label: string;
  /** When the action last ran, if known. Its row shows it as a relative time. */
  lastRun?: Date | number;
}

/** Props of `HomeButton`. */
export interface HomeButtonProps extends Omit<React.ComponentProps<"div">, "children"> {
  /**
   * The actions of the four gestures. The first binding of a gesture wins; gestures without one show "Not set".
   * Without this prop the button shows four sample actions; an empty array shows an empty state.
   */
  bindings?: readonly ButtonBinding[];
  /** Called once per decoded gesture, whether or not an action is bound to it. */
  onGesture?: (gesture: ButtonGesture) => void;
  /** Hold time in ms that makes a press long, 200 to 5000. Default 500. */
  longPressMs?: number;
  /** Pause in ms after the last release before the presses are decoded, 120 to 3000. Default 350. */
  gapMs?: number;
  /** Battery level in percent. `null` hides the chip. Default 88. */
  battery?: number | null;
  /** Name in the header and the button's accessible name. Default "Hall button". */
  label?: string;
  /** Time of the last press before the component mounted, for the "Last press" line. */
  lastPress?: Date | number;
  /** Dims the button and ignores presses. */
  disabled?: boolean;
}

/**
 * A battery-powered scene button and the actions it runs. Each press is drawn on a timeline as it happens, anchored
 * to a record head on the right: a dot that pops in for a short press, a dash that grows while the button is held.
 * When the presses stop, a glint sweeps over the marks, they spring together into the gesture's glyph, the gesture
 * name rolls in, its row in the list flashes and sparks leave the marks. After a while the glyph fades to grey and
 * stays as a record of the last gesture.
 *
 * @example
 * <HomeButton
 *   label="Bedroom button"
 *   bindings={[
 *     { gesture: "single", label: "Toggle bedside lamp" },
 *     { gesture: "long", label: "Good night" },
 *   ]}
 *   onGesture={(gesture) => runScene(gesture)}
 * />
 */
export function HomeButton({
  bindings,
  onGesture,
  longPressMs = 500,
  gapMs = 350,
  battery = 88,
  label = "Hall button",
  lastPress,
  disabled = false,
  className,
  ...props
}: HomeButtonProps) {
  const holdMs = finiteOr(longPressMs, 500, 200, 5000);
  const pauseMs = finiteOr(gapMs, 350, 120, 3000);
  const demo = bindings === undefined;
  const actions = bindings ?? DEMO_BINDINGS;
  const actionMap = mapBindings(actions);

  const [press, setPress] = React.useState<PressState>("idle");
  const [result, setResult] = React.useState<DecodedGesture | null>(null);
  /** True from a decode until the marks fade: the gesture name shows in the foreground colour. */
  const [fresh, setFresh] = React.useState(false);
  /** When each bound gesture ran in this session (epoch ms). */
  const [runs, setRuns] = React.useState<Partial<Record<ButtonGesture, number>>>({});
  const [pressedAt, setPressedAt] = React.useState<number | null>(null);
  const [announcement, setAnnouncement] = React.useState("");
  const [fastClock, setFastClock] = React.useState(false);
  /** The first clock reading after mount. The sample run times are relative to it. */
  const [anchor, setAnchor] = React.useState<number | null>(null);
  /** The latest clock reading so far: a slow clock can lag the fast one, and relative times must not run backward. */
  const [floor, setFloor] = React.useState<number | null>(null);

  const clock = useNow(fastClock ? 1000 : 30000);
  const reading = clock === null ? null : clock.getTime();
  if (reading !== null && (floor === null || reading > floor)) setFloor(reading);
  const nowMs = reading === null ? null : Math.max(reading, floor ?? reading);

  const runTime = (gesture: ButtonGesture) => {
    if (!actionMap.has(gesture)) return null;
    const ago = DEMO_RUN_SECONDS[gesture];
    const known = demo ? (anchor === null || ago === undefined ? null : anchor - ago * 1000) : toEpoch(actionMap.get(gesture)?.lastRun);
    return latestOf([known, runs[gesture]]);
  };
  const runTimes: Record<ButtonGesture, number | null> = {
    single: runTime("single"),
    double: runTime("double"),
    triple: runTime("triple"),
    long: runTime("long"),
  };
  const latestPress = latestOf([pressedAt, toEpoch(lastPress), ...BUTTON_GESTURES.map((gesture) => runTimes[gesture])]);

  // Tick every second while the last press is under a minute old, else every 30 s. A slow clock reading can be up to
  // 30 s old, so only a press newer than the reading switches back to the fast clock; that keeps the two from flipping.
  if (nowMs !== null) {
    const age = latestPress === null ? Infinity : nowMs - latestPress;
    const fast = fastClock || anchor === null ? age < MINUTE_MS : age <= 0;
    if (anchor === null) setAnchor(nowMs);
    if (fast !== fastClock) setFastClock(fast);
  }

  const relative = (then: number) => (nowMs === null ? "" : formatRelativeTime(then, Math.max(nowMs, then)));
  let lastPressText = NO_BREAK_SPACE;
  if (nowMs !== null) {
    const when = latestPress === null ? null : relative(latestPress);
    lastPressText = when === null ? "No presses yet" : `Last press ${when === "now" ? "just now" : when}`;
  }

  const labelId = React.useId();
  const hintId = React.useId();
  const listId = React.useId();

  const buttonRef = React.useRef<HTMLButtonElement>(null);
  const ledRef = React.useRef<HTMLSpanElement>(null);
  const ringRef = React.useRef<SVGCircleElement>(null);
  const timelineRef = React.useRef<HTMLDivElement>(null);
  const canvasRef = React.useRef<HTMLCanvasElement>(null);
  const fxRef = React.useRef<HTMLCanvasElement>(null);
  const captionRef = React.useRef<HTMLDivElement>(null);
  const rowRefs = React.useRef(new Map<ButtonGesture, HTMLLIElement>());
  const arrowRefs = React.useRef(new Map<ButtonGesture, HTMLSpanElement>());
  const engine = React.useRef(createEngine());
  const timers = React.useRef({ long: 0, gap: 0, idle: 0 });
  const animations = React.useRef<PressAnimations>({ button: null, led: null, ring: null });
  const latest = React.useRef({ actionMap, onGesture });
  const cancelHeld = React.useRef(() => {});

  const loop = useAnimationLoop(timelineRef, frame);
  const colors = usePalette(timelineRef, BUTTON_COLORS, () => loop.kick());
  const surface = useCanvas(canvasRef, () => loop.kick());
  const fxSurface = useCanvas(fxRef, () => loop.kick());

  React.useEffect(() => {
    latest.current = { actionMap, onGesture };
    // eslint-disable-next-line react-hooks/immutability -- the effect runs after render, when endPress exists
    cancelHeld.current = () => endPress(true);
  });

  // A press in progress ends when the button is disabled; nothing else would release it.
  React.useEffect(() => {
    if (disabled) cancelHeld.current();
  }, [disabled]);

  React.useEffect(() => {
    const pending = timers.current;
    return () => {
      window.clearTimeout(pending.long);
      window.clearTimeout(pending.gap);
      window.clearTimeout(pending.idle);
    };
  }, []);

  // The decoded gesture's row flashes and its arrow nudges toward the action. A repeat of the same gesture, which
  // does not roll the caption, gives the caption a small lift instead.
  React.useEffect(() => {
    if (!result || prefersReducedMotion()) return;
    const played = [
      play(rowRefs.current.get(result.gesture), ROW_FLASH_KEYFRAMES, { duration: 700, easing: "ease-out" }),
      play(arrowRefs.current.get(result.gesture), ARROW_NUDGE_KEYFRAMES, { duration: 520, easing: "cubic-bezier(.3,1.4,.5,1)" }),
      result.repeat ? play(captionRef.current, CAPTION_REPEAT_KEYFRAMES, { duration: 300, easing: "cubic-bezier(.3,1.4,.5,1)" }) : null,
    ];
    return () => {
      for (const animation of played) animation?.cancel();
    };
  }, [result]);

  function frame(time: number, delta: number) {
    const canvas = surface.current;
    const palette = colors.current;
    if (!canvas || !palette) return false;
    const state = engine.current;
    const reduced = prefersReducedMotion();
    const now = time * 1000;
    const { context, width, height, dpr } = canvas;
    const anchorX = width - ANCHOR_INSET;
    const cy = Math.round(height / 2);
    const open = state.phase === "open";
    const scrolling = open && !reduced;
    let busy = scrolling || !state.sparked;

    if (scrolling) state.scroll = (state.scroll + delta * 1000 * SPEED) % BASE_PITCH;

    const live = open ? state.marks.filter((mark) => !mark.ignored) : [];
    for (const mark of state.marks) {
      const alphaGoal = mark.ignored ? 0 : 1;
      mark.alpha = reduced ? alphaGoal : approach(mark.alpha, alphaGoal, delta, FADE_HALF_LIFE);
      if (Math.abs(mark.alpha - alphaGoal) < 0.01) mark.alpha = alphaGoal;
      else busy = true;
      if (!reduced && !mark.ignored && now - mark.down < POP_MS) busy = true;
      if (!reduced && mark.longAt >= 0 && now - mark.longAt < LONG_FLASH_MS) busy = true;

      // a dropped mark fades where it is
      if (mark.ignored) {
        mark.x.velocity = 0;
        mark.length.velocity = 0;
        continue;
      }

      if (scrolling) {
        // the timeline scrolls left at SPEED: a mark sits as far left of the head as its press is old
        const heldFor = (mark.up ?? now) - mark.down;
        mark.x.position = anchorX - (now - mark.down) * SPEED;
        mark.x.velocity = -SPEED * 1000;
        if (mark === state.held || mark.long) {
          // a held press grows a dash up to the head; it only shows once the hold is clearly not a tap
          const reveal = mark.long ? 1 : smoothstep(DASH_DELAY_MS, DASH_FULL_MS, heldFor);
          mark.length.position = heldFor * SPEED * reveal;
          mark.length.velocity = 0;
        } else if (settleSpring(mark.length, 0, delta)) {
          busy = true;
        }
        continue;
      }

      // Decoded (or reduced motion): the marks sit in the gesture's glyph, centred on the timeline.
      const slot = open ? live.indexOf(mark) : mark.slot;
      const count = open ? live.length : state.group;
      const targetX = groupX(slot, count, mark.long, width);
      const targetLength = mark.long ? LONG_DASH : 0;
      if (reduced) {
        snapSpring(mark.x, targetX);
        snapSpring(mark.length, targetLength);
      } else {
        if (settleSpring(mark.x, targetX, delta)) busy = true;
        if (settleSpring(mark.length, targetLength, delta)) busy = true;
      }
    }
    state.marks = state.marks.filter((mark) => !(mark.ignored && mark.alpha === 0) && mark.x.position + mark.length.position > -MARK_RADIUS * 4);

    // Bound gestures stay in the accent until the idle fade; unbound ones grey out at once.
    const vividGoal = open || (state.bound && !state.fading) ? 1 : 0;
    state.vivid = reduced ? vividGoal : approach(state.vivid, vividGoal, delta, VIVID_HALF_LIFE);
    if (Math.abs(state.vivid - vividGoal) < 0.005) state.vivid = vividGoal;
    else busy = true;

    const sinceDecode = now - state.sweepStart;
    const sweeping = !reduced && !open && state.sweepStart >= 0 && sinceDecode < SWEEP_MS;
    if (sweeping) busy = true;
    const hot = palette.dark ? palette.glint : palette.shine;
    if (!state.sparked && (reduced || open || sinceDecode >= SWEEP_MS)) {
      state.sparked = true;
      if (!reduced && !open && state.bound) emitSparks(state, palette.accent, hot, cy);
    }

    context.clearRect(0, 0, width, height);
    drawBaseline(context, palette.muted, anchorX, cy, state.scroll, dpr);
    // the record head, where new presses land
    // eslint-disable-next-line react-hooks/immutability -- drawing mutates the canvas context, which is ours
    context.globalAlpha = open ? 0.9 : 0.35;
    context.fillStyle = rgba(open ? palette.accent : palette.muted);
    context.fillRect(snap(anchorX, dpr), cy - HEAD_HALF_HEIGHT, 1, HEAD_HALF_HEIGHT * 2);
    context.globalAlpha = 1;

    const glow = palette.dark ? palette.glint : palette.accent;
    let sweepX = 0;
    let sweepStrength = 0;
    if (sweeping) {
      const bounds = markBounds(state.marks);
      const progress = smoothstep(0, 1, clamp(sinceDecode / SWEEP_MS, 0, 1));
      sweepX = lerp(bounds.left - SWEEP_MARGIN, bounds.right + SWEEP_MARGIN, progress);
      sweepStrength = Math.sin(Math.PI * progress);
      withLight(context, palette.dark, () => drawGlow(context, glow, sweepX, cy, 16, 0.55 * sweepStrength));
    }

    const scene: MarkScene = {
      cy,
      now,
      open,
      reduced,
      dark: palette.dark,
      held: state.held,
      accent: palette.accent,
      muted: palette.muted,
      hot,
      glow,
      rest: mixRgb(palette.muted, palette.accent, state.vivid),
      vivid: state.vivid,
      sweepX,
      sweepStrength,
    };
    for (const mark of state.marks) drawMark(context, mark, scene);

    const fx = fxSurface.current;
    let sparking = false;
    if (fx && (state.sparks.active || state.fxDirty)) {
      fx.context.clearRect(0, 0, fx.width, fx.height);
      sparking = state.sparks.step(fx.context, delta);
      state.fxDirty = sparking;
    }
    return busy || sparking;
  }

  function startPress(source: HoldSource, pointerId: number, key: string) {
    const state = engine.current;
    if (disabled || state.held) return;
    const now = clockNow();
    window.clearTimeout(timers.current.gap);
    window.clearTimeout(timers.current.idle);
    if (state.phase === "rest") {
      // a new gesture: the glyph of the last one fades out
      for (const mark of state.marks) mark.ignored = true;
      state.phase = "open";
      state.shorts = 0;
      state.group = 0;
      state.sweepStart = -1;
      state.sparked = true;
      state.bound = false;
      state.fading = false;
    }
    const mark = createMark(now, (surface.current?.width ?? 0) - ANCHOR_INSET);
    state.marks.push(mark);
    state.held = mark;
    state.heldBy = source;
    state.pointerId = pointerId;
    state.heldKey = key;
    timers.current.long = window.setTimeout(reachLong, holdMs);
    setPress("held");
    setPressedAt(wallNow());
    playPress();
    loop.kick();
  }

  /** The hold reached `longPressMs`. After short presses it ends the gesture as their count and is ignored. */
  function reachLong() {
    const state = engine.current;
    const mark = state.held;
    if (!mark || state.phase !== "open") return;
    if (state.shorts > 0) {
      mark.ignored = true;
      setPress("ignored");
      decode(gestureForCount(state.shorts));
      return;
    }
    mark.long = true;
    mark.longAt = clockNow();
    setPress("long");
    loop.kick();
  }

  function endPress(cancelled: boolean) {
    const state = engine.current;
    const mark = state.held;
    if (!mark) return;
    state.held = null;
    state.heldBy = null;
    state.pointerId = -1;
    state.heldKey = "";
    window.clearTimeout(timers.current.long);
    mark.up = clockNow();
    setPress("idle");
    playRelease();
    loop.kick();
    if (mark.ignored || state.phase !== "open") return;
    if (cancelled) {
      mark.ignored = true;
      if (state.shorts > 0) scheduleDecode();
      else state.phase = "rest";
      return;
    }
    if (mark.long) {
      decode("long");
      return;
    }
    state.shorts += 1;
    scheduleDecode();
  }

  function scheduleDecode() {
    window.clearTimeout(timers.current.gap);
    timers.current.gap = window.setTimeout(() => decode(gestureForCount(engine.current.shorts)), pauseMs);
  }

  function decode(gesture: ButtonGesture) {
    const state = engine.current;
    if (state.phase !== "open") return;
    window.clearTimeout(timers.current.gap);
    window.clearTimeout(timers.current.idle);
    const { actionMap: map, onGesture: notify } = latest.current;
    const binding = map.get(gesture);

    // Keep the marks that make up the gesture (four or more presses count as three); the rest fade out.
    const counted =
      gesture === "long"
        ? state.marks.filter((mark) => mark.long && !mark.ignored)
        : state.marks.filter((mark) => !mark.ignored && !mark.long && mark.up !== null).slice(0, 3);
    for (const mark of state.marks) {
      mark.slot = counted.indexOf(mark);
      if (mark.slot < 0) mark.ignored = true;
    }
    state.phase = "rest";
    state.group = counted.length;
    state.sweepStart = clockNow();
    state.sparked = false;
    state.bound = binding !== undefined;
    state.fading = false;
    timers.current.idle = window.setTimeout(() => {
      engine.current.fading = true;
      setFresh(false);
      loop.kick();
    }, IDLE_MS);

    setResult((previous) => ({
      gesture,
      seq: (previous?.seq ?? 0) + 1,
      direction: previous && GESTURE_ORDER[gesture] < GESTURE_ORDER[previous.gesture] ? -1 : 1,
      repeat: previous?.gesture === gesture,
      bound: binding !== undefined,
    }));
    setFresh(true);
    if (binding) setRuns((previous) => ({ ...previous, [gesture]: wallNow() }));
    const message = `${GESTURE_NAMES[gesture]}: ${binding ? binding.label : "not set"}`;
    // a trailing no-break space makes a repeated message new, so it is announced again
    setAnnouncement((previous) => (previous === message ? `${message}${NO_BREAK_SPACE}` : message));
    notify?.(gesture);
    loop.kick();
  }

  /** Sparks for a bound gesture: ten, spread over the marks, in the accent and its highlight. */
  function emitSparks(state: Engine, accent: RGB, hot: RGB, cy: number) {
    const points: number[] = [];
    for (const mark of state.marks) {
      if (mark.ignored || mark.slot < 0) continue;
      const length = Math.max(0, mark.length.position);
      points.push(mark.x.position);
      if (length > 1) points.push(mark.x.position + length / 2, mark.x.position + length);
    }
    if (points.length === 0) return;
    for (let i = 0; i < SPARK_COUNT; i++) {
      state.sparks.add(points[i % points.length] + FX_BLEED, cy + FX_BLEED, 1, [i % 2 === 0 ? accent : hot], SPARK_OPTIONS);
    }
    state.fxDirty = true;
  }

  function playPress() {
    const reduced = prefersReducedMotion();
    const played = animations.current;
    played.button?.cancel();
    played.led?.cancel();
    played.ring?.cancel();
    played.button = play(buttonRef.current, PRESS_KEYFRAMES, { duration: reduced ? 0 : 90, easing: "ease-out", fill: "forwards" });
    played.led = play(ledRef.current, LED_ON_KEYFRAMES, { duration: reduced ? 0 : 60, fill: "forwards" });
    // the ring shows how long the hold has to last; it is a timer, so it fills at a constant rate
    played.ring = play(ringRef.current, RING_KEYFRAMES, { duration: holdMs, easing: "linear", fill: "forwards" });
  }

  function playRelease() {
    const reduced = prefersReducedMotion();
    const played = animations.current;
    played.button?.cancel();
    played.button = reduced ? null : play(buttonRef.current, RELEASE_KEYFRAMES, { duration: 260, easing: "cubic-bezier(.3,1.5,.5,1)" });
    played.led?.cancel();
    played.led = play(ledRef.current, LED_OFF_KEYFRAMES, { duration: reduced ? 0 : 420, easing: "ease-out", fill: "forwards" });
  }

  function handlePointerDown(event: React.PointerEvent<HTMLButtonElement>) {
    if (event.button !== 0 || !event.isPrimary || disabled) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    startPress("pointer", event.pointerId, "");
  }

  function handlePointerUp(event: React.PointerEvent<HTMLButtonElement>) {
    const state = engine.current;
    if (state.heldBy === "pointer" && state.pointerId === event.pointerId) endPress(false);
  }

  function handlePointerCancel(event: React.PointerEvent<HTMLButtonElement>) {
    const state = engine.current;
    if (state.heldBy === "pointer" && state.pointerId === event.pointerId) endPress(true);
  }

  function handleKeyDown(event: React.KeyboardEvent<HTMLButtonElement>) {
    if (event.key === "Escape" && engine.current.held) {
      event.preventDefault();
      endPress(true);
      return;
    }
    if (event.key !== " " && event.key !== "Enter") return;
    // the button has no click action; this also keeps Space from scrolling the page
    event.preventDefault();
    if (event.repeat) return;
    startPress("key", -1, event.key);
  }

  function handleKeyUp(event: React.KeyboardEvent<HTMLButtonElement>) {
    if (event.key !== " " && event.key !== "Enter") return;
    event.preventDefault();
    const state = engine.current;
    if (state.heldBy === "key" && state.heldKey === event.key) endPress(false);
  }

  function handleBlur() {
    if (engine.current.heldBy === "key") endPress(true);
  }

  const captionText = result ? (result.bound ? GESTURE_NAMES[result.gesture] : `${GESTURE_NAMES[result.gesture]} · Not set`) : IDLE_CAPTION;

  return (
    <div
      data-slot="home-button"
      data-disabled={disabled ? "" : undefined}
      className={cn(HOME_CARD, "grid w-full max-w-[340px] min-w-0 justify-items-center gap-3 p-4", className)}
      {...props}
    >
      <div className="flex w-full min-w-0 items-start justify-between gap-3">
        <div className="grid min-w-0">
          <span id={labelId} className="truncate text-[13.5px] leading-5 font-medium text-foreground">
            {label}
          </span>
          <span className="truncate text-[12px] leading-4 text-muted-foreground tabular-nums">{lastPressText}</span>
        </div>
        {battery !== null ? <BatteryChip level={battery} className="mt-px" /> : null}
      </div>

      <div data-press={press} className="group/button relative grid size-[128px] place-items-center">
        <svg
          aria-hidden="true"
          viewBox="0 0 128 128"
          className="pointer-events-none absolute inset-0 size-full -rotate-90 opacity-0 transition-opacity duration-200 group-data-[press=held]/button:opacity-100 group-data-[press=long]/button:opacity-100 motion-reduce:transition-none"
        >
          <circle
            ref={ringRef}
            cx="64"
            cy="64"
            r={RING_RADIUS}
            fill="none"
            strokeWidth="2"
            strokeLinecap="round"
            strokeDasharray={RING_LENGTH}
            strokeDashoffset={RING_LENGTH}
            className="stroke-[color-mix(in_srgb,var(--muted-foreground)_40%,transparent)] transition-[stroke] duration-150 group-data-[press=long]/button:stroke-lumesec motion-reduce:transition-none"
          />
        </svg>
        <button
          ref={buttonRef}
          type="button"
          disabled={disabled}
          aria-labelledby={labelId}
          aria-describedby={`${hintId} ${listId}`}
          onPointerDown={handlePointerDown}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerCancel}
          onLostPointerCapture={handlePointerUp}
          onKeyDown={handleKeyDown}
          onKeyUp={handleKeyUp}
          onBlur={handleBlur}
          onContextMenu={(event) => event.preventDefault()}
          className={cn(
            "relative block size-[112px] cursor-pointer touch-manipulation rounded-full border border-border bg-card p-0 font-[inherit] shadow-[0_6px_16px_-8px_rgb(0_0_0/0.35)] transition-[border-color] duration-150 select-none [-webkit-tap-highlight-color:transparent] [-webkit-touch-callout:none] hover:border-[color-mix(in_srgb,var(--lumesec)_45%,var(--border))] disabled:cursor-not-allowed disabled:opacity-50",
            HOME_FOCUS_RING,
          )}
        >
          <span
            aria-hidden="true"
            className="pointer-events-none absolute inset-[17px] rounded-full border border-border transition-[border-color] duration-150 group-data-[press=held]/button:border-[color-mix(in_srgb,var(--lumesec)_45%,var(--border))] group-data-[press=long]/button:border-lumesec motion-reduce:transition-none"
          />
          <span
            ref={ledRef}
            aria-hidden="true"
            className="pointer-events-none absolute top-[6px] left-1/2 size-1 -translate-x-1/2 rounded-full bg-lumesec opacity-0 shadow-[0_0_6px_1px_color-mix(in_srgb,var(--lumesec)_60%,transparent)]"
          />
        </button>
        <span id={hintId} className="sr-only">
          Press once, twice or three times, or hold, to run an action.
        </span>
      </div>

      <div className="grid w-full gap-1">
        <div ref={timelineRef} className="relative h-9 w-full">
          <canvas ref={canvasRef} aria-hidden="true" className="absolute inset-0 block size-full" />
          <canvas ref={fxRef} aria-hidden="true" className={cn(HOME_FX_CANVAS, "z-[1]")} />
        </div>
        <div ref={captionRef} aria-hidden="true" className="flex h-5 min-w-0 items-center justify-center text-[13px] leading-5">
          <RollText
            text={captionText}
            direction={result?.direction ?? 1}
            className={cn(
              "transition-colors duration-500 motion-reduce:transition-none",
              fresh && result?.bound ? "text-foreground" : "text-muted-foreground",
            )}
          />
        </div>
      </div>

      {actions.length === 0 ? (
        <p
          id={listId}
          className="m-0 w-full rounded-lg border border-dashed border-border px-3 py-2.5 text-center text-[12.5px] leading-[18px] text-muted-foreground"
        >
          No actions set
        </p>
      ) : (
        <ul id={listId} aria-label="Actions" className="m-0 grid w-full list-none gap-px border-t border-border p-0 pt-2">
          {BUTTON_GESTURES.map((gesture) => {
            const binding = actionMap.get(gesture);
            const ran = runTimes[gesture];
            return (
              <li
                key={gesture}
                ref={(node) => {
                  if (node) rowRefs.current.set(gesture, node);
                  else rowRefs.current.delete(gesture);
                }}
                className="grid h-7 min-w-0 grid-cols-[28px_12px_minmax(0,1fr)_72px] items-center gap-2 rounded-lg px-2 text-[13px] leading-5"
              >
                <GestureGlyph gesture={gesture} className={binding ? "text-foreground/70" : "text-muted-foreground/60"} />
                <span
                  ref={(node) => {
                    if (node) arrowRefs.current.set(gesture, node);
                    else arrowRefs.current.delete(gesture);
                  }}
                  aria-hidden="true"
                  className="grid place-items-center text-muted-foreground"
                >
                  <HomeIcon name="chevron-right" size={12} />
                </span>
                <span className={cn("truncate", binding ? "text-foreground" : "text-muted-foreground")}>
                  <span className="sr-only">{GESTURE_NAMES[gesture]}: </span>
                  {binding ? binding.label : "Not set"}
                </span>
                <span className="text-right font-mono text-[11.5px] leading-5 whitespace-nowrap text-muted-foreground tabular-nums">
                  {binding && nowMs !== null ? (
                    ran !== null ? (
                      relative(ran)
                    ) : (
                      <>
                        <span aria-hidden="true">–</span>
                        <span className="sr-only">not run yet</span>
                      </>
                    )
                  ) : null}
                </span>
              </li>
            );
          })}
        </ul>
      )}

      <p aria-live="polite" className="sr-only">
        {announcement}
      </p>
    </div>
  );
}

/** The gesture as the timeline draws it: dots for short presses, a dash for a long one. */
function GestureGlyph({ gesture, className }: { gesture: ButtonGesture; className?: string }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 28 8" fill="currentColor" className={cn("h-2 w-7", className)}>
      {gesture === "long" ? (
        <rect x="4" y="1.75" width="20" height="4.5" rx="2.25" />
      ) : (
        GLYPH_DOTS[gesture].map((cx) => <circle key={cx} cx={cx} cy="4" r="2.25" />)
      )}
    </svg>
  );
}

/* Constants ------------------------------------------------------------------------------------------- */

const BUTTON_GESTURES: readonly ButtonGesture[] = ["single", "double", "triple", "long"];

const GESTURE_NAMES: Record<ButtonGesture, string> = {
  single: "Single press",
  double: "Double press",
  triple: "Triple press",
  long: "Long press",
};

/** Roll direction of the caption: forward through single, double, triple and long. */
const GESTURE_ORDER: Record<ButtonGesture, number> = { single: 0, double: 1, triple: 2, long: 3 };

const GLYPH_DOTS: Record<Exclude<ButtonGesture, "long">, readonly number[]> = {
  single: [14],
  double: [9.5, 18.5],
  triple: [5, 14, 23],
};

const IDLE_CAPTION = "Press, double-press or hold";

/** The sample actions shown while `bindings` is undefined. */
const DEMO_BINDINGS: readonly ButtonBinding[] = [
  { gesture: "single", label: "Toggle hall light" },
  { gesture: "double", label: "All lights off" },
  { gesture: "triple", label: "Night scene" },
  { gesture: "long", label: "Dim up" },
];

/** How long ago, in seconds, each sample action last ran, counted from the first clock reading after mount. */
const DEMO_RUN_SECONDS: Partial<Record<ButtonGesture, number>> = {
  single: 2 * 60,
  double: 3 * 3600 + 20 * 60,
  long: 26 * 3600,
};

const BUTTON_COLORS = {
  accent: ["--lumesec", "#6219f3"],
  glint: ["--lumesec-glint", "#c9bdff"],
  shine: ["--lumesec-shine", "#3f12b0"],
  muted: ["--muted-foreground", "#71717b"],
} as const satisfies Record<string, ColorToken>;

const MINUTE_MS = 60000;

/** Keeps the `Last press` line its height before mount, and makes a repeated announcement new. */
const NO_BREAK_SPACE = String.fromCharCode(0xa0);

// Timeline geometry in CSS px and timing in ms
/** Scroll speed of the open timeline: 120 px/s. */
const SPEED = 0.12;
const BASE_PITCH = 4;
const BASE_DOT = 1.5;
const BASE_ALPHA = 0.2;
/** Distance of the record head from the right edge. */
const ANCHOR_INSET = 14;
const HEAD_HALF_HEIGHT = 7;
/** Width over which marks and the baseline fade in from the left edge. */
const EDGE_FADE = 22;
const MARK_RADIUS = 3;
/** Spacing of the dots in a decoded glyph. */
const GROUP_GAP = 16;
/** Length of the dash in a decoded long press (between the cap centres). */
const LONG_DASH = 36;
/** A hold starts drawing its dash after this long, so a tap stays a dot. */
const DASH_DELAY_MS = 90;
const DASH_FULL_MS = 220;
const POP_MS = 160;
const SWEEP_MS = 260;
/** How far past the glyph the sweep starts and ends. */
const SWEEP_MARGIN = 14;
/** Width (standard deviation) of the sweep's highlight on the marks. */
const SWEEP_WIDTH = 9;
const LONG_FLASH_MS = 320;
/** The decoded glyph stays in the accent this long, then fades to grey. */
const IDLE_MS = 2200;
/** Half-lives in seconds. */
const FADE_HALF_LIFE = 0.06;
const VIVID_HALF_LIFE = 0.16;
/** The glyph springs together a little under-damped. */
const GROUP_STIFFNESS = 300;
const GROUP_DAMPING = 0.8;

const SPARK_COUNT = 10;
const SPARK_OPTIONS: SparkOptions = { speed: [70, 170], life: [0.35, 0.8], size: [1.5, 2.5], drag: 3, jitter: 2 };

const RING_RADIUS = 62;
const RING_LENGTH = 2 * Math.PI * RING_RADIUS;

const PRESS_KEYFRAMES: Keyframe[] = [{ transform: "scale(1)" }, { transform: "scale(.94)" }];
const RELEASE_KEYFRAMES: Keyframe[] = [{ transform: "scale(.94)" }, { transform: "scale(1)" }];
const LED_ON_KEYFRAMES: Keyframe[] = [{ opacity: 0 }, { opacity: 1 }];
const LED_OFF_KEYFRAMES: Keyframe[] = [{ opacity: 1 }, { opacity: 0 }];
const RING_KEYFRAMES: Keyframe[] = [{ strokeDashoffset: `${RING_LENGTH}px` }, { strokeDashoffset: "0px" }];
const ROW_FLASH_KEYFRAMES: Keyframe[] = [
  { backgroundColor: "color-mix(in srgb, var(--lumesec) 12%, transparent)" },
  { backgroundColor: "color-mix(in srgb, var(--lumesec) 0%, transparent)" },
];
const ARROW_NUDGE_KEYFRAMES: Keyframe[] = [
  { transform: "translateX(0)", color: "var(--lumesec)" },
  { transform: "translateX(3px)", color: "var(--lumesec)", offset: 0.35 },
  { transform: "translateX(0)", color: "var(--muted-foreground)" },
];
const CAPTION_REPEAT_KEYFRAMES: Keyframe[] = [
  { opacity: 0.35, transform: "translateY(3px)" },
  { opacity: 1, transform: "translateY(0)" },
];

/* State ----------------------------------------------------------------------------------------------- */

type PressState = "idle" | "held" | "long" | "ignored";

type HoldSource = "pointer" | "key";

interface DecodedGesture {
  gesture: ButtonGesture;
  /** Counts decodes, so a repeat of the same gesture is a new value. */
  seq: number;
  direction: 1 | -1;
  /** The same gesture as the one before. */
  repeat: boolean;
  bound: boolean;
}

interface PressAnimations {
  button: Animation | null;
  led: Animation | null;
  ring: Animation | null;
}

interface Spring {
  position: number;
  velocity: number;
}

/** One press on the timeline. Times are `clockNow()` ms. */
interface Mark {
  down: number;
  up: number | null;
  long: boolean;
  /** When the press became long, or -1. */
  longAt: number;
  /** Dropped from the gesture: it fades out where it is. */
  ignored: boolean;
  /** Position in the decoded glyph, or -1. */
  slot: number;
  /** Centre of the press dot (the dash's left cap). */
  x: Spring;
  /** Dash length from the dot to the right cap centre. */
  length: Spring;
  alpha: number;
}

/** Everything the gesture logic and the animation loop mutate. Lives in a ref, never in React state. */
interface Engine {
  /** `open` while presses are being collected, `rest` once decoded (or before the first press). */
  phase: "open" | "rest";
  marks: Mark[];
  held: Mark | null;
  heldBy: HoldSource | null;
  pointerId: number;
  heldKey: string;
  /** Short presses in the open gesture. */
  shorts: number;
  /** Number of marks in the decoded glyph. */
  group: number;
  /** When the last decode happened, or -1. */
  sweepStart: number;
  /** Whether the last decode's sparks have been emitted (or skipped). */
  sparked: boolean;
  /** Whether the last decoded gesture has an action. */
  bound: boolean;
  /** Whether the idle fade has started. */
  fading: boolean;
  /** 1: the glyph is in the accent; 0: it is grey. */
  vivid: number;
  /** Baseline offset in px, 0 to BASE_PITCH. */
  scroll: number;
  sparks: Sparks;
  fxDirty: boolean;
}

interface MarkScene {
  cy: number;
  now: number;
  open: boolean;
  reduced: boolean;
  dark: boolean;
  held: Mark | null;
  accent: RGB;
  muted: RGB;
  /** The highlight the sweep and the long-press flash push the marks toward. */
  hot: RGB;
  /** Glow colour: the glint on dark themes, the accent on light ones. */
  glow: RGB;
  /** Colour of a decoded glyph, between grey and the accent by `vivid`. */
  rest: RGB;
  vivid: number;
  sweepX: number;
  sweepStrength: number;
}

function createEngine(): Engine {
  return {
    phase: "rest",
    marks: [],
    held: null,
    heldBy: null,
    pointerId: -1,
    heldKey: "",
    shorts: 0,
    group: 0,
    sweepStart: -1,
    sparked: true,
    bound: false,
    fading: true,
    vivid: 0,
    scroll: 0,
    sparks: new Sparks(),
    fxDirty: false,
  };
}

function createMark(down: number, x: number): Mark {
  return {
    down,
    up: null,
    long: false,
    longAt: -1,
    ignored: false,
    slot: -1,
    x: { position: x, velocity: 0 },
    length: { position: 0, velocity: 0 },
    alpha: 1,
  };
}

/* Helpers --------------------------------------------------------------------------------------------- */

function gestureForCount(count: number): ButtonGesture {
  if (count >= 3) return "triple";
  return count === 2 ? "double" : "single";
}

function mapBindings(list: readonly ButtonBinding[]) {
  const map = new Map<ButtonGesture, ButtonBinding>();
  for (const binding of list) {
    if (!map.has(binding.gesture)) map.set(binding.gesture, binding);
  }
  return map;
}

function toEpoch(time: Date | number | undefined): number | null {
  if (time === undefined) return null;
  const value = typeof time === "number" ? time : time.getTime();
  return Number.isFinite(value) ? value : null;
}

function latestOf(values: readonly (number | null | undefined)[]): number | null {
  let latest: number | null = null;
  for (const value of values) {
    if (value !== null && value !== undefined && Number.isFinite(value) && (latest === null || value > latest)) latest = value;
  }
  return latest;
}

function play(element: Element | null | undefined, keyframes: Keyframe[], options: KeyframeAnimationOptions): Animation | null {
  return element && typeof element.animate === "function" ? element.animate(keyframes, options) : null;
}

/** Left cap centre of a mark in the decoded glyph, centred on the timeline. */
function groupX(slot: number, count: number, long: boolean, width: number) {
  if (long) return width / 2 - LONG_DASH / 2;
  return width / 2 + (Math.max(0, slot) - (count - 1) / 2) * GROUP_GAP;
}

/** One spring step toward `target`. Returns whether it is still moving (snaps to the target once settled). */
function settleSpring(spring: Spring, target: number, delta: number) {
  springStep(spring, target, delta, GROUP_STIFFNESS, GROUP_DAMPING);
  if (Math.abs(spring.position - target) < 0.05 && Math.abs(spring.velocity) < 0.5) {
    snapSpring(spring, target);
    return false;
  }
  return true;
}

function snapSpring(spring: Spring, target: number) {
  spring.position = target;
  spring.velocity = 0;
}

/** Horizontal extent of the marks still in the gesture. */
function markBounds(marks: readonly Mark[]) {
  let left = Infinity;
  let right = -Infinity;
  for (const mark of marks) {
    if (mark.ignored) continue;
    left = Math.min(left, mark.x.position - MARK_RADIUS);
    right = Math.max(right, mark.x.position + Math.max(0, mark.length.position) + MARK_RADIUS);
  }
  return left <= right ? { left, right } : { left: 0, right: 0 };
}

/** The dot pops in: scale 0 to 1.2 to 1 over POP_MS. */
function popScale(age: number) {
  if (age >= POP_MS) return 1;
  const t = clamp(age / POP_MS, 0, 1);
  return t < 0.6 ? 1.2 * easeOutCubic(t / 0.6) : 1.2 - 0.2 * smoothstep(0.6, 1, t);
}

/** The dotted baseline up to the record head. It fades in from the left edge. */
function drawBaseline(context: CanvasRenderingContext2D, color: RGB, anchorX: number, cy: number, scroll: number, dpr: number) {
  context.fillStyle = rgba(color);
  for (let x = BASE_PITCH / 2 - scroll; x < anchorX - 3; x += BASE_PITCH) {
    const alpha = BASE_ALPHA * smoothstep(0, EDGE_FADE, x);
    if (alpha < 0.01) continue;
    context.globalAlpha = alpha;
    context.fillRect(snap(x - BASE_DOT / 2, dpr), cy - BASE_DOT / 2, BASE_DOT, BASE_DOT);
  }
  context.globalAlpha = 1;
}

function drawMark(context: CanvasRenderingContext2D, mark: Mark, scene: MarkScene) {
  const x = mark.x.position;
  const length = Math.max(0, mark.length.position);
  let alpha = mark.alpha * smoothstep(-MARK_RADIUS, EDGE_FADE, x + length);
  if (alpha < 0.01) return;
  const open = scene.open && !mark.ignored;

  let color: RGB;
  if (mark.ignored) {
    color = scene.muted;
    alpha *= 0.6;
  } else if (open) {
    color = scene.accent;
  } else {
    color = scene.rest;
    alpha *= 0.55 + 0.45 * scene.vivid;
  }

  // the decode sweep and the moment a hold becomes long push the mark toward the highlight
  let heat = 0;
  if (scene.sweepStrength > 0) {
    const distance = scene.sweepX < x ? x - scene.sweepX : scene.sweepX > x + length ? scene.sweepX - x - length : 0;
    heat += Math.exp(-(distance * distance) / (2 * SWEEP_WIDTH * SWEEP_WIDTH)) * scene.sweepStrength;
  }
  if (mark.longAt >= 0 && !scene.reduced) heat += Math.exp(-Math.max(0, scene.now - mark.longAt) / 110);
  heat = clamp(heat, 0, 1);
  const lit = heat > 0 ? mixRgb(color, scene.hot, heat * 0.8) : color;
  const litAlpha = clamp(alpha + heat * 0.3, 0, 1);

  if (length > 0.5) {
    // while a hold is still short of long, its dash is grey: it may yet be a tap
    const pending = open && !mark.long;
    context.globalAlpha = pending ? alpha * 0.5 : litAlpha;
    context.fillStyle = rgba(pending ? scene.muted : lit);
    roundRectPath(context, x - MARK_RADIUS, scene.cy - MARK_RADIUS, length + MARK_RADIUS * 2, MARK_RADIUS * 2, MARK_RADIUS);
    context.fill();
  }

  const scale = scene.reduced || mark.ignored ? 1 : popScale(scene.now - mark.down);
  if (scale > 0.01) {
    context.globalAlpha = litAlpha;
    context.fillStyle = rgba(lit);
    context.beginPath();
    context.arc(x, scene.cy, MARK_RADIUS * scale, 0, TAU);
    context.fill();
  }

  // the head of a long press while it is held
  if (mark === scene.held && mark.long && !mark.ignored) {
    const headX = x + length;
    if (!scene.reduced) withLight(context, scene.dark, () => drawGlow(context, scene.glow, headX, scene.cy, 10, 0.6 * alpha));
    context.globalAlpha = alpha;
    context.fillStyle = rgba(scene.hot);
    context.beginPath();
    context.arc(headX, scene.cy, 2, 0, TAU);
    context.fill();
  }
  context.globalAlpha = 1;
}

/** The current time in ms, for the animation loop and event handlers (never read during render). */
function clockNow() {
  return performance.now();
}

/** Wall-clock time in ms, for timestamps set in event handlers (never read during render). */
function wallNow() {
  return Date.now();
}
