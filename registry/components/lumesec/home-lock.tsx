"use client";

import * as React from "react";

import { roundRectPath, useCanvas, type CanvasSurface } from "@/lib/lumesec/canvas";
import { usePalette, type ColorToken, type Palette } from "@/lib/lumesec/color";
import {
  approach,
  BatteryChip,
  createLattice,
  DotBatch,
  drawGlow,
  finiteOr,
  formatCountdown,
  FX_BLEED,
  HOME_CARD,
  HOME_FOCUS_RING,
  HOME_FX_CANVAS,
  RollDigits,
  StatusChip,
  withLight,
  type Lattice,
} from "@/lib/lumesec/home";
import { clamp, hash, mixRgb, rgba, smoothstep, type RGB } from "@/lib/lumesec/math";
import { prefersReducedMotion, shake, springStep, useAnimationLoop, useReducedMotion } from "@/lib/lumesec/motion";
import { RollText } from "@/lib/lumesec/roll-text";
import { Sparks, type SparkOptions } from "@/lib/lumesec/sparks";
import { useControllableState } from "@/lib/lumesec/use-controllable-state";
import { cn } from "@/lib/utils";

/** Whether the bolt is thrown into the frame (`locked`) or pulled back into the door (`unlocked`). */
export type LockState = "locked" | "unlocked";

/** Props of `HomeLock`. */
export interface HomeLockProps extends Omit<React.ComponentProps<"div">, "defaultValue"> {
  /** Controlled state: `"locked" | "unlocked"`. Use with `onValueChange`. */
  value?: LockState;
  /** Initial state when uncontrolled. Default `"locked"`. */
  defaultValue?: LockState;
  /** Called when the lock locks or unlocks, including auto-lock. */
  onValueChange?: (value: LockState) => void;
  /** The bolt is stuck: it stops halfway, the strike shows the jam and every change is blocked. Default false. */
  jammed?: boolean;
  /** Door contact state. An open door blocks locking and pauses auto-lock. Default false. */
  doorOpen?: boolean;
  /**
   * Locks again this many seconds after unlocking, counted while the door is closed. Opening the door pauses the
   * count and closing it starts it over. 0 turns auto-lock off. Default 30.
   */
  autoLockSeconds?: number;
  /** Requires a press and hold to unlock; a single press always locks. Default true. */
  holdToUnlock?: boolean;
  /** How long the hold to unlock takes, in milliseconds (150 to 5000). Default 700. */
  holdMs?: number;
  /** Battery level in percent. `null` hides the chip. Default 82. */
  battery?: number | null;
  /** The door's name: the heading and the switch's accessible name. Default "Front door". */
  label?: string;
  /** Dims the button and ignores input. Auto-lock keeps running. Default false. */
  disabled?: boolean;
}

/**
 * A smart door lock drawn as a top-down section through the door edge and its frame. The bolt rides a stiff spring
 * behind a motor target: locking throws it across the gap into the strike pocket, where it overshoots against the
 * bottom of the pocket. At that moment a shock ring runs through the frame's dot lattice, sparks fly out past the
 * card and the card pops. While locked, the frame around the strike keeps a dithered accent seal.
 *
 * Unlocking takes a press and hold on the round button: the bolt pulls back with the hold (stiff for the first
 * 15 %) while a ring around the button fills. Letting go early springs the bolt home. After unlocking, the ring
 * drains clockwise to the automatic lock while the countdown rolls down. An open door refuses to lock and pauses
 * the countdown; a jam stops the bolt halfway with red static around the strike and blocks every change.
 *
 * @example
 * <HomeLock label="Back door" value={state} onValueChange={setState} doorOpen={contactOpen} autoLockSeconds={60} />
 */
