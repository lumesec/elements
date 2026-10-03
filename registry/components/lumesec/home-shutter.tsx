"use client";

import * as React from "react";

import { roundRectPath, useCanvas, type CanvasSurface } from "@/lib/lumesec/canvas";
import { usePalette, type ColorToken, type Palette } from "@/lib/lumesec/color";
import {
  approach,
  bayer,
  createLayer,
  DotBatch,
  drawGlow,
  finiteOr,
  FX_BLEED,
  HOME_BUTTON,
  HOME_CARD,
  HOME_FX_CANVAS,
  HomeIcon,
  HomeSlider,
  lightInk,
  mixOklab,
  RollDigits,
  StatusChip,
  travelStep,
  useDragGesture,
  withLight,
} from "@/lib/lumesec/home";
import { clamp, hash, mixRgb, rgba, smoothstep, type RGB } from "@/lib/lumesec/math";
import { prefersReducedMotion, useAnimationLoop } from "@/lib/lumesec/motion";
import { Sparks } from "@/lib/lumesec/sparks";
import { useControllableState } from "@/lib/lumesec/use-controllable-state";
import { cn } from "@/lib/utils";

/** The kind of cover: a roller shutter outside the glass, or a venetian blind with tilting slats inside it. */
export type ShutterVariant = "roller" | "venetian";

/** Props of `HomeShutter`. */
export interface HomeShutterProps extends Omit<React.ComponentProps<"div">, "defaultValue" | "onChange"> {
  /** Controlled target, percent open (0 closed, 100 open). Use with `onValueChange`. */
  value?: number;
  /** Initial target when uncontrolled, percent open. Default 64. */
  defaultValue?: number;
  /** Called with the new target on release of a drag or tap, on the Open, Stop and Close buttons and on each key press. */
  onValueChange?: (value: number) => void;
  /**
   * Reported position from the device, percent open. The drawing eases to each report and the readout shows it.
   * When omitted the cover is simulated: it travels to the target at the speed of its motor.
   */
  position?: number;
  /** A roller shutter, or a venetian blind with tilting slats. Default `roller`. */
  variant?: ShutterVariant;
  /** Controlled slat opening for `venetian`, 0 (closed) to 100 (horizontal). Use with `onTiltChange`. */
  tilt?: number;
  /** Initial slat opening when uncontrolled. Default 60. */
  defaultTilt?: number;
  /** Called with the new slat opening when the Slats slider or a horizontal drag on the window is released, and on the slider's keys. */
  onTiltChange?: (tilt: number) => void;
  /** Seconds for a full open or close. Sets the simulated speed and the remaining time. Default 20. */
  travelSeconds?: number;
  /** Called when Stop is pressed, or Escape is pressed on the window, while the cover moves. */
  onStop?: () => void;
  /** Strength of the sunlight, 0 to 1. Default 0.85. */
  sun?: number;
  /** Angle of the sun above the horizon in degrees, 5 to 85. A lower sun reaches further into the room. Default 35. */
  sunAngle?: number;
  /** Heading of the card and the accessible name of the window slider. Default "Living room window". */
  label?: string;
  /** Dims the controls and ignores pointer and keyboard input. The drawing keeps following the props. */
  disabled?: boolean;
}

/**
 * A roller shutter or a venetian blind over a window. Drag the window to set the position: a dashed line marks the
 * target at once, and the cover follows at the speed of its motor while the remaining time counts down. Sunlight
 * comes in under the edge and spreads across the floor as dots with an uneven front. A venetian blind also tilts
 * its slats, and the light on the floor breaks into bands that narrow as the slats close. When a shutter closes
 * fully, dust puffs out from the sill past the edge of the card.
 *
 * @example
 * <HomeShutter variant="venetian" defaultValue={64} travelSeconds={12} onValueChange={(open) => send(open)} />
 */
