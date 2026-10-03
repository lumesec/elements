"use client";

import * as React from "react";

import { useCanvas, type CanvasSurface } from "@/lib/lumesec/canvas";
import { usePalette, type ColorToken, type Palette } from "@/lib/lumesec/color";
import {
  createPathSampler,
  distanceToPolygon,
  DotBatch,
  drawGlow,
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
  polygonCentroid,
  RollDigits,
  StatusChip,
  withLight,
  type HomeIconName,
  type PathPoint,
  type PathSampler,
  type Point,
} from "@/lib/lumesec/home";
import { clamp, hash, lerp, TAU, type RGB } from "@/lib/lumesec/math";
import { prefersReducedMotion, springStep, useAnimationLoop, useReducedMotion } from "@/lib/lumesec/motion";
import { RollText } from "@/lib/lumesec/roll-text";
import { Sparks, type SparkOptions } from "@/lib/lumesec/sparks";
import { useControllableState } from "@/lib/lumesec/use-controllable-state";
import { cn } from "@/lib/utils";

/** The system's mode. `disarmed` is off; `away`, `home` and `night` arm the zones that list them. */
export type AlarmMode = "disarmed" | "home" | "away" | "night";

/** One zone of the alarm system: a room or an opening on the plan. */
export interface AlarmZone {
  /** Unique id, used by `bypassed` and `alarmZone`. */
  id: string;
  /** Name on the plan and in the zone list. */
  label: string;
  /** Outline of the zone in plan units (100 x 70, y down). */
  polygon: readonly Point[];
  /** A door or window of the zone is open. While a mode that includes the zone arms, it stops the perimeter. */
  open?: boolean;
  /** Modes that arm the zone. Default: `away`, `home` and `night`. */
  modes?: readonly AlarmMode[];
  /** What opens in the zone, named in the open notice (`Kitchen window is open`). Default: the label. */
  contact?: string;
}

/** Props of `HomeAlarm`. */
export interface HomeAlarmProps extends Omit<React.ComponentProps<"div">, "children"> {
  /** Controlled mode. Setting an armed mode starts the exit delay. Use with `onModeChange`. */
  mode?: AlarmMode;
  /** Initial mode when uncontrolled. An armed initial mode starts armed, without the exit delay. Default `"disarmed"`. */
  defaultMode?: AlarmMode;
  /** Called when a mode button, Cancel or Disarm is pressed. */
  onModeChange?: (mode: AlarmMode) => void;
  /** The zones, in plan units of 100 x 70. Default: six sample zones (Entrance, Living, Kitchen, Garage, Bedrooms, Terrace door). */
  zones?: readonly AlarmZone[];
  /**
   * Outer outline the perimeter runs along, in plan units. Default: the sample house when `zones` is undefined, else the
   * bounding box of the zones.
   */
  outline?: readonly Point[];
  /** Where the perimeter starts, snapped to the outline. Default: the sample front door, else the outline's first point. */
  entry?: Point;
  /** Exit delay in seconds, 0 to 3600. Default 30. */
  exitDelay?: number;
  /** Controlled ids of bypassed zones. Use with `onBypassedChange`. */
  bypassed?: readonly string[];
  /** Initially bypassed zones when uncontrolled. Default none. */
  defaultBypassed?: readonly string[];
  /** Called when a zone is bypassed, and with `[]` when Cancel or Disarm clears the bypasses. */
  onBypassedChange?: (ids: string[]) => void;
  /** Id of the zone that triggered the alarm, or null. Ignored while disarmed and during the exit delay. */
  alarmZone?: string | null;
  /** Called when the exit delay ends and the system is armed. */
  onArmed?: (mode: AlarmMode) => void;
  /** Heading of the card and the group's accessible name. Default `"Home alarm"`. */
  label?: string;
  /** Locale for numbers. Default `"en-US"`. */
  locale?: string;
}

/** Sample house outline, clockwise from the top-left corner, with the garage on the right. */
export const DEFAULT_ALARM_OUTLINE: readonly Point[] = [
  { x: 8, y: 8 },
  { x: 70, y: 8 },
  { x: 70, y: 22 },
  { x: 93, y: 22 },
  { x: 93, y: 62 },
  { x: 8, y: 62 },
];

/** Sample front door, on the street side of the entrance. */
export const DEFAULT_ALARM_ENTRY: Point = { x: 56, y: 62 };

/** Six sample zones of the sample house. The kitchen window is open. */
export const DEFAULT_ALARM_ZONES: readonly AlarmZone[] = [
  {
    id: "entrance",
    label: "Entrance",
    contact: "Front door",
    polygon: [
      { x: 42, y: 30 },
      { x: 70, y: 30 },
      { x: 70, y: 62 },
      { x: 42, y: 62 },
    ],
    modes: ["away", "home", "night"],
  },
  {
    id: "living",
    label: "Living",
    polygon: [
      { x: 8, y: 8 },
      { x: 16, y: 8 },
      { x: 16, y: 18 },
      { x: 32, y: 18 },
      { x: 32, y: 8 },
      { x: 42, y: 8 },
      { x: 42, y: 36 },
      { x: 8, y: 36 },
    ],
    modes: ["away", "night"],
  },
  {
    id: "kitchen",
    label: "Kitchen",
    contact: "Kitchen window",
    open: true,
    polygon: [
      { x: 42, y: 8 },
      { x: 70, y: 8 },
      { x: 70, y: 30 },
      { x: 42, y: 30 },
    ],
    modes: ["away", "home", "night"],
  },
  {
    id: "garage",
    label: "Garage",
    contact: "Garage door",
    polygon: [
      { x: 70, y: 22 },
      { x: 93, y: 22 },
      { x: 93, y: 62 },
      { x: 70, y: 62 },
    ],
    modes: ["away", "home", "night"],
  },
  {
    id: "bedrooms",
    label: "Bedrooms",
    polygon: [
      { x: 8, y: 36 },
      { x: 42, y: 36 },
      { x: 42, y: 62 },
      { x: 8, y: 62 },
    ],
    modes: ["away"],
  },
  {
    id: "terrace",
    label: "Terrace door",
    polygon: [
      { x: 16, y: 8 },
      { x: 32, y: 8 },
      { x: 32, y: 18 },
      { x: 16, y: 18 },
    ],
    modes: ["away", "home", "night"],
  },
];

/**
 * An alarm panel with Away, Home and Night modes beside a plan of its zones. Arming draws the perimeter: during the
 * exit delay a front of light runs clockwise around the outline of the house from the front door, each zone fills
 * once the front has passed it, and when the front comes back to the door a closing pulse runs once round and the
 * system is armed. Armed, the ring stays dimly lit with one glint travelling round.
 *
 * An open door or window in a zone the mode includes stops the front at that zone and holds the countdown, with the
 * next dots blinking amber, until it is closed or bypassed; a bypassed zone leaves a gap in the ring. When
 * `alarmZone` is set while armed, the zone pulses red, three red pulses circle the perimeter and the alarm is
 * announced. Readings, labels and the zone list are text; the perimeter is drawn as dots on a canvas.
 *
 * @example
 * <HomeAlarm
 *   zones={zones}
 *   outline={outline}
 *   entry={frontDoor}
 *   mode={mode}
 *   onModeChange={setMode}
 *   alarmZone={triggeredZone}
 *   onArmed={(armed) => log(`Armed ${armed}`)}
 * />
 */