export function HomeLock({
  value,
  defaultValue = "locked",
  onValueChange,
  jammed = false,
  doorOpen = false,
  autoLockSeconds = 30,
  holdToUnlock = true,
  holdMs = 700,
  battery = 82,
  label = "Front door",
  disabled = false,
  className,
  ref,
  ...props
}: HomeLockProps) {
  const [state, setValue] = useControllableState<LockState>({
    value,
    defaultValue: defaultValue === "unlocked" ? "unlocked" : "locked",
    onChange: onValueChange,
  });
  const locked = state !== "unlocked";
  const reducedMotion = useReducedMotion();
  const autoLock = finiteOr(autoLockSeconds, 30, 0, MAX_AUTO_LOCK_SECONDS);
  const holdDuration = finiteOr(holdMs, 700, 150, 5000);
  const batteryLevel = battery === null ? null : finiteOr(battery, 82, 0, 100);

  // "Locking" lasts from the change until the bolt hits the strike; the loop reports the hit.
  const [prevLocked, setPrevLocked] = React.useState(locked);
  const [prevJammed, setPrevJammed] = React.useState(jammed);
  const [landing, setLanding] = React.useState(false);
  const [autoLocked, setAutoLocked] = React.useState(false);
  const [announcement, setAnnouncement] = React.useState({ text: "", key: 0 });
  if (prevLocked !== locked || prevJammed !== jammed) {
    const thrown = locked && !prevLocked;
    // clearing a jam on a locked door finishes the throw, so it lands like a lock
    const freed = prevJammed && !jammed && locked;
    setPrevLocked(locked);
    setPrevJammed(jammed);
    setLanding((thrown || freed) && !jammed && !doorOpen && !reducedMotion);
    if (prevLocked !== locked) {
      const text = locked ? (autoLocked ? `${label} locked automatically.` : `${label} locked.`) : `${label} unlocked.`;
      setAnnouncement((previous) => ({ text, key: previous.key + 1 }));
      setAutoLocked(false);
    }
  }

  // Auto-lock: runs while unlocked with the door closed, and starts over whenever it starts again.
  const autoLockOn = autoLock > 0;
  const countdownActive = !locked && autoLockOn && !doorOpen && !jammed;
  const countdownKey = countdownActive ? autoLock : -1;
  const [countdownFor, setCountdownFor] = React.useState(countdownKey);
  const [secondsLeft, setSecondsLeft] = React.useState(() => Math.ceil(autoLock));
  if (countdownFor !== countdownKey) {
    setCountdownFor(countdownKey);
    setSecondsLeft(Math.ceil(autoLock));
  }

  /** Serial of the hold in progress, or 0. */
  const [hold, setHold] = React.useState(0);
  /** Counts refused lock attempts; the "Close the door first" note shows while it is not 0. */
  const [refusal, setRefusal] = React.useState(0);

  const status: LockStatus = jammed ? "jammed" : landing ? "locking" : locked ? "locked" : "unlocked";
  const [roll, setRoll] = React.useState<{ status: LockStatus; direction: 1 | -1 }>({ status, direction: 1 });
  if (roll.status !== status) setRoll({ status, direction: STATUS_RANK[status] >= STATUS_RANK[roll.status] ? 1 : -1 });

  const labelId = React.useId();
  const hintId = React.useId();
  const rootRef = React.useRef<HTMLDivElement>(null);
  const buttonRef = React.useRef<HTMLButtonElement>(null);
  const stageRef = React.useRef<HTMLCanvasElement>(null);
  const effectsRef = React.useRef<HTMLCanvasElement>(null);
  const ringRef = React.useRef<SVGCircleElement>(null);
  const motion = React.useRef(createMotion(locked, doorOpen, jammed));
  const section = React.useRef<SectionLayout | null>(null);
  const batchRef = React.useRef<DotBatch | null>(null);
  /** The pointer that holds the button, the key that holds it, and when a key last pressed it. */
  const pointerHold = React.useRef<number | null>(null);
  const keyHold = React.useRef<string | null>(null);
  const keyAt = React.useRef(-Infinity);
  const holdSerial = React.useRef(0);
  /** A jam that is there from the start shows steady, without the static and the shake. */
  const jamSeen = React.useRef(jammed);

  React.useImperativeHandle(ref, () => rootRef.current!);

  const loop = useAnimationLoop(rootRef, step);
  const colors = usePalette(rootRef, LOCK_COLORS, () => {
    motion.current.dirty = true;
    loop.kick();
  });
  const stage = useCanvas(stageRef, (surface) => {
    section.current = buildSection(surface.width, surface.height);
    motion.current.dirty = true;
    loop.kick();
  });
  const effects = useCanvas(effectsRef, () => loop.kick());

  // The loop reads the props through the motion state; a change repaints the section.
  React.useEffect(() => {
    const m = motion.current;
    const changed = m.locked !== locked || m.jammed !== jammed || m.doorOpen !== doorOpen || m.landing !== landing;
    m.locked = locked;
    m.jammed = jammed;
    m.doorOpen = doorOpen;
    m.landing = landing;
    m.disabled = disabled;
    if ((jammed || disabled) && m.holdStart > 0) {
      // a jam or `disabled` during a hold drops it; the bolt goes back to where the state says
      m.holdStart = 0;
      m.snap = true;
      loop.kick();
    }
    if (changed) {
      m.dirty = true;
      loop.kick();
    }
  });

  // A new jam: the static starts, the bolt trembles and the card shakes.
  React.useEffect(() => {
    if (!jammed) {
      jamSeen.current = false;
      return;
    }
    if (jamSeen.current) return;
    jamSeen.current = true;
    const m = motion.current;
    m.jamStart = performance.now();
    m.dirty = true;
    shake(rootRef.current);
    loop.kick();
  }, [jammed, loop]);

  React.useEffect(() => {
    motion.current.dirty = true;
    loop.kick();
  }, [reducedMotion, loop]);

  // If the bolt never reports the hit (the card is off screen), "Locking" still ends.
  React.useEffect(() => {
    if (!landing) return;
    const timer = window.setTimeout(() => setLanding(false), LANDING_TIMEOUT_MS);
    return () => window.clearTimeout(timer);
  }, [landing]);

  // The countdown is a timer, not the animation loop, so the door also locks while the card is off screen.
  React.useEffect(() => {
    if (!countdownActive) return;
    const m = motion.current;
    const deadline = performance.now() + autoLock * 1000;
    m.deadline = deadline;
    m.countdownTotal = autoLock;
    loop.kick();
    const timer = window.setInterval(() => {
      const left = deadline - performance.now();
      if (left > 0) {
        setSecondsLeft(Math.ceil(left / 1000 - 1e-6));
        return;
      }
      window.clearInterval(timer);
      m.deadline = 0;
      setSecondsLeft(0);
      setAutoLocked(true);
      setValue("locked");
    }, COUNTDOWN_TICK_MS);
    return () => {
      window.clearInterval(timer);
      if (m.deadline === deadline) m.deadline = 0;
      loop.kick();
    };
  }, [countdownActive, autoLock, setValue, loop]);

  // With reduced motion the ring steps once a second instead of draining continuously.
  React.useEffect(() => {
    loop.kick();
  }, [secondsLeft, loop]);

  React.useEffect(() => {
    if (!refusal) return;
    const timer = window.setTimeout(() => setRefusal(0), REFUSAL_MS);
    return () => window.clearTimeout(timer);
  }, [refusal]);

  const completeHold = React.useCallback(() => {
    const m = motion.current;
    setHold(0);
    if (m.holdStart === 0) return;
    m.holdStart = 0;
    if (m.jammed || m.disabled || !m.locked) {
      m.snap = true;
      loop.kick();
      return;
    }
    // keep the bolt back and the ring full while the change renders and the countdown takes over
    m.locked = false;
    m.ring.start = 0;
    m.ring.end = 1;
    m.ringGrace = performance.now() + RING_GRACE_MS;
    setValue("unlocked");
    loop.kick();
  }, [setValue, loop]);

  React.useEffect(() => {
    if (!hold) return;
    const timer = window.setTimeout(completeHold, holdDuration);
    return () => window.clearTimeout(timer);
  }, [hold, holdDuration, completeHold]);

  const announce = React.useCallback((text: string) => {
    setAnnouncement((previous) => ({ text, key: previous.key + 1 }));
  }, []);

  function step(time: number, delta: number) {
    const m = motion.current;
    const now = time * 1000;
    const reduced = prefersReducedMotion();
    const layout = section.current;

    // The door swings on a soft spring.
    const doorGoal = m.doorOpen ? 1 : 0;
    if (reduced) settle(m.door, doorGoal);
    else springStep(m.door, doorGoal, delta, DOOR_STIFFNESS, DOOR_DAMPING);
    const doorMoving = !isSettled(m.door, doorGoal);
    if (!doorMoving) settle(m.door, doorGoal);

    // The bolt follows a motor target on a stiff, under-damped spring; a hand on the button pulls it directly.
    const holding = m.holdStart > 0 && !m.jammed;
    const holdProgress = holding ? clamp((now - m.holdStart) / m.holdMs, 0, 1) : 0;
    let goal = m.jammed ? JAM_POSITION : m.locked ? 1 : 0;
    if (holding && !reduced) goal = 1 - holdPull(holdProgress);
    if (reduced || holding || m.snap) m.motor = goal;
    else m.motor = moveToward(m.motor, goal, MOTOR_SPEED * delta);
    m.snap = false;
    const bolt = m.bolt;
    if (reduced) settle(bolt, m.motor);
    else {
      springStep(bolt, m.motor, delta, BOLT_STIFFNESS, BOLT_DAMPING);
      // the tip stops at the bottom of the pocket and the tail at the end of the mortise
      const max = layout?.maxPosition ?? 1.08;
      const min = layout?.minPosition ?? -0.06;
      if (bolt.position > max) {
        bolt.position = max;
        if (bolt.velocity > 0) bolt.velocity *= -BOUNCE;
      } else if (bolt.position < min) {
        bolt.position = min;
        if (bolt.velocity < 0) bolt.velocity *= -BOUNCE;
      }
    }
    const boltMoving = m.motor !== goal || !isSettled(bolt, m.motor);
    if (!boltMoving) settle(bolt, m.motor);

    // The hit: the bolt reaches the strike.
    if (bolt.position >= 1 - 0.002) {
      if (m.landing) {
        m.landing = false;
        m.reseat = false;
        land(now, 1, reduced);
        setLanding(false);
      } else if (m.reseat) {
        m.reseat = false;
        land(now, RESEAT_STRENGTH, reduced);
      }
    }
    if (!m.locked) m.reseat = false;

    // The accent seal around the strike grows once the bolt is home.
    const sealGoal = m.locked && !m.landing && !m.jammed && m.door.position < 0.05 ? smoothstep(0.6, 0.98, bolt.position) : 0;
    if (reduced) m.seal = sealGoal;
    else {
      m.seal = approach(m.seal, sealGoal, delta, SEAL_HALF_LIFE);
      if (Math.abs(m.seal - sealGoal) < 0.004) m.seal = sealGoal;
    }
    const sealMoving = m.seal !== sealGoal;

    const shockLive = m.shockStart > 0 && now - m.shockStart < SHOCK_SECONDS * 1000;
    if (!shockLive) m.shockStart = 0;
    const jamElapsed = m.jamStart > 0 ? now - m.jamStart : Number.POSITIVE_INFINITY;
    const staticLive = m.jammed && !reduced && jamElapsed < STATIC_MS;
    const trembleLive = m.jammed && !reduced && jamElapsed < TREMBLE_MS;
    m.staticFrame = staticLive ? Math.floor(Math.max(0, jamElapsed) / STATIC_FRAME_MS) : -1;
    m.tremble = trembleLive ? (Math.floor(Math.max(0, jamElapsed) / TREMBLE_HALF_PERIOD_MS) % 2 === 0 ? 1 : -1) : 0;

    // The ring: hold progress fills it from the top, the auto-lock countdown drains it clockwise.
    const ring = m.ring;
    const countdown = m.deadline > 0 && !m.jammed;
    let ringMoving = false;
    if (holding) {
      ring.start = 0;
      ring.end = holdProgress;
      ring.anchor = 0;
    } else if (countdown) {
      const left = Math.max(0, m.deadline - now) / 1000;
      const shown = reduced ? Math.ceil(left - 1e-6) : left;
      ring.start = 1 - clamp(m.countdownTotal > 0 ? shown / m.countdownTotal : 0, 0, 1);
      ring.end = 1;
      ring.anchor = 1;
    } else if (now >= m.ringGrace && ring.end > ring.start) {
      // nothing to show: the arc shrinks toward the end it hangs from
      if (reduced) ring.end = ring.start;
      else if (ring.anchor === 0) ring.end = approach(ring.end, ring.start, delta, RING_HALF_LIFE);
      else ring.start = approach(ring.start, ring.end, delta, RING_HALF_LIFE);
      if (ring.end - ring.start < 0.003) ring.start = ring.end;
      ringMoving = ring.end > ring.start;
    } else if (now < m.ringGrace) ringMoving = true;
    applyRing(ringRef.current, ring);

    const palette = colors.current;
    if (palette && m.inksFrom !== palette) {
      m.inks = buildInks(palette);
      m.inksFrom = palette;
      m.dirty = true;
    }
    const inks = m.inks;
    const surface = stage.current;
    const canvasAnimating = boltMoving || doorMoving || shockLive || staticLive || trembleLive || sealMoving;
    if (surface && layout && inks && (canvasAnimating || m.dirty || m.wasAnimating)) {
      const batch = (batchRef.current ??= new DotBatch());
      paintSection(surface, layout, inks, m, now, batch);
      m.dirty = false;
      m.wasAnimating = canvasAnimating;
    }
    if (m.effectsLive) {
      const effectsSurface = effects.current;
      m.effectsLive = effectsSurface && layout && inks ? paintEffects(effectsSurface, layout, inks, m, now, delta) : false;
    }

    return canvasAnimating || m.effectsLive || holding || (countdown && !reduced) || ringMoving;
  }

  /** The bolt reached the strike: shock ring, and for a lock also sparks, a flash and the card pop. */
  function land(now: number, strength: number, reduced: boolean) {
    const m = motion.current;
    if (reduced || m.door.position > 0.05) return;
    m.shockStart = now;
    m.shockStrength = strength;
    if (strength < 1) {
      play(buttonRef.current, RESEAT_POP_KEYFRAMES, { duration: 220, easing: "cubic-bezier(.2,.8,.2,1)" });
      return;
    }
    play(rootRef.current, CARD_POP_KEYFRAMES, { duration: 260, easing: "cubic-bezier(.2,.8,.2,1)" });
    const layout = section.current;
    const inks = m.inks;
    if (!layout || !inks) return;
    m.sparks ??= new Sparks();
    m.sparks.add(layout.strikeX + FX_BLEED, layout.centerY + FX_BLEED, SPARK_COUNT, inks.sparks, SPARK_OPTIONS);
    m.glowStart = now;
    m.effectsLive = true;
  }

  function beginHold() {
    const m = motion.current;
    m.holdStart = performance.now();
    m.holdMs = holdDuration;
    m.reseat = false;
    holdSerial.current += 1;
    setHold(holdSerial.current);
    loop.kick();
  }

  /** The hold ends before it completes: the bolt springs home and seats with a small pop. */
  function releaseHold() {
    const m = motion.current;
    setHold(0);
    if (m.holdStart === 0) return;
    m.holdStart = 0;
    if (m.locked && !m.jammed) {
      m.snap = true;
      m.reseat = m.bolt.position < RESEAT_THRESHOLD;
    }
    loop.kick();
  }

  function requestLock() {
    if (doorOpen) {
      shake(rootRef.current);
      setRefusal((count) => count + 1);
      announce("Close the door first.");
      return;
    }
    setValue("locked");
  }

  function refuseJammed() {
    shake(rootRef.current);
    announce(`${label} is jammed. Check the door.`);
  }

  /** A press: lock at once, or start the hold that unlocks. */
  function press(): boolean {
    if (jammed) {
      refuseJammed();
      return false;
    }
    if (!locked) {
      requestLock();
      return false;
    }
    if (!holdToUnlock) {
      setValue("unlocked");
      return false;
    }
    beginHold();
    return true;
  }

  function handlePointerDown(event: React.PointerEvent<HTMLButtonElement>) {
    if (event.button !== 0 || !event.isPrimary || disabled || pointerHold.current !== null) return;
    const button = event.currentTarget;
    button.focus({ preventScroll: true });
    if (!press()) return;
    pointerHold.current = event.pointerId;
    button.setPointerCapture(event.pointerId);
  }

  function handlePointerMove(event: React.PointerEvent<HTMLButtonElement>) {
    if (pointerHold.current !== event.pointerId) return;
    // sliding off the button cancels the hold
    const rect = event.currentTarget.getBoundingClientRect();
    const distance = Math.hypot(event.clientX - (rect.left + rect.width / 2), event.clientY - (rect.top + rect.height / 2));
    if (distance > rect.width / 2 + HOLD_SLOP) endPointerHold(event.currentTarget);
  }

  function handlePointerEnd(event: React.PointerEvent<HTMLButtonElement>) {
    if (pointerHold.current !== event.pointerId) return;
    pointerHold.current = null;
    releaseHold();
  }

  function endPointerHold(button: HTMLButtonElement) {
    const pointerId = pointerHold.current;
    if (pointerId === null) return;
    pointerHold.current = null;
    if (button.hasPointerCapture(pointerId)) button.releasePointerCapture(pointerId);
    releaseHold();
  }

  function handleKeyDown(event: React.KeyboardEvent<HTMLButtonElement>) {
    if (event.key === "Escape" && (keyHold.current !== null || pointerHold.current !== null)) {
      event.preventDefault();
      keyHold.current = null;
      endPointerHold(event.currentTarget);
      releaseHold();
      return;
    }
    if (event.key !== " " && event.key !== "Enter") return;
    // keys act on press and release; the button's own click is suppressed
    event.preventDefault();
    keyAt.current = performance.now();
    if (event.repeat || disabled || keyHold.current !== null || pointerHold.current !== null) return;
    if (press()) keyHold.current = event.key;
  }

  function handleKeyUp(event: React.KeyboardEvent<HTMLButtonElement>) {
    if (event.key !== " " && event.key !== "Enter") return;
    event.preventDefault();
    keyAt.current = performance.now();
    if (keyHold.current !== event.key) return;
    keyHold.current = null;
    releaseHold();
  }

  function handleBlur() {
    if (keyHold.current === null) return;
    keyHold.current = null;
    releaseHold();
  }

  function handleClick(event: React.MouseEvent<HTMLButtonElement>) {
    // Pointer and key presses are handled above. A click with neither (assistive technology) cannot be held, so it
    // toggles at once.
    if (event.detail !== 0 || disabled || performance.now() - keyAt.current < KEY_CLICK_GUARD_MS) return;
    if (jammed) refuseJammed();
    else if (locked) setValue("unlocked");
    else requestLock();
  }

  function handleContextMenu(event: React.MouseEvent<HTMLButtonElement>) {
    // a long press on touch screens would open the context menu in the middle of the hold
    if (hold) event.preventDefault();
  }

  const holdingShown = hold !== 0 && locked && !jammed && !disabled;
  const shackleClosed = locked && !landing;
  const refused = refusal > 0 && doorOpen && !locked && !jammed;
  const countdownText = formatCountdown(secondsLeft);

  let hint: React.ReactNode;
  if (jammed) {
    hint = (
      <StatusChip tone="destructive" dot role="alert">
        Jammed · check the door
      </StatusChip>
    );
  } else if (refused) {
    hint = <span className="font-medium text-[color-mix(in_srgb,var(--lumesec-warning)_78%,var(--foreground))]">Close the door first</span>;
  } else if (holdingShown) {
    hint = "Keep holding";
  } else if (locked) {
    hint = holdToUnlock ? "Hold to unlock" : "Press to unlock";
  } else if (countdownActive) {
    hint = (
      <span className="inline-flex items-baseline gap-1 whitespace-nowrap">
        <span>Locks in</span>
        <RollDigits value={countdownText} direction={-1} className="font-mono text-foreground" />
        <span aria-hidden="true">·</span>
        <span>press to lock</span>
      </span>
    );
  } else if (doorOpen && autoLockOn) {
    hint = "Auto-lock paused · door open";
  } else {
    hint = "Press to lock";
  }

  return (
    <div
      ref={rootRef}
      data-slot="home-lock"
      role="group"
      aria-labelledby={labelId}
      data-state={locked ? "locked" : "unlocked"}
      data-jammed={jammed ? "" : undefined}
      data-door={doorOpen ? "open" : "closed"}
      data-disabled={disabled ? "" : undefined}
      className={cn(
        HOME_CARD,
        "relative grid w-full max-w-[320px] justify-items-center gap-3 p-4 text-foreground [-webkit-tap-highlight-color:transparent]",
        className,
      )}
      {...props}
    >
      <div className="flex w-full items-center justify-between gap-2">
        <span id={labelId} className="min-w-0 truncate text-[13px] leading-5 font-medium">
          {label}
        </span>
        <div className="flex shrink-0 items-center gap-1.5">
          {batteryLevel !== null ? <BatteryChip level={batteryLevel} /> : null}
          <StatusChip tone={doorOpen ? "warning" : "neutral"} dot>
            {doorOpen ? "Door open" : "Door closed"}
          </StatusChip>
        </div>
      </div>

      <div className="relative h-[120px] w-full">
        <canvas ref={stageRef} aria-hidden="true" className="absolute inset-0 block size-full" />
        <span
          aria-hidden="true"
          className="pointer-events-none absolute top-0 left-0 font-mono text-[10px] leading-3 tracking-[0.08em] text-muted-foreground uppercase"
        >
          Door
        </span>
        <span
          aria-hidden="true"
          className="pointer-events-none absolute top-0 right-0 font-mono text-[10px] leading-3 tracking-[0.08em] text-muted-foreground uppercase"
        >
          Frame
        </span>
        <canvas ref={effectsRef} aria-hidden="true" className={cn(HOME_FX_CANVAS, "z-[2]")} />
      </div>

      <div className="relative grid size-[108px] place-items-center">
        <svg aria-hidden="true" viewBox="0 0 108 108" className="pointer-events-none absolute inset-0 size-full -rotate-90 overflow-visible">
          <circle cx="54" cy="54" r="52" fill="none" strokeWidth="1" className="stroke-border" />
          <circle
            ref={ringRef}
            cx="54"
            cy="54"
            r="52"
            fill="none"
            strokeWidth="2"
            strokeLinecap="round"
            pathLength={1}
            strokeDasharray="0 2"
            className="stroke-lumesec opacity-0"
          />
        </svg>
        <button
          ref={buttonRef}
          type="button"
          role="switch"
          aria-checked={locked}
          aria-labelledby={labelId}
          aria-describedby={hintId}
          aria-disabled={jammed || undefined}
          disabled={disabled}
          data-state={locked ? "locked" : "unlocked"}
          data-holding={holdingShown ? "" : undefined}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerEnd}
          onPointerCancel={handlePointerEnd}
          onLostPointerCapture={handlePointerEnd}
          onKeyDown={handleKeyDown}
          onKeyUp={handleKeyUp}
          onBlur={handleBlur}
          onClick={handleClick}
          onContextMenu={handleContextMenu}
          className={cn(
            "relative grid size-24 cursor-pointer touch-none place-items-center rounded-full border p-0 font-[inherit] shadow-[0_8px_20px_-14px_rgb(0_0_0/0.5)] transition-[scale,background-color,border-color,color] duration-200 ease-[cubic-bezier(.2,.8,.2,1)] select-none [-webkit-touch-callout:none] active:scale-[.97] disabled:cursor-not-allowed disabled:opacity-50 data-[holding]:scale-[.96] motion-reduce:transition-none",
            HOME_FOCUS_RING,
            jammed
              ? "border-[color-mix(in_srgb,var(--destructive)_55%,var(--border))] bg-[color-mix(in_srgb,var(--destructive)_6%,var(--card))] text-destructive"
              : shackleClosed
                ? "border-[color-mix(in_srgb,var(--lumesec)_45%,var(--border))] bg-[color-mix(in_srgb,var(--lumesec)_7%,var(--card))] text-lumesec"
                : "border-border bg-card text-foreground hover:border-[color-mix(in_srgb,var(--lumesec)_40%,var(--border))]",
          )}
        >
          <Padlock closed={shackleClosed} strained={holdingShown} />
        </button>
      </div>

      <div className="grid justify-items-center gap-1">
        <p className={cn("m-0 text-[15px] leading-5 font-semibold tracking-[-0.005em]", jammed ? "text-destructive" : "text-foreground")}>
          <RollText text={STATUS_TEXT[status]} direction={roll.direction} reserve={STATUS_RESERVE} className="justify-items-center" />
        </p>
        <div id={hintId} className="flex h-[22px] items-center justify-center text-[12px] leading-4 text-muted-foreground">
          {hint}
        </div>
      </div>

      <span role="status" className="sr-only">
        <span key={announcement.key}>{announcement.text}</span>
      </span>
    </div>
  );
}