export function HomeShutter({
  value,
  defaultValue = 64,
  onValueChange,
  position,
  variant = "roller",
  tilt,
  defaultTilt = 60,
  onTiltChange,
  travelSeconds = 20,
  onStop,
  sun = 0.85,
  sunAngle = 35,
  label = "Living room window",
  disabled = false,
  className,
  ...props
}: HomeShutterProps) {
  const kind: ShutterVariant = variant === "venetian" ? "venetian" : "roller";
  const travel = finiteOr(travelSeconds, 20, 0.5, 3600);
  const sunlight = finiteOr(sun, 0.85, 0, 1);
  const elevation = finiteOr(sunAngle, 35, 5, 85);
  const reported = position !== undefined && Number.isFinite(position) ? clamp(position, 0, 100) : null;

  const [target, setTarget] = useControllableState<number>({
    value: value === undefined ? undefined : toPercent(value),
    defaultValue: toPercent(defaultValue),
    onChange: onValueChange,
  });
  const [slatTilt, setSlatTilt] = useControllableState<number>({
    value: tilt === undefined ? undefined : toPercent(tilt),
    defaultValue: toPercent(defaultTilt),
    onChange: onTiltChange,
  });
  /** The target under the pointer while the window is pressed or dragged vertically, else null. */
  const [liveTarget, setLiveTarget] = React.useState<number | null>(null);
  /** The slat opening while the window is dragged sideways, else null. */
  const [windowTilt, setWindowTilt] = React.useState<number | null>(null);
  const [dragging, setDragging] = React.useState(false);
  // The simulated cover, as the loop last reported it: the rounded position and whether the motor runs.
  const [simPosition, setSimPosition] = React.useState(() => Math.round(reported ?? target));
  const [simMoving, setSimMoving] = React.useState(false);

  const current = reported ?? simPosition;
  const readout = Math.round(current);
  const moving = reported !== null ? Math.abs(target - reported) >= 0.5 : simMoving;
  const shownTarget = Math.round(liveTarget ?? target);
  // the tag follows the pointer and the travel; a sideways drag turns the slats and leaves the target alone
  const showTarget = liveTarget !== null || moving;
  const rising = target > current;
  const eta = Math.max(1, Math.ceil((Math.abs(target - current) / 100) * travel - 1e-6));
  const etaText = eta < 60 ? String(eta) : String(Math.ceil(eta / 60));
  const etaUnit = eta < 60 ? "s" : "min";
  const shownTilt = Math.round(windowTilt ?? slatTilt);
  const labelId = React.useId();

  const valueText =
    moving && !dragging ? `${readout} % open, moving to ${Math.round(target)} %` : `${shownTarget} % open`;
  const liveText = moving ? `${label}: moving to ${Math.round(target)} %` : `${label}: ${readout} % open`;
  const venting = kind === "roller" && readout > 0 && readout < VENT_START;
  const idleText = kind === "venetian" ? "Venetian blind" : venting ? "Roller shutter · vent position" : "Roller shutter";

  const stageRef = React.useRef<HTMLDivElement>(null);
  const canvasRef = React.useRef<HTMLCanvasElement>(null);
  const fxRef = React.useRef<HTMLCanvasElement>(null);
  const hitRef = React.useRef<HTMLDivElement>(null);
  const motion = React.useRef(createMotion(reported ?? target, slatTilt));
  const layout = React.useRef<StageGeometry | null>(null);
  const staticLayer = React.useRef<CanvasSurface | null>(null);
  const staticKey = React.useRef("");
  const shades = React.useRef<Shades | null>(null);
  const batch = React.useRef<DotBatch | null>(null);
  const sparks = React.useRef<Sparks | null>(null);

  const loop = useAnimationLoop(stageRef, frame);
  const colors = usePalette(stageRef, SHUTTER_COLORS, () => {
    staticKey.current = "";
    loop.kick();
  });
  const surface = useCanvas(canvasRef, (next) => {
    layout.current = buildGeometry(next.width);
    staticKey.current = "";
    loop.kick();
  });
  const fxSurface = useCanvas(fxRef, () => loop.kick());

  // Every input that changes the picture restarts the loop; the loop stops itself once everything has settled.
  React.useEffect(() => {
    loop.kick();
  }, [loop, target, liveTarget, slatTilt, windowTilt, reported, kind, sunlight, elevation, travel, dragging]);

  function frame(_time: number, delta: number) {
    const state = motion.current;
    const reduced = prefersReducedMotion();

    // The cover: eased to each report, or driven at motor speed toward the target.
    let coverMoving = false;
    if (reported !== null) {
      state.cover.velocity = 0;
      if (reduced) state.cover.position = reported;
      else {
        state.cover.position = approach(state.cover.position, reported, delta, REPORT_HALF_LIFE);
        if (Math.abs(state.cover.position - reported) < 0.02) state.cover.position = reported;
      }
      coverMoving = state.cover.position !== reported;
    } else if (reduced) {
      state.cover.position = target;
      state.cover.velocity = 0;
    } else {
      coverMoving = travelStep(state.cover, target, delta, travel);
    }
    const open = clamp(state.cover.position, 0, 100);
    if (reported === null) {
      const rounded = Math.round(open);
      if (rounded !== state.shownPosition) {
        state.shownPosition = rounded;
        setSimPosition(rounded);
      }
      if (coverMoving !== state.shownMoving) {
        state.shownMoving = coverMoving;
        setSimMoving(coverMoving);
      }
    }

    // The slats turn on their own small motor.
    const tiltGoal = windowTilt ?? slatTilt;
    let slatsMoving = false;
    if (reduced) {
      state.slats.position = tiltGoal;
      state.slats.velocity = 0;
    } else {
      slatsMoving = travelStep(state.slats, tiltGoal, delta, SLAT_SECONDS);
    }

    // The ghost edge and the dashed line show while a target is set and the cover has not reached it.
    const ghostTarget = liveTarget ?? target;
    const ghostGoal = state.dragging || Math.abs(ghostTarget - open) > 0.4 ? 1 : 0;
    state.ghost = reduced ? ghostGoal : approach(state.ghost, ghostGoal, delta, GHOST_HALF_LIFE);
    if (Math.abs(state.ghost - ghostGoal) < 0.01) state.ghost = ghostGoal;

    const geometry = layout.current;
    const palette = colors.current;
    const canvas = surface.current;
    const dots = (batch.current ??= new DotBatch());
    const dust = (sparks.current ??= new Sparks());

    // The bottom bar lands on the sill: the stage gives a little and dust puffs out on both sides.
    const landed = state.lastOpen > 0.5 && open <= 0.001;
    state.lastOpen = open;

    let floorBusy = false;
    if (geometry && palette && canvas) {
      const colorSet = shadesFor(shades, palette);
      if (landed && !reduced) {
        fireDust(dust, geometry, colorSet);
        const stage = stageRef.current;
        if (stage && typeof stage.animate === "function") stage.animate(LAND_KEYFRAMES, { duration: 240, easing: "cubic-bezier(.2,.8,.2,1)" });
      }
      const key = `${canvas.width}x${canvas.height}@${canvas.dpr}|${kind}|${sunlight}|${elevation}`;
      if (staticKey.current !== key || !staticLayer.current) {
        staticLayer.current = createLayer(canvas.width, canvas.height, canvas.dpr, staticLayer.current);
        if (staticLayer.current) {
          paintStaticLayer(staticLayer.current.context, geometry, colorSet, kind, sunlight, elevation, palette.dark, dots);
          staticKey.current = key;
        }
      }
      const opening = windowOpening(geometry, kind, open, state.slats.position);
      floorBusy = updateFloor(geometry.floor, geometry, opening, Math.tan((elevation * Math.PI) / 180), sunlight > 0.001, delta, reduced);
      paintFrame(canvas.context, canvas, staticLayer.current, geometry, colorSet, opening, {
        open,
        ghost: state.ghost,
        ghostTarget,
        sun: sunlight,
        dark: palette.dark,
        batch: dots,
      });
    }

    const fx = fxSurface.current;
    let dustLive = false;
    if (fx && (dust.active || state.fxDirty)) {
      fx.context.clearRect(0, 0, fx.width, fx.height);
      dustLive = dust.step(fx.context, delta);
      state.fxDirty = dustLive;
    } else if (!fx) {
      dust.clear();
    }

    return coverMoving || slatsMoving || state.ghost !== ghostGoal || floorBusy || dustLive;
  }

  /** Stops the cover where its motor can brake, and reports that position as the new target. */
  function stop() {
    if (disabled || !moving) return;
    const state = motion.current;
    let at: number;
    if (reported !== null) {
      at = Math.round(reported);
    } else {
      // a motor brakes over a short distance: stop on the next whole percent in the direction of travel
      const coast = state.cover.position + state.cover.velocity * BRAKE_SECONDS;
      at = state.cover.velocity > 0 ? Math.ceil(coast - 1e-6) : Math.floor(coast + 1e-6);
    }
    setTarget(clamp(at, 0, 100));
    onStop?.();
    loop.kick();
  }

  /** The slat opening for a sideways drag: the full width of the window turns the slats a little more than fully. */
  function tiltFromDrag(dx: number, width: number) {
    return clamp(Math.round(motion.current.dragTilt + (dx / Math.max(1, width - 2 * BORDER)) * 100 * TILT_GAIN), 0, 100);
  }

  const gesture = useDragGesture({
    disabled,
    onStart: (drag, event) => {
      event.preventDefault();
      hitRef.current?.focus({ preventScroll: true });
      const state = motion.current;
      state.dragging = true;
      state.axis = kind === "roller" ? "y" : null;
      state.dragTilt = slatTilt;
      setDragging(true);
      setLiveTarget(percentAt(drag.y + HIT_TOP, kind));
      loop.kick();
    },
    onMove: (drag) => {
      const state = motion.current;
      if (state.axis === null) {
        // a venetian blind waits for a clear direction: up and down moves the blind, sideways turns the slats
        if (Math.hypot(drag.dx, drag.dy) < AXIS_LOCK) return;
        state.axis = Math.abs(drag.dx) > Math.abs(drag.dy) ? "x" : "y";
        if (state.axis === "x") setLiveTarget(null);
      }
      if (state.axis === "x") setWindowTilt(tiltFromDrag(drag.dx, drag.width));
      else setLiveTarget(percentAt(drag.y + HIT_TOP, kind));
      loop.kick();
    },
    onEnd: (drag, { cancelled }) => {
      const state = motion.current;
      const axis = state.axis;
      state.dragging = false;
      state.axis = null;
      setDragging(false);
      setLiveTarget(null);
      setWindowTilt(null);
      if (!cancelled) {
        if (axis === "x") setSlatTilt(tiltFromDrag(drag.dx, drag.width));
        else setTarget(percentAt(drag.y + HIT_TOP, kind));
      }
      loop.kick();
    },
  });

  function handleKeyDown(event: React.KeyboardEvent<HTMLDivElement>) {
    if (disabled || motion.current.dragging) return;
    if (event.key === "Escape") {
      if (!moving) return;
      event.preventDefault();
      stop();
      return;
    }
    const { key } = event;
    if (keyTarget(key, target) === null) return;
    event.preventDefault();
    // from the latest target, so presses that arrive before a re-render still add up
    setTarget((previous) => keyTarget(key, previous) ?? previous);
  }

  return (
    <div
      data-slot="home-shutter"
      role="group"
      aria-labelledby={labelId}
      data-variant={kind}
      data-state={moving ? "moving" : "idle"}
      data-disabled={disabled ? "" : undefined}
      className={cn(
        HOME_CARD,
        "isolate grid w-full max-w-[360px] min-w-0 gap-3 p-4 text-foreground select-none [-webkit-tap-highlight-color:transparent]",
        className,
      )}
      {...props}
    >
      <div className="flex min-w-0 items-start justify-between gap-3">
        <div className="grid min-w-0 gap-1">
          <span id={labelId} className="truncate text-[13.5px] leading-5 font-medium text-foreground">
            {label}
          </span>
          <div aria-hidden="true" className="flex h-5 min-w-0 items-center">
            {moving ? (
              <StatusChip tone="accent" className="h-5 gap-1 px-1.5 text-[11px]">
                <svg viewBox="0 0 10 10" className={cn("size-2.5 shrink-0", rising ? "" : "rotate-180")} aria-hidden="true">
                  <path d="M5 8.2V2M2.4 4.5 5 1.8l2.6 2.7" fill="none" stroke="currentColor" strokeWidth={1.3} strokeLinecap="round" strokeLinejoin="round" />
                </svg>
                <span>{`to ${Math.round(target)} %`}</span>
                <span className="opacity-50">·</span>
                <span className="flex items-baseline gap-0.5">
                  <RollDigits value={etaText} />
                  <span>{etaUnit}</span>
                </span>
              </StatusChip>
            ) : (
              <span className="truncate text-[12px] leading-4 text-muted-foreground">{idleText}</span>
            )}
          </div>
        </div>
        <div className="flex shrink-0 items-baseline gap-1 pt-0.5 whitespace-nowrap">
          {/* While the simulated motor runs the digits tick like a counter; reported readings roll */}
          <RollDigits
            value={String(readout)}
            animate={!(reported === null && moving)}
            className="text-[30px] leading-none font-semibold tracking-[-0.02em] text-foreground"
          />
          <span className="text-[13px] leading-none font-medium text-muted-foreground">% open</span>
        </div>
      </div>

      <span aria-live="polite" className="sr-only">
        {liveText}
      </span>

      <div ref={stageRef} className="@container relative h-[232px] min-w-0">
        <canvas ref={canvasRef} aria-hidden="true" className="absolute inset-0 block size-full" />
        <canvas ref={fxRef} aria-hidden="true" className={cn(HOME_FX_CANVAS, "z-[1]")} />
        <span
          aria-hidden="true"
          className={cn(
            "pointer-events-none absolute right-[42px] z-[2] -translate-y-1/2 rounded-md border border-[color-mix(in_srgb,var(--lumesec)_45%,var(--border))] bg-card px-1.5 py-[3px] font-mono text-[11px] leading-none text-lumesec tabular-nums transition-opacity duration-150 @max-[319px]:right-[34px] motion-reduce:transition-none",
            showTarget ? "opacity-100" : "opacity-0",
          )}
          style={{ top: edgeFor(shownTarget, kind) }}
        >
          {`${shownTarget} %`}
        </span>
        <div
          ref={hitRef}
          role="slider"
          tabIndex={disabled ? -1 : 0}
          aria-label={label}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={shownTarget}
          aria-valuetext={valueText}
          aria-orientation="vertical"
          aria-disabled={disabled || undefined}
          data-disabled={disabled ? "" : undefined}
          data-dragging={dragging ? "" : undefined}
          {...gesture}
          onKeyDown={handleKeyDown}
          className={cn(
            "absolute inset-x-[34px] top-0.5 z-[3] h-[148px] touch-none rounded-md outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-solid focus-visible:outline-lumesec @max-[319px]:inset-x-[26px] data-[disabled]:cursor-not-allowed",
            kind === "venetian" ? "cursor-move" : "cursor-ns-resize",
          )}
        />
      </div>

      {kind === "venetian" ? (
        <div className="flex min-w-0 items-center gap-3">
          <span aria-hidden="true" className="w-9 shrink-0 text-[12px] leading-4 text-muted-foreground">
            Slats
          </span>
          <HomeSlider
            label="Slats"
            value={windowTilt ?? slatTilt}
            onValueChange={setSlatTilt}
            valueText={(next) => `Slats ${Math.round(next)} % open`}
            disabled={disabled}
            className="min-w-0 flex-1"
          />
          <span aria-hidden="true" className="flex w-11 shrink-0 items-baseline justify-end gap-0.5 font-mono text-[12px] leading-4 text-foreground tabular-nums">
            <RollDigits value={String(shownTilt)} />
            <span className="text-muted-foreground">%</span>
          </span>
        </div>
      ) : null}

      <div className="grid grid-cols-3 gap-2">
        <button type="button" className={HOME_BUTTON} disabled={disabled} onClick={() => setTarget(100)}>
          <HomeIcon name="chevron-down" className="rotate-180" />
          Open
        </button>
        <button
          type="button"
          className={cn(HOME_BUTTON, "aria-disabled:cursor-default aria-disabled:opacity-50 aria-disabled:hover:border-border")}
          disabled={disabled}
          aria-disabled={!moving || undefined}
          onClick={stop}
        >
          <HomeIcon name="stop" />
          Stop
        </button>
        <button type="button" className={HOME_BUTTON} disabled={disabled} onClick={() => setTarget(0)}>
          <HomeIcon name="chevron-down" />
          Close
        </button>
      </div>
    </div>
  );
}

