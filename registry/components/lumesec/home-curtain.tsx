"use client";

import * as React from "react";

import { snap, useCanvas, type CanvasSurface } from "@/lib/lumesec/canvas";
import { usePalette, type ColorToken, type Palette } from "@/lib/lumesec/color";
import {
  approach,
  bayer,
  createLayer,
  DotBatch,
  finiteOr,
  FX_BLEED,
  HOME_BUTTON,
  HOME_CARD,
  HOME_FX_CANVAS,
  HomeIcon,
  mixOklab,
  RollDigits,
  StatusChip,
  travelStep,
  useDragGesture,
} from "@/lib/lumesec/home";
import { clamp, hash, mixRgb, rgba, TAU, type RGB } from "@/lib/lumesec/math";
import { prefersReducedMotion, useAnimationLoop } from "@/lib/lumesec/motion";
import { Sparks } from "@/lib/lumesec/sparks";
import { useControllableState } from "@/lib/lumesec/use-controllable-state";
import { cn } from "@/lib/utils";

/** How the curtain opens: two panels parting from the middle, or one panel that gathers to the left or right. */
export type CurtainSplit = "center" | "left" | "right";

/** The fabric: sheer lets daylight through its thin parts, blackout hides the window. */
export type CurtainFabric = "sheer" | "blackout";

/** Props of `HomeCurtain`. */
export interface HomeCurtainProps extends Omit<React.ComponentProps<"div">, "defaultValue" | "onChange"> {
  /** Controlled target, percent open (0 closed, 100 open). Use with `onValueChange`. */
  value?: number;
  /** Initial target when uncontrolled, percent open. Default 40. */
  defaultValue?: number;
  /** Called with the new target on release of a drag, on the Open, Stop and Close buttons and on each key press. */
  onValueChange?: (value: number) => void;
  /**
   * Reported position from the device, percent open. The panels ease to each report and the readout shows it.
   * When omitted the curtain is simulated: the panels travel to the target at the speed of the motor.
   */
  position?: number;
  /** Seconds for a full open or close. Sets the simulated speed and the remaining time. Default 10. */
  travelSeconds?: number;
  /** `center` parts two panels from the middle; `left` and `right` gather one panel to that side. Default `center`. */
  split?: CurtainSplit;
  /**
   * Folds per half of the window, 5 to 14. A one-sided panel spans both halves and has twice as many. At most 7 per
   * half are drawn when the drawing is narrower than 320px. Default 9.
   */
  folds?: number;
  /** Sheer fabric lets daylight through its thin parts; blackout hides the window. Default `sheer`. */
  fabric?: CurtainFabric;
  /** Called when Stop is pressed, or Escape is pressed on the curtain, while the panels move. */
  onStop?: () => void;
  /** Heading of the card and the accessible name of the curtain slider. Default "Bedroom curtain". */
  label?: string;
  /** Dims the curtain and ignores pointer and keyboard input. The drawing keeps following the props. */
  disabled?: boolean;
}

/**
 * Motorised curtains in front of a window. Drag the fabric to set how far they open: a triangle on the rail and a
 * dashed line mark the target at once, and the panels follow at the speed of the motor while the remaining time
 * counts down. The fabric is a lattice of dots in vertical folds; as a panel bunches up at the side its folds get
 * narrower and deeper. When the panels speed up or brake, every fold swings on its own spring, the hem most and the
 * fold at the leading edge first, and settles. Sheer fabric lets daylight through its thin parts.
 *
 * @example
 * <HomeCurtain split="left" fabric="blackout" defaultValue={60} onValueChange={(open) => send(open)} />
 */