/** The padlock glyph: the shackle lifts and swings open around its right leg when unlocked. */
function Padlock({ closed, strained }: { closed: boolean; strained: boolean }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.6}
      strokeLinecap="round"
      strokeLinejoin="round"
      className="size-[30px] overflow-visible"
    >
      <path
        d="M8.5 11V8a3.5 3.5 0 0 1 7 0v3"
        className={cn(
          "origin-[15.5px_11px] transition-transform duration-200 ease-[cubic-bezier(.3,1.4,.5,1)] motion-reduce:transition-none",
          !closed ? "[transform:translateY(-3px)_rotate(14deg)]" : strained ? "[transform:translateY(-1px)]" : "",
        )}
      />
      <rect x="5.5" y="11" width="13" height="9.5" rx="2.5" />
      <path d="M12 14.6v2.2" />
    </svg>
  );
}

/* Constants ------------------------------------------------------------------------------------------- */

type LockStatus = "unlocked" | "locking" | "locked" | "jammed";

const STATUS_TEXT: Record<LockStatus, string> = {
  unlocked: "Unlocked",
  locking: "Locking",
  locked: "Locked",
  jammed: "Jammed",
};

/** Rolling up means toward locked. */
const STATUS_RANK: Record<LockStatus, number> = { unlocked: 0, locking: 1, locked: 2, jammed: 3 };
const STATUS_RESERVE: readonly string[] = Object.values(STATUS_TEXT);