/* Constants ------------------------------------------------------------------------------------------- */

// Stage geometry in CSS pixels, from the top of the stage
const STAGE_HEIGHT = 232;
/** Width of the window frame around the glass. */
const BORDER = 2;
const CASSETTE_TOP = 2;
const HEAD_RAIL_TOP = 10;
/** Top of the glass. */
const FRAME_TOP = 18;
const FRAME_HEIGHT = 126;
const FRAME_BOTTOM = FRAME_TOP + FRAME_HEIGHT;
const SILL_TOP = FRAME_BOTTOM + BORDER;
const SILL_THICKNESS = 4;
const SILL_OVERHANG = 8;
const FLOOR_TOP = 156;
const FLOOR_BOTTOM = STAGE_HEIGHT;
const FLOOR_HEIGHT = FLOOR_BOTTOM - FLOOR_TOP;
/** The window slider's hit area starts at the top of the cassette, so its y maps onto the stage with this offset. */
const HIT_TOP = 2;
const MULLION_WIDTH = 3;
/** Soft ends of the floor, the veil and the wall line, in px. */
const EDGE_FADE = 24;

// Roller shutter
const ROLLER_SLAT = 10;
const ROLLER_JOINT = 1.5;
/** Joint width at the ventilation position, when the lowest slats hang apart and let thin lines of light through. */
const VENT_JOINT = 3;
const VENT_SLATS = 6;
/** Below this percentage the lowest slats separate. */
const VENT_START = 8;
const BOTTOM_BAR = 5;
/** Axle turn in radians per percent of travel. */
const AXLE_TURN = 0.22;

