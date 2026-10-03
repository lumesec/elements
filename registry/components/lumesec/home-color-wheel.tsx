"use client";

import * as React from "react";

import { useCanvas, type CanvasSurface } from "@/lib/lumesec/canvas";
import { usePalette, type ColorToken, type Palette } from "@/lib/lumesec/color";
import {
  approach,
  bayer,
  createLattice,
  createLayer,
  DotBatch,
  drawGlow,
  finiteOr,
  FX_BLEED,
  HOME_CARD,
  HOME_FOCUS_RING,
  HOME_FX_CANVAS,
  HomeSlider,
  hexToRgb,
  hsvToRgb,
  kelvinToRgb,
  lightInk,
  mixOklab,
  RollDigits,
  rgbToHsv,
  shortestArc,
  useDragGesture,
  withLight,
  type DragState,
  type Lattice,
} from "@/lib/lumesec/home";
import { clamp, easeOutCubic, mixRgb, rgba, rgbToHex, smoothstep, TAU, type RGB } from "@/lib/lumesec/math";
import { prefersReducedMotion, springStep, useAnimationLoop } from "@/lib/lumesec/motion";
import { Sparks } from "@/lib/lumesec/sparks";
import { useControllableState, useFormReset } from "@/lib/lumesec/use-controllable-state";
import { cn } from "@/lib/utils";

/** A light colour: hue in degrees, saturation, brightness and the added white in percent. */
export interface HomeColor {
  /** Hue in degrees, 0 to 360: 0 red, 120 green, 240 blue. */
  hue: number;
  /** Saturation in percent: 0 is white, 100 the pure colour. */
  saturation: number;
  /** Brightness in percent, 0 to 100. */
  brightness: number;
  /** White emitter level added on top of the colour, in percent, 0 to 100. Only used with `channels="rgbw"`. */
  white: number;
}

/** The LED channels of a light: red, green and blue, or the three plus a white emitter. */
export type HomeColorChannels = "rgb" | "rgbw";

/** The default favourites: six saturated light colours, warm to cool. */
export const HOME_COLOR_SWATCHES: readonly string[] = ["#ff5a36", "#ffa53d", "#ffe14d", "#4ade80", "#38bdf8", "#d946ef"];

/** Props of `HomeColorWheel`. */
export interface HomeColorWheelProps extends Omit<React.ComponentProps<"div">, "defaultValue" | "onChange"> {
  /** Controlled colour. Use with `onValueChange`. Hue wraps into 0-360, the other fields are clamped to 0-100. */
  value?: HomeColor;
  /** Initial colour when uncontrolled. A form reset returns to it. Default `{ hue: 268, saturation: 78, brightness: 90, white: 0 }`. */
  defaultValue?: HomeColor;
  /** Called once per gesture: on release of the wheel or a slider, on a swatch and on each key press that changes the colour. */
  onValueChange?: (value: HomeColor) => void;
  /** Called while dragging on the wheel or a slider, each time the rounded colour changes, and with the old colour when Escape cancels a wheel drag. */
  onValueInput?: (value: HomeColor) => void;
  /** LED channels. `rgbw` adds the white emitter and the White slider. Default `rgbw`. */
  channels?: HomeColorChannels;
  /** With `rgbw`, moves the grey part of the colour (the lowest of red, green and blue) to the white emitter. Default true. */
  extractWhite?: boolean;
  /** Favourite colours as hex strings, at most 8 (invalid entries are skipped). Pass an empty array to hide the row. */
  swatches?: readonly string[];
  /** Shows the close-up of the LED's emitters. Default true. */
  showEmitters?: boolean;
  /** Heading and the group's accessible name. Default "Colour". */
  label?: string;
  /** Submits the colour as `#rrggbb` through a hidden input. */
  name?: string;
  /** Dims the control and ignores pointer and keyboard input. */
  disabled?: boolean;
}

/**
 * An RGBW colour picker on a disc of dots. Hue runs clockwise around the circle from red at the top, saturation from
 * the white centre out. The thumb sits on a polar spring, angle and radius each on their own, and always takes the
 * shorter way round; while you drag, the dots around it swell like a lens. Next to the wheel a close-up of the LED
 * shows its red, green, blue and white emitters, each lit in ordered-dither density to its channel level over a halo
 * of the mixed light, so you can see how the colour is made. Brightness and white have their own sliders, and
 * favourite colours glide the thumb there and land with sparks in the new colour.
 *
 * @example
 * <HomeColorWheel defaultValue={{ hue: 30, saturation: 80, brightness: 100, white: 0 }} onValueChange={(color) => setLight(color)} />
 */