const MAX_AUTO_LOCK_SECONDS = 86_400;
const COUNTDOWN_TICK_MS = 250;
const REFUSAL_MS = 2400;
const LANDING_TIMEOUT_MS = 900;
/** A click this soon after one of our own key presses comes from that key, not from assistive technology. */
const KEY_CLICK_GUARD_MS = 600;
/** How far past its edge the pointer may slide before a hold is cancelled, in CSS px. */
const HOLD_SLOP = 24;
/** The first share of a hold barely moves the bolt, like a latch that resists before it gives. */
const HOLD_RESISTANCE = 0.15;
const HOLD_RESISTANCE_PULL = 0.04;

// Section geometry, in CSS px
const BOLT_WIDTH = 52;
const BOLT_HEIGHT = 14;
const BOLT_RADIUS = 2.5;
const BOLT_ALPHA = 0.85;
const POCKET_DEPTH = 34;
const POCKET_HEIGHT = 16;
const PLATE_EXTENT = 14;
/** The bolt's tip stays this far inside the door edge when retracted and this far short of the pocket's bottom when locked. */
const TIP_CLEARANCE = 4;
/** Room behind the retracted bolt's tail, at the end of the mortise. */
const TAIL_ROOM = 3;
const DOOR_THICKNESS = 52;
/** How far the door edge swings away from the frame when the door opens. */
const DOOR_SWING_X = -6;
const DOOR_SWING_Y = 22;
const DOT_PITCH = 4;
const DOT_SIZE = 1.75;
const DOT_ALPHA = 0.28;
/** Dots keep this distance from every outline. */
const DOT_MARGIN = 2.5;
const OUTLINE_ALPHA = 0.45;
const PLATE_ALPHA = 0.6;