// Venetian blind
const SLAT_PITCH = 12;
const SLAT_DEPTH = 14;
const MAX_SLAT_ANGLE = (80 * Math.PI) / 180;
const SLAT_COUNT = Math.floor(FRAME_HEIGHT / SLAT_PITCH);
/** Raised slats pack into a bundle under the head rail, this far apart. */
const STACK_PITCH = 2.5;
const BOTTOM_RAIL = 4;
/** The bundle of all slats plus the bottom rail: the highest the rail can go. */
const STACK_HEIGHT = SLAT_COUNT * STACK_PITCH + BOTTOM_RAIL;
/** Seconds for the slats to turn from closed to horizontal. */
const SLAT_SECONDS = 1.5;
/** A sideways drag across the full window turns the slats by this share of their range. */
const TILT_GAIN = 1.25;
/** Pixels a venetian drag travels before it locks to moving the blind or turning the slats. */
const AXIS_LOCK = 6;

// Light on the floor
/** Ratio of the distances from the eye to the wall and to the front edge of the floor (row perspective). */
const PERSPECTIVE = 2.2;
/** How much wider the floor is drawn at its front edge than at the wall. */
const LATERAL_SPREAD = 0.45;
/** Sideways drift of the light per unit of depth: the sun stands to the right of the window. */
const AZIMUTH = 0.22;
/** Height of the sill above the floor, in wall pixels. */
const SILL_HEIGHT = FLOOR_TOP - FRAME_BOTTOM;
/** Floor depth (in wall pixels) shown at the front edge: light through the top of the open window at 35° lands just inside it. */
const DEPTH_MAX = ((FRAME_HEIGHT + SILL_HEIGHT) / Math.tan((35 * Math.PI) / 180)) * 1.04;
const ROW_NEAR = 2;
const ROW_FAR = 3.2;
const DOT_NEAR = 1.2;
const DOT_FAR = 2;
const COLUMN_PITCH = 3;
/** The spreading front: a newly lit dot waits up to this long, by its distance from the lit edge and its jitter. */
const SPREAD_SECONDS = 0.3;
const FADE_IN_SECONDS = 0.09;
const FADE_OUT_SECONDS = 0.2;
const TEXTURE_ALPHA = 0.13;

// Sky
const SKY_PITCH = 4;
const SKY_DOT = 1.5;
const SUN_RADIUS = 42;

// Motion
/** Half-life of the drawing easing toward a reported position, in seconds. */
const REPORT_HALF_LIFE = 0.12;
const GHOST_HALF_LIFE = 0.06;
/** Stop lands where the cover would coast in this time at its current speed. */
const BRAKE_SECONDS = 0.125;

const LAND_KEYFRAMES: Keyframe[] = [
  { transform: "translateY(0)" },
  { transform: "translateY(1.5px)", offset: 0.3 },
  { transform: "translateY(0)" },
];

const WHITE: RGB = [255, 255, 255];
const BLACK: RGB = [0, 0, 0];

const SHUTTER_COLORS = {
  foreground: ["--foreground", "#09090b"],
  muted: ["--muted-foreground", "#71717b"],
  card: ["--card", "#ffffff"],
  border: ["--border", "#e4e4e7"],
  accent: ["--lumesec", "#6219f3"],
  glint: ["--lumesec-glint", "#c9bdff"],
  warning: ["--lumesec-warning", "#d97706"],
  info: ["--lumesec-info", "#1e40af"],
} as const satisfies Record<string, ColorToken>;

type ShutterPalette = Palette<keyof typeof SHUTTER_COLORS>;

/* Values and geometry --------------------------------------------------------------------------------- */

/** Any number to a percentage 0-100. */
const toPercent = (value: number) => clamp(finiteOr(value, 0), 0, 100);

/** The target a key moves to from `from`, or null for keys the window slider ignores. */
function keyTarget(key: string, from: number): number | null {
  switch (key) {
    case "ArrowUp":
    case "ArrowRight":
      return clamp(Math.round(from + 5), 0, 100);
    case "ArrowDown":
    case "ArrowLeft":
      return clamp(Math.round(from - 5), 0, 100);
    case "PageUp":
      return clamp(Math.round(from + 25), 0, 100);
    case "PageDown":
      return clamp(Math.round(from - 25), 0, 100);
    case "Home":
      return 0;
    case "End":
      return 100;
    default:
      return null;
  }
}

/**
 * The y of the cover's bottom edge at a percentage: a roller shutter rolls up into its cassette; a venetian blind's
 * rail stops under the bundle of raised slats.
 */
function edgeFor(percent: number, kind: ShutterVariant) {
  const closed = 1 - clamp(percent, 0, 100) / 100;
  return kind === "roller" ? FRAME_TOP + closed * FRAME_HEIGHT : FRAME_TOP + STACK_HEIGHT + closed * (FRAME_HEIGHT - STACK_HEIGHT);
}

/** The whole percentage whose bottom edge sits at stage y. */
function percentAt(y: number, kind: ShutterVariant) {
  const top = kind === "roller" ? FRAME_TOP : FRAME_TOP + STACK_HEIGHT;
  const span = kind === "roller" ? FRAME_HEIGHT : FRAME_HEIGHT - STACK_HEIGHT;
  return clamp(Math.round((1 - (y - top) / span) * 100), 0, 100);
}

/** Depth into the room (0 at the wall, 1 at the front edge of the floor) of a floor row at stage y. */
function floorDepth(y: number) {
  const u = clamp((y - FLOOR_TOP) / FLOOR_HEIGHT, 0, 1);
  const z = 1 / (1 / PERSPECTIVE + u * (1 - 1 / PERSPECTIVE));
  return clamp((PERSPECTIVE - z) / (PERSPECTIVE - 1), 0, 1);
}

/** The floor's dot lattice: columns at a fixed pitch, rows closer together toward the wall. Index `column * rows + row`. */
interface FloorLattice {
  columns: number;
  rows: number;
  columnX: Float32Array;
  columnFade: Float32Array;
  rowY: Float32Array;
  rowSize: Float32Array;
  rowFade: Float32Array;
  /** Three depth samples per row (upper edge, centre, lower edge), 0-1. */
  rowDepth: Float32Array;
  /** The lateral perspective scale at each depth sample. */
  rowScale: Float32Array;
  /** Coverage a dot needs to light: ordered dither, so partial light shows as an even, thinner field. */
  threshold: Float32Array;
  /** Per-dot brightness variation, 0-1. */
  seed: Float32Array;
  /** Per-dot delay variation of the spreading front, 0-1. */
  jitter: Float32Array;
  /** Whether the dot shows as faint floor texture while unlit. */
  texture: Uint8Array;
  /** Current light, 0-1. */
  level: Float32Array;
  /** Seconds before a newly lit dot starts to fade in; -1 when not waiting. */
  wait: Float32Array;
}

