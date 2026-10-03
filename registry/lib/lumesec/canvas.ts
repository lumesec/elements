"use client";

/**
 * LumeSec Elements: device-pixel-ratio aware canvas sizing for the native React components.
 */
import * as React from "react";

/** A canvas sized to its CSS box. `context` is pre-scaled, so draw in CSS pixels. */
export interface CanvasSurface {
  canvas: HTMLCanvasElement;
  context: CanvasRenderingContext2D;
  /** CSS width in pixels. */
  width: number;
  /** CSS height in pixels. */
  height: number;
  /** Device pixel ratio used for the backing store (capped at 3, or at `maxDpr`). */
  dpr: number;
}

/** Options of sizeCanvas and useCanvas. */
export interface CanvasOptions {
  /**
   * Highest device pixel ratio for the backing store. Default 3. Large maps and globes pass 2, which keeps them sharp
   * while drawing up to 2.25 times fewer pixels on 3x screens.
   */
  maxDpr?: number;
}

/** Size a canvas's backing store to its CSS box at the device pixel ratio. Returns null when hidden. */
export function sizeCanvas(canvas: HTMLCanvasElement, options: CanvasOptions = {}): CanvasSurface | null {
  const width = canvas.clientWidth;
  const height = canvas.clientHeight;
  if (!width || !height) return null;
  const dpr = Math.min(window.devicePixelRatio || 1, options.maxDpr ?? 3);
  const pixelWidth = Math.round(width * dpr);
  const pixelHeight = Math.round(height * dpr);
  if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
    canvas.width = pixelWidth;
    canvas.height = pixelHeight;
  }
  const context = canvas.getContext("2d");
  if (!context) return null;
  context.setTransform(dpr, 0, 0, dpr, 0, 0);
  return { canvas, context, width, height, dpr };
}

/**
 * Keeps a canvas sized to its box. Returns a ref to the current surface (null until mounted and laid
 * out). `onResize` runs after every resize, for layout that depends on the size. `options.maxDpr` caps the pixel ratio.
 */
export function useCanvas(
  ref: React.RefObject<HTMLCanvasElement | null>,
  onResize?: (surface: CanvasSurface) => void,
  options: CanvasOptions = {},
) {
  const maxDpr = options.maxDpr ?? 3;
  const surface = React.useRef<CanvasSurface | null>(null);
  const resized = React.useRef(onResize);
  React.useEffect(() => {
    resized.current = onResize;
  });
  React.useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const update = () => {
      surface.current = sizeCanvas(canvas, { maxDpr });
      if (surface.current) resized.current?.(surface.current);
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(canvas);
    return () => observer.disconnect();
  }, [ref, maxDpr]);
  return surface;
}

/** Round to the device pixel grid, so 1px marks stay sharp. */
export const snap = (value: number, dpr: number) => Math.round(value * dpr) / dpr;

/** Path a rounded rectangle (falls back to a plain rectangle where roundRect is missing). */
export function roundRectPath(context: CanvasRenderingContext2D, x: number, y: number, width: number, height: number, radius: number) {
  context.beginPath();
  if (typeof context.roundRect === "function") context.roundRect(x, y, width, height, radius);
  else context.rect(x, y, width, height);
}