// Motion
const BOLT_STIFFNESS = 520;
const BOLT_DAMPING = 0.55;
/** The motor throws the bolt its full travel in 0.3 s; the spring adds the overshoot. */
const MOTOR_SPEED = 1 / 0.3;
/** Share of its speed the bolt keeps when it bounces off the bottom of the pocket or the end of the mortise. */
const BOUNCE = 0.3;
const DOOR_STIFFNESS = 140;
const DOOR_DAMPING = 0.78;
const JAM_POSITION = 0.5;
/** A hold released before the bolt had moved this far back does not reseat it with a pop. */
const RESEAT_THRESHOLD = 0.985;
const RESEAT_STRENGTH = 0.45;
const SEAL_HALF_LIFE = 0.12;
const RING_HALF_LIFE = 0.06;
const RING_GRACE_MS = 220;

// The lock's shock ring
const SHOCK_SPEED = 340;
const SHOCK_BAND = 5;
const SHOCK_WAKE = 16;
const SHOCK_WAKE_LEVEL = 0.35;
const SHOCK_REACH = 120;
const SHOCK_SECONDS = 0.5;
/** The door edge takes a share of the shock through the bolt. */
const DOOR_SHOCK = 0.4;
const GLOW_SECONDS = 0.35;
const GLOW_RADIUS = 26;
const SPARK_COUNT = 16;
const SPARK_OPTIONS: SparkOptions = {
  angle: 0,
  spread: 1.2,
  speed: [140, 420],
  life: [0.35, 0.85],
  drag: 3,
  size: [1.5, 2.5],
  jitter: 3,
};

// The accent seal around a locked strike
const HALO_INNER = 8;
const HALO_SPAN = 34;
const HALO_DENSITY = 0.9;