interface StageGeometry {
  width: number;
  /** Left and right edges of the glass. */
  left: number;
  right: number;
  frameWidth: number;
  mullion: number;
  centerX: number;
  floor: FloorLattice;
}

function buildGeometry(width: number): StageGeometry {
  // the frame sits 36px in from the sides, 28px in a narrow card (the window slider's classes match)
  const inset = width < 320 ? 28 : 36;
  const left = inset;
  const right = width - inset;
  return { width, left, right, frameWidth: right - left, mullion: width / 2, centerX: width / 2, floor: buildFloor(width) };
}

function buildFloor(width: number): FloorLattice {
  const ys: number[] = [];
  for (let y = FLOOR_TOP + 1.5; y <= FLOOR_BOTTOM - 1; ) {
    ys.push(y);
    y += ROW_NEAR + (ROW_FAR - ROW_NEAR) * ((y - FLOOR_TOP) / FLOOR_HEIGHT);
  }
  const rows = ys.length;
  const columns = Math.max(1, Math.floor((width - 2) / COLUMN_PITCH) + 1);
  const firstX = (width - (columns - 1) * COLUMN_PITCH) / 2;
  const count = columns * rows;
  const floor: FloorLattice = {
    columns,
    rows,
    columnX: new Float32Array(columns),
    columnFade: new Float32Array(columns),
    rowY: new Float32Array(rows),
    rowSize: new Float32Array(rows),
    rowFade: new Float32Array(rows),
    rowDepth: new Float32Array(rows * 3),
    rowScale: new Float32Array(rows * 3),
    threshold: new Float32Array(count),
    seed: new Float32Array(count),
    jitter: new Float32Array(count),
    texture: new Uint8Array(count),
    level: new Float32Array(count),
    wait: new Float32Array(count).fill(-1),
  };
  for (let c = 0; c < columns; c++) {
    const x = firstX + c * COLUMN_PITCH;
    floor.columnX[c] = x;
    floor.columnFade[c] = smoothstep(0, EDGE_FADE, x) * smoothstep(width, width - EDGE_FADE, x);
  }
  for (let r = 0; r < rows; r++) {
    const y = ys[r];
    const t = (y - FLOOR_TOP) / FLOOR_HEIGHT;
    const spacing = ROW_NEAR + (ROW_FAR - ROW_NEAR) * t;
    floor.rowY[r] = y;
    floor.rowSize[r] = DOT_NEAR + (DOT_FAR - DOT_NEAR) * t;
    floor.rowFade[r] = 1 - 0.4 * smoothstep(FLOOR_BOTTOM - 16, FLOOR_BOTTOM, y);
    for (let s = 0; s < 3; s++) {
      const depth = floorDepth(y + ((s - 1) * spacing) / 3);
      floor.rowDepth[r * 3 + s] = depth;
      floor.rowScale[r * 3 + s] = 1 + LATERAL_SPREAD * depth;
    }
  }
  for (let c = 0; c < columns; c++) {
    for (let r = 0; r < rows; r++) {
      const i = c * rows + r;
      const seed = c * 131 + r * 17 + 3;
      floor.threshold[i] = 0.12 + 0.76 * bayer(c, r);
      floor.seed[i] = hash(seed);
      floor.jitter[i] = hash(seed + 0.61);
      floor.texture[i] = bayer(c + 2, r + 1) < 0.3 ? 1 : 0;
    }
  }
  return floor;
}

/* The opening and the light ---------------------------------------------------------------------------- */

/** What the cover leaves open this frame, in stage coordinates on the window. */
interface WindowOpening {
  kind: ShutterVariant;
  left: number;
  right: number;
  mullion: number;
  /** Bottom edge of the cover: the roller's bottom bar or the blind's rail. */
  edge: number;
  /** Roller: how far the lowest slats hang apart, 0-1. */
  vent: number;
  /** Venetian: top of the bottom rail. */
  railTop: number;
  /** Venetian: slats hanging on their ladders; the rest sit in the bundle. */
  lowered: number;
  /** Venetian: bottom of the bundle under the head rail. */
  stackBottom: number;
  /** Venetian: height of each tilted slat as seen from the front. */
  band: number;
  /** Venetian: slat angle 0 (horizontal) to 1 (closed). */
  closedness: number;
}

function windowOpening(geometry: StageGeometry, kind: ShutterVariant, open: number, tilt: number): WindowOpening {
  const edge = edgeFor(open, kind);
  // below 8 % the lowest roller slats hang apart; the last 2 % press them together again
  const vent = kind === "roller" ? smoothstep(VENT_START, VENT_START - 4, open) * smoothstep(0, 2, open) : 0;
  const railTop = edge - BOTTOM_RAIL;
  let lowered = 0;
  if (kind === "venetian") {
    for (let k = 0; k < SLAT_COUNT; k++) {
      const top = railTop - (k + 1) * SLAT_PITCH;
      if (top < FRAME_TOP + (SLAT_COUNT - k - 1) * STACK_PITCH) break;
      lowered = k + 1;
    }
  }
  const closedness = 1 - clamp(tilt, 0, 100) / 100;
  const angle = closedness * MAX_SLAT_ANGLE;
  return {
    kind,
    left: geometry.left,
    right: geometry.right,
    mullion: geometry.mullion,
    edge,
    vent,
    railTop,
    lowered,
    stackBottom: FRAME_TOP + (SLAT_COUNT - lowered) * STACK_PITCH,
    band: Math.max(1.5, SLAT_DEPTH * Math.sin(angle)),
    closedness,
  };
}

/** Whether light passes the window at (x, y): 1 through the open part, the vent slits and the slat gaps, else 0. */
function transmission(opening: WindowOpening, x: number, y: number) {
  if (x < opening.left || x > opening.right || y < FRAME_TOP || y > FRAME_BOTTOM) return 0;
  if (Math.abs(x - opening.mullion) < MULLION_WIDTH / 2 + 0.5) return 0;
  if (y >= opening.edge) return 1;
  if (opening.kind === "roller") {
    if (opening.vent <= 0) return 0;
    let distance = opening.edge - BOTTOM_BAR - y;
    if (distance < 0) return 0;
    for (let k = 0; k < VENT_SLATS; k++) {
      const joint = ROLLER_JOINT + (VENT_JOINT - ROLLER_JOINT) * opening.vent;
      const slit = joint - ROLLER_JOINT * (1 - opening.vent);
      if (distance < slit) return 1;
      if (distance < joint) return 0;
      distance -= joint + ROLLER_SLAT;
      if (distance < 0) return 0;
    }
    return 0;
  }
  if (y >= opening.railTop || y < opening.stackBottom) return 0;
  const local = (opening.railTop - y) / SLAT_PITCH;
  const k = Math.floor(local);
  if (k >= opening.lowered) return 1;
  // each gap between two slats passes `1 - band / pitch` of its height, so closing the slats narrows the bands
  return Math.abs(local - k - 0.5) * SLAT_PITCH * 2 >= opening.band ? 1 : 0;
}

/**
 * Lights the floor: each dot traces the sunlight back to the window and averages three samples over its row.
 * A newly lit dot waits by its distance from the lit dots on the wall side of it (plus jitter), so light spreads
 * into the room with an uneven front; dots that lose the light fade out. Returns whether anything still changes.
 */