export function HomeColorWheel({
  value,
  defaultValue = DEFAULT_COLOR,
  onValueChange,
  onValueInput,
  channels = "rgbw",
  extractWhite = true,
  swatches = HOME_COLOR_SWATCHES,
  showEmitters = true,
  label = "Colour",
  name,
  disabled = false,
  className,
  ...props
}: HomeColorWheelProps) {
  const rgbw = channels !== "rgb";
  const [committed, setCommitted] = useControllableState<HomeColor>({
    value: value === undefined ? undefined : normalizeColor(value),
    defaultValue: normalizeColor(defaultValue),
    onChange: onValueChange,
  });
  const [resetValue] = React.useState(() => normalizeColor(defaultValue));
  /** The colour under the pointer while dragging the wheel or a slider, else null. */
  const [live, setLive] = React.useState<HomeColor | null>(null);
  const [dragging, setDragging] = React.useState(false);
  const current = committed;
  const shown = live ?? current;

  const levels = channelLevels(shown, rgbw, extractWhite);
  const swatchList = React.useMemo(() => normalizeSwatches(swatches), [swatches]);
  const labelId = React.useId();

  // The server markup places and colours the thumb with these; the loop moves and recolours it from there.
  const [origin] = React.useState(() => thumbVars(current));

  // The loop, the palette and the form reset bind to the body (wheel, emitters and sliders); `ref` goes to the root.
  const bodyRef = React.useRef<HTMLDivElement>(null);
  const wheelRef = React.useRef<HTMLDivElement>(null);
  const thumbRef = React.useRef<HTMLDivElement>(null);
  const knobRef = React.useRef<HTMLSpanElement>(null);
  const ringRef = React.useRef<HTMLSpanElement>(null);
  const discRef = React.useRef<HTMLCanvasElement>(null);
  const fxRef = React.useRef<HTMLCanvasElement>(null);
  const haloRef = React.useRef<HTMLCanvasElement>(null);
  const redRef = React.useRef<HTMLCanvasElement>(null);
  const greenRef = React.useRef<HTMLCanvasElement>(null);
  const blueRef = React.useRef<HTMLCanvasElement>(null);
  const whiteRef = React.useRef<HTMLCanvasElement>(null);
  const motion = React.useRef(createMotion(current, levels));
  const disc = React.useRef<DiscLayout | null>(null);
  const cells = React.useRef<(Lattice | null)[]>([null, null, null, null]);
  const batch = React.useRef<DotBatch | null>(null);
  const sparks = React.useRef<Sparks | null>(null);

  const loop = useAnimationLoop(bodyRef, frame);
  const colors = usePalette(bodyRef, WHEEL_COLORS, () => {
    motion.current.layerDirty = true;
    motion.current.cellsDirty = true;
    loop.kick();
  });
  const discSurface = useCanvas(discRef, () => {
    motion.current.layerDirty = true;
    loop.kick();
  });
  const fxSurface = useCanvas(fxRef, () => loop.kick());
  const haloSurface = useCanvas(haloRef, () => {
    motion.current.cellsDirty = true;
    loop.kick();
  });
  // eslint-disable-next-line react-hooks/immutability -- the canvas callback runs after mount, when resizeCell exists
  const redSurface = useCanvas(redRef, (surface) => resizeCell(0, surface));
  const greenSurface = useCanvas(greenRef, (surface) => resizeCell(1, surface));
  const blueSurface = useCanvas(blueRef, (surface) => resizeCell(2, surface));
  const whiteSurface = useCanvas(whiteRef, (surface) => resizeCell(3, surface));
  const cellSurfaces = [redSurface, greenSurface, blueSurface, whiteSurface];

  useFormReset(bodyRef, () => {
    setLive(null);
    setCommitted(resetValue);
  });

  // A committed colour that changes from outside (or is refused by a controlled parent) moves the thumb. Also runs
  // when a drag ends, so the thumb settles on the rounded value.
  const targetHue = current.hue;
  const targetSaturation = current.saturation;
  React.useEffect(() => {
    if (dragging) return;
    aimThumb(motion.current, targetHue, targetSaturation / 100);
    loop.kick();
  }, [targetHue, targetSaturation, dragging, loop]);

  // The emitters ease toward the levels of the colour on show.
  const [levelRed, levelGreen, levelBlue, levelWhite] = levels;
  React.useEffect(() => {
    const targets = motion.current.targets;
    targets[0] = levelRed;
    targets[1] = levelGreen;
    targets[2] = levelBlue;
    targets[3] = levelWhite;
    loop.kick();
  }, [levelRed, levelGreen, levelBlue, levelWhite, loop]);

  function resizeCell(index: number, surface: CanvasSurface) {
    cells.current[index] = createLattice(surface.width, surface.height, { pitch: CELL_PITCH, inset: 2 });
    motion.current.cellsDirty = true;
    loop.kick();
  }

  function frame(_time: number, delta: number) {
    const state = motion.current;
    const reduced = prefersReducedMotion();
    const palette = colors.current;
    const discCanvas = discSurface.current;
    const size = discCanvas ? Math.min(discCanvas.width, discCanvas.height) : 0;
    const wheelRadius = discRadius(size);
    const centerX = discCanvas ? discCanvas.width / 2 : 0;
    const centerY = discCanvas ? discCanvas.height / 2 : 0;

    // The thumb: angle and radius each on a spring, so it swings round the short way and settles in and out.
    const free = !state.dragging || state.glide;
    if (free) {
      if (reduced) snapThumb(state);
      else {
        springStep(state.angle, state.targetAngle, delta, THUMB_STIFFNESS, THUMB_DAMPING);
        springStep(state.radius, state.targetRadius, delta, THUMB_STIFFNESS, THUMB_DAMPING);
      }
    }
    const thumbSettled =
      Math.abs(state.angle.position - state.targetAngle) < 0.001 &&
      Math.abs(state.angle.velocity) < 0.004 &&
      Math.abs(state.radius.position - state.targetRadius) < 0.0005 &&
      Math.abs(state.radius.velocity) < 0.002;
    if (thumbSettled && free) {
      snapThumb(state);
      state.glide = false;
    }

    const radius = clamp(state.radius.position, 0, RADIUS_OVERSHOOT);
    const sx = radius * Math.sin(state.angle.position);
    const sy = radius * Math.cos(state.angle.position);
    const targetX = state.targetRadius * Math.sin(state.targetAngle);
    const targetY = state.targetRadius * Math.cos(state.targetAngle);
    const offTarget = Math.hypot(sx - targetX, sy - targetY) * wheelRadius;
    // a press glides the thumb to the pointer; once it has caught up, it follows the pointer directly
    if (state.dragging && state.glide && offTarget < 2) state.glide = false;

    const wheel = wheelRef.current;
    if (wheel) {
      wheel.style.setProperty(X_VAR, sx.toFixed(4));
      wheel.style.setProperty(Y_VAR, sy.toFixed(4));
      const thumbColor = rgbCss(hsvToRgb(toDegrees(state.angle.position), Math.min(1, radius), 1, THUMB_RGB));
      if (thumbColor !== state.thumbColor) {
        state.thumbColor = thumbColor;
        wheel.style.setProperty(THUMB_VAR, thumbColor);
      }
    }
    const thumbX = centerX + wheelRadius * sx;
    const thumbY = centerY - wheelRadius * sy;

    // The lens swells the dots around the thumb while dragging.
    const lensGoal = state.dragging && !reduced ? 1 : 0;
    const lensBefore = state.lens;
    state.lens = reduced ? lensGoal : approach(state.lens, lensGoal, delta, LENS_HALF_LIFE);
    if (Math.abs(state.lens - lensGoal) < 0.004) state.lens = lensGoal;

    let revealing = false;
    if (discCanvas && palette && size > 0) {
      let layout = disc.current;
      if (state.layerDirty || !layout) {
        layout = buildDisc(discCanvas, palette, layout);
        disc.current = layout;
        state.layerDirty = false;
        state.discDirty = true;
      }
      if (state.reveal < 1) {
        state.reveal = reduced ? 1 : Math.min(1, state.reveal + delta / REVEAL_SECONDS);
        state.discDirty = true;
        revealing = state.reveal < 1;
      }
      if (state.discDirty || state.lens > 0 || lensBefore > 0) {
        paintDisc(discCanvas.context, layout, state.reveal, state.lens, thumbX, thumbY);
        state.discDirty = false;
      }
    }

    // Emitter levels ease toward their targets; the cells and the halo repaint only while they move.
    let levelsMoving = false;
    let levelsChanged = false;
    for (let i = 0; i < state.levels.length; i++) {
      const target = state.targets[i];
      const before = state.levels[i];
      let level = reduced ? target : approach(before, target, delta, LEVEL_HALF_LIFE);
      if (Math.abs(level - target) < 0.002) level = target;
      if (level !== before) {
        state.levels[i] = level;
        levelsChanged = true;
      }
      if (level !== target) levelsMoving = true;
    }
    if (palette && (levelsChanged || state.cellsDirty)) {
      const dotBatch = (batch.current ??= new DotBatch());
      for (let i = 0; i < EMITTERS.length; i++) {
        const surface = cellSurfaces[i].current;
        const lattice = cells.current[i];
        if (!surface || !lattice) continue;
        paintCell(surface, lattice, state.levels[i], lightInk(EMITTERS[i].color, palette, 0.35, CELL_INK), palette, dotBatch);
      }
      const halo = haloSurface.current;
      if (halo) paintHalo(halo, state.levels, palette);
      state.cellsDirty = false;
    }

    // A swatch lands with a pop and sparks in its colour once the thumb arrives.
    const sparkList = (sparks.current ??= new Sparks());
    if (state.burst && !state.dragging && offTarget < 1.5) {
      state.burst = false;
      playRelease();
      if (palette && !reduced) {
        const raw = hsvToRgb(toDegrees(state.targetAngle), clamp(state.targetRadius, 0, 1), 1, SPARK_RAW);
        const ink = lightInk(raw, palette, 0.35, SPARK_INK);
        const hot = palette.dark ? mixOklab(raw, WHITE, 0.55, SPARK_HOT) : ink;
        // copies: the sparks keep their colours, and the scratch buffers change on the next landing
        sparkList.add(FX_BLEED + thumbX, FX_BLEED + thumbY, 26, [copyRgb(ink), copyRgb(hot), copyRgb(ink)], {
          speed: [80, 280],
          life: [0.35, 0.85],
          size: [1.5, 2.5],
          drag: 3,
          jitter: 5,
        });
        state.fxDirty = true;
      }
    }
    let sparking = false;
    const fx = fxSurface.current;
    if (!fx) {
      sparkList.clear();
    } else if (sparkList.active || state.fxDirty) {
      fx.context.clearRect(0, 0, fx.width, fx.height);
      sparking = sparkList.step(fx.context, delta);
      state.fxDirty = sparking;
    }

    return !thumbSettled || state.lens !== lensGoal || revealing || levelsMoving || sparking;
  }

  /** The thumb pops and a ring leaves it: on release of the wheel and when a swatch lands. */
  function playRelease() {
    if (prefersReducedMotion()) return;
    const knob = knobRef.current;
    const ring = ringRef.current;
    if (knob && typeof knob.animate === "function") knob.animate(POP_KEYFRAMES, { duration: 420, easing: POP_EASING });
    if (ring && typeof ring.animate === "function") ring.animate(RING_KEYFRAMES, { duration: 520, easing: "cubic-bezier(.2,.8,.2,1)" });
  }

  /** Commits a colour unless it equals the committed one, so `onValueChange` fires only for real changes. */
  function commit(next: HomeColor) {
    setCommitted((previous) => (sameColor(previous, next) ? previous : next));
  }

  /** The pointer on the disc, relative to its centre and corrected by where the thumb was grabbed. */
  function pointerPolar(drag: DragState): Polar {
    const state = motion.current;
    return polarAt(drag.x - drag.width / 2 + state.grabX, drag.y - drag.height / 2 + state.grabY, discRadius(drag.width));
  }

  /** Reports the rounded colour under the pointer when it changes. */
  function report(polar: Polar) {
    const state = motion.current;
    const next: HomeColor = { ...current, hue: hueOf(polar.angle), saturation: Math.round(polar.radius * 100) };
    const key = colorKey(next);
    if (key === state.reported) return;
    state.reported = key;
    setLive(next);
    onValueInput?.(next);
  }

  const gesture = useDragGesture({
    disabled,
    onStart: (drag, event) => {
      const radius = discRadius(drag.width);
      const dx = drag.x - drag.width / 2;
      const dy = drag.y - drag.height / 2;
      // only the disc takes presses, not the corners of its box
      if (Math.hypot(dx, dy) > radius + PRESS_SLOP) return false;
      event.preventDefault();
      thumbRef.current?.focus({ preventScroll: true });
      const state = motion.current;
      const reach = radius * clamp(state.radius.position, 0, 1);
      const thumbX = reach * Math.sin(state.angle.position);
      const thumbY = -reach * Math.cos(state.angle.position);
      // grabbing the thumb itself moves it from where it is, without a jump
      const onThumb = Math.hypot(dx - thumbX, dy - thumbY) <= THUMB_GRAB;
      state.grabX = onThumb ? thumbX - dx : 0;
      state.grabY = onThumb ? thumbY - dy : 0;
      state.dragging = true;
      state.burst = false;
      state.reported = colorKey(current);
      const polar = pointerPolar(drag);
      state.targetAngle = state.angle.position + shortestArc(state.angle.position, polar.angle);
      state.targetRadius = polar.radius;
      if (onThumb || prefersReducedMotion()) snapThumb(state);
      else state.glide = true; // glide to the press point instead of jumping
      setDragging(true);
      report(polar);
      loop.kick();
    },
    onMove: (drag) => {
      const state = motion.current;
      const polar = pointerPolar(drag);
      if (state.glide) {
        state.targetAngle += shortestArc(state.targetAngle, polar.angle);
        state.targetRadius = polar.radius;
      } else {
        state.angle.position += shortestArc(state.angle.position, polar.angle);
        state.angle.velocity = 0;
        state.targetAngle = state.angle.position;
        state.radius.position = polar.radius;
        state.radius.velocity = 0;
        state.targetRadius = polar.radius;
      }
      report(polar);
      loop.kick();
    },
    onEnd: (drag, { cancelled }) => {
      const state = motion.current;
      state.dragging = false;
      state.glide = false;
      setDragging(false);
      setLive(null);
      if (cancelled) {
        aimThumb(state, current.hue, current.saturation / 100);
        if (state.reported !== colorKey(current)) onValueInput?.(current);
      } else {
        const polar = pointerPolar(drag);
        const next: HomeColor = { ...current, hue: hueOf(polar.angle), saturation: Math.round(polar.radius * 100) };
        aimThumb(state, next.hue, next.saturation / 100);
        commit(next);
        playRelease();
      }
      loop.kick();
    },
  });

  function handleKeyDown(event: React.KeyboardEvent<HTMLDivElement>) {
    if (disabled || motion.current.dragging) return;
    const change = keyChange(event.key, event.shiftKey ? 3 : 1);
    if (!change) return;
    event.preventDefault();
    // from the latest committed colour, so presses that arrive before a re-render still add up
    setCommitted((previous) => {
      const next = change(previous);
      return sameColor(previous, next) ? previous : next;
    });
  }

  function selectSwatch(swatch: SwatchEntry) {
    if (disabled) return;
    const next: HomeColor = { ...current, hue: swatch.hue, saturation: swatch.saturation, brightness: swatch.brightness };
    if (sameColor(next, current)) return;
    // aim now, so a frame that runs before the re-render does not land the burst on the old spot
    const state = motion.current;
    aimThumb(state, next.hue, next.saturation / 100);
    state.burst = true;
    setCommitted(next);
    loop.kick();
  }

  /** A slider moved: show the colour with the new part and report it. */
  function inputPart(part: Partial<HomeColor>) {
    const next: HomeColor = { ...current, ...part };
    setLive(next);
    onValueInput?.(next);
  }

  /** A slider committed: the live colour is done, the new part is the value. */
  function commitPart(part: Partial<HomeColor>) {
    setLive(null);
    commit({ ...current, ...part });
  }

  const hex = colorHex(shown);
  const percents = levels.map((level) => Math.round(level * 100));
  const emitterText = EMITTERS.slice(0, rgbw ? 4 : 3)
    .map((emitter, index) => `${index === 0 ? "Red" : emitter.name} ${percents[index]} %`)
    .join(", ");
  const tint = hsvToRgb(shown.hue, shown.saturation / 100, 1);
  const cellRefs = [redRef, greenRef, blueRef, whiteRef];

  return (
    <div
      role="group"
      aria-labelledby={labelId}
      data-slot="home-color-wheel"
      data-disabled={disabled ? "" : undefined}
      className={cn(
        HOME_CARD,
        "@container grid w-full max-w-[400px] gap-3 p-4 text-foreground select-none [-webkit-tap-highlight-color:transparent] data-[disabled]:pointer-events-none data-[disabled]:opacity-50",
        className,
      )}
      {...props}
    >
      <div className="flex min-w-0 items-center justify-between gap-3">
        <span id={labelId} className="block truncate text-[13px] leading-[18px] text-muted-foreground">
          {label}
        </span>
        <span className="flex shrink-0 items-center gap-1.5 font-mono text-[12px] leading-[18px] text-muted-foreground tabular-nums">
          <span
            aria-hidden="true"
            className="block size-2.5 rounded-full shadow-[inset_0_0_0_1px_color-mix(in_srgb,var(--foreground)_18%,transparent)]"
            style={{ background: hex }}
          />
          <span className="text-foreground">{hex}</span>
          {rgbw ? (
            <>
              <span aria-hidden="true">·</span>
              <span>W {Math.round(shown.white)}</span>
            </>
          ) : null}
        </span>
      </div>

      <div ref={bodyRef} className="grid items-center gap-4 @min-[360px]:grid-cols-[208px_minmax(0,1fr)]">
        <div
          ref={wheelRef}
          data-dragging={dragging ? "" : undefined}
          {...gesture}
          className="group/wheel relative aspect-square w-full max-w-[208px] cursor-pointer touch-none justify-self-center data-[dragging]:cursor-grabbing"
          style={origin}
        >
          <canvas ref={discRef} aria-hidden="true" className="absolute inset-0 block size-full" />
          <span aria-hidden="true" className="pointer-events-none absolute inset-0 block rounded-full border border-border" />
          <div
            ref={thumbRef}
            role="slider"
            tabIndex={disabled ? -1 : 0}
            aria-label="Hue"
            aria-valuemin={0}
            aria-valuemax={359}
            aria-valuenow={Math.round(shown.hue) % 360}
            aria-valuetext={hueValueText(shown)}
            aria-disabled={disabled || undefined}
            onKeyDown={handleKeyDown}
            className="absolute z-[2] block size-6 -translate-x-1/2 -translate-y-1/2 rounded-full outline-none focus-visible:outline-2 focus-visible:outline-offset-[5px] focus-visible:outline-solid focus-visible:outline-lumesec"
            style={THUMB_STYLE}
          >
            <span ref={ringRef} aria-hidden="true" className="pointer-events-none absolute inset-0 block rounded-full border-2 opacity-0" style={RING_STYLE} />
            <span
              ref={knobRef}
              aria-hidden="true"
              className="block size-full rounded-full shadow-[0_0_0_3px_var(--card),0_0_0_4px_color-mix(in_srgb,var(--foreground)_14%,transparent),0_3px_10px_rgb(0_0_0/0.35)] transition-[scale] duration-200 ease-out group-data-[dragging]/wheel:scale-[1.12] motion-reduce:transition-none"
              style={KNOB_STYLE}
            />
          </div>
          <canvas ref={fxRef} aria-hidden="true" className={cn(HOME_FX_CANVAS, "z-[3]")} />
        </div>

        <div className="grid min-w-0 gap-3">
          <div role="img" aria-label={emitterText} hidden={!showEmitters} className="relative overflow-hidden rounded-xl border border-border bg-muted p-2">
            <canvas ref={haloRef} aria-hidden="true" className="absolute inset-0 block size-full" />
            <div className={cn("relative grid gap-x-1.5 gap-y-2", rgbw ? "grid-cols-4 @min-[360px]:grid-cols-2" : "grid-cols-3")}>
              {EMITTERS.map((emitter, index) => (
                <div key={emitter.key} hidden={index === 3 && !rgbw} className="grid min-w-0 gap-1">
                  <div className="relative h-8 overflow-hidden rounded-md border border-border bg-card/50">
                    <canvas ref={cellRefs[index]} aria-hidden="true" className="absolute inset-0 block size-full" />
                  </div>
                  <div className="flex items-baseline justify-between px-0.5 font-mono text-[11px] leading-[14px] tabular-nums">
                    <span className="text-muted-foreground">{emitter.short}</span>
                    <RollDigits value={String(percents[index])} className="text-foreground" />
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* A slider drag cancelled with Escape commits nothing: its lost capture clears the live colour. */}
          <div className="grid gap-2" onLostPointerCapture={() => setLive(null)}>
            <SliderRow title="Brightness" value={shown.brightness}>
              <HomeSlider
                label="Brightness"
                value={Math.round(current.brightness)}
                valueText={percentText}
                disabled={disabled}
                track={<RampTrack red={Math.round(tint[0])} green={Math.round(tint[1])} blue={Math.round(tint[2])} />}
                onValueInput={(brightness) => inputPart({ brightness })}
                onValueChange={(brightness) => commitPart({ brightness })}
              />
            </SliderRow>
            {rgbw ? (
              <SliderRow title="White" value={shown.white}>
                <HomeSlider
                  label="White"
                  value={Math.round(current.white)}
                  valueText={percentText}
                  disabled={disabled}
                  track={<RampTrack red={WHITE_TINT[0]} green={WHITE_TINT[1]} blue={WHITE_TINT[2]} />}
                  onValueInput={(white) => inputPart({ white })}
                  onValueChange={(white) => commitPart({ white })}
                />
              </SliderRow>
            ) : null}
          </div>
        </div>
      </div>

      {swatchList.length ? (
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
          <span aria-hidden="true" className="text-[12px] leading-4 text-muted-foreground">
            Favourites
          </span>
          <div role="group" aria-label="Favourites" className="flex flex-wrap gap-1.5">
            {swatchList.map((swatch) => (
              <button
                key={swatch.key}
                type="button"
                aria-label={swatch.hex}
                aria-pressed={matchesSwatch(shown, swatch)}
                disabled={disabled}
                onClick={() => selectSwatch(swatch)}
                className={cn(
                  HOME_FOCUS_RING,
                  "group/swatch grid size-6 cursor-pointer place-items-center rounded-full border-0 bg-transparent p-0 disabled:cursor-not-allowed",
                )}
              >
                <span
                  aria-hidden="true"
                  className="block size-5 rounded-full shadow-[inset_0_0_0_1px_color-mix(in_srgb,var(--foreground)_16%,transparent)] transition-[box-shadow,scale] duration-150 group-hover/swatch:scale-110 group-aria-pressed/swatch:shadow-[inset_0_0_0_1px_color-mix(in_srgb,var(--foreground)_16%,transparent),0_0_0_2px_var(--card),0_0_0_3.5px_var(--lumesec)] motion-reduce:transition-none"
                  style={{ background: swatch.hex }}
                />
              </button>
            ))}
          </div>
        </div>
      ) : null}

      {name ? <input type="hidden" name={name} value={colorHex(current)} disabled={disabled} /> : null}
    </div>
  );
}

/* Slider rows ----------------------------------------------------------------------------------------- */

/** A slider with its title and a rolling percentage above it. The row repeats the slider's value, so it is hidden from screen readers. */
function SliderRow({ title, value, children }: { title: string; value: number; children: React.ReactNode }) {
  return (
    <div className="grid min-w-0 gap-1">
      <div aria-hidden="true" className="flex items-baseline justify-between gap-2 text-[12px] leading-4">
        <span className="truncate text-muted-foreground">{title}</span>
        <span className="flex shrink-0 items-baseline gap-0.5 font-mono text-foreground tabular-nums">
          <RollDigits value={String(Math.round(value))} />
          <span className="text-muted-foreground">%</span>
        </span>
      </div>
      {children}
    </div>
  );
}

interface RampTrackProps {
  red: number;
  green: number;
  blue: number;
}

/** A slider track: a dot ramp from the muted track to a light colour, filling in ordered-dither order toward the end. */
function RampTrack({ red, green, blue }: RampTrackProps) {
  const canvasRef = React.useRef<HTMLCanvasElement>(null);
  const tint = React.useRef<RGB>([red, green, blue]);
  const loop = useAnimationLoop(canvasRef, paint);
  const colors = usePalette(canvasRef, WHEEL_COLORS, () => loop.kick());
  const surface = useCanvas(canvasRef, () => loop.kick());

  React.useEffect(() => {
    tint.current = [red, green, blue];
    loop.kick();
  }, [red, green, blue, loop]);

  function paint() {
    const target = surface.current;
    const palette = colors.current;
    if (target && palette) paintRamp(target, palette, tint.current);
    return false;
  }

  return <canvas ref={canvasRef} aria-hidden="true" className="absolute inset-0 block size-full" />;
}

/* Constants ------------------------------------------------------------------------------------------- */

const DEFAULT_COLOR: HomeColor = { hue: 268, saturation: 78, brightness: 90, white: 0 };
const MAX_SWATCHES = 8;
/** Hue and saturation step of the arrow keys; Shift triples it. */
const KEY_STEP = 5;
/** Below this saturation the value text calls the colour white. */
const WHITE_SATURATION = 8;

// Geometry in CSS pixels
/** Space between the outermost dot centres and the edge of the wheel's box. */
const DISC_MARGIN = 8;
const DISC_PITCH = 7;
const DOT_RADIUS = 2.6;
/** Width of the faint rim that keeps pale dots visible on light themes. */
const RIM_WIDTH = 0.8;
const RIM_ALPHA = 0.16;
const LENS_RADIUS = 26;
const LENS_GAIN = 0.35;
const THUMB_GRAB = 14;
/** How far outside the disc a press still counts. */
const PRESS_SLOP = 6;
/** The radius spring may overshoot the rim this much. */
const RADIUS_OVERSHOOT = 1.04;
const CELL_PITCH = 3;
const CELL_DOT = 1.5;
const UNLIT_ALPHA = 0.3;
const RAMP_PITCH = 3;
const RAMP_DOT = 2;
/** Thumb size of `HomeSlider`, whose centre the ramp's colour follows. */
const SLIDER_THUMB = 16;

// Motion
const THUMB_STIFFNESS = 420;
const THUMB_DAMPING = 0.78;
/** Half-lives in seconds. */
const LENS_HALF_LIFE = 0.08;
const LEVEL_HALF_LIFE = 0.09;
/** Seconds for the disc to come up from the centre on first view. */
const REVEAL_SECONDS = 0.9;

/** The thumb's place as `sin` and `cos` of its angle times its radius (-1 to 1), and its colour, written by the loop. */
const X_VAR = "--home-wheel-x";
const Y_VAR = "--home-wheel-y";
const THUMB_VAR = "--home-wheel-thumb";
const THUMB_STYLE: React.CSSProperties = {
  left: `calc(50% + (50% - ${DISC_MARGIN}px) * var(${X_VAR}))`,
  top: `calc(50% - (50% - ${DISC_MARGIN}px) * var(${Y_VAR}))`,
};
const KNOB_STYLE: React.CSSProperties = { background: `var(${THUMB_VAR})` };
const RING_STYLE: React.CSSProperties = { borderColor: `color-mix(in srgb, var(${THUMB_VAR}) 80%, var(--foreground))` };

const POP_EASING = "cubic-bezier(.2,1.5,.4,1)";
const POP_KEYFRAMES: Keyframe[] = [{ transform: "scale(.85)" }, { transform: "scale(1.15)", offset: 0.45 }, { transform: "scale(1)" }];
const RING_KEYFRAMES: Keyframe[] = [
  { opacity: 0.9, transform: "scale(1)" },
  { opacity: 0, transform: "scale(2.4)" },
];

const WHEEL_COLORS = {
  foreground: ["--foreground", "#09090b"],
  muted: ["--muted-foreground", "#71717b"],
  track: ["--muted", "#f4f4f5"],
} as const satisfies Record<string, ColorToken>;

type WheelPalette = Palette<keyof typeof WHEEL_COLORS>;

/** One LED emitter: its device colour, used only as light. */
interface Emitter {
  key: string;
  short: string;
  name: string;
  color: RGB;
}

const EMITTERS: readonly Emitter[] = [
  { key: "red", short: "R", name: "red", color: [255, 69, 69] },
  { key: "green", short: "G", name: "green", color: [61, 220, 106] },
  { key: "blue", short: "B", name: "blue", color: [74, 125, 255] },
  { key: "white", short: "W", name: "white", color: kelvinToRgb(4000) },
];

const WHITE: RGB = [255, 255, 255];
const WHITE_EMITTER = EMITTERS[3].color;
const WHITE_TINT = WHITE_EMITTER.map((channel) => Math.round(channel));

// Scratch colours for the loop, so a frame allocates nothing per dot.
const THUMB_RGB: RGB = [0, 0, 0];
const CELL_INK: RGB = [0, 0, 0];
const HALO_RGB: RGB = [0, 0, 0];
const HALO_INK: RGB = [0, 0, 0];
const RAMP_END: RGB = [0, 0, 0];
const RAMP_COLOR: RGB = [0, 0, 0];
const SPARK_RAW: RGB = [0, 0, 0];
const SPARK_INK: RGB = [0, 0, 0];
const SPARK_HOT: RGB = [0, 0, 0];

/* Values ---------------------------------------------------------------------------------------------- */

const wrapHue = (hue: number) => ((hue % 360) + 360) % 360;
const wrapAngle = (angle: number) => ((angle % TAU) + TAU) % TAU;
const toRadians = (degrees: number) => (degrees * Math.PI) / 180;
const toDegrees = (radians: number) => (radians * 180) / Math.PI;
const percentText = (value: number) => `${value} %`;

const copyRgb = (color: RGB): RGB => [color[0], color[1], color[2]];

/** `rgb()` text of a colour, rounded, for inline styles. */
const rgbCss = (color: RGB) => `rgb(${Math.round(color[0])}, ${Math.round(color[1])}, ${Math.round(color[2])})`;

/** `#rrggbb` of the colour at its brightness (the white emitter is not part of it). */
const colorHex = (color: HomeColor) => rgbToHex(hsvToRgb(color.hue, color.saturation / 100, color.brightness / 100));

/** Hue in whole degrees, 0 to 359, of an angle in radians (0 at the top, clockwise). */
const hueOf = (angle: number) => wrapHue(Math.round(toDegrees(wrapAngle(angle))));

const colorKey = (color: HomeColor) => `${color.hue}|${color.saturation}|${color.brightness}|${color.white}`;

const sameColor = (a: HomeColor, b: HomeColor) =>
  a.hue === b.hue && a.saturation === b.saturation && a.brightness === b.brightness && a.white === b.white;

/** Hue wrapped into 0-360, the other fields clamped to 0-100; anything missing or not finite takes the default. */
function normalizeColor(color: HomeColor | undefined): HomeColor {
  return {
    hue: wrapHue(finiteOr(color?.hue, DEFAULT_COLOR.hue)),
    saturation: finiteOr(color?.saturation, DEFAULT_COLOR.saturation, 0, 100),
    brightness: finiteOr(color?.brightness, DEFAULT_COLOR.brightness, 0, 100),
    white: finiteOr(color?.white, DEFAULT_COLOR.white, 0, 100),
  };
}

/** English name of a hue for the value text. */
function hueName(hue: number): string {
  const h = wrapHue(hue);
  if (h < 15 || h >= 345) return "red";
  if (h < 45) return "orange";
  if (h < 70) return "yellow";
  if (h < 160) return "green";
  if (h < 200) return "cyan";
  if (h < 250) return "blue";
  if (h < 290) return "violet";
  if (h < 330) return "magenta";
  return "pink";
}

/** `aria-valuetext` of the hue slider, such as "268°, violet, saturation 78 %". */
function hueValueText(color: HomeColor): string {
  const hue = Math.round(color.hue) % 360;
  const saturation = Math.round(color.saturation);
  return `${hue}°, ${saturation < WHITE_SATURATION ? "white" : hueName(hue)}, saturation ${saturation} %`;
}

/**
 * The emitter levels (0-1) of a colour: red, green and blue from HSV at its brightness; with `rgbw` and
 * `extractWhite` their common grey moves to the white emitter, and the White setting adds to it, clamped at full.
 */
function channelLevels(color: HomeColor, rgbw: boolean, extractWhite: boolean): [number, number, number, number] {
  const [red, green, blue] = hsvToRgb(color.hue, color.saturation / 100, color.brightness / 100);
  const grey = rgbw && extractWhite ? Math.min(red, green, blue) : 0;
  const white = rgbw ? Math.min(255, grey + (color.white / 100) * 255) : 0;
  return [(red - grey) / 255, (green - grey) / 255, (blue - grey) / 255, white / 255];
}

/** What a key changes, or null for keys the wheel ignores. */
function keyChange(key: string, multiplier: number): ((color: HomeColor) => HomeColor) | null {
  const step = KEY_STEP * multiplier;
  switch (key) {
    case "ArrowRight":
      return (color) => ({ ...color, hue: wrapHue(Math.round(color.hue) + step) });
    case "ArrowLeft":
      return (color) => ({ ...color, hue: wrapHue(Math.round(color.hue) - step) });
    case "ArrowUp":
      return (color) => ({ ...color, saturation: clamp(Math.round(color.saturation) + step, 0, 100) });
    case "ArrowDown":
      return (color) => ({ ...color, saturation: clamp(Math.round(color.saturation) - step, 0, 100) });
    default:
      return null;
  }
}

/** The CSS variables that place and colour the thumb in the server markup. */
function thumbVars(color: HomeColor): React.CSSProperties {
  const angle = toRadians(color.hue);
  const radius = color.saturation / 100;
  return {
    [X_VAR]: (radius * Math.sin(angle)).toFixed(4),
    [Y_VAR]: (radius * Math.cos(angle)).toFixed(4),
    [THUMB_VAR]: rgbCss(hsvToRgb(color.hue, radius, 1)),
  } as React.CSSProperties;
}

interface SwatchEntry {
  key: string;
  /** `#rrggbb`, lower case. */
  hex: string;
  hue: number;
  saturation: number;
  brightness: number;
}

const HEX_PATTERN = /^#?(?:[0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i;

/** The first eight valid hex colours, with their rounded HSV. */
function normalizeSwatches(swatches: readonly string[]): SwatchEntry[] {
  const entries: SwatchEntry[] = [];
  for (const raw of swatches) {
    if (entries.length >= MAX_SWATCHES) break;
    if (typeof raw !== "string" || !HEX_PATTERN.test(raw.trim())) continue;
    const rgb = hexToRgb(raw);
    const hsv = rgbToHsv(rgb);
    entries.push({
      key: `${entries.length}:${raw}`,
      hex: rgbToHex(rgb),
      hue: wrapHue(Math.round(hsv.hue)),
      saturation: Math.round(hsv.saturation * 100),
      brightness: Math.round(hsv.value * 100),
    });
  }
  return entries;
}

/** Whether a colour shows a swatch, within a degree and a percent; the hue does not count for greys. */
function matchesSwatch(color: HomeColor, swatch: SwatchEntry): boolean {
  if (Math.abs(color.saturation - swatch.saturation) > 1 || Math.abs(color.brightness - swatch.brightness) > 1) return false;
  const hueGap = Math.abs(((color.hue - swatch.hue + 540) % 360) - 180);
  return swatch.saturation === 0 || hueGap <= 1;
}

/* Motion state ---------------------------------------------------------------------------------------- */

/** A point on the disc: angle in radians (0 at the top, clockwise) and radius 0-1 of the disc. */
interface Polar {
  angle: number;
  radius: number;
}

/** Everything the animation loop and the gestures mutate. Lives in a ref, never in React state. */
interface WheelMotion {
  /** Thumb angle in radians, unwrapped while it moves so the spring never takes the long way. */
  angle: { position: number; velocity: number };
  /** Thumb radius 0-1 (it overshoots slightly on the spring). */
  radius: { position: number; velocity: number };
  targetAngle: number;
  targetRadius: number;
  dragging: boolean;
  /** A press glides the thumb to the press point; once it catches up it follows the pointer directly. */
  glide: boolean;
  /** Offset from the pointer to the thumb's centre when the thumb itself was grabbed. */
  grabX: number;
  grabY: number;
  /** Key of the colour `onValueInput` last reported, or of the committed colour at the press. */
  reported: string;
  /** Lens strength 0-1, eased in while dragging. */
  lens: number;
  /** Progress 0-1 of the disc coming up on first view. */
  reveal: number;
  /** The disc's static layer needs rebuilding (resize, theme). */
  layerDirty: boolean;
  /** The disc canvas needs one more paint. */
  discDirty: boolean;
  /** The emitter cells and the halo need a paint (resize, theme). */
  cellsDirty: boolean;
  /** Whether the effects canvas has something on it that needs clearing. */
  fxDirty: boolean;
  /** A swatch sent the thumb off; it lands with a pop and sparks. */
  burst: boolean;
  /** The thumb's current `rgb()`, so the loop writes it only when it changes. */
  thumbColor: string;
  /** Emitter levels 0-1 on show (red, green, blue, white), eased toward `targets`. */
  levels: number[];
  targets: number[];
}

function createMotion(color: HomeColor, levels: readonly number[]): WheelMotion {
  const angle = toRadians(color.hue);
  const radius = color.saturation / 100;
  return {
    angle: { position: angle, velocity: 0 },
    radius: { position: radius, velocity: 0 },
    targetAngle: angle,
    targetRadius: radius,
    dragging: false,
    glide: false,
    grabX: 0,
    grabY: 0,
    reported: colorKey(color),
    lens: 0,
    reveal: 0,
    layerDirty: true,
    discDirty: true,
    cellsDirty: true,
    fxDirty: false,
    burst: false,
    thumbColor: "",
    levels: [...levels],
    targets: [...levels],
  };
}

/** Points the thumb's springs at a hue (degrees) and saturation (0-1), the short way round from where it is. */
function aimThumb(state: WheelMotion, hue: number, saturation: number) {
  state.targetAngle = state.angle.position + shortestArc(state.angle.position, toRadians(hue));
  state.targetRadius = clamp(saturation, 0, 1);
}

/** Puts the thumb on its target at rest, with the angle wrapped back into one turn. */
function snapThumb(state: WheelMotion) {
  const angle = wrapAngle(state.targetAngle);
  state.angle.position = angle;
  state.angle.velocity = 0;
  state.targetAngle = angle;
  state.radius.position = state.targetRadius;
  state.radius.velocity = 0;
}

/** Radius of the disc, to the outermost dot centres, in a box `size` wide. */
const discRadius = (size: number) => Math.max(1, size / 2 - DISC_MARGIN);

/** Polar position of a point relative to the disc's centre; the radius is clamped to the rim. */
function polarAt(dx: number, dy: number, radius: number): Polar {
  return { angle: Math.atan2(dx, -dy), radius: clamp(Math.hypot(dx, dy) / radius, 0, 1) };
}

/* Disc ------------------------------------------------------------------------------------------------ */

interface DiscLayout {
  width: number;
  height: number;
  lattice: Lattice;
  /** Each dot's distance from the centre as a share of the radius. */
  distance: Float32Array;
  /** Each dot's `rgb()`: its hue and saturation at full value. */
  style: string[];
  /** Alpha of the faint rim around each dot that keeps pale dots visible on light themes; 0 on dark themes. */
  rim: Float32Array;
  rimStyle: string;
  /** The finished disc, blitted every frame once the reveal is done. */
  layer: CanvasSurface | null;
}

/**
 * The disc: a hex lattice on a 7px pitch masked to a circle, each dot a circle in its own hue (the angle, 0 at the
 * top, clockwise) and saturation (the distance from the centre) at full value. It is a swatch, so the colours are the
 * same in both themes; on light themes the pale dots near the centre get a faint rim of the foreground. Built on
 * resize and theme change into an offscreen layer.
 */
function buildDisc(surface: CanvasSurface, palette: WheelPalette, previous: DiscLayout | null): DiscLayout {
  const { width, height } = surface;
  const centerX = width / 2;
  const centerY = height / 2;
  const radius = discRadius(Math.min(width, height));
  const lattice = createLattice(width, height, {
    pitch: DISC_PITCH,
    hex: true,
    inset: 0,
    seed: 7,
    mask: (x, y) => Math.hypot(x - centerX, y - centerY) <= radius + 0.5,
  });
  const distance = new Float32Array(lattice.count);
  const rim = new Float32Array(lattice.count);
  const style: string[] = [];
  const color: RGB = [0, 0, 0];
  for (let i = 0; i < lattice.count; i++) {
    const dx = lattice.x[i] - centerX;
    const dy = lattice.y[i] - centerY;
    const share = Math.hypot(dx, dy) / radius;
    distance[i] = share;
    style.push(rgbCss(hsvToRgb(toDegrees(Math.atan2(dx, -dy)), Math.min(1, share), 1, color)));
    rim[i] = palette.dark ? 0 : RIM_ALPHA * (1 - smoothstep(0, 0.6, share));
  }
  const layout: DiscLayout = {
    width,
    height,
    lattice,
    distance,
    style,
    rim,
    rimStyle: rgbCss(palette.foreground),
    layer: createLayer(width, height, surface.dpr, previous?.layer),
  };
  if (layout.layer) {
    const context = layout.layer.context;
    for (let i = 0; i < lattice.count; i++) drawDiscDot(context, layout, i, DOT_RADIUS, 1);
    context.globalAlpha = 1;
  }
  return layout;
}

/** One dot of the disc with its rim. Leaves `globalAlpha` set; callers reset it. */
function drawDiscDot(context: CanvasRenderingContext2D, layout: DiscLayout, index: number, radius: number, alpha: number) {
  const x = layout.lattice.x[index];
  const y = layout.lattice.y[index];
  const rim = layout.rim[index];
  if (rim > 0) {
    context.globalAlpha = alpha * rim;
    context.fillStyle = layout.rimStyle;
    context.beginPath();
    context.arc(x, y, radius + RIM_WIDTH, 0, TAU);
    context.fill();
  }
  context.globalAlpha = alpha;
  context.fillStyle = layout.style[index];
  context.beginPath();
  context.arc(x, y, radius, 0, TAU);
  context.fill();
}

/**
 * Paints the disc: on first view the dots grow out from the centre with an uneven front, then the layer is blitted.
 * While dragging, the dots within 26px of the thumb are drawn again up to 1.35 times their size.
 */
function paintDisc(context: CanvasRenderingContext2D, layout: DiscLayout, reveal: number, lens: number, thumbX: number, thumbY: number) {
  const { lattice, distance, width, height } = layout;
  context.clearRect(0, 0, width, height);
  if (reveal >= 1 && layout.layer) {
    context.drawImage(layout.layer.canvas, 0, 0, width, height);
  } else {
    const front = easeOutCubic(reveal) * 1.15;
    for (let i = 0; i < lattice.count; i++) {
      // near the centre first, with jitter so the front looks organic; every dot is in by the end
      const threshold = distance[i] * 0.75 + lattice.jitter[i] * 0.25;
      const appear = clamp((front - threshold) / 0.15, 0, 1);
      if (appear <= 0) continue;
      drawDiscDot(context, layout, i, DOT_RADIUS * (0.35 + 0.65 * appear), appear);
    }
  }
  if (lens > 0 && reveal >= 1) {
    for (let i = 0; i < lattice.count; i++) {
      const dx = lattice.x[i] - thumbX;
      const dy = lattice.y[i] - thumbY;
      if (Math.abs(dx) >= LENS_RADIUS || Math.abs(dy) >= LENS_RADIUS) continue;
      const reach = Math.hypot(dx, dy);
      if (reach >= LENS_RADIUS) continue;
      const swell = 1 + LENS_GAIN * lens * (1 - smoothstep(0, LENS_RADIUS, reach));
      drawDiscDot(context, layout, i, DOT_RADIUS * swell, 1);
    }
  }
  context.globalAlpha = 1;
}

/* Emitters -------------------------------------------------------------------------------------------- */

/**
 * One emitter cell: a 3px lattice of 1.5px dots. A dot lights in the emitter's colour where its 4x4 ordered-dither
 * threshold is below the level, fading across its band so the cell fills smoothly; the others stay as faint unlit
 * dots. A glow in the emitter's colour sits behind them, additive on dark themes.
 */
function paintCell(surface: CanvasSurface, lattice: Lattice, level: number, ink: RGB, palette: WheelPalette, batch: DotBatch) {
  const { context, width, height } = surface;
  context.clearRect(0, 0, width, height);
  if (level > 0) {
    const radius = Math.max(width, height) * 0.7;
    if (palette.dark) withLight(context, true, () => drawGlow(context, ink, width / 2, height / 2, radius, 0.4 * level));
    else drawGlow(context, ink, width / 2, height / 2, radius, 0.16 * level);
  }
  for (let i = 0; i < lattice.count; i++) {
    const lit = clamp((level - lattice.bayer[i]) * 16 + 0.5, 0, 1);
    if (lit < 1) batch.add(lattice.x[i], lattice.y[i], CELL_DOT, palette.muted, UNLIT_ALPHA * (1 - lit));
  }
  batch.flush(context);
  withLight(context, palette.dark, () => {
    for (let i = 0; i < lattice.count; i++) {
      const lit = clamp((level - lattice.bayer[i]) * 16 + 0.5, 0, 1);
      if (lit > 0) batch.add(lattice.x[i], lattice.y[i], CELL_DOT, ink, lit);
    }
    batch.flush(context);
  });
}

/**
 * The halo behind the cells: the mixed light of the four emitters, at full value and as strong as its brightest
 * channel. A glow sprite added on dark themes; a radial gradient of its `lightInk` on light themes.
 */
function paintHalo(surface: CanvasSurface, levels: readonly number[], palette: WheelPalette) {
  const { context, width, height } = surface;
  context.clearRect(0, 0, width, height);
  const white = levels[3];
  const red = levels[0] * 255 + white * WHITE_EMITTER[0];
  const green = levels[1] * 255 + white * WHITE_EMITTER[1];
  const blue = levels[2] * 255 + white * WHITE_EMITTER[2];
  const peak = Math.max(red, green, blue);
  if (peak < 2) return;
  HALO_RGB[0] = (red / peak) * 255;
  HALO_RGB[1] = (green / peak) * 255;
  HALO_RGB[2] = (blue / peak) * 255;
  const strength = Math.min(1, peak / 255);
  const x = width / 2;
  const y = height / 2;
  const radius = Math.min(256, Math.hypot(width, height) * 0.55);
  if (palette.dark) {
    withLight(context, true, () => drawGlow(context, HALO_RGB, x, y, radius, 0.55 * strength));
    return;
  }
  const ink = lightInk(HALO_RGB, palette, 0.35, HALO_INK);
  const gradient = context.createRadialGradient(x, y, 0, x, y, radius);
  gradient.addColorStop(0, rgba(ink, 0.35 * strength));
  gradient.addColorStop(1, rgba(ink, 0));
  context.fillStyle = gradient;
  context.fillRect(0, 0, width, height);
}

/* Slider ramp ----------------------------------------------------------------------------------------- */

/**
 * Two rows of dots on a 3px pitch from a grey just above the track to the light colour (its `lightInk` on light
 * themes), mixed in OKLab and following the slider thumb's centre. Dots fill in dither order toward the light end,
 * and the gaps carry the colour faintly so the ramp reads as one strip.
 */
function paintRamp(surface: CanvasSurface, palette: WheelPalette, tint: RGB) {
  const { context, width, height } = surface;
  context.clearRect(0, 0, width, height);
  const end = lightInk(tint, palette, 0.35, RAMP_END);
  const start = mixRgb(palette.track, palette.muted, 0.35);
  const columns = Math.max(1, Math.floor((width - RAMP_PITCH) / RAMP_PITCH) + 1);
  const left = (width - (columns - 1) * RAMP_PITCH) / 2;
  const rows = Math.max(1, Math.floor(height / RAMP_PITCH));
  const top = (height - (rows - 1) * RAMP_PITCH) / 2;
  for (let column = 0; column < columns; column++) {
    const x = left + column * RAMP_PITCH;
    const fraction = clamp((x - SLIDER_THUMB / 2) / Math.max(1, width - SLIDER_THUMB), 0, 1);
    context.fillStyle = rgbCss(mixOklab(start, end, fraction, RAMP_COLOR));
    context.globalAlpha = 0.2 * fraction;
    context.fillRect(x - RAMP_PITCH / 2, 0, RAMP_PITCH, height);
    for (let row = 0; row < rows; row++) {
      if (bayer(column, row) > 0.3 + 0.7 * fraction) continue;
      context.globalAlpha = 0.55 + 0.45 * fraction;
      context.fillRect(x - RAMP_DOT / 2, top + row * RAMP_PITCH - RAMP_DOT / 2, RAMP_DOT, RAMP_DOT);
    }
  }
  context.globalAlpha = 1;
}