// Jam
const STATIC_MS = 1400;
const STATIC_FRAME_MS = 1000 / 30;
const STATIC_DENSITY = 0.7;
const TREMBLE_MS = 600;
/** ±1 px at 30 Hz: the sign flips every half period. */
const TREMBLE_HALF_PERIOD_MS = 1000 / 60;
const JAM_RADIUS = 36;
const JAM_DENSITY = 0.42;

const LOCK_COLORS = {
  foreground: ["--foreground", "#09090b"],
  muted: ["--muted-foreground", "#71717b"],
  card: ["--card", "#ffffff"],
  accent: ["--lumesec", "#6219f3"],
  glint: ["--lumesec-glint", "#c9bdff"],
  shine: ["--lumesec-shine", "#3f12b0"],
  destructive: ["--destructive", "#e5484d"],
} as const satisfies Record<string, ColorToken>;

type LockPalette = Palette<keyof typeof LOCK_COLORS>;

const CARD_POP_KEYFRAMES: Keyframe[] = [{ transform: "scale(.98)" }, { transform: "scale(1.01)", offset: 0.45 }, { transform: "scale(1)" }];
const RESEAT_POP_KEYFRAMES: Keyframe[] = [{ transform: "scale(.96)" }, { transform: "scale(1.02)", offset: 0.5 }, { transform: "scale(1)" }];

/** Scratch colour for the dot loop, so a frame allocates nothing per dot. */
const MIX: RGB = [0, 0, 0];

/* Motion state ---------------------------------------------------------------------------------------- */

interface Spring {
  position: number;
  velocity: number;
}

/** The arc of the ring around the button, as shares of the circle from the top, clockwise. */
interface RingArc {
  start: number;
  end: number;
  /** Which end an emptying arc keeps: 0 the start (after a hold), 1 the end (after a countdown). */
  anchor: 0 | 1;
  /** The dash last written to the element, to skip unchanged writes. */
  applied: string;
}

interface LockInks {
  dot: RGB;
  outline: RGB;
  foreground: RGB;
  highlight: RGB;
  highlightAlpha: number;
  accent: RGB;
  shine: RGB;
  destructive: RGB;
  glow: RGB;
  glowAlpha: number;
  sparks: RGB[];
  dark: boolean;
}

/** Everything the animation loop mutates. Lives in a ref, never in React state. */
interface LockMotion {
  locked: boolean;
  jammed: boolean;
  doorOpen: boolean;
  disabled: boolean;
  /** The lock was thrown and the bolt has not hit the strike yet. */
  landing: boolean;
  /** A released hold: the bolt seats again with a small pop when it gets home. */
  reseat: boolean;
  /** Bolt position: 0 retracted into the door, 1 locked in the pocket. */
  bolt: Spring;
  /** Where the motor has driven the bolt's target so far. */
  motor: number;
  /** Jump the motor to its goal on the next frame (a hand lets go). */
  snap: boolean;
  /** Door openness, 0 closed to 1 open. */
  door: Spring;
  /** `performance.now()` when the current hold started, or 0. */
  holdStart: number;
  holdMs: number;
  /** `performance.now()` when auto-lock fires, or 0. */
  deadline: number;
  countdownTotal: number;
  ring: RingArc;
  /** Until this time the ring keeps its arc while the countdown takes over from a completed hold. */
  ringGrace: number;
  /** The accent seal around the strike, 0 to 1. */
  seal: number;
  shockStart: number;
  shockStrength: number;
  /** `performance.now()` of a jam that started while mounted, or 0 for a jam present from the start. */
  jamStart: number;
  /** Frame of the jam static at 30 fps, or -1 when the static is over. */
  staticFrame: number;
  /** The bolt's tremble offset in px. */
  tremble: number;
  glowStart: number;
  sparks: Sparks | null;
  effectsLive: boolean;
  inks: LockInks | null;
  inksFrom: LockPalette | null;
  /** The section needs a repaint (resize, theme, props). */
  dirty: boolean;
  /** The last paint was mid-animation, so the settled frame still needs painting. */
  wasAnimating: boolean;
}

function createMotion(locked: boolean, doorOpen: boolean, jammed: boolean): LockMotion {
  const position = jammed ? JAM_POSITION : locked ? 1 : 0;
  return {
    locked,
    jammed,
    doorOpen,
    disabled: false,
    landing: false,
    reseat: false,
    bolt: { position, velocity: 0 },
    motor: position,
    snap: false,
    door: { position: doorOpen ? 1 : 0, velocity: 0 },
    holdStart: 0,
    holdMs: 700,
    deadline: 0,
    countdownTotal: 0,
    ring: { start: 0, end: 0, anchor: 0, applied: "" },
    ringGrace: 0,
    seal: locked && !jammed && !doorOpen ? 1 : 0,
    shockStart: 0,
    shockStrength: 0,
    jamStart: 0,
    staticFrame: -1,
    tremble: 0,
    glowStart: 0,
    sparks: null,
    effectsLive: false,
    inks: null,
    inksFrom: null,
    dirty: true,
    wasAnimating: false,
  };
}

function buildInks(palette: LockPalette): LockInks {
  return {
    dot: palette.muted,
    outline: palette.muted,
    foreground: palette.foreground,
    // a lighter top edge on the dark bolt of light themes, a brighter one on the light bolt of dark themes
    highlight: palette.dark ? palette.foreground : mixRgb(palette.foreground, palette.card, 0.55),
    highlightAlpha: palette.dark ? 1 : 0.9,
    accent: palette.accent,
    shine: palette.shine,
    destructive: palette.destructive,
    glow: palette.dark ? palette.glint : palette.accent,
    glowAlpha: palette.dark ? 0.7 : 0.4,
    sparks: [palette.accent, palette.glint],
    dark: palette.dark,
  };
}

const isSettled = (spring: Spring, target: number) => Math.abs(spring.position - target) < 1e-4 && Math.abs(spring.velocity) < 1e-3;

function settle(spring: Spring, target: number) {
  spring.position = target;
  spring.velocity = 0;
}

function moveToward(value: number, target: number, maxStep: number) {
  if (Math.abs(target - value) <= maxStep) return target;
  return value + Math.sign(target - value) * maxStep;
}

/** How far a hold has pulled the bolt back, 0 to 1: stiff for the first 15 %, then an ease-in-out to fully open. */
function holdPull(progress: number) {
  if (progress <= HOLD_RESISTANCE) return HOLD_RESISTANCE_PULL * (progress / HOLD_RESISTANCE);
  const t = (progress - HOLD_RESISTANCE) / (1 - HOLD_RESISTANCE);
  const eased = t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
  return HOLD_RESISTANCE_PULL + (1 - HOLD_RESISTANCE_PULL) * eased;
}

function play(element: Element | null, keyframes: Keyframe[], options: KeyframeAnimationOptions) {
  if (element && typeof element.animate === "function") element.animate(keyframes, options);
}