function updateFloor(
  floor: FloorLattice,
  geometry: StageGeometry,
  opening: WindowOpening,
  tanAngle: number,
  sunOn: boolean,
  delta: number,
  reduced: boolean,
) {
  const { columns, rows } = floor;
  const { centerX } = geometry;
  let busy = false;
  for (let c = 0; c < columns; c++) {
    const x = floor.columnX[c];
    let runStart = -1;
    let lastLit = -1;
    for (let r = 0; r < rows; r++) {
      const i = c * rows + r;
      let coverage = 0;
      if (sunOn) {
        for (let s = 0; s < 3; s++) {
          const depth = floor.rowDepth[r * 3 + s] * DEPTH_MAX;
          const windowX = centerX + (x - centerX) / floor.rowScale[r * 3 + s] + depth * AZIMUTH;
          const windowY = FLOOR_TOP - depth * tanAngle;
          coverage += transmission(opening, windowX, windowY);
        }
        coverage /= 3;
      }
      const lit = coverage > floor.threshold[i];
      if (!lit) runStart = -1;
      else if (runStart < 0) {
        runStart = r;
        lastLit = -1;
      }

      let level = floor.level[i];
      let wait = floor.wait[i];
      if (reduced) {
        level = lit ? 1 : 0;
        wait = -1;
      } else if (lit) {
        if (level > 0) level = Math.min(1, level + delta / FADE_IN_SECONDS);
        else {
          if (wait < 0) {
            const distance = (lastLit >= 0 ? r - lastLit : r - runStart + 1) / rows;
            wait = SPREAD_SECONDS * (0.8 * Math.min(1, distance) + 0.2 * floor.jitter[i]);
          }
          wait -= delta;
          if (wait <= 0) {
            wait = -1;
            level = Math.min(1, Math.max(delta, 0.016) / FADE_IN_SECONDS);
          }
        }
        if (level < 1) busy = true;
      } else {
        wait = -1;
        if (level > 0) {
          level = Math.max(0, level - delta / FADE_OUT_SECONDS);
          busy = true;
        }
      }
      if (lit && level >= 0.5) lastLit = r;
      floor.level[i] = level;
      floor.wait[i] = wait;
    }
  }
  return busy;
}

/* Colours --------------------------------------------------------------------------------------------- */

interface Shades {
  source: ShutterPalette;
  frame: RGB;
  sill: RGB;
  sillEdge: RGB;
  cassette: RGB;
  axle: RGB;
  rail: RGB;
  railEdge: RGB;
  slat: RGB;
  slatEdge: RGB;
  joint: RGB;
  /** Venetian faces: the upper face turns toward `faceLight`, the lower toward `faceDark` as the slats close. */
  blindSlat: RGB;
  faceLight: RGB;
  faceDark: RGB;
  ladder: RGB;
  floorDot: RGB;
  veil: RGB;
  warm: RGB;
  hot: RGB;
  sky: RGB;
  sun: RGB;
  sunCore: RGB;
  accent: RGB;
  ghost: RGB;
  dust: RGB[];
}

/** The drawing colours for a palette, rebuilt when the theme changes. */
function shadesFor(ref: React.RefObject<Shades | null>, palette: ShutterPalette): Shades {
  const cached = ref.current;
  if (cached && cached.source === palette) return cached;
  const { card, foreground, border, muted, dark } = palette;
  const tint = (amount: number) => mixRgb(card, foreground, amount);
  const lighter = (color: RGB, amount: number) => mixRgb(color, dark ? foreground : WHITE, amount);
  const darker = (color: RGB, amount: number) => mixRgb(color, dark ? BLACK : foreground, amount);
  const slat = tint(0.08);
  const rail = tint(dark ? 0.24 : 0.2);
  const blindSlat = tint(0.11);
  // sunlight on a light card goes through lightInk, which keeps it a visible amber instead of a pale wash
  const warm = dark ? palette.warning : lightInk(palette.warning, palette);
  const shades: Shades = {
    source: palette,
    frame: mixRgb(border, foreground, dark ? 0.1 : 0.14),
    sill: tint(0.12),
    sillEdge: lighter(tint(0.12), dark ? 0.12 : 0.6),
    cassette: tint(0.07),
    axle: muted,
    rail,
    railEdge: lighter(rail, dark ? 0.16 : 0.5),
    slat,
    slatEdge: lighter(slat, dark ? 0.14 : 0.7),
    joint: darker(slat, dark ? 0.45 : 0.16),
    blindSlat,
    faceLight: dark ? tint(0.4) : WHITE,
    faceDark: dark ? BLACK : tint(0.42),
    ladder: tint(0.3),
    floorDot: muted,
    veil: foreground,
    warm,
    hot: dark ? mixOklab(palette.warning, palette.glint, 0.45) : lightInk(palette.warning, palette, 0.12),
    sky: palette.info,
    sun: warm,
    sunCore: dark ? mixOklab(palette.warning, palette.glint, 0.35) : warm,
    accent: palette.accent,
    ghost: foreground,
    dust: [muted, mixRgb(muted, card, 0.35), mixRgb(muted, foreground, 0.3)],
  };
  ref.current = shades;
  return shades;
}

/* Drawing --------------------------------------------------------------------------------------------- */

/**
 * Everything that only changes with the size, the theme, the variant or the sun: the floor veil and texture, the
 * wall line, the sill, the sky behind the glass, the frame and the cassette or head rail.
 */