export function HomeCurtain({
  value,
  defaultValue = 40,
  onValueChange,
  position,
  travelSeconds = 10,
  split = "center",
  folds = 9,
  fabric = "sheer",
  onStop,
  label = "Bedroom curtain",
  disabled = false,
  className,
  ...props
}: HomeCurtainProps) {
  const layoutKind: CurtainSplit = split === "left" || split === "right" ? split : "center";
  const material: CurtainFabric = fabric === "blackout" ? "blackout" : "sheer";
  const foldCount = Math.round(finiteOr(folds, 9, 5, 14));
  const travel = finiteOr(travelSeconds, 10, 0.5, 3600);
  const reported = position !== undefined && Number.isFinite(position) ? clamp(position, 0, 100) : null;

  const [target, setTarget] = useControllableState<number>({
    value: value === undefined ? undefined : toPercent(value),
    defaultValue: toPercent(defaultValue),
    onChange: onValueChange,
  });
  /** The target under the pointer while the curtain is dragged, else null. */
  const [liveTarget, setLiveTarget] = React.useState<number | null>(null);
  // The simulated curtain, as the loop last reported it: the rounded position and whether the motor runs.
  const [simPosition, setSimPosition] = React.useState(() => Math.round(reported ?? target));
  const [simMoving, setSimMoving] = React.useState(false);

  const current = reported ?? simPosition;
  const readout = Math.round(current);
  const moving = reported !== null ? Math.abs(target - reported) >= 0.5 : simMoving;
  const dragging = liveTarget !== null;
  const shownTarget = Math.round(liveTarget ?? target);
  const opening = target > current;
  const eta = Math.max(1, Math.ceil((Math.abs(target - current) / 100) * travel - 1e-6));
  const etaText = eta < 60 ? String(eta) : String(Math.ceil(eta / 60));
  const etaUnit = eta < 60 ? "s" : "min";
  const labelId = React.useId();

  const valueText =
    moving && !dragging ? `${readout} % open, moving to ${Math.round(target)} %` : `${shownTarget} % open`;
  const liveText = moving ? `${label}: moving to ${Math.round(target)} %` : `${label}: ${readout} % open`;
  const idleText = `${material === "sheer" ? "Sheer" : "Blackout"} · ${SPLIT_TEXT[layoutKind]}`;

  const stageRef = React.useRef<HTMLDivElement>(null);
  const canvasRef = React.useRef<HTMLCanvasElement>(null);
  const fxRef = React.useRef<HTMLCanvasElement>(null);
  const motion = React.useRef(createMotion(reported ?? target));
  const layout = React.useRef<StageLayout | null>(null);
  const staticLayer = React.useRef<CanvasSurface | null>(null);
  const staticKey = React.useRef("");
  const shades = React.useRef<Shades | null>(null);
  const batch = React.useRef<DotBatch | null>(null);
  const dust = React.useRef<Sparks | null>(null);

  const loop = useAnimationLoop(stageRef, frame);
  const colors = usePalette(stageRef, CURTAIN_COLORS, () => {
    staticKey.current = "";
    loop.kick();
  });
  const surface = useCanvas(canvasRef, (next) => {
    layout.current = buildLayout(next.width);
    staticKey.current = "";
    loop.kick();
  });
  const fxSurface = useCanvas(fxRef, () => loop.kick());

  // Every input that changes the picture restarts the loop; the loop stops itself once everything has settled.
  React.useEffect(() => {
    loop.kick();
  }, [loop, target, liveTarget, reported, layoutKind, material, foldCount, travel]);

  function frame(_time: number, delta: number) {
    const state = motion.current;
    const reduced = prefersReducedMotion();
    const previousOpen = state.lastOpen;

    // The panels: eased to each report, or driven at motor speed toward the target.
    let travelling = false;
    if (reported !== null) {
      state.travel.velocity = 0;
      if (reduced) state.travel.position = reported;
      else {
        state.travel.position = approach(state.travel.position, reported, delta, REPORT_HALF_LIFE);
        if (Math.abs(state.travel.position - reported) < 0.02) state.travel.position = reported;
      }
      travelling = state.travel.position !== reported;
    } else if (reduced) {
      state.travel.position = target;
      state.travel.velocity = 0;
    } else {
      travelling = travelStep(state.travel, target, delta, travel);
    }
    const open = clamp(state.travel.position, 0, 100);
    state.lastOpen = open;
    if (reported === null) {
      const rounded = Math.round(open);
      if (rounded !== state.shownPosition) {
        state.shownPosition = rounded;
        setSimPosition(rounded);
      }
      if (travelling !== state.shownMoving) {
        state.shownMoving = travelling;
        setSimMoving(travelling);
      }
    }

    // How fast the opening changes, in percent per second and per second squared: the folds swing from it.
    const timed = delta > 1e-4;
    const velocity = timed ? (open - previousOpen) / delta : state.lastVelocity;
    const acceleration = timed ? (velocity - state.lastVelocity) / delta : 0;
    state.lastVelocity = velocity;

    // The triangle and the dashed line show while a target is set and the panels have not reached it.
    const ghostTarget = liveTarget ?? target;
    const ghostGoal = state.dragging || Math.abs(ghostTarget - open) > 0.4 ? 1 : 0;
    state.ghost = reduced ? ghostGoal : approach(state.ghost, ghostGoal, delta, GHOST_HALF_LIFE);
    if (Math.abs(state.ghost - ghostGoal) < 0.01) state.ghost = ghostGoal;

    const geometry = layout.current;
    const drawn = geometry ? drawnFolds(geometry.width, layoutKind, foldCount) : foldCount;
    const directions = PANEL_DIRECTIONS[layoutKind];
    let swaying = false;
    for (let p = 0; p < state.sway.length; p++) {
      const sway = state.sway[p];
      if (!geometry || reduced || p >= directions.length) {
        resetSway(sway);
        continue;
      }
      const perPercent = pixelsPerPercent(geometry, layoutKind);
      // the leading edge moves toward the gathered side as the curtain opens
      const leadAcceleration = -directions[p] * perPercent * acceleration;
      // a motor ramps to full speed in 0.25 s; eased reports must not jerk the fabric harder than that
      const maxDrive = (MOTOR_DRIVE * perPercent * 100) / travel;
      if (stepSway(sway, leadAcceleration, maxDrive, drawn, delta)) swaying = true;
    }

    const palette = colors.current;
    const canvas = surface.current;
    const dots = (batch.current ??= new DotBatch());
    const sparks = (dust.current ??= new Sparks());
    const closedNow = previousOpen > 0.5 && open <= 0.001;
    const openedNow = previousOpen < 99.5 && open >= 99.999;

    if (geometry && palette && canvas) {
      const colorSet = shadesFor(shades, palette);
      if ((closedNow || openedNow) && !reduced) fireDust(sparks, geometry, layoutKind, closedNow, colorSet);
      const key = `${canvas.width}x${canvas.height}@${canvas.dpr}`;
      if (staticKey.current !== key || !staticLayer.current) {
        staticLayer.current = createLayer(canvas.width, canvas.height, canvas.dpr, staticLayer.current);
        if (staticLayer.current) {
          paintStaticLayer(staticLayer.current.context, geometry, colorSet, dots);
          staticKey.current = key;
        }
      }
      paintFrame(canvas.context, canvas, staticLayer.current, geometry, colorSet, {
        open,
        ghost: state.ghost,
        ghostTarget,
        split: layoutKind,
        fabric: material,
        folds: drawn,
        sway: state.sway,
        dpr: canvas.dpr,
        batch: dots,
      });
    }

    const fx = fxSurface.current;
    let dustLive = false;
    if (fx && (sparks.active || state.fxDirty)) {
      fx.context.clearRect(0, 0, fx.width, fx.height);
      dustLive = sparks.step(fx.context, delta);
      state.fxDirty = dustLive;
    } else if (!fx) {
      sparks.clear();
    }

    return travelling || swaying || state.ghost !== ghostGoal || dustLive;
  }

  /** Stops the panels where the motor can brake, and reports that position as the new target. */
  function stop() {
    if (disabled || !moving) return;
    const state = motion.current;
    let at: number;
    if (reported !== null) {
      at = Math.round(reported);
    } else {
      // a motor brakes over a short distance: stop on the next whole percent in the direction of travel
      const coast = state.travel.position + state.travel.velocity * BRAKE_SECONDS;
      at = state.travel.velocity > 0 ? Math.ceil(coast - 1e-6) : Math.floor(coast + 1e-6);
    }
    setTarget(clamp(at, 0, 100));
    onStop?.();
    loop.kick();
  }

  /** The target for a drag that has reached stage x: the leading edge follows the pointer, relative to the grab. */
  function targetFromDrag(x: number) {
    const state = motion.current;
    const geometry = layout.current;
    if (!geometry) return state.grabTarget;
    const moved = (x - state.grabX) * state.grabSide;
    return clamp(Math.round(state.grabTarget + moved / pixelsPerPercent(geometry, layoutKind)), 0, 100);
  }

  const gesture = useDragGesture({
    disabled,
    onStart: (drag, event) => {
      event.preventDefault();
      stageRef.current?.focus({ preventScroll: true });
      const state = motion.current;
      const geometry = layout.current;
      state.dragging = true;
      state.grabX = drag.x;
      state.grabTarget = Math.round(target);
      // moving toward the side a panel gathers to opens it: left of the middle that is leftward
      const rightHalf = geometry !== null && drag.x >= geometry.center;
      state.grabSide = layoutKind === "left" ? -1 : layoutKind === "right" || rightHalf ? 1 : -1;
      setLiveTarget(state.grabTarget);
      loop.kick();
    },
    onMove: (drag) => {
      setLiveTarget(targetFromDrag(drag.x));
      loop.kick();
    },
    onEnd: (drag, { cancelled }) => {
      motion.current.dragging = false;
      setLiveTarget(null);
      if (!cancelled) setTarget(targetFromDrag(drag.x));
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
      data-slot="home-curtain"
      role="group"
      aria-labelledby={labelId}
      data-split={layoutKind}
      data-fabric={material}
      data-state={moving ? "moving" : "idle"}
      data-disabled={disabled ? "" : undefined}
      className={cn(
        HOME_CARD,
        "isolate grid w-full max-w-[380px] min-w-0 gap-3 p-4 text-foreground select-none [-webkit-tap-highlight-color:transparent]",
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
                <TravelGlyph kind={glyphFor(layoutKind, opening)} className="size-2.5 shrink-0" />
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

      <div
        ref={stageRef}
        role="slider"
        tabIndex={disabled ? -1 : 0}
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={shownTarget}
        aria-valuetext={valueText}
        aria-disabled={disabled || undefined}
        data-dragging={dragging ? "" : undefined}
        {...gesture}
        onKeyDown={handleKeyDown}
        className="relative h-[240px] min-w-0 cursor-grab touch-pan-y rounded-md outline-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-solid focus-visible:outline-lumesec aria-disabled:cursor-not-allowed aria-disabled:opacity-60 data-[dragging]:cursor-grabbing"
      >
        <canvas ref={canvasRef} aria-hidden="true" className="absolute inset-0 block size-full" />
        <canvas ref={fxRef} aria-hidden="true" className={cn(HOME_FX_CANVAS, "z-[1]")} />
      </div>

      <div className="grid grid-cols-3 gap-2">
        <button type="button" className={HOME_BUTTON} disabled={disabled} onClick={() => setTarget(100)}>
          <TravelGlyph kind={glyphFor(layoutKind, true)} />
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
          <TravelGlyph kind={glyphFor(layoutKind, false)} />
          Close
        </button>
      </div>
    </div>
  );
}

/* Glyphs ---------------------------------------------------------------------------------------------- */

/** Which way the panels move: apart or together from the middle, or a single panel to the left or right. */
type GlyphKind = "apart" | "together" | "left" | "right";

const GLYPH_PATHS: Record<GlyphKind, string> = {
  apart: "M4.6 3.4 2 6l2.6 2.6M7.4 3.4 10 6 7.4 8.6",
  together: "M1.6 3.4 4.2 6 1.6 8.6M10.4 3.4 7.8 6l2.6 2.6",
  left: "M7.3 3.2 4.5 6l2.8 2.8",
  right: "M4.7 3.2 7.5 6 4.7 8.8",
};

/** A small direction mark for the chip and the Open and Close buttons. Decorative. */
function TravelGlyph({ kind, className }: { kind: GlyphKind; className?: string }) {
  return (
    <svg viewBox="0 0 12 12" aria-hidden="true" className={className}>
      <path d={GLYPH_PATHS[kind]} fill="none" stroke="currentColor" strokeWidth={1.3} strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function glyphFor(split: CurtainSplit, opening: boolean): GlyphKind {
  if (split === "center") return opening ? "apart" : "together";
  if (split === "left") return opening ? "left" : "right";
  return opening ? "right" : "left";
}

/* Constants ------------------------------------------------------------------------------------------- */

// Stage geometry in CSS pixels, from the top of the 240px stage
/** Centre line of the 2px rail. */
const RAIL_Y = 14;
/** The finials sit this far in from the sides of the stage. */
const RAIL_INSET = 6;
/** The panels hang between these insets. */
const FABRIC_INSET = 14;
const RING_RADIUS = 2;
/** First row of fabric dots, under the rings' hooks. */
const FABRIC_TOP = 20;
/** The hem at rest; the folds wave it by `HEM_WAVE`. */
const HEM_Y = 226;
const FLOOR_Y = 233;
const WINDOW_TOP = 30;
const WINDOW_BOTTOM = 190;
const SILL_HEIGHT = 3;
const SILL_OVERHANG = 6;

// Fabric
const PITCH = 3;
const DOT_SIZE = 2;
/** Distance of the first dot column from the outer edge of a panel. */
const COLUMN_START = 2;
/** A fully open panel keeps this share of its span, gathered at the side. */
const STACK_SHARE = 0.18;
/** Narrowest fold that the 3px columns can still show; tighter folds merge so they never alias into noise. */
const MIN_FOLD_PX = 7.5;
const MAX_FOLDS = 28;
const NARROW_STAGE = 320;
const NARROW_FOLDS = 7;
const HEM_WAVE = 3;
const HEM_BAND = 6;
const HEM_BOOST = 0.14;
/** The header tape along the top is woven denser. */
const HEADER_ROWS = 2;
const HEADER_BOOST = 0.1;
/** Fold shading swings around this level; flat fabric keeps a third of the swing, a full stack all of it. */
const MID_SHADE = 0.55;
const SEAM_SHADE = 0.8;
const RETURN_SHADE = 0.62;
/** Parts of a fold below this shading are thin enough for daylight to show through sheer fabric. */
const THIN_SHARE = 0.4;
const THIN_TINT = 0.5;
const SHEER_INK = 0.55;
const BLACKOUT_INK = 0.85;
/** Added to the dither threshold: blackout fabric is woven denser. */
const SHEER_DENSITY = 0.12;
const BLACKOUT_DENSITY = 0.32;
/** How much of the window a sheer panel hides behind its dots; blackout hides all of it. */
const SHEER_BACKING = 0.55;

// Daylight
const DAY_PITCH = 4;
const DAY_DOT = 1.5;
const DAY_STEPS = 16;

// Sway: a damped spring per fold, driven by the acceleration of the leading edge
const SWAY_STIFFNESS = 40;
/** Damping for a ratio of 0.22: two or three visible swings, still within about two seconds. */
const SWAY_DAMPING = 2 * Math.sqrt(SWAY_STIFFNESS) * 0.22;
const SWAY_GAIN = 3.2;
/** Each fold feels the motion this much later than its neighbour toward the leading edge. */
const SWAY_LAG = 0.04;
const SWAY_LAG_BASE = 0.03;
const MAX_SWAY = 10;
/** The strongest drive, as a multiple of full speed per second: 1.5 times the motor's 0.25 s ramp. */
const MOTOR_DRIVE = 1.5 / 0.25;

// Motion
/** Half-life of the drawing easing toward a reported position, in seconds. */
const REPORT_HALF_LIFE = 0.12;
const GHOST_HALF_LIFE = 0.06;
/** Stop lands where the panels would coast in this time at their current speed. */
const BRAKE_SECONDS = 0.125;

const SPLIT_TEXT: Record<CurtainSplit, string> = {
  center: "opens from the middle",
  left: "gathers to the left",
  right: "gathers to the right",
};

/** The direction each panel extends from its outer edge: 1 rightward from the left end, -1 leftward from the right. */
const PANEL_DIRECTIONS: Record<CurtainSplit, readonly (1 | -1)[]> = {
  center: [1, -1],
  left: [1],
  right: [-1],
};

const CURTAIN_COLORS = {
  foreground: ["--foreground", "#09090b"],
  muted: ["--muted-foreground", "#71717b"],
  card: ["--card", "#ffffff"],
  border: ["--border", "#e4e4e7"],
  accent: ["--lumesec", "#6219f3"],
  glint: ["--lumesec-glint", "#c9bdff"],
  info: ["--lumesec-info", "#1e40af"],
} as const satisfies Record<string, ColorToken>;

type CurtainPalette = Palette<keyof typeof CURTAIN_COLORS>;

/* Values and geometry --------------------------------------------------------------------------------- */

/** Any number to a percentage 0-100. */
const toPercent = (value: number) => clamp(finiteOr(value, 0), 0, 100);

/** The target a key moves to from `from`, or null for keys the curtain ignores. */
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

interface StageLayout {
  width: number;
  /** The outer edges of the fabric. */
  left: number;
  right: number;
  center: number;
  /** Width of one of two panels, and of a single panel, when closed. */
  half: number;
  full: number;
  windowLeft: number;
  windowRight: number;
  mullion: number;
  rows: number;
  /** y of each fabric row. */
  rowY: Float32Array;
  /** How far down the drop each row is, squared: the top stays on the rail and the hem swings. */
  rowSway: Float32Array;
}

function buildLayout(width: number): StageLayout {
  const left = FABRIC_INSET;
  const right = Math.max(left + 40, Math.round(width) - FABRIC_INSET);
  // the window sits 30px in from the sides, 24px when the drawing is narrow
  const inset = width < NARROW_STAGE ? 24 : 30;
  const rows = Math.floor((HEM_Y + HEM_WAVE / 2 - FABRIC_TOP) / PITCH) + 1;
  const rowY = new Float32Array(rows);
  const rowSway = new Float32Array(rows);
  for (let i = 0; i < rows; i++) {
    const y = FABRIC_TOP + i * PITCH;
    const drop = clamp((y - FABRIC_TOP) / (HEM_Y - FABRIC_TOP), 0, 1);
    rowY[i] = y;
    rowSway[i] = drop * drop;
  }
  return {
    width,
    left,
    right,
    center: (left + right) / 2,
    half: (right - left) / 2,
    full: right - left,
    windowLeft: inset,
    windowRight: Math.round(width) - inset,
    mullion: Math.round(width / 2),
    rows,
    rowY,
    rowSway,
  };
}

/** Folds drawn per panel: `folds` per half of the window, fewer on narrow drawings, twice as many for one panel. */
function drawnFolds(width: number, split: CurtainSplit, folds: number) {
  const perHalf = width < NARROW_STAGE ? Math.min(folds, NARROW_FOLDS) : folds;
  return split === "center" ? perHalf : Math.min(MAX_FOLDS, perHalf * 2);
}

/** How far the leading edge travels per percent of opening. */
function pixelsPerPercent(geometry: StageLayout, split: CurtainSplit) {
  const span = split === "center" ? geometry.half : geometry.full;
  return Math.max(0.01, (span * (1 - STACK_SHARE)) / 100);
}

/** One panel at an opening: it hangs from its outer edge and reaches `width` toward the middle or the far side. */
interface Panel {
  outer: number;
  dir: 1 | -1;
  width: number;
  /** Its width when closed. */
  span: number;
}

function panelsFor(geometry: StageLayout, split: CurtainSplit, open: number): Panel[] {
  const span = split === "center" ? geometry.half : geometry.full;
  const stack = span * STACK_SHARE;
  const width = stack + (span - stack) * (1 - clamp(open, 0, 100) / 100);
  return PANEL_DIRECTIONS[split].map((dir) => ({ outer: dir > 0 ? geometry.left : geometry.right, dir, width, span }));
}

/* Sway ------------------------------------------------------------------------------------------------ */

/** One spring per fold, from the outer edge (index 0) to the leading edge. Offsets are px at the hem. */
interface PanelSway {
  offset: Float32Array;
  velocity: Float32Array;
  /** The leading edge's acceleration as this fold feels it, delayed by its distance from the leading edge. */
  drive: Float32Array;
}

function createSway(): PanelSway {
  return { offset: new Float32Array(MAX_FOLDS), velocity: new Float32Array(MAX_FOLDS), drive: new Float32Array(MAX_FOLDS) };
}

function resetSway(sway: PanelSway) {
  sway.offset.fill(0);
  sway.velocity.fill(0);
  sway.drive.fill(0);
}

/**
 * Advances every fold's spring. A fold hangs from the rail like a pendulum, so it swings against the acceleration of
 * its top, which is the leading edge's scaled by how far along the panel the fold sits. Each fold feels it 40 ms after
 * its neighbour on the leading side, so the wobble travels toward the gathered side. Returns whether any fold moves.
 */
function stepSway(sway: PanelSway, leadAcceleration: number, maxDrive: number, folds: number, delta: number): boolean {
  const drive = clamp(leadAcceleration, -maxDrive, maxDrive);
  let active = false;
  for (let k = 0; k < MAX_FOLDS; k++) {
    if (k >= folds) {
      sway.offset[k] = 0;
      sway.velocity[k] = 0;
      sway.drive[k] = 0;
      continue;
    }
    const lag = SWAY_LAG_BASE + SWAY_LAG * (folds - 1 - k);
    sway.drive[k] += (drive - sway.drive[k]) * (1 - Math.exp(-delta / lag));
    const along = (k + 0.5) / folds;
    const force = -SWAY_STIFFNESS * sway.offset[k] - SWAY_DAMPING * sway.velocity[k] - sway.drive[k] * along * SWAY_GAIN;
    sway.velocity[k] += force * delta;
    sway.offset[k] += sway.velocity[k] * delta;
    if (Math.abs(sway.offset[k]) > MAX_SWAY) {
      sway.offset[k] = Math.sign(sway.offset[k]) * MAX_SWAY;
      sway.velocity[k] = 0;
    }
    if (Math.abs(sway.offset[k]) < 0.06 && Math.abs(sway.velocity[k]) < 0.08 && Math.abs(sway.drive[k]) < 0.5) {
      sway.offset[k] = 0;
      sway.velocity[k] = 0;
      sway.drive[k] = 0;
    } else {
      active = true;
    }
  }
  return active;
}

/** The hem offset at `u` (0 outer edge, 1 leading edge), between fold centres; the outer edge is fixed at the wall. */
function swayAt(sway: PanelSway, u: number, folds: number) {
  const position = u * folds - 0.5;
  if (position <= 0) return sway.offset[0] * clamp(u * folds * 2, 0, 1);
  if (position >= folds - 1) return sway.offset[folds - 1];
  const k = Math.floor(position);
  const t = position - k;
  return sway.offset[k] + (sway.offset[k + 1] - sway.offset[k]) * t;
}

/* Colours --------------------------------------------------------------------------------------------- */

interface Shades {
  source: CurtainPalette;
  fabric: RGB;
  /** Card colour behind the fabric, so the window fades (sheer) or disappears (blackout) behind it. */
  backing: RGB;
  ring: RGB;
  rail: RGB;
  frame: RGB;
  sill: RGB;
  sillEdge: RGB;
  accent: RGB;
  /** Daylight from the top of the window to the bottom. */
  day: RGB[];
  /** The fabric colour toward the daylight, for the thin parts of sheer fabric, by window height. */
  lit: RGB[];
  dust: RGB[];
}

/** The drawing colours for a palette, rebuilt when the theme changes. */
function shadesFor(ref: React.RefObject<Shades | null>, palette: CurtainPalette): Shades {
  const cached = ref.current;
  if (cached && cached.source === palette) return cached;
  const { foreground, muted, card, border, info, glint, dark } = palette;
  const day: RGB[] = [];
  const lit: RGB[] = [];
  for (let q = 0; q < DAY_STEPS; q++) {
    const top = 1 - q / (DAY_STEPS - 1);
    // dark themes brighten the sky toward the glint at the top; light themes keep the info blue legible on the card
    const color = dark ? mixOklab(info, glint, 0.55 * top) : mixRgb(info, foreground, 0.12 * (1 - top));
    day.push(color);
    lit.push(mixRgb(foreground, color, THIN_TINT));
  }
  const shades: Shades = {
    source: palette,
    fabric: foreground,
    backing: card,
    ring: foreground,
    rail: foreground,
    frame: mixRgb(border, foreground, dark ? 0.2 : 0.3),
    sill: mixRgb(card, foreground, 0.1),
    sillEdge: mixRgb(card, foreground, dark ? 0.28 : 0.2),
    accent: palette.accent,
    day,
    lit,
    dust: [muted, mixRgb(muted, card, 0.35), mixRgb(muted, foreground, 0.3)],
  };
  ref.current = shades;
  return shades;
}

/* Drawing --------------------------------------------------------------------------------------------- */

/** What only changes with the size and the theme: the floor line, the window with its daylight, the sill and the rail. */
function paintStaticLayer(context: CanvasRenderingContext2D, geometry: StageLayout, shades: Shades, batch: DotBatch) {
  const { width, windowLeft, windowRight, mullion } = geometry;
  const windowWidth = windowRight - windowLeft;
  const windowHeight = WINDOW_BOTTOM - WINDOW_TOP;
  const edge = Math.min(0.45, 24 / Math.max(1, width));

  const floor = context.createLinearGradient(0, 0, width, 0);
  floor.addColorStop(0, rgba(shades.frame, 0));
  floor.addColorStop(edge, rgba(shades.frame, 0.8));
  floor.addColorStop(1 - edge, rgba(shades.frame, 0.8));
  floor.addColorStop(1, rgba(shades.frame, 0));
  context.fillStyle = floor;
  context.fillRect(0, FLOOR_Y, width, 1);

  // daylight: an ordered-dither lattice, denser and brighter toward the top of the window
  let row = 0;
  for (let y = WINDOW_TOP + 3; y < WINDOW_BOTTOM - 1; y += DAY_PITCH, row++) {
    const height = (y - WINDOW_TOP) / windowHeight;
    const density = 0.4 + 0.45 * (1 - height);
    const alpha = 0.12 + 0.16 * (1 - height);
    const color = shades.day[Math.min(DAY_STEPS - 1, (height * DAY_STEPS) | 0)];
    let column = 0;
    for (let x = windowLeft + 3; x < windowRight - 1; x += DAY_PITCH, column++) {
      if (Math.abs(x - mullion) < 2.5) continue;
      if (bayer(column, row) < density) batch.add(x, y, DAY_DOT, color, alpha);
    }
  }
  batch.flush(context);

  // hairline frame, mullion and transoms
  context.fillStyle = rgba(shades.frame);
  context.fillRect(windowLeft - 1, WINDOW_TOP - 1, windowWidth + 2, 1);
  context.fillRect(windowLeft - 1, WINDOW_BOTTOM, windowWidth + 2, 1);
  context.fillRect(windowLeft - 1, WINDOW_TOP, 1, windowHeight);
  context.fillRect(windowRight, WINDOW_TOP, 1, windowHeight);
  context.fillRect(mullion, WINDOW_TOP, 1, windowHeight);
  const transom = WINDOW_TOP + Math.round(windowHeight * 0.28);
  context.fillRect(windowLeft, transom, windowWidth, 1);

  context.fillStyle = rgba(shades.sill);
  context.fillRect(windowLeft - 1 - SILL_OVERHANG, WINDOW_BOTTOM + 1, windowWidth + 2 + 2 * SILL_OVERHANG, SILL_HEIGHT);
  context.fillStyle = rgba(shades.sillEdge);
  context.fillRect(windowLeft - 1 - SILL_OVERHANG, WINDOW_BOTTOM + 1, windowWidth + 2 + 2 * SILL_OVERHANG, 1);

  // the rail on two wall brackets, with a finial at each end
  context.fillStyle = rgba(shades.rail, 0.6);
  context.fillRect(RAIL_INSET, RAIL_Y - 1, width - 2 * RAIL_INSET, 2);
  context.fillStyle = rgba(shades.rail, 0.35);
  context.fillRect(RAIL_INSET + 9, 4, 1, RAIL_Y - 5);
  context.fillRect(width - RAIL_INSET - 10, 4, 1, RAIL_Y - 5);
  context.fillStyle = rgba(shades.rail, 0.6);
  for (const x of [RAIL_INSET, width - RAIL_INSET]) {
    context.beginPath();
    context.arc(x, RAIL_Y, 2.5, 0, TAU);
    context.fill();
  }
}

interface FrameInput {
  open: number;
  ghost: number;
  ghostTarget: number;
  split: CurtainSplit;
  fabric: CurtainFabric;
  /** Folds drawn per panel. */
  folds: number;
  sway: readonly PanelSway[];
  dpr: number;
  batch: DotBatch;
}

/** One frame: the static layer, the panels, the rings on the rail and the target. */
function paintFrame(
  context: CanvasRenderingContext2D,
  surface: CanvasSurface,
  layer: CanvasSurface | null,
  geometry: StageLayout,
  shades: Shades,
  input: FrameInput,
) {
  context.clearRect(0, 0, surface.width, surface.height);
  if (layer) context.drawImage(layer.canvas, 0, 0, layer.width, layer.height);
  const panels = panelsFor(geometry, input.split, input.open);
  panels.forEach((panel, index) => paintPanel(context, geometry, shades, panel, input.sway[index], input));
  for (const panel of panels) paintRings(context, shades, panel, input.folds, input.dpr);
  if (input.ghost > 0) paintTarget(context, geometry, shades, input);
}

/**
 * One panel of fabric: vertical dot columns from the header tape to the hem. Each column's shading follows its place
 * in a fold; the folds deepen as the panel bunches up, and the columns of a fold shift with its spring, more toward the
 * hem. On sheer fabric the thin parts in front of the window take on the daylight.
 */
function paintPanel(
  context: CanvasRenderingContext2D,
  geometry: StageLayout,
  shades: Shades,
  panel: Panel,
  sway: PanelSway,
  input: FrameInput,
) {
  const { outer, dir, width, span } = panel;
  const lead = outer + dir * width;
  const { folds, batch, dpr } = input;
  const sheer = input.fabric === "sheer";
  // 0 when the panel hangs flat, 1 from three times compressed
  const depth = clamp((span / Math.max(1, width) - 1) / 3, 0, 1);
  const contrast = (0.25 + 0.5 * depth) / 0.75;
  const visible = clamp(width / MIN_FOLD_PX, 2, folds);
  const ink = sheer ? SHEER_INK : BLACKOUT_INK;
  const bias = sheer ? SHEER_DENSITY : BLACKOUT_DENSITY;

  paintBacking(context, panel, swayAt(sway, 1, folds), shades.backing, sheer ? SHEER_BACKING : 1);

  const column = (along: number, x: number, kind: "fabric" | "return" | "seam", ditherColumn: number) => {
    const u = along / width;
    const fold = u * visible;
    // folds are not all alike: each crest catches a little more or less light
    const crest = 0.86 + 0.14 * hash(Math.floor(fold) * 3.7 + dir * 11.3);
    const s = (0.5 - 0.5 * Math.cos(TAU * fold)) * crest;
    let shade = MID_SHADE + (0.25 + 0.65 * Math.pow(s, 1.4) - MID_SHADE) * contrast;
    if (kind === "seam") shade = Math.max(shade, SEAM_SHADE);
    else if (kind === "return") shade = Math.max(shade, RETURN_SHADE);
    const shift = swayAt(sway, u, folds);
    // crests hang a little lower, so the hem waves with the folds
    const hemY = HEM_Y + (s - 0.5) * HEM_WAVE * (0.6 + 0.4 * depth);
    const thin = sheer && kind === "fabric" && s < THIN_SHARE && x > geometry.windowLeft && x < geometry.windowRight;
    for (let i = 0; i < geometry.rows; i++) {
      const y = geometry.rowY[i];
      if (y > hemY) break;
      const level = shade + (i < HEADER_ROWS ? HEADER_BOOST : 0) + (y > hemY - HEM_BAND ? HEM_BOOST : 0);
      if (kind !== "seam" && bayer(ditherColumn, i) >= level + bias) continue;
      let alpha = Math.min(1, level) * ink;
      let color = shades.fabric;
      if (thin && y >= WINDOW_TOP && y <= WINDOW_BOTTOM) {
        const height = (y - WINDOW_TOP) / (WINDOW_BOTTOM - WINDOW_TOP);
        color = shades.lit[Math.min(DAY_STEPS - 1, (height * DAY_STEPS) | 0)];
        alpha = Math.max(alpha, 0.18 + 0.16 * (1 - height));
      }
      batch.add(x + shift * geometry.rowSway[i], y, DOT_SIZE, color, alpha);
    }
  };

  // regular columns at a fixed pitch from the outer edge, so the folds slide through them as the panel moves
  const last = Math.max(0, Math.floor((width - 3.5 - COLUMN_START) / PITCH));
  const offset = dir < 0 ? 2 : 0;
  for (let j = 0; j <= last; j++) {
    const along = COLUMN_START + j * PITCH;
    column(along, outer + dir * along, j === 0 ? "return" : "fabric", j + offset);
  }
  // a column between the last regular one and the seam closes a gap wider than the pitch
  const lastAlong = COLUMN_START + last * PITCH;
  if (width - 1 - lastAlong >= 4) {
    const along = (lastAlong + width - 1) / 2;
    column(along, outer + dir * along, "fabric", last + 1 + offset);
  }
  // the seam at the leading edge moves smoothly and stays crisp at rest
  column(width - 1, snap(lead - dir, dpr), "seam", 0);
  batch.flush(context);
}

/** The card colour behind a panel, following its leading edge as it swings. */
function paintBacking(context: CanvasRenderingContext2D, panel: Panel, leadShift: number, color: RGB, alpha: number) {
  const lead = panel.outer + panel.dir * panel.width;
  context.beginPath();
  context.moveTo(panel.outer, FABRIC_TOP - 2);
  context.lineTo(lead, FABRIC_TOP - 2);
  for (let step = 1; step <= 8; step++) {
    const t = step / 8;
    context.lineTo(lead + leadShift * t * t, FABRIC_TOP + t * (HEM_Y + 1 - FABRIC_TOP));
  }
  context.lineTo(panel.outer, HEM_Y + 1);
  context.closePath();
  context.globalAlpha = alpha;
  context.fillStyle = rgba(color);
  context.fill();
  context.globalAlpha = 1;
}

/** A ring on the rail at every fold, sliding together as the panel gathers, and the carrier at the leading edge. */
function paintRings(context: CanvasRenderingContext2D, shades: Shades, panel: Panel, folds: number, dpr: number) {
  const lead = panel.outer + panel.dir * panel.width;
  context.lineWidth = 1;
  context.strokeStyle = rgba(shades.ring, 0.75);
  context.fillStyle = rgba(shades.ring, 0.45);
  context.beginPath();
  for (let k = 0; k < folds; k++) {
    const x = snap(panel.outer + panel.dir * ((k + 0.5) / folds) * panel.width, dpr);
    context.moveTo(x + RING_RADIUS, RAIL_Y);
    context.arc(x, RAIL_Y, RING_RADIUS, 0, TAU);
    context.fillRect(x - 0.5, RAIL_Y + RING_RADIUS, 1, FABRIC_TOP - RAIL_Y - RING_RADIUS - 1);
  }
  context.stroke();
  context.fillStyle = rgba(shades.ring, 0.85);
  context.fillRect(snap(lead - panel.dir * 1.5, dpr) - 1.5, RAIL_Y - 3, 3, 6);
}

/** The target: a triangle on the rail above each leading edge and a dashed line down the drop. */
function paintTarget(context: CanvasRenderingContext2D, geometry: StageLayout, shades: Shades, input: FrameInput) {
  const color = rgba(shades.accent);
  context.fillStyle = color;
  context.strokeStyle = color;
  context.lineWidth = 1;
  context.setLineDash([3, 3]);
  for (const panel of panelsFor(geometry, input.split, input.ghostTarget)) {
    const x = snap(panel.outer + panel.dir * (panel.width - 1), input.dpr);
    context.globalAlpha = 0.7 * input.ghost;
    context.beginPath();
    context.moveTo(x + 0.5, FABRIC_TOP);
    context.lineTo(x + 0.5, HEM_Y);
    context.stroke();
    context.globalAlpha = input.ghost;
    context.beginPath();
    context.moveTo(x - 4, RAIL_Y - 10);
    context.lineTo(x + 4, RAIL_Y - 10);
    context.lineTo(x, RAIL_Y - 4);
    context.closePath();
    context.fill();
  }
  context.setLineDash([]);
  context.globalAlpha = 1;
}

/**
 * Lint puffs out where the fabric lands: past the ends of the rail when the curtain opens fully, from the meeting
 * panels or the far end when it closes.
 */
function fireDust(sparks: Sparks, geometry: StageLayout, split: CurtainSplit, closed: boolean, shades: Shades) {
  const y = FX_BLEED + HEM_Y - 3;
  const puff = { spread: 0.8, speed: [45, 170] as const, life: [0.45, 0.95] as const, size: [1.5, 2] as const, gravity: 90, drag: 2.6, jitter: 2 };
  const outward = (x: number, toRight: boolean, count: number) =>
    sparks.add(FX_BLEED + x, y, count, shades.dust, { ...puff, angle: toRight ? -0.3 : Math.PI + 0.3 });
  if (closed && split === "center") {
    outward(geometry.center - 2, false, 8);
    outward(geometry.center + 2, true, 8);
  } else if (closed) {
    // a single panel reaches the far end of the rail
    if (split === "left") outward(geometry.right, true, 12);
    else outward(geometry.left, false, 12);
  } else {
    // the gathered fabric presses against the ends of the rail
    if (split !== "right") outward(geometry.left, false, 12);
    if (split !== "left") outward(geometry.right, true, 12);
  }
}

/* Motion state ---------------------------------------------------------------------------------------- */

/** Everything the animation loop and the gesture mutate. Lives in a ref, never in React state. */
interface CurtainMotion {
  /** The drawn opening, percent, driven by `travelStep` or eased to the reported position. */
  travel: { position: number; velocity: number };
  /** The drawn opening and its rate of change last frame. */
  lastOpen: number;
  lastVelocity: number;
  /** Fold springs of the left (or only) panel and the right panel. */
  sway: [PanelSway, PanelSway];
  /** Opacity of the target triangle and dashed line, 0-1. */
  ghost: number;
  /** The rounded simulated position and motor state last sent to React. */
  shownPosition: number;
  shownMoving: boolean;
  dragging: boolean;
  /** Stage x of the press, the target then, and which way the pointer must move to open. */
  grabX: number;
  grabTarget: number;
  grabSide: 1 | -1;
  /** Whether the effects canvas has something on it that needs clearing. */
  fxDirty: boolean;
}

function createMotion(open: number): CurtainMotion {
  return {
    travel: { position: open, velocity: 0 },
    lastOpen: open,
    lastVelocity: 0,
    sway: [createSway(), createSway()],
    ghost: 0,
    shownPosition: Math.round(open),
    shownMoving: false,
    dragging: false,
    grabX: 0,
    grabTarget: open,
    grabSide: -1,
    fxDirty: false,
  };
}