/** Writes the ring's arc to the SVG circle (`pathLength` 1, rotated to start at the top). */
function applyRing(element: SVGCircleElement | null, ring: RingArc) {
  if (!element) return;
  const length = Math.max(0, ring.end - ring.start);
  const dash = `${length.toFixed(4)} 2`;
  const offset = (-ring.start).toFixed(4);
  const applied = `${dash}|${offset}`;
  if (applied === ring.applied) return;
  ring.applied = applied;
  element.style.strokeDasharray = dash;
  element.style.strokeDashoffset = offset;
  // a round cap would show a zero-length arc as a dot
  element.style.opacity = length > 0.003 ? "1" : "0";
}

/* Section --------------------------------------------------------------------------------------------- */

/** The top-down section through the door edge and the frame, built once per resize. All values in CSS px. */
interface SectionLayout {
  width: number;
  height: number;
  doorRight: number;
  doorTop: number;
  doorBottom: number;
  frameLeft: number;
  frameTop: number;
  frameBottom: number;
  /** The door stop: the part of the frame the door closes against. */
  stopLeft: number;
  stopBottom: number;
  /** The mortise in the door that the bolt runs in. */
  channelLeft: number;
  channelTop: number;
  channelBottom: number;
  pocketTop: number;
  pocketBottom: number;
  pocketRight: number;
  centerY: number;
  /** The bolt's left edge when retracted, and how far it travels to the locked position. */
  boltHome: number;
  travel: number;
  maxPosition: number;
  minPosition: number;
  /** Where the bolt hits: the origin of the shock, the sparks and the jam. */
  strikeX: number;
  door: Lattice;
  frame: Lattice;
  /** Distance of each dot from the strike, at rest. */
  doorDistance: Float32Array;
  frameDistance: Float32Array;
}

function buildSection(width: number, height: number): SectionLayout {
  const doorRight = Math.round(width * 0.58);
  const frameLeft = Math.max(doorRight + 6, Math.round(width * 0.64));
  const centerY = Math.round(height / 2 + 4);
  const doorTop = centerY - DOOR_THICKNESS / 2;
  const doorBottom = centerY + DOOR_THICKNESS / 2;
  const frameTop = Math.round(height * 0.15);
  const frameBottom = height - 12;
  const stopLeft = doorRight - 12;
  const stopBottom = doorTop - 3;
  const pocketTop = centerY - POCKET_HEIGHT / 2;
  const pocketBottom = centerY + POCKET_HEIGHT / 2;
  const pocketRight = frameLeft + POCKET_DEPTH;
  const channelTop = centerY - 9;
  const channelBottom = centerY + 9;
  const boltHome = doorRight - TIP_CLEARANCE - BOLT_WIDTH;
  const channelLeft = boltHome - TAIL_ROOM - 1;
  // the tip moves from TIP_CLEARANCE inside the door edge to TIP_CLEARANCE short of the bottom of the pocket
  const travel = Math.max(8, pocketRight - doorRight);
  const strikeX = frameLeft + 8;
  const m = DOT_MARGIN;

  const lattice = (mask: (x: number, y: number) => boolean) => createLattice(width, height, { pitch: DOT_PITCH, inset: 0, mask });
  const door = lattice(
    (x, y) =>
      x <= doorRight - m && y >= doorTop + m && y <= doorBottom - m && !(x >= channelLeft - m && y >= channelTop - m && y <= channelBottom + m),
  );
  const frame = lattice((x, y) => {
    const inJamb = x >= frameLeft + m && y >= frameTop + m && y <= frameBottom - m;
    const inPocket = x <= pocketRight + m && y >= pocketTop - m && y <= pocketBottom + m;
    const inStop = x >= stopLeft + m && x < frameLeft + m && y >= frameTop + m && y <= stopBottom - m;
    return (inJamb && !inPocket) || inStop;
  });
  const distances = (dots: Lattice) => {
    const out = new Float32Array(dots.count);
    for (let i = 0; i < dots.count; i++) out[i] = Math.hypot(dots.x[i] - strikeX, dots.y[i] - centerY);
    return out;
  };

  return {
    width,
    height,
    doorRight,
    doorTop,
    doorBottom,
    frameLeft,
    frameTop,
    frameBottom,
    stopLeft,
    stopBottom,
    channelLeft,
    channelTop,
    channelBottom,
    pocketTop,
    pocketBottom,
    pocketRight,
    centerY,
    boltHome,
    travel,
    maxPosition: 1 + TIP_CLEARANCE / travel,
    minPosition: -(TAIL_ROOM - 1) / travel,
    strikeX,
    door,
    frame,
    doorDistance: distances(door),
    frameDistance: distances(frame),
  };
}

function mixInto(out: RGB, from: RGB, to: RGB, t: number): RGB {
  out[0] = from[0] + (to[0] - from[0]) * t;
  out[1] = from[1] + (to[1] - from[1]) * t;
  out[2] = from[2] + (to[2] - from[2]) * t;
  return out;
}

/** What one slab's dots show this frame. */
interface DotPass {
  ox: number;
  oy: number;
  seal: number;
  jammed: boolean;
  staticFrame: number;
  radius: number;
  shock: number;
  /** Decorrelates the static of the two slabs. */
  salt: number;
}

/** One slab's lattice: grey dots, the accent seal, the jam's red static or dither, and the shock ring. */
function addDots(batch: DotBatch, dots: Lattice, distance: Float32Array, inks: LockInks, pass: DotPass) {
  for (let i = 0; i < dots.count; i++) {
    const d = distance[i];
    let color: RGB = inks.dot;
    let alpha = DOT_ALPHA;
    let size = DOT_SIZE;

    if (pass.seal > 0) {
      const level = pass.seal * clamp(1 - (d - HALO_INNER) / HALO_SPAN, 0, 1);
      if (level > 0 && dots.bayer[i] < level * HALO_DENSITY) {
        color = inks.accent;
        alpha = 0.32 + 0.4 * level;
      }
    }

    if (pass.jammed && d < JAM_RADIUS) {
      const weight = 1 - d / JAM_RADIUS;
      if (pass.staticFrame >= 0) {
        const noise = hash(i * 1.37 + pass.salt + pass.staticFrame * 19.19);
        if (noise < STATIC_DENSITY * weight) {
          color = inks.destructive;
          alpha = 0.2 + 0.8 * hash(i * 3.11 + pass.salt + pass.staticFrame * 7.73);
        }
      } else if (dots.bayer[i] < JAM_DENSITY * weight) {
        color = inks.destructive;
        alpha = 0.55;
      }
    }

    if (pass.shock > 0) {
      // a ±5 px band at the front of the ring, with a short fading wake behind it
      const band = clamp(1 - Math.abs(d - pass.radius) / SHOCK_BAND, 0, 1);
      const wake = d < pass.radius ? Math.exp(-(pass.radius - d) / SHOCK_WAKE) * SHOCK_WAKE_LEVEL : 0;
      const falloff = pass.shock * Math.exp(-d / SHOCK_REACH);
      const level = Math.max(band, wake) * falloff;
      if (level > 0.01) {
        mixInto(MIX, color, inks.accent, Math.min(1, level * 1.6));
        mixInto(MIX, MIX, inks.shine, band * band * falloff * 0.8);
        color = MIX;
        alpha = Math.min(1, alpha + level * 0.75);
        size = DOT_SIZE + band * falloff * 0.75;
      }
    }

    batch.add(dots.x[i] + pass.ox, dots.y[i] + pass.oy, size, color, alpha);
  }
}