function paintStaticLayer(
  context: CanvasRenderingContext2D,
  geometry: StageGeometry,
  shades: Shades,
  kind: ShutterVariant,
  sun: number,
  elevation: number,
  dark: boolean,
  batch: DotBatch,
) {
  const { width, left, right, frameWidth, floor } = geometry;
  const edge = Math.min(0.45, EDGE_FADE / Math.max(1, width));

  // a light floor gets a faint veil, so the sunlight reads against it
  if (!dark) {
    const veil = context.createLinearGradient(0, FLOOR_TOP, 0, FLOOR_BOTTOM);
    veil.addColorStop(0, rgba(shades.veil, 0.1));
    veil.addColorStop(1, rgba(shades.veil, 0.035));
    context.fillStyle = veil;
    context.fillRect(0, FLOOR_TOP, width, FLOOR_HEIGHT);
    const ends = context.createLinearGradient(0, 0, width, 0);
    ends.addColorStop(0, "rgba(0,0,0,1)");
    ends.addColorStop(edge, "rgba(0,0,0,0)");
    ends.addColorStop(1 - edge, "rgba(0,0,0,0)");
    ends.addColorStop(1, "rgba(0,0,0,1)");
    context.globalCompositeOperation = "destination-out";
    context.fillStyle = ends;
    context.fillRect(0, FLOOR_TOP, width, FLOOR_HEIGHT);
    context.globalCompositeOperation = "source-over";
  }

  const wall = context.createLinearGradient(0, 0, width, 0);
  wall.addColorStop(0, rgba(shades.frame, 0));
  wall.addColorStop(edge, rgba(shades.frame, 0.9));
  wall.addColorStop(1 - edge, rgba(shades.frame, 0.9));
  wall.addColorStop(1, rgba(shades.frame, 0));
  context.fillStyle = wall;
  context.fillRect(0, FLOOR_TOP - 1, width, 1);

  for (let c = 0; c < floor.columns; c++) {
    for (let r = 0; r < floor.rows; r++) {
      if (!floor.texture[c * floor.rows + r]) continue;
      batch.add(floor.columnX[c], floor.rowY[r], floor.rowSize[r], shades.floorDot, TEXTURE_ALPHA * floor.columnFade[c] * floor.rowFade[r]);
    }
  }
  batch.flush(context);

  context.fillStyle = rgba(shades.sill);
  context.fillRect(left - BORDER - SILL_OVERHANG, SILL_TOP, frameWidth + 2 * (BORDER + SILL_OVERHANG), SILL_THICKNESS);
  context.fillStyle = rgba(shades.sillEdge);
  context.fillRect(left - BORDER - SILL_OVERHANG, SILL_TOP, frameWidth + 2 * (BORDER + SILL_OVERHANG), 1);

  context.save();
  context.beginPath();
  context.rect(left, FRAME_TOP, frameWidth, FRAME_HEIGHT);
  context.clip();
  paintSky(context, geometry, shades, sun, elevation, dark, batch);
  context.restore();

  // a venetian blind hangs inside, in front of the mullion; a roller shutter runs outside, behind it
  if (kind === "venetian") {
    context.fillStyle = rgba(shades.frame);
    context.fillRect(geometry.mullion - MULLION_WIDTH / 2, FRAME_TOP, MULLION_WIDTH, FRAME_HEIGHT);
  }

  context.strokeStyle = rgba(shades.frame);
  context.lineWidth = BORDER;
  context.strokeRect(left - BORDER / 2, FRAME_TOP - BORDER / 2, frameWidth + BORDER, FRAME_HEIGHT + BORDER);

  const housingLeft = left - BORDER - 2;
  const housingWidth = frameWidth + 2 * BORDER + 4;
  if (kind === "roller") {
    const height = FRAME_TOP - BORDER - CASSETTE_TOP;
    roundRectPath(context, housingLeft + 0.5, CASSETTE_TOP + 0.5, housingWidth - 1, height - 1, 3);
    context.fillStyle = rgba(shades.cassette);
    context.fill();
    context.lineWidth = 1;
    context.strokeStyle = rgba(shades.frame);
    context.stroke();
    context.beginPath();
    context.arc(right - 8, CASSETTE_TOP + height / 2, 3.5, 0, Math.PI * 2);
    context.strokeStyle = rgba(shades.axle, 0.7);
    context.stroke();
  } else {
    roundRectPath(context, housingLeft, HEAD_RAIL_TOP, housingWidth, FRAME_TOP - BORDER - HEAD_RAIL_TOP, 1.5);
    context.fillStyle = rgba(shades.rail);
    context.fill();
    context.fillStyle = rgba(shades.railEdge);
    context.fillRect(housingLeft + 1.5, HEAD_RAIL_TOP, housingWidth - 3, 1);
  }
}

/** Where the sun sits in the window: higher for a higher sun, and out of view above about 60°. */
const sunHeight = (elevation: number) => 0.66 - (elevation / 90) * 0.95;

/** The sky behind the glass: an ordered-dither lattice in `--lumesec-info`, denser upward, with the sun upper right. */
function paintSky(
  context: CanvasRenderingContext2D,
  geometry: StageGeometry,
  shades: Shades,
  sun: number,
  elevation: number,
  dark: boolean,
  batch: DotBatch,
) {
  const { left, right, frameWidth } = geometry;
  const sunX = left + frameWidth * 0.78;
  const sunY = FRAME_TOP + FRAME_HEIGHT * sunHeight(elevation);
  if (dark && sun > 0) withLight(context, true, () => drawGlow(context, shades.sun, sunX, sunY, SUN_RADIUS, 0.3 * sun));
  let row = 0;
  for (let y = FRAME_TOP + SKY_PITCH / 2; y < FRAME_BOTTOM; y += SKY_PITCH, row++) {
    const height = (y - FRAME_TOP) / FRAME_HEIGHT;
    const density = 0.42 + 0.42 * (1 - height);
    const alpha = 0.18 + 0.12 * (1 - height);
    let column = 0;
    for (let x = left + SKY_PITCH / 2; x < right; x += SKY_PITCH, column++) {
      const threshold = bayer(column, row);
      const near = Math.max(0, 1 - Math.hypot(x - sunX, y - sunY) / SUN_RADIUS);
      const glow = sun * Math.pow(near, 1.4);
      if (glow > 0.03 && threshold < 0.2 + glow * 1.2) {
        batch.add(x, y, SKY_DOT, glow > 0.5 ? shades.sunCore : shades.sun, clamp(0.3 + 0.65 * glow, 0, 1));
      } else if (threshold < density) {
        batch.add(x, y, SKY_DOT, shades.sky, alpha);
      }
    }
  }
  batch.flush(context);
}

interface FrameState {
  open: number;
  ghost: number;
  ghostTarget: number;
  sun: number;
  dark: boolean;
  batch: DotBatch;
}

/** One frame: the static layer, the light on the floor, the cover, the axle and the target. */
function paintFrame(
  context: CanvasRenderingContext2D,
  surface: CanvasSurface,
  layer: CanvasSurface | null,
  geometry: StageGeometry,
  shades: Shades,
  opening: WindowOpening,
  frame: FrameState,
) {
  const { left, right, frameWidth } = geometry;
  context.clearRect(0, 0, surface.width, surface.height);
  if (layer) context.drawImage(layer.canvas, 0, 0, layer.width, layer.height);

  paintFloorLight(context, geometry.floor, shades, frame);

  context.save();
  context.beginPath();
  context.rect(left, FRAME_TOP, frameWidth, FRAME_HEIGHT);
  context.clip();
  if (opening.kind === "roller") paintRoller(context, geometry, shades, opening);
  else paintVenetian(context, geometry, shades, opening);
  context.restore();

  if (opening.kind === "roller") {
    context.fillStyle = rgba(shades.frame);
    context.fillRect(geometry.mullion - MULLION_WIDTH / 2, FRAME_TOP, MULLION_WIDTH, FRAME_HEIGHT);
    // the axle in the cassette turns with the travel
    const angle = frame.open * AXLE_TURN;
    const cx = right - 8;
    const cy = CASSETTE_TOP + (FRAME_TOP - BORDER - CASSETTE_TOP) / 2;
    context.beginPath();
    context.moveTo(cx, cy);
    context.lineTo(cx + Math.cos(angle) * 3, cy + Math.sin(angle) * 3);
    context.lineWidth = 1.2;
    context.lineCap = "round";
    context.strokeStyle = rgba(shades.axle);
    context.stroke();
  }

  if (frame.ghost > 0) {
    const y = edgeFor(frame.ghostTarget, opening.kind);
    const bar = opening.kind === "roller" ? BOTTOM_BAR : BOTTOM_RAIL;
    context.globalAlpha = 0.25 * frame.ghost;
    context.fillStyle = rgba(shades.ghost);
    context.fillRect(left, y - bar, frameWidth, bar);
    context.globalAlpha = frame.ghost;
    context.beginPath();
    context.moveTo(left - 6, y);
    context.lineTo(right + 6, y);
    context.setLineDash([4, 3]);
    context.lineWidth = 1.5;
    context.lineCap = "butt";
    context.strokeStyle = rgba(shades.accent);
    context.stroke();
    context.setLineDash([]);
    context.globalAlpha = 1;
  }
}