export function HomeAlarm({
  mode: modeProp,
  defaultMode = "disarmed",
  onModeChange,
  zones,
  outline,
  entry,
  exitDelay = 30,
  bypassed: bypassedProp,
  defaultBypassed,
  onBypassedChange,
  alarmZone = null,
  onArmed,
  label = "Home alarm",
  locale = "en-US",
  className,
  ref,
  ...props
}: HomeAlarmProps) {
  const [rawMode, setMode] = useControllableState<AlarmMode>({
    value: modeProp,
    defaultValue: isAlarmMode(defaultMode) ? defaultMode : "disarmed",
    onChange: onModeChange,
  });
  const mode: AlarmMode = isAlarmMode(rawMode) ? rawMode : "disarmed";
  const handleBypassedChange = (ids: readonly string[]) => onBypassedChange?.([...ids]);
  const [bypassedList, setBypassed] = useControllableState<readonly string[]>({
    value: bypassedProp,
    defaultValue: defaultBypassed ?? NO_IDS,
    onChange: handleBypassedChange,
  });
  const delay = finiteOr(exitDelay, 30, 0, MAX_EXIT_DELAY);
  const reducedMotion = useReducedMotion();

  // Sample data only while the props are undefined: custom zones never get the sample house around them.
  const zoneSource = zones ?? DEFAULT_ALARM_ZONES;
  const outlineSource = outline ?? (zones === undefined ? DEFAULT_ALARM_OUTLINE : null);
  const entrySource = entry ?? (zones === undefined && outline === undefined ? DEFAULT_ALARM_ENTRY : null);
  const geometry = React.useMemo(() => buildGeometry(zoneSource, outlineSource, entrySource), [zoneSource, outlineSource, entrySource]);
  const zoneList = geometry.zones;

  // The exit delay: a new session starts whenever the mode changes to an armed mode.
  const [track, setTrack] = React.useState<ModeTrack>(() => ({ mode, armedFor: mode === "disarmed" ? null : mode, session: 0 }));
  const [secondsLeft, setSecondsLeft] = React.useState(() => Math.ceil(delay));
  const [passed, setPassed] = React.useState("");
  const [heldBy, setHeldBy] = React.useState<string | null>(null);
  if (track.mode !== mode) {
    setTrack({ mode, armedFor: null, session: mode === "disarmed" ? track.session : track.session + 1 });
    setSecondsLeft(Math.ceil(delay));
    setPassed("");
    setHeldBy(null);
  }
  const armedFor = track.mode === mode ? track.armedFor : null;
  const alarmId = typeof alarmZone === "string" && alarmZone !== "" ? alarmZone : null;
  const phase: AlarmPhase = mode === "disarmed" ? "disarmed" : armedFor === mode ? (alarmId !== null ? "triggered" : "armed") : "arming";
  const armingSession = phase === "arming" ? track.session : 0;
  const triggeredId = phase === "triggered" ? alarmId : null;
  const armedLook = phase === "armed" || phase === "triggered";

  const [alarmFor, setAlarmFor] = React.useState(triggeredId);
  const [alarmSeconds, setAlarmSeconds] = React.useState(0);
  if (alarmFor !== triggeredId) {
    setAlarmFor(triggeredId);
    setAlarmSeconds(0);
  }

  // Zone state, per zone index.
  const bypassSet = React.useMemo(() => new Set(bypassedList), [bypassedList]);
  const passedSet = React.useMemo(() => new Set(passed ? passed.split(ID_SEPARATOR) : []), [passed]);
  const bypassedFlags = zoneList.map((zone) => bypassSet.has(zone.id));
  const openFlags = zoneList.map((zone, index) => Boolean(zone.open) && !bypassedFlags[index]);
  const blockers: number[] = [];
  zoneList.forEach((zone, index) => {
    if (openFlags[index] && includes(zone, mode)) blockers.push(index);
  });
  const activeFlags = zoneList.map((zone, index) => includes(zone, mode) && !bypassedFlags[index]);
  const filledFlags = zoneList.map(
    (zone, index) => activeFlags[index] && (armedLook || (phase === "arming" && passedSet.has(zone.id))),
  );
  const activeCount = activeFlags.filter(Boolean).length;
  const filledCount = filledFlags.filter(Boolean).length;
  const bypassedCount = zoneList.filter((zone, index) => bypassedFlags[index] && includes(zone, mode)).length;
  const blockerIndex = phase === "arming" && heldBy !== null ? zoneList.findIndex((zone) => zone.id === heldBy) : -1;
  const blockerZone = blockerIndex >= 0 && blockers.includes(blockerIndex) ? zoneList[blockerIndex] : null;
  const alarmLabel = alarmId === null ? "" : (zoneList.find((zone) => zone.id === alarmId)?.label ?? alarmId);

  // The plan previews the mode under the pointer or focus; otherwise the mode that is set.
  const [hoverMode, setHoverMode] = React.useState<ArmedMode | null>(null);
  const [focusMode, setFocusMode] = React.useState<ArmedMode | null>(null);
  const previewMode: ArmedMode | null = hoverMode ?? focusMode ?? (mode === "disarmed" ? null : mode);

  const option = MODE_OPTIONS.find((item) => item.value === mode) ?? null;
  const statusText =
    phase === "disarmed" ? "Disarmed" : phase === "triggered" ? "Alarm" : `${phase === "arming" ? "Arming" : "Armed"} ${option?.word ?? ""}`;
  const [roll, setRoll] = React.useState<{ text: string; rank: number; direction: 1 | -1 }>(() => ({
    text: statusText,
    rank: PHASE_RANK[phase],
    direction: 1,
  }));
  if (roll.text !== statusText) {
    setRoll({ text: statusText, rank: PHASE_RANK[phase], direction: PHASE_RANK[phase] >= roll.rank ? 1 : -1 });
  }

  // Status changes go to a polite live region; the alarm itself is a role="alert" chip.
  const blockerName = blockerZone ? contactName(blockerZone) : "";
  const announceKey = phase === "arming" && blockerZone ? `held:${blockerZone.id}` : `${phase}:${mode}`;
  const [announced, setAnnounced] = React.useState({ key: announceKey, text: "", serial: 0 });
  if (announced.key !== announceKey) {
    let text = "";
    if (phase === "disarmed") text = "Disarmed.";
    else if (phase === "armed") text = `${statusText}.`;
    else if (phase === "arming" && blockerZone) text = `Countdown held. ${blockerName} is open.`;
    else if (phase === "arming") {
      text = announced.key.startsWith("held:") ? "Countdown resumed." : `${statusText}. Exit delay ${formatDuration(delay)}.`;
    }
    setAnnounced({ key: announceKey, text, serial: announced.serial + 1 });
  }

  const baseId = React.useId();
  const labelId = `${baseId}-label`;
  const rootRef = React.useRef<HTMLDivElement>(null);
  const planRef = React.useRef<HTMLDivElement>(null);
  const dotsRef = React.useRef<HTMLCanvasElement>(null);
  const fxRef = React.useRef<HTMLCanvasElement>(null);
  const actionRef = React.useRef<HTMLButtonElement>(null);
  const radioRefs = React.useRef<(HTMLButtonElement | null)[]>([]);
  const polygonNodes = React.useRef(new Map<string, SVGPolygonElement>());
  const batchRef = React.useRef<DotBatch | null>(null);
  const motion = React.useRef(createMotion(phase, geometry, delay));
  const onArmedRef = React.useRef(onArmed);
  /** Set by Cancel and Disarm: the mode group takes focus once the disarmed state has rendered. */
  const refocusModes = React.useRef(false);
  const [roving, setRoving] = React.useState<number | null>(null);
  const checkedIndex = MODE_OPTIONS.findIndex((item) => item.value === mode);
  const tabStop = roving ?? (checkedIndex >= 0 ? checkedIndex : 0);

  React.useImperativeHandle(ref, () => rootRef.current!);

  // During an alarm the modes are disabled, so focus can only move to them after the render that enables them.
  React.useEffect(() => {
    if (!refocusModes.current) return;
    refocusModes.current = false;
    if (phase === "disarmed") radioRefs.current[tabStop]?.focus();
  });

  React.useEffect(() => {
    onArmedRef.current = onArmed;
  });

  const loop = useAnimationLoop(planRef, step);
  const colors = usePalette(planRef, ALARM_COLORS, () => {
    motion.current.dirty = true;
    loop.kick();
  });
  const dots = useCanvas(dotsRef, (surface) => {
    const m = motion.current;
    m.layout = buildLayout(surface.width, surface.height, m.geometry);
    m.dirty = true;
    loop.kick();
  });
  const effects = useCanvas(fxRef, () => loop.kick());

  // The loop reads props and derived state through the motion ref; every render repaints the perimeter.
  React.useEffect(() => {
    const m = motion.current;
    const previous = m.phase;
    if (m.geometry !== geometry) {
      m.geometry = geometry;
      const surface = dots.current;
      m.layout = surface ? buildLayout(surface.width, surface.height, geometry) : null;
    }
    m.phase = phase;
    m.exitDelay = delay;
    m.bypassed = bypassedFlags;
    m.open = openFlags;
    m.blockers = blockers;
    m.dirty = true;
    if (previous === "arming" && phase === "armed" && !prefersReducedMotion()) {
      // the front is back at the door: a closing pulse runs once round and sparks fly from the entry
      m.closeStart = clockNow();
      m.burst = true;
      play(planRef.current, PLAN_ARMED_KEYFRAMES, { duration: 900, easing: "cubic-bezier(.2,.8,.2,1)" });
    }
    loop.kick();
  });

  // The exit delay runs on a timer, so the system also arms while the card is off screen.
  React.useEffect(() => {
    if (!armingSession) return;
    const m = motion.current;
    const armingMode = mode;
    m.exit = { p: 0, since: clockNow(), heldBy: -1 };
    m.head.position = 0;
    m.head.velocity = 0;
    m.sparkClock = 0;
    m.dirty = true;
    loop.kick();
    const timer = window.setInterval(() => {
      advanceExit(m, clockNow());
      m.dirty = true;
      loop.kick();
      setSecondsLeft(Math.max(0, Math.ceil(m.exitDelay * (1 - m.exit.p) - 1e-6)));
      setPassed(passedKey(m));
      setHeldBy(m.exit.heldBy >= 0 ? (m.geometry.zones[m.exit.heldBy]?.id ?? null) : null);
      if (m.exit.p < 1) return;
      window.clearInterval(timer);
      setTrack((current) =>
        current.session === armingSession && current.mode === armingMode ? { ...current, armedFor: armingMode } : current,
      );
      onArmedRef.current?.(armingMode);
    }, EXIT_TICK_MS);
    return () => window.clearInterval(timer);
  }, [armingSession, mode, loop]);

  // The alarm: a red flash round the plan, then the time since the alarm counts up.
  React.useEffect(() => {
    if (triggeredId === null) return;
    const start = clockNow();
    if (!prefersReducedMotion()) play(planRef.current, PLAN_ALARM_KEYFRAMES, { duration: 900, easing: "cubic-bezier(.2,.8,.2,1)" });
    const timer = window.setInterval(() => setAlarmSeconds(Math.floor((clockNow() - start) / 1000)), ALARM_TICK_MS);
    return () => window.clearInterval(timer);
  }, [triggeredId]);

  // The triggered zone pulses at 1 Hz; with reduced motion it keeps a steady fill.
  React.useEffect(() => {
    if (triggeredId === null || reducedMotion) return;
    const node = polygonNodes.current.get(triggeredId);
    if (!node || typeof node.animate !== "function") return;
    const animation = node.animate(ZONE_PULSE_KEYFRAMES, { duration: 500, direction: "alternate", iterations: Infinity, easing: "ease-in-out" });
    return () => animation.cancel();
  }, [triggeredId, reducedMotion]);

  React.useEffect(() => {
    motion.current.dirty = true;
    loop.kick();
  }, [reducedMotion, loop]);

  function step(time: number, delta: number) {
    const m = motion.current;
    const now = time * 1000;
    const reduced = prefersReducedMotion();
    const palette = colors.current;
    if (palette && m.inksFrom !== palette) {
      m.inks = buildInks(palette);
      m.inksFrom = palette;
      m.dirty = true;
    }
    const inks = m.inks;
    const layout = m.layout;
    const length = m.geometry.length;
    const arming = m.phase === "arming";

    if (arming) advanceExit(m, now);
    // The drawn front follows the countdown on a spring: it eases off the door and settles where an open zone stops it.
    const target = arming ? m.exit.p * length : length;
    if (reduced || !arming) {
      m.head.position = target;
      m.head.velocity = 0;
    } else springStep(m.head, target, delta, HEAD_STIFFNESS, HEAD_DAMPING);

    if (m.closeStart > 0 && (reduced || m.phase !== "armed" || now - m.closeStart >= CLOSE_MS)) {
      m.closeStart = 0;
      m.dirty = true;
    }
    const closing = m.closeStart > 0;
    const ambient = !reduced && m.phase !== "disarmed";

    const surface = dots.current;
    if (surface && layout && inks) {
      // the armed glint runs at 30 fps
      const throttled = m.phase === "armed" && !closing && !m.dirty && now - m.lastDraw < AMBIENT_FRAME_MS;
      if ((m.dirty || ambient) && !throttled) {
        paintPerimeter(surface, layout, inks, m, now, reduced, (batchRef.current ??= new DotBatch()));
        m.lastDraw = now;
        m.dirty = false;
      }
    }

    const fx = effects.current;
    if (fx && layout && inks) {
      m.sparks ??= new Sparks();
      if (m.burst) {
        m.burst = false;
        if (closing) {
          m.sparks.add(layout.entryX + FX_BLEED, layout.entryY + FX_BLEED, CLOSE_SPARK_COUNT, inks.sparks, CLOSE_SPARKS);
          m.glowStart = now;
          m.fxLive = true;
        }
      }
      const headLive = arming && !reduced && length > 0 && m.head.position > 0.5;
      if (headLive) {
        const held = m.exit.heldBy >= 0;
        m.sparkClock += delta;
        if (m.sparkClock >= (held ? HELD_SPARK_INTERVAL : HEAD_SPARK_INTERVAL)) {
          m.sparkClock = 0;
          const point = headPoint(m, layout);
          m.sparks.add(point.x + FX_BLEED, point.y + FX_BLEED, held ? 1 : 2, held ? inks.heldSparks : inks.sparks, {
            ...HEAD_SPARKS,
            angle: point.angle + Math.PI,
          });
        }
        m.fxLive = true;
      }
      if (m.fxLive) m.fxLive = paintEffects(fx, layout, inks, m, now, delta, headLive);
    }

    return ambient || m.fxLive;
  }

  function choose(next: ArmedMode) {
    if (phase === "triggered" || next === mode) return;
    setMode(next);
  }

  function disarm() {
    setMode("disarmed");
    setBypassed((current) => (current.length ? NO_IDS : current));
    // the button goes away with the armed state; keep focus in the mode group
    refocusModes.current = true;
  }

  function bypass(id: string) {
    setBypassed((current) => (current.includes(id) ? current : [...current, id]));
    actionRef.current?.focus();
  }

  function handleRadioKeyDown(event: React.KeyboardEvent<HTMLButtonElement>, index: number) {
    const count = MODE_OPTIONS.length;
    let next: number | null = null;
    if (event.key === "ArrowRight" || event.key === "ArrowDown") next = (index + 1) % count;
    else if (event.key === "ArrowLeft" || event.key === "ArrowUp") next = (index - 1 + count) % count;
    else if (event.key === "Home") next = 0;
    else if (event.key === "End") next = count - 1;
    if (next === null) return;
    // arrows only move focus: arming has consequences, so it takes Enter, Space or a click
    event.preventDefault();
    radioRefs.current[next]?.focus();
  }

  // The readout: exit delay, countdown, armed zones or time since the alarm, always in the same place.
  const openNames = zoneList.filter((zone, index) => openFlags[index]).map(contactName);
  let readout: Readout;
  if (phase === "disarmed") {
    readout = {
      value: formatCountdown(delay),
      tone: "text-muted-foreground",
      caption: "Exit delay",
      note: openNames.length === 0 ? "All zones closed" : openNames.length === 1 ? `${openNames[0]} is open` : `${openNames.length} zones are open`,
      noteTone: openNames.length ? WARNING_TEXT : "text-muted-foreground",
    };
  } else if (phase === "arming") {
    readout = blockerZone
      ? { value: formatCountdown(secondsLeft), tone: WARNING_TEXT, caption: "Held", note: `${blockerName} is open`, noteTone: WARNING_TEXT }
      : {
          value: formatCountdown(secondsLeft),
          tone: "text-foreground",
          caption: "Leave now",
          note: `${filledCount} of ${activeCount} zones armed`,
          noteTone: "text-muted-foreground",
        };
  } else if (phase === "armed") {
    readout = {
      value: formatNumber(activeCount, 0, locale),
      tone: "text-lumesec",
      caption: activeCount === 1 ? "zone armed" : "zones armed",
      note: bypassedCount ? `${formatNumber(bypassedCount, 0, locale)} bypassed` : "Perimeter closed",
      noteTone: "text-muted-foreground",
    };
  } else {
    readout = { value: formatCountdown(alarmSeconds), tone: "text-destructive", caption: "Since the alarm", note: alarmLabel, noteTone: "text-destructive" };
  }

  const includedLine =
    zoneList.length === 0
      ? "No zones yet."
      : previewMode
        ? `${MODE_LABEL[previewMode]} ${armsText(zoneList, previewMode, locale)}.`
        : `Away arms ${zoneCount(zoneList, "away", locale)}, Home ${zoneCount(zoneList, "home", locale)}, Night ${zoneCount(zoneList, "night", locale)}.`;

  const rows = zoneList.map((zone, index) => {
    let status: ZoneStatus = "closed";
    if (triggeredId !== null && zone.id === triggeredId) status = "alarm";
    else if (bypassedFlags[index]) status = "bypassed";
    else if (zone.open) status = "open";
    else if (mode !== "disarmed" && !includes(zone, mode)) status = "excluded";
    else if (filledFlags[index]) status = "armed";
    return { zone, status, dimmed: previewMode !== null && !includes(zone, previewMode) };
  });

  return (
    <div
      ref={rootRef}
      data-slot="home-alarm"
      data-state={phase}
      data-mode={mode}
      role="group"
      aria-labelledby={labelId}
      className={cn(HOME_CARD, "@container grid w-full max-w-[660px] gap-4 p-4 text-foreground [-webkit-tap-highlight-color:transparent]", className)}
      {...props}
    >
      <div className="flex items-center justify-between gap-3">
        <span id={labelId} className="min-w-0 truncate text-[13px] leading-5 font-medium">
          {label}
        </span>
        <span className="shrink-0 text-[12px] leading-4 text-muted-foreground tabular-nums">
          {zoneList.length === 1 ? "1 zone" : `${formatNumber(zoneList.length, 0, locale)} zones`}
        </span>
      </div>

      <div className="grid gap-4 @[540px]:grid-cols-[minmax(0,56fr)_minmax(0,44fr)]">
        <div
          ref={planRef}
          aria-hidden="true"
          className="relative isolate aspect-[10/7] w-full self-start rounded-xl border border-border bg-[color-mix(in_srgb,var(--muted)_35%,transparent)]"
        >
          <svg viewBox={`0 0 ${PLAN_WIDTH} ${PLAN_HEIGHT}`} fill="none" aria-hidden="true" className="absolute inset-0 block size-full overflow-visible">
            {rows.map(({ zone, status }, index) => (
              <polygon
                key={zone.id}
                ref={(node) => {
                  if (node) polygonNodes.current.set(zone.id, node);
                  else polygonNodes.current.delete(zone.id);
                }}
                points={geometry.points[index]}
                strokeWidth={1}
                strokeDasharray={status === "bypassed" ? "3 3" : undefined}
                vectorEffect="non-scaling-stroke"
                className={cn("transition-[fill,stroke] duration-300 motion-reduce:transition-none", POLYGON_CLASS[status])}
              />
            ))}
            {geometry.length > 0 ? (
              <line
                x1={geometry.entryPoint.x - Math.sin(geometry.entryPoint.angle) * ENTRY_TICK}
                y1={geometry.entryPoint.y + Math.cos(geometry.entryPoint.angle) * ENTRY_TICK}
                x2={geometry.entryPoint.x + Math.sin(geometry.entryPoint.angle) * ENTRY_TICK}
                y2={geometry.entryPoint.y - Math.cos(geometry.entryPoint.angle) * ENTRY_TICK}
                strokeWidth={1.5}
                strokeLinecap="round"
                vectorEffect="non-scaling-stroke"
                className="stroke-foreground/60"
              />
            ) : null}
          </svg>
          <canvas ref={dotsRef} aria-hidden="true" className="absolute inset-0 z-[1] block size-full" />
          <canvas ref={fxRef} aria-hidden="true" className={cn(HOME_FX_CANVAS, "z-[2]")} />
          {rows.map(({ zone, status, dimmed }, index) => (
            <span
              key={zone.id}
              className={cn(
                "pointer-events-none absolute z-[3] flex max-w-[44%] -translate-x-1/2 -translate-y-1/2 items-center gap-1 rounded-[4px] bg-card/85 px-1 text-[11px] leading-[15px] whitespace-nowrap transition-[opacity,color] duration-200 motion-reduce:transition-none",
                LABEL_CLASS[status],
                dimmed && "opacity-45",
              )}
              style={{ left: percentOf(geometry.centroids[index].x, PLAN_WIDTH), top: percentOf(geometry.centroids[index].y, PLAN_HEIGHT) }}
            >
              <span className={cn("size-1.5 shrink-0 rounded-full", DOT_CLASS[status])} />
              <span className="truncate">{zone.label}</span>
            </span>
          ))}
          {zoneList.length === 0 ? (
            <span className="absolute inset-0 z-[3] grid place-items-center text-[12px] text-muted-foreground">No zones</span>
          ) : null}
        </div>

        <div className="flex min-w-0 flex-col gap-3">
          <p className={cn("m-0 h-[22px] text-[16px] leading-[22px] font-semibold tracking-[-0.01em]", phase === "triggered" ? "text-destructive" : "text-foreground")}>
            <RollText text={statusText} direction={roll.direction} reserve={STATUS_RESERVE} />
          </p>

          <div className="flex h-11 min-w-0 items-center gap-3">
            <RollDigits
              value={readout.value}
              className={cn("shrink-0 font-mono text-[40px] leading-[44px] font-medium tracking-[-0.03em] transition-colors duration-300 motion-reduce:transition-none", readout.tone)}
            />
            <div className="grid min-w-0 gap-0.5 text-[12px] leading-4">
              <span className="truncate text-muted-foreground">{readout.caption}</span>
              <span className={cn("truncate", readout.noteTone)}>{readout.note}</span>
            </div>
          </div>

          <div role="radiogroup" aria-label="Mode" className="grid grid-cols-3 gap-1.5">
            {MODE_OPTIONS.map((item, index) => {
              const checked = mode === item.value;
              return (
                <button
                  key={item.value}
                  ref={(node) => {
                    radioRefs.current[index] = node;
                  }}
                  type="button"
                  role="radio"
                  aria-checked={checked}
                  aria-describedby={`${baseId}-${item.value}`}
                  tabIndex={index === tabStop ? 0 : -1}
                  disabled={phase === "triggered"}
                  data-state={checked ? (armedLook ? "armed" : "arming") : "off"}
                  onClick={() => choose(item.value)}
                  onKeyDown={(event) => handleRadioKeyDown(event, index)}
                  onFocus={() => {
                    setRoving(index);
                    setFocusMode(item.value);
                  }}
                  onBlur={() => setFocusMode(null)}
                  onPointerEnter={() => setHoverMode(item.value)}
                  onPointerLeave={() => setHoverMode(null)}
                  className={cn(
                    "inline-flex h-9 min-w-0 cursor-pointer items-center justify-center gap-1.5 rounded-lg border px-2 font-[inherit] text-[12.5px] leading-none font-medium whitespace-nowrap transition-[background-color,border-color,color] duration-200 select-none disabled:cursor-not-allowed disabled:opacity-50 motion-reduce:transition-none",
                    HOME_FOCUS_RING,
                    !checked && "border-border bg-card text-foreground hover:border-[color-mix(in_srgb,var(--lumesec)_50%,var(--border))]",
                    checked && armedLook && "border-lumesec bg-lumesec text-lumesec-foreground",
                    checked && !armedLook && "border-[color-mix(in_srgb,var(--lumesec)_55%,var(--border))] bg-lumesec/10 text-lumesec",
                  )}
                >
                  <HomeIcon name={item.icon} size={14} />
                  <span className="truncate">{item.label}</span>
                </button>
              );
            })}
          </div>
          {MODE_OPTIONS.map((item) => (
            <span key={item.value} id={`${baseId}-${item.value}`} hidden>
              {zoneList.length ? `${capitalize(armsText(zoneList, item.value, locale))}.` : "No zones."}
            </span>
          ))}

          <p className="m-0 line-clamp-2 h-8 text-[11.5px] leading-4 text-muted-foreground">{includedLine}</p>

          <div className="flex h-8 min-w-0 items-center gap-2">
            {phase !== "disarmed" ? (
              <button ref={actionRef} type="button" onClick={disarm} className={phase === "triggered" ? HOME_BUTTON_PRIMARY : HOME_BUTTON}>
                <HomeIcon name={phase === "arming" ? "close" : "unlock"} />
                <RollText text={phase === "arming" ? "Cancel" : "Disarm"} reserve={ACTION_WORDS} />
              </button>
            ) : null}
            {blockerZone ? (
              <button type="button" aria-label={`Bypass ${blockerName}`} onClick={() => bypass(blockerZone.id)} className={HOME_BUTTON}>
                Bypass
              </button>
            ) : null}
            {phase === "triggered" ? (
              <StatusChip tone="destructive" dot role="alert" className="min-w-0">
                <span className="truncate">Alarm · {alarmLabel}</span>
              </StatusChip>
            ) : null}
            {phase === "disarmed" ? <span className="min-w-0 truncate text-[12px] leading-4 text-muted-foreground">Choose a mode to arm.</span> : null}
          </div>

          <div className="border-t border-border pt-3">
            {zoneList.length ? (
              <ul aria-label="Zones" className="m-0 grid list-none grid-cols-2 gap-x-4 gap-y-1 p-0">
                {rows.map(({ zone, status }) => (
                  <li key={zone.id} className="flex min-w-0 items-center gap-1.5 text-[12px] leading-[18px]">
                    <span aria-hidden="true" className={cn("size-1.5 shrink-0 rounded-full", DOT_CLASS[status])} />
                    <span className="min-w-0 truncate text-foreground">{zone.label}</span>
                    <span className="sr-only">: </span>
                    <span className={cn("ml-auto shrink-0 text-[11.5px]", STATUS_TONE[status])}>{ZONE_STATUS_TEXT[status]}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="m-0 text-[12px] leading-[18px] text-muted-foreground">No zones</p>
            )}
          </div>
        </div>
      </div>

      <span role="status" className="sr-only">
        <span key={announced.serial}>{announced.text}</span>
      </span>
    </div>
  );
}

/* Constants ------------------------------------------------------------------------------------------- */

type ArmedMode = Exclude<AlarmMode, "disarmed">;
type AlarmPhase = "disarmed" | "arming" | "armed" | "triggered";
type ZoneStatus = "alarm" | "open" | "bypassed" | "excluded" | "armed" | "closed";

interface ModeOption {
  value: ArmedMode;
  label: string;
  /** Lower case, for the status line: "Armed away". */
  word: string;
  icon: HomeIconName;
}

const MODE_OPTIONS: readonly ModeOption[] = [
  { value: "away", label: "Away", word: "away", icon: "away" },
  { value: "home", label: "Home", word: "home", icon: "home" },
  { value: "night", label: "Night", word: "night", icon: "moon" },
];

const MODE_LABEL: Record<ArmedMode, string> = { away: "Away", home: "Home", night: "Night" };
const ALL_MODES: readonly AlarmMode[] = ["disarmed", "home", "away", "night"];
const ARMED_MODES: readonly AlarmMode[] = ["away", "home", "night"];

/** Rolling up means toward the alarm. */
const PHASE_RANK: Record<AlarmPhase, number> = { disarmed: 0, arming: 1, armed: 2, triggered: 3 };
const STATUS_RESERVE: readonly string[] = [
  "Disarmed",
  "Arming away",
  "Arming home",
  "Arming night",
  "Armed away",
  "Armed home",
  "Armed night",
  "Alarm",
];
const ACTION_WORDS: readonly string[] = ["Cancel", "Disarm"];

const ZONE_STATUS_TEXT: Record<ZoneStatus, string> = {
  alarm: "Alarm",
  open: "Open",
  bypassed: "Bypassed",
  excluded: "Not armed",
  armed: "Armed",
  closed: "Closed",
};

const WARNING_TEXT = "text-[color-mix(in_srgb,var(--lumesec-warning)_78%,var(--foreground))]";

const STATUS_TONE: Record<ZoneStatus, string> = {
  alarm: "font-medium text-destructive",
  open: WARNING_TEXT,
  bypassed: "text-muted-foreground",
  excluded: "text-muted-foreground",
  armed: "text-lumesec",
  closed: "text-muted-foreground",
};

const DOT_CLASS: Record<ZoneStatus, string> = {
  alarm: "bg-destructive animate-pulse motion-reduce:animate-none",
  open: "bg-lumesec-warning",
  bypassed: "border border-dashed border-muted-foreground bg-transparent",
  excluded: "bg-muted-foreground/25",
  armed: "bg-lumesec",
  closed: "bg-muted-foreground/50",
};

const LABEL_CLASS: Record<ZoneStatus, string> = {
  alarm: "font-medium text-destructive",
  open: WARNING_TEXT,
  bypassed: "text-muted-foreground",
  excluded: "text-muted-foreground",
  armed: "text-foreground",
  closed: "text-muted-foreground",
};

const POLYGON_CLASS: Record<ZoneStatus, string> = {
  alarm: "fill-destructive stroke-[color:color-mix(in_srgb,var(--destructive)_70%,var(--border))] [fill-opacity:0.4]",
  open: "fill-lumesec-warning/[0.06] stroke-[color:color-mix(in_srgb,var(--lumesec-warning)_55%,var(--border))]",
  bypassed: "fill-transparent stroke-muted-foreground/70",
  excluded: "fill-transparent stroke-border",
  armed: "fill-lumesec/6 stroke-border",
  closed: "fill-transparent stroke-border",
};

const NO_IDS: readonly string[] = [];
const NO_POINTS: readonly Point[] = [];
const ID_SEPARATOR = "\u0000";

// Plan, in plan units
const PLAN_WIDTH = 100;
const PLAN_HEIGHT = 70;
/** Outline samples this close to a zone belong to it. */
const OWN_DISTANCE = 2;
/** Spacing of the samples that find each zone's stretch of the outline. */
const SPAN_STEP = 0.5;
/** Half the length of the tick that marks the entry. */
const ENTRY_TICK = 2.2;

// Perimeter dots
const DOT_SPACING = 4;
const DOT_SIZE = 1.75;
const HEAD_SIZE = 2.5;
const IDLE_ALPHA = 0.25;
const GAP_ALPHA = 0.14;
const OPEN_ALPHA = 0.55;
const LIT_ALPHA = 0.85;
const ARMED_ALPHA = 0.35;
const ALARM_ALPHA = 0.35;
/** Dots light within this many plan units behind the front, each at its own jittered moment. */
const REVEAL_UNITS = 3;
const APPEAR_UNITS = 1.5;
/** The freshly lit dots behind the front glow toward the glint over this many plan units. */
const FRESH_UNITS = 8;
/** Dots past the stop that blink in the warning colour while an open zone holds the front. */
const BLINK_DOTS = 12;
const BLINK_HZ = 2;
const GLINT_PERIOD = 6;
const GLINT_TAIL = 10;
const AMBIENT_FRAME_MS = 1000 / 30;
const CLOSE_MS = 600;
const CLOSE_SIGMA = 7;
const ALARM_SIGMA = 9;
/** Laps per second of the three alarm pulses. */
const ALARM_LAPS = 1;
const HEAD_STIFFNESS = 380;
const HEAD_DAMPING = 0.62;

// Effects
const HEAD_GLOW_RADIUS = 12;
const BURST_GLOW_RADIUS = 28;
const BURST_GLOW_SECONDS = 0.45;
const HEAD_SPARK_INTERVAL = 0.05;
const HELD_SPARK_INTERVAL = 0.16;
const HEAD_SPARKS: SparkOptions = { spread: 1.4, speed: [30, 110], life: [0.25, 0.4], size: [1.5, 2], drag: 3, jitter: 1 };
const CLOSE_SPARK_COUNT = 28;
const CLOSE_SPARKS: SparkOptions = { angle: 0, spread: TAU, speed: [60, 240], life: [0.35, 0.8], size: [1.5, 2.5], drag: 2.5, jitter: 2 };

// Timers
const MAX_EXIT_DELAY = 3600;
const EXIT_TICK_MS = 100;
const ALARM_TICK_MS = 250;

const ALARM_COLORS = {
  muted: ["--muted-foreground", "#71717b"],
  accent: ["--lumesec", "#6219f3"],
  glint: ["--lumesec-glint", "#c9bdff"],
  shine: ["--lumesec-shine", "#3f12b0"],
  warning: ["--lumesec-warning", "#d97706"],
  destructive: ["--destructive", "#e5484d"],
} as const satisfies Record<string, ColorToken>;

type AlarmPalette = Palette<keyof typeof ALARM_COLORS>;

const tokenMix = (token: string, percent: number) => `color-mix(in srgb, var(${token}) ${percent}%, transparent)`;

const PLAN_ARMED_KEYFRAMES: Keyframe[] = [
  { borderColor: "var(--lumesec)", boxShadow: `0 0 0 1px ${tokenMix("--lumesec", 55)}, 0 0 36px 4px ${tokenMix("--lumesec", 30)}` },
  { borderColor: "var(--border)", boxShadow: "0 0 0 0 transparent, 0 0 0 0 transparent" },
];
const PLAN_ALARM_KEYFRAMES: Keyframe[] = [
  { borderColor: "var(--destructive)", boxShadow: `0 0 0 1px ${tokenMix("--destructive", 60)}, 0 0 40px 6px ${tokenMix("--destructive", 35)}` },
  { borderColor: "var(--border)", boxShadow: "0 0 0 0 transparent, 0 0 0 0 transparent" },
];
const ZONE_PULSE_KEYFRAMES: Keyframe[] = [{ fillOpacity: 0.25 }, { fillOpacity: 0.6 }];

/** Scratch values for the drawing loop, so a frame allocates nothing per dot. */
const MIX: RGB = [0, 0, 0];
const HEAD_POINT: PathPoint = { x: 0, y: 0, angle: 0 };

/* Helpers --------------------------------------------------------------------------------------------- */

interface ModeTrack {
  /** The mode this record belongs to. */
  mode: AlarmMode;
  /** The mode the exit delay has finished for, or null while arming or disarmed. */
  armedFor: AlarmMode | null;
  /** Counts the arming sessions; each change to an armed mode starts a new one. */
  session: number;
}

interface Readout {
  value: string;
  tone: string;
  caption: string;
  note: string;
  noteTone: string;
}

const isAlarmMode = (value: unknown): value is AlarmMode => typeof value === "string" && (ALL_MODES as readonly string[]).includes(value);

/** Whether `mode` arms the zone. */
function includes(zone: AlarmZone, mode: AlarmMode) {
  if (mode === "disarmed") return false;
  return (zone.modes ?? ARMED_MODES).includes(mode);
}

const contactName = (zone: AlarmZone) => zone.contact || zone.label;

const capitalize = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

const percentOf = (value: number, total: number) => `${((value / total) * 100).toFixed(3)}%`;

function zoneCount(zones: readonly AlarmZone[], mode: ArmedMode, locale: string) {
  const count = zones.filter((zone) => includes(zone, mode)).length;
  return count === 1 ? "1 zone" : `${formatNumber(count, 0, locale)} zones`;
}

/** "arms all 6 zones", "arms Entrance, Kitchen and Garage" or "arms no zones". */
function armsText(zones: readonly AlarmZone[], mode: ArmedMode, locale: string) {
  const names = zones.filter((zone) => includes(zone, mode)).map((zone) => zone.label);
  if (names.length === 0) return "arms no zones";
  if (names.length === zones.length && names.length > 2) return `arms all ${formatNumber(names.length, 0, locale)} zones`;
  if (names.length === 1) return `arms ${names[0]}`;
  return `arms ${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}

function play(element: Element | null, keyframes: Keyframe[], options: KeyframeAnimationOptions) {
  if (element && typeof element.animate === "function") element.animate(keyframes, options);
}

/* Geometry -------------------------------------------------------------------------------------------- */

/** A zone's stretch of the outline, in plan units clockwise from the entry. `end` may pass the outline's length. */
interface ZoneSpan {
  start: number;
  end: number;
}

/** The plan in plan units, rebuilt when the zones, the outline or the entry change. */
interface AlarmGeometry {
  zones: readonly AlarmZone[];
  polygons: Point[][];
  /** SVG `points` per zone. */
  points: string[];
  centroids: Point[];
  /** The outline, clockwise on screen. */
  sampler: PathSampler;
  /** Length of the outline; 0 when there is no usable outline. */
  length: number;
  /** Arc position of the entry on the sampler. */
  entry: number;
  entryPoint: PathPoint;
  spans: ZoneSpan[];
}

const isPoint = (point: Point | null | undefined): point is Point =>
  point !== null && point !== undefined && Number.isFinite(point.x) && Number.isFinite(point.y);

function buildGeometry(zones: readonly AlarmZone[], outline: readonly Point[] | null, entry: Point | null): AlarmGeometry {
  const polygons = zones.map((zone) => {
    const polygon: readonly Point[] = zone.polygon ?? NO_POINTS;
    return polygon.filter(isPoint);
  });
  const source: readonly Point[] = outline ?? boundingBox(polygons);
  let ring = source.filter(isPoint);
  if (ring.length < 3) ring = [];
  // the front runs clockwise on screen (y down), whichever way the outline was given
  if (signedArea(ring) < 0) ring = [...ring].reverse();
  const sampler = createPathSampler(ring, true);
  const length = ring.length >= 3 ? sampler.length : 0;
  const entryArc = length > 0 && isPoint(entry) ? nearestArc(sampler, length, entry) : 0;
  return {
    zones,
    polygons,
    points: polygons.map((polygon) => polygon.map((point) => `${point.x},${point.y}`).join(" ")),
    centroids: polygons.map((polygon) => polygonCentroid(polygon)),
    sampler,
    length,
    entry: entryArc,
    entryPoint: sampler.at(entryArc),
    spans: polygons.map((polygon) => spanOf(polygon, sampler, length, entryArc)),
  };
}

function boundingBox(polygons: readonly Point[][]): Point[] {
  let minX = Number.POSITIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;
  for (const polygon of polygons) {
    for (const point of polygon) {
      minX = Math.min(minX, point.x);
      minY = Math.min(minY, point.y);
      maxX = Math.max(maxX, point.x);
      maxY = Math.max(maxY, point.y);
    }
  }
  if (!(maxX > minX) || !(maxY > minY)) return [];
  return [
    { x: minX, y: minY },
    { x: maxX, y: minY },
    { x: maxX, y: maxY },
    { x: minX, y: maxY },
  ];
}

/** Twice the signed area; positive for a polygon that runs clockwise on screen (y down). */
function signedArea(points: readonly Point[]) {
  let sum = 0;
  for (let i = 0; i < points.length; i++) {
    const a = points[i];
    const b = points[(i + 1) % points.length];
    sum += a.x * b.y - b.x * a.y;
  }
  return sum;
}

function nearestArc(sampler: PathSampler, length: number, target: Point) {
  const count = Math.max(1, Math.ceil(length / 0.25));
  const point: PathPoint = { x: 0, y: 0, angle: 0 };
  let best = 0;
  let bestDistance = Number.POSITIVE_INFINITY;
  for (let i = 0; i < count; i++) {
    const arc = (i * length) / count;
    sampler.at(arc, point);
    const distance = Math.hypot(point.x - target.x, point.y - target.y);
    if (distance < bestDistance) {
      bestDistance = distance;
      best = arc;
    }
  }
  return best;
}

/**
 * The shortest stretch of the outline that covers every sample within `OWN_DISTANCE` of the zone, wrapping past the
 * entry where needed. A zone that does not touch the outline gets the nearest sample.
 */
function spanOf(polygon: readonly Point[], sampler: PathSampler, length: number, entry: number): ZoneSpan {
  if (length <= 0) return { start: 0, end: 0 };
  const count = Math.max(1, Math.ceil(length / SPAN_STEP));
  const point: PathPoint = { x: 0, y: 0, angle: 0 };
  const positions: number[] = [];
  let nearest = 0;
  let nearestDistance = Number.POSITIVE_INFINITY;
  for (let i = 0; i < count; i++) {
    const u = (i * length) / count;
    sampler.at(entry + u, point);
    const distance = distanceToPolygon(point.x, point.y, polygon);
    if (distance <= OWN_DISTANCE) positions.push(u);
    if (distance < nearestDistance) {
      nearestDistance = distance;
      nearest = u;
    }
  }
  if (positions.length === 0) return { start: nearest, end: nearest };
  // the span is the circle minus its largest gap between samples
  const last = positions.length - 1;
  let gap = positions[0] + length - positions[last];
  let gapAfter = last;
  for (let i = 0; i < last; i++) {
    const between = positions[i + 1] - positions[i];
    if (between > gap) {
      gap = between;
      gapAfter = i;
    }
  }
  const start = positions[(gapAfter + 1) % positions.length];
  return { start, end: start + (length - gap) };
}

/* Motion state ---------------------------------------------------------------------------------------- */

/** Progress of the exit delay. */
interface ExitState {
  /** Share of the perimeter the front has covered, 0 to 1. */
  p: number;
  /** `clockNow()` of the last advance. */
  since: number;
  /** Index of the zone holding the front, or -1. */
  heldBy: number;
}

/** The perimeter dots, in CSS px, rebuilt on resize and when the geometry changes. */
interface PerimeterLayout {
  count: number;
  /** Outline length in plan units. */
  length: number;
  sx: number;
  sy: number;
  x: Float32Array;
  y: Float32Array;
  /** Arc position in plan units, clockwise from the entry. */
  u: Float32Array;
  jitter: Float32Array;
  phase: Float32Array;
  speed: Float32Array;
  /** Indices of the zones each dot belongs to. */
  owners: number[][];
  entryX: number;
  entryY: number;
}

interface AlarmInks {
  dot: RGB;
  accent: RGB;
  head: RGB;
  warning: RGB;
  destructive: RGB;
  glow: RGB;
  glowAlpha: number;
  sparks: RGB[];
  heldSparks: RGB[];
  dark: boolean;
}

/** Everything the animation loop and the exit timer mutate. Lives in a ref, never in React state. */
interface AlarmMotion {
  phase: AlarmPhase;
  exitDelay: number;
  exit: ExitState;
  /** The drawn front in plan units, on a spring behind the exit progress. */
  head: { position: number; velocity: number };
  geometry: AlarmGeometry;
  layout: PerimeterLayout | null;
  /** Per zone: bypassed. */
  bypassed: boolean[];
  /** Per zone: open and not bypassed. */
  open: boolean[];
  /** Zones that stop the front: open, not bypassed and armed by the mode. */
  blockers: number[];
  inks: AlarmInks | null;
  inksFrom: AlarmPalette | null;
  /** `clockNow()` when the closing pulse started, or 0. */
  closeStart: number;
  /** The closing burst is due. */
  burst: boolean;
  glowStart: number;
  sparks: Sparks | null;
  sparkClock: number;
  fxLive: boolean;
  dirty: boolean;
  lastDraw: number;
}

function createMotion(phase: AlarmPhase, geometry: AlarmGeometry, exitDelay: number): AlarmMotion {
  return {
    phase,
    exitDelay,
    exit: { p: 0, since: 0, heldBy: -1 },
    head: { position: 0, velocity: 0 },
    geometry,
    layout: null,
    bypassed: [],
    open: [],
    blockers: [],
    inks: null,
    inksFrom: null,
    closeStart: 0,
    burst: false,
    glowStart: 0,
    sparks: null,
    sparkClock: 0,
    fxLive: false,
    dirty: true,
    lastDraw: 0,
  };
}

/**
 * Moves the exit delay on to `now`. The front may not pass the start of a blocking zone's span (or, for a zone that
 * opened behind it, its current position), so the countdown holds there. Called by the timer and the loop alike.
 */
function advanceExit(m: AlarmMotion, now: number) {
  const exit = m.exit;
  const delta = Math.max(0, now - exit.since) / 1000;
  exit.since = Math.max(exit.since, now);
  const length = m.geometry.length;
  let limit = 1;
  let holder = -1;
  if (m.blockers.length) {
    if (length > 0) {
      const front = exit.p * length;
      let stop = length;
      for (const index of m.blockers) {
        const span = m.geometry.spans[index];
        if (!span) continue;
        const at = Math.max(span.start, front);
        if (at < stop) {
          stop = at;
          holder = index;
        }
      }
      limit = stop / length;
    } else {
      // no outline to place the zone on: an open zone holds the countdown where it is
      limit = exit.p;
      holder = m.blockers[0];
    }
  }
  const step = m.exitDelay > 0 ? delta / m.exitDelay : Number.POSITIVE_INFINITY;
  exit.p = Math.max(exit.p, Math.min(limit, exit.p + step));
  exit.heldBy = holder >= 0 && limit < 1 && exit.p >= limit - 1e-9 ? holder : -1;
}

/** Ids of the zones whose span the front has passed, joined for cheap comparison in state. */
function passedKey(m: AlarmMotion) {
  const { spans, zones, length } = m.geometry;
  const front = m.exit.p * length;
  const ids: string[] = [];
  spans.forEach((span, index) => {
    if (m.exit.p >= 1 || span.end <= front + 1e-6) ids.push(zones[index].id);
  });
  return ids.join(ID_SEPARATOR);
}

function buildInks(palette: AlarmPalette): AlarmInks {
  const head = palette.dark ? palette.glint : palette.shine;
  return {
    dot: palette.muted,
    accent: palette.accent,
    head,
    warning: palette.warning,
    destructive: palette.destructive,
    glow: palette.dark ? palette.glint : palette.accent,
    glowAlpha: palette.dark ? 0.55 : 0.28,
    sparks: [palette.accent, head],
    heldSparks: [palette.warning],
    dark: palette.dark,
  };
}

function buildLayout(width: number, height: number, geometry: AlarmGeometry): PerimeterLayout {
  const sx = width / PLAN_WIDTH;
  const sy = height / PLAN_HEIGHT;
  const length = geometry.length;
  const count = length > 0 ? Math.max(12, Math.round((length * (sx + sy)) / 2 / DOT_SPACING)) : 0;
  const x = new Float32Array(count);
  const y = new Float32Array(count);
  const u = new Float32Array(count);
  const jitter = new Float32Array(count);
  const phase = new Float32Array(count);
  const speed = new Float32Array(count);
  const owners: number[][] = [];
  const point: PathPoint = { x: 0, y: 0, angle: 0 };
  for (let i = 0; i < count; i++) {
    const arc = (i * length) / count;
    geometry.sampler.at(geometry.entry + arc, point);
    x[i] = point.x * sx;
    y[i] = point.y * sy;
    u[i] = arc;
    jitter[i] = hash(i * 1.37 + 0.11);
    phase[i] = hash(i * 2.71 + 0.53) * TAU;
    speed[i] = 2 + hash(i * 0.91 + 0.29) * 4;
    const list: number[] = [];
    geometry.polygons.forEach((polygon, index) => {
      if (distanceToPolygon(point.x, point.y, polygon) <= OWN_DISTANCE) list.push(index);
    });
    owners.push(list);
  }
  return {
    count,
    length,
    sx,
    sy,
    x,
    y,
    u,
    jitter,
    phase,
    speed,
    owners,
    entryX: geometry.entryPoint.x * sx,
    entryY: geometry.entryPoint.y * sy,
  };
}

/** A dot is in a gap when every zone it belongs to is bypassed. */
function isGap(owners: readonly number[], bypassed: readonly boolean[]) {
  if (owners.length === 0) return false;
  for (const index of owners) if (!bypassed[index]) return false;
  return true;
}

function ownsAny(owners: readonly number[], flags: readonly boolean[]) {
  for (const index of owners) if (flags[index]) return true;
  return false;
}

function mixInto(out: RGB, from: RGB, to: RGB, t: number): RGB {
  out[0] = from[0] + (to[0] - from[0]) * t;
  out[1] = from[1] + (to[1] - from[1]) * t;
  out[2] = from[2] + (to[2] - from[2]) * t;
  return out;
}

/** The drawn front in CSS px within the plan, with its direction of travel. */
function headPoint(m: AlarmMotion, layout: PerimeterLayout): PathPoint {
  const { geometry } = m;
  geometry.sampler.at(geometry.entry + clamp(m.head.position, 0, geometry.length), HEAD_POINT);
  HEAD_POINT.x *= layout.sx;
  HEAD_POINT.y *= layout.sy;
  return HEAD_POINT;
}

/** The perimeter: one dot every 4 px along the outline, coloured by the phase. */
function paintPerimeter(
  surface: CanvasSurface,
  layout: PerimeterLayout,
  inks: AlarmInks,
  m: AlarmMotion,
  now: number,
  reduced: boolean,
  batch: DotBatch,
) {
  const { context, width, height } = surface;
  context.clearRect(0, 0, width, height);
  const count = layout.count;
  if (count === 0) return;
  const length = layout.length;
  const t = now / 1000;
  const spacing = length / count;
  const head = clamp(m.head.position, 0, length);
  const held = m.phase === "arming" && m.exit.heldBy >= 0;
  const firstAhead = Math.ceil((m.exit.p * length) / spacing - 1e-6);
  const blinkOn = reduced || Math.floor(t * BLINK_HZ * 2) % 2 === 0;
  const closing = m.phase === "armed" && m.closeStart > 0;
  const closeFront = closing ? clamp((now - m.closeStart) / CLOSE_MS, 0, 1) * length : 0;
  const glint = ((t / GLINT_PERIOD) % 1) * length;

  for (let i = 0; i < count; i++) {
    const u = layout.u[i];
    const owners = layout.owners[i];
    let color: RGB = inks.dot;
    let alpha = IDLE_ALPHA;
    let size = DOT_SIZE;

    if (m.phase === "disarmed") {
      // plain until armed; an open door or window tints its stretch of the outline
      if (ownsAny(owners, m.open)) {
        color = inks.warning;
        alpha = OPEN_ALPHA;
      }
    } else if (isGap(owners, m.bypassed)) {
      alpha = GAP_ALPHA;
    } else if (m.phase === "arming") {
      const lead = head - u;
      const threshold = reduced ? 0 : layout.jitter[i] * REVEAL_UNITS;
      const lit = reduced ? head > 0 && lead >= 0 : lead > threshold;
      if (lit) {
        // a procedural reveal: dots near the front switch on in jittered order, fresh ones glow toward the glint
        const appear = reduced ? 1 : clamp((lead - threshold) / APPEAR_UNITS, 0, 1);
        const fresh = reduced ? 0 : Math.exp(-lead / FRESH_UNITS);
        const twinkle = reduced ? 1 : 0.9 + 0.1 * Math.sin(t * layout.speed[i] + layout.phase[i]);
        mixInto(MIX, inks.accent, inks.head, fresh * 0.85);
        if (appear < 1) mixInto(MIX, inks.dot, MIX, appear);
        color = MIX;
        alpha = lerp(IDLE_ALPHA, LIT_ALPHA * twinkle + fresh * 0.15, appear);
        size = DOT_SIZE + fresh * 0.5 * appear;
      } else if (held) {
        const ahead = i - firstAhead;
        if (ahead >= 0 && ahead < BLINK_DOTS) {
          color = inks.warning;
          alpha = blinkOn ? 0.95 : 0.3;
        }
      }
    } else if (m.phase === "armed") {
      color = inks.accent;
      alpha = ARMED_ALPHA;
      if (ownsAny(owners, m.open)) {
        color = inks.warning;
        alpha = OPEN_ALPHA;
      } else if (closing) {
        // the closing pulse: lit ahead of the band, settled behind it
        const distance = closeFront - u;
        if (distance < 0) alpha = LIT_ALPHA;
        const band = Math.exp(-(distance * distance) / (2 * CLOSE_SIGMA * CLOSE_SIGMA));
        color = mixInto(MIX, inks.accent, inks.head, band);
        alpha = Math.max(alpha, band);
        size = DOT_SIZE + band * 0.75;
      } else if (!reduced) {
        // one glint with a short tail travels round every 6 s
        let behind = glint - u;
        if (behind < 0) behind += length;
        const ahead = length - behind;
        const value = Math.max(Math.exp(-behind / GLINT_TAIL), Math.exp(-(ahead * ahead) / 4));
        if (value > 0.02) {
          color = mixInto(MIX, inks.accent, inks.head, value * 0.9);
          alpha = ARMED_ALPHA + 0.6 * value;
          size = DOT_SIZE + 0.5 * value;
        }
      }
    } else {
      // alarm: the ring turns red and three pulses circle it once a second
      color = inks.destructive;
      alpha = reduced ? 0.8 : ALARM_ALPHA;
      if (!reduced) {
        let value = 0;
        for (let k = 0; k < 3; k++) {
          const center = ((t * ALARM_LAPS + k / 3) % 1) * length;
          let distance = Math.abs(u - center);
          if (distance > length / 2) distance = length - distance;
          value += Math.exp(-(distance * distance) / (2 * ALARM_SIGMA * ALARM_SIGMA));
        }
        value = Math.min(1, value);
        alpha = ALARM_ALPHA + 0.65 * value;
        size = DOT_SIZE + 0.6 * value;
      }
    }
    batch.add(layout.x[i], layout.y[i], size, color, alpha);
  }

  // the head: three glint dots just behind the front
  if (m.phase === "arming" && !reduced && head > 0) {
    const last = Math.ceil(head / spacing - 1e-6) - 1;
    for (let k = 0; k < 3; k++) {
      const index = last - k;
      if (index < 0) break;
      batch.add(layout.x[index], layout.y[index], HEAD_SIZE, inks.head, 1 - k * 0.22);
    }
  }
  batch.flush(context);
}

/** The head's glow, the closing glow and the sparks, on the canvas that reaches past the plan. Returns whether anything is alive. */
function paintEffects(
  surface: CanvasSurface,
  layout: PerimeterLayout,
  inks: AlarmInks,
  m: AlarmMotion,
  now: number,
  delta: number,
  headLive: boolean,
) {
  const { context, width, height } = surface;
  context.clearRect(0, 0, width, height);
  let live = false;
  if (headLive) {
    const point = headPoint(m, layout);
    withLight(context, inks.dark, () =>
      drawGlow(context, inks.glow, point.x + FX_BLEED, point.y + FX_BLEED, HEAD_GLOW_RADIUS, inks.glowAlpha),
    );
    live = true;
  }
  if (m.glowStart > 0) {
    const t = Math.max(0, now - m.glowStart) / 1000;
    if (t < BURST_GLOW_SECONDS) {
      const fade = 1 - t / BURST_GLOW_SECONDS;
      withLight(context, inks.dark, () =>
        drawGlow(context, inks.glow, layout.entryX + FX_BLEED, layout.entryY + FX_BLEED, BURST_GLOW_RADIUS, inks.glowAlpha * fade * fade),
      );
      live = true;
    } else m.glowStart = 0;
  }
  if (m.sparks?.step(context, delta)) live = true;
  return live;
}

/** The current time in ms, for the animation loop and event handlers (never read during render). */
function clockNow() {
  return performance.now();
}