/** The section: both lattices, their hairline outlines, the strike plate and the bolt. */
function paintSection(surface: CanvasSurface, layout: SectionLayout, inks: LockInks, m: LockMotion, now: number, batch: DotBatch) {
  const { context, width, height } = surface;
  context.clearRect(0, 0, width, height);
  const ox = DOOR_SWING_X * m.door.position;
  const oy = DOOR_SWING_Y * m.door.position;

  let radius = 0;
  let shock = 0;
  if (m.shockStart > 0) {
    const t = Math.max(0, now - m.shockStart) / 1000;
    radius = SHOCK_SPEED * t;
    shock = m.shockStrength * (1 - smoothstep(SHOCK_SECONDS * 0.55, SHOCK_SECONDS, t));
  }
  const jamSteady = m.jammed && m.staticFrame < 0;
  const doorAway = Math.abs(oy) > 0.5;

  addDots(batch, layout.frame, layout.frameDistance, inks, {
    ox: 0,
    oy: 0,
    seal: m.seal,
    jammed: m.jammed,
    staticFrame: m.staticFrame,
    radius,
    shock,
    salt: 0,
  });
  addDots(batch, layout.door, layout.doorDistance, inks, {
    ox,
    oy,
    seal: 0,
    jammed: m.jammed && !doorAway,
    staticFrame: m.staticFrame,
    radius,
    shock: shock * DOOR_SHOCK,
    salt: 0.51,
  });
  batch.flush(context);

  const { doorRight, doorTop, doorBottom, channelLeft, channelTop, channelBottom } = layout;
  const { frameLeft, frameTop, frameBottom, stopLeft, stopBottom, pocketTop, pocketBottom, pocketRight } = layout;

  // Hairlines as 1px rects, so they stay crisp at any pixel ratio while the door is at rest.
  context.fillStyle = rgba(inks.outline, OUTLINE_ALPHA);
  // door: its faces and edge (open where the bolt leaves) and the mortise the bolt runs in
  context.fillRect(ox - 1, doorTop + oy, doorRight + 2, 1);
  context.fillRect(ox - 1, doorBottom + oy, doorRight + 2, 1);
  context.fillRect(doorRight + ox, doorTop + oy, 1, channelTop - doorTop + 1);
  context.fillRect(doorRight + ox, channelBottom + oy, 1, doorBottom - channelBottom + 1);
  context.fillRect(channelLeft + ox, channelTop + oy, doorRight - channelLeft, 1);
  context.fillRect(channelLeft + ox, channelBottom + oy, doorRight - channelLeft, 1);
  context.fillRect(channelLeft + ox, channelTop + oy, 1, channelBottom - channelTop + 1);
  // frame: the stop the door closes against, the jamb face and the strike pocket
  context.fillRect(stopLeft, frameTop, width - stopLeft + 1, 1);
  context.fillRect(stopLeft, frameTop, 1, stopBottom - frameTop + 1);
  context.fillRect(stopLeft, stopBottom, frameLeft - stopLeft + 1, 1);
  context.fillRect(frameLeft, stopBottom, 1, pocketTop - stopBottom + 1);
  context.fillRect(frameLeft, pocketBottom, 1, frameBottom - pocketBottom + 1);
  context.fillRect(frameLeft, frameBottom, width - frameLeft + 1, 1);
  if (jamSteady) context.fillStyle = rgba(inks.destructive, 0.9);
  context.fillRect(frameLeft, pocketTop, pocketRight - frameLeft + 1, 1);
  context.fillRect(frameLeft, pocketBottom, pocketRight - frameLeft + 1, 1);
  context.fillRect(pocketRight, pocketTop, 1, pocketBottom - pocketTop + 1);

  // strike plate: 2px on the jamb face, either side of the pocket; accent while the seal is on
  const plate = jamSteady ? inks.destructive : mixInto(MIX, inks.foreground, inks.accent, m.seal);
  context.fillStyle = rgba(plate, PLATE_ALPHA + 0.25 * m.seal);
  context.fillRect(frameLeft - 2, pocketTop - PLATE_EXTENT, 2, PLATE_EXTENT + 1);
  context.fillRect(frameLeft - 2, pocketBottom, 2, PLATE_EXTENT + 1);

  // bolt: a solid rounded bar with a 1px highlight along its top
  const boltX = layout.boltHome + m.bolt.position * layout.travel + ox + m.tremble;
  const boltY = layout.centerY - BOLT_HEIGHT / 2 + oy;
  context.fillStyle = rgba(inks.foreground, BOLT_ALPHA);
  roundRectPath(context, boltX, boltY, BOLT_WIDTH, BOLT_HEIGHT, BOLT_RADIUS);
  context.fill();
  context.fillStyle = rgba(inks.highlight, inks.highlightAlpha);
  context.fillRect(boltX + BOLT_RADIUS, boltY + 1, BOLT_WIDTH - BOLT_RADIUS * 2, 1);
  if (jamSteady) {
    context.strokeStyle = rgba(inks.destructive, 0.9);
    context.lineWidth = 1;
    roundRectPath(context, boltX - 0.5, boltY - 0.5, BOLT_WIDTH + 1, BOLT_HEIGHT + 1, BOLT_RADIUS + 0.5);
    context.stroke();
  }
}

/** The flash at the strike and the sparks, on the canvas that reaches past the card. Returns whether anything is alive. */
function paintEffects(surface: CanvasSurface, layout: SectionLayout, inks: LockInks, m: LockMotion, now: number, delta: number) {
  const { context, width, height } = surface;
  context.clearRect(0, 0, width, height);
  let live = false;
  if (m.glowStart > 0) {
    const t = Math.max(0, now - m.glowStart) / 1000;
    if (t < GLOW_SECONDS) {
      const fade = 1 - t / GLOW_SECONDS;
      withLight(context, inks.dark, () =>
        drawGlow(context, inks.glow, layout.strikeX + FX_BLEED, layout.centerY + FX_BLEED, GLOW_RADIUS, inks.glowAlpha * fade * fade),
      );
      live = true;
    } else m.glowStart = 0;
  }
  if (m.sparks?.step(context, delta)) live = true;
  return live;
}