/** The sunlit floor dots: `--lumesec-warning`, a quarter of them toward the glint, drawn as light on dark themes. */
function paintFloorLight(context: CanvasRenderingContext2D, floor: FloorLattice, shades: Shades, frame: FrameState) {
  if (frame.sun <= 0) return;
  const { batch } = frame;
  for (let c = 0; c < floor.columns; c++) {
    const fade = floor.columnFade[c];
    if (fade <= 0) continue;
    const x = floor.columnX[c];
    for (let r = 0; r < floor.rows; r++) {
      const i = c * floor.rows + r;
      const level = floor.level[i];
      if (level <= 0) continue;
      const seed = floor.seed[i];
      const alpha = (0.35 + 0.5 * seed) * frame.sun * level * fade * floor.rowFade[r];
      batch.add(x, floor.rowY[r], floor.rowSize[r], seed > 0.74 ? shades.hot : shades.warm, alpha);
    }
  }
  withLight(context, frame.dark, () => batch.flush(context));
}

/** Roller slats stacked up from the bottom bar; at the vent position the lowest joints open into slits. */
function paintRoller(context: CanvasRenderingContext2D, geometry: StageGeometry, shades: Shades, opening: WindowOpening) {
  const { left, frameWidth } = geometry;
  const edge = opening.edge;
  if (edge <= FRAME_TOP) return;
  context.fillStyle = rgba(shades.rail);
  context.fillRect(left, edge - BOTTOM_BAR, frameWidth, BOTTOM_BAR);
  context.fillStyle = rgba(shades.railEdge);
  context.fillRect(left, edge - BOTTOM_BAR, frameWidth, 1);
  let y = edge - BOTTOM_BAR;
  for (let k = 0; y > FRAME_TOP; k++) {
    const vent = k < VENT_SLATS ? opening.vent : 0;
    const joint = ROLLER_JOINT + (VENT_JOINT - ROLLER_JOINT) * vent;
    const slit = joint - ROLLER_JOINT * (1 - vent);
    // the open part of the joint is left unpainted, so the sky shows through it
    context.fillStyle = rgba(shades.joint);
    context.fillRect(left, y - joint, frameWidth, joint - slit);
    y -= joint;
    context.fillStyle = rgba(shades.slat);
    context.fillRect(left, y - ROLLER_SLAT, frameWidth, ROLLER_SLAT);
    context.fillStyle = rgba(shades.slatEdge);
    context.fillRect(left, y - ROLLER_SLAT, frameWidth, 1);
    y -= ROLLER_SLAT;
  }
}

/** Venetian slats on two ladders above the bottom rail, the raised ones packed under the head rail. */
function paintVenetian(context: CanvasRenderingContext2D, geometry: StageGeometry, shades: Shades, opening: WindowOpening) {
  const { left, frameWidth } = geometry;
  const { railTop, lowered, band, closedness } = opening;

  context.fillStyle = rgba(shades.ladder, 0.75);
  for (const share of [0.25, 0.75]) context.fillRect(Math.round(left + frameWidth * share), FRAME_TOP, 1, railTop - FRAME_TOP);

  for (let j = 0; j < SLAT_COUNT - lowered; j++) {
    context.fillStyle = rgba(j % 2 ? shades.blindSlat : mixRgb(shades.blindSlat, shades.faceDark, 0.2));
    context.fillRect(left, FRAME_TOP + j * STACK_PITCH + 0.5, frameWidth, STACK_PITCH - 0.6);
  }

  // the upper face catches the light and the lower one falls into shade as the slats close
  const upper = rgba(mixRgb(shades.blindSlat, shades.faceLight, 0.35 * closedness));
  const lower = rgba(mixRgb(shades.blindSlat, shades.faceDark, 0.5 * closedness));
  const flat = rgba(shades.blindSlat);
  for (let k = 0; k < lowered; k++) {
    const center = railTop - (k + 0.5) * SLAT_PITCH;
    if (band <= 2) {
      context.fillStyle = flat;
      context.fillRect(left, center - band / 2, frameWidth, band);
      continue;
    }
    context.fillStyle = upper;
    context.fillRect(left, center - band / 2, frameWidth, band / 2);
    context.fillStyle = lower;
    context.fillRect(left, center, frameWidth, band / 2);
  }

  context.fillStyle = rgba(shades.rail);
  context.fillRect(left, railTop, frameWidth, BOTTOM_RAIL);
  context.fillStyle = rgba(shades.railEdge);
  context.fillRect(left, railTop, frameWidth, 1);
}

/** Dust puffs out from both ends of the sill, past the edge of the card, and a little rises along the bar. */
function fireDust(sparks: Sparks, geometry: StageGeometry, shades: Shades) {
  const y = FX_BLEED + FRAME_BOTTOM - 1;
  const outward = { spread: 0.7, speed: [60, 220] as const, life: [0.45, 0.95] as const, size: [1.5, 2] as const, gravity: 120, drag: 2.6, jitter: 2 };
  sparks.add(FX_BLEED + geometry.left + 2, y, 12, shades.dust, { ...outward, angle: Math.PI + 0.25 });
  sparks.add(FX_BLEED + geometry.right - 2, y, 12, shades.dust, { ...outward, angle: -0.25 });
  for (const share of [0.2, 0.4, 0.6, 0.8]) {
    sparks.add(FX_BLEED + geometry.left + geometry.frameWidth * share, y, 3, shades.dust, {
      angle: -Math.PI / 2,
      spread: 1.8,
      speed: [15, 60],
      life: [0.3, 0.6],
      size: [1.5, 1.5],
      gravity: 40,
      drag: 3,
      jitter: 6,
    });
  }
}

/* Motion state ---------------------------------------------------------------------------------------- */

/** Everything the animation loop and the gestures mutate. Lives in a ref, never in React state. */
interface ShutterMotion {
  /** The drawn cover, percent open, driven by `travelStep` or eased to the reported position. */
  cover: { position: number; velocity: number };
  /** The drawn slat opening, 0-100. */
  slats: { position: number; velocity: number };
  /** Opacity of the ghost edge and the dashed target line, 0-1. */
  ghost: number;
  /** The drawn position last frame, to catch the bar landing on the sill. */
  lastOpen: number;
  /** The rounded simulated position and motor state last sent to React. */
  shownPosition: number;
  shownMoving: boolean;
  dragging: boolean;
  /** The locked direction of a drag: `y` moves the cover, `x` turns the slats, null before a venetian drag decides. */
  axis: "x" | "y" | null;
  /** The slat opening when the drag started. */
  dragTilt: number;
  /** Whether the effects canvas has something on it that needs clearing. */
  fxDirty: boolean;
}

function createMotion(open: number, tilt: number): ShutterMotion {
  return {
    cover: { position: open, velocity: 0 },
    slats: { position: tilt, velocity: 0 },
    ghost: 0,
    lastOpen: open,
    shownPosition: Math.round(open),
    shownMoving: false,
    dragging: false,
    axis: null,
    dragTilt: tilt,
    fxDirty: false,
  };
}
