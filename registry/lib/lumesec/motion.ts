"use client";

/**
 * LumeSec Elements: motion primitives for the native React components.
 * Every animated component pauses when it is off screen and honours `prefers-reduced-motion`.
 */
import * as React from "react";

const REDUCED_QUERY = "(prefers-reduced-motion: reduce)";

/** Whether the user asked for reduced motion, read synchronously (event handlers, animation loops). */
export function prefersReducedMotion() {
  return typeof window !== "undefined" && window.matchMedia(REDUCED_QUERY).matches;
}

function subscribeReducedMotion(callback: () => void) {
  const query = window.matchMedia(REDUCED_QUERY);
  query.addEventListener("change", callback);
  return () => query.removeEventListener("change", callback);
}

/** Whether the user asked for reduced motion, as React state. `false` on the server. */
export function useReducedMotion() {
  return React.useSyncExternalStore(subscribeReducedMotion, prefersReducedMotion, () => false);
}

/** Whether the element is in (or near) the viewport. */
export function useInView(ref: React.RefObject<Element | null>, rootMargin = "0px") {
  const [inView, setInView] = React.useState(false);
  React.useEffect(() => {
    const element = ref.current;
    if (!element) return;
    const observer = new IntersectionObserver((entries) => setInView(entries[entries.length - 1]?.isIntersecting ?? false), { rootMargin });
    observer.observe(element);
    return () => observer.disconnect();
  }, [ref, rootMargin]);
  return inView;
}

/**
 * A frame step. Receives time and delta in seconds (delta clamped to 50 ms) and returns `true` to keep
 * animating. Returning nothing or `false` stops the loop until `kick()` is called again.
 */
export type FrameStep = (time: number, delta: number) => boolean | void;

/**
 * A requestAnimationFrame loop bound to an element. It runs only while the element is in view, stops
 * itself when `step` returns false, and restarts with `kick()` (call it whenever state changes).
 */
export function useAnimationLoop(ref: React.RefObject<Element | null>, step: FrameStep) {
  const stepRef = React.useRef(step);
  const frame = React.useRef(0);
  const last = React.useRef(0);
  const visible = React.useRef(false);

  React.useEffect(() => {
    stepRef.current = step;
  });

  const tick = React.useCallback(function frameTick(now: number) {
    frame.current = 0;
    const delta = Math.min(0.05, Math.max(0, (now - last.current) / 1000));
    last.current = now;
    if (stepRef.current(now / 1000, delta) && visible.current) {
      frame.current = requestAnimationFrame(frameTick);
    }
  }, []);

  const kick = React.useCallback(() => {
    if (frame.current || !visible.current) return;
    last.current = performance.now();
    frame.current = requestAnimationFrame(tick);
  }, [tick]);

  React.useEffect(() => {
    const element = ref.current;
    if (!element) return;
    const observer = new IntersectionObserver((entries) => {
      visible.current = entries[entries.length - 1]?.isIntersecting ?? false;
      if (visible.current) kick();
    });
    observer.observe(element);
    return () => {
      observer.disconnect();
      cancelAnimationFrame(frame.current);
      frame.current = 0;
      visible.current = false;
    };
  }, [ref, kick]);

  return React.useMemo(() => ({ kick }), [kick]);
}

/**
 * A setInterval that only runs while `active` (typically "in view"), for demo data that drifts.
 * The callback always sees the latest props.
 */
export function useInterval(callback: () => void, ms: number, active = true) {
  const saved = React.useRef(callback);
  React.useEffect(() => {
    saved.current = callback;
  });
  React.useEffect(() => {
    if (!active) return;
    const id = window.setInterval(() => saved.current(), ms);
    return () => window.clearInterval(id);
  }, [ms, active]);
}

/**
 * One step of a damped spring toward `target`, integrated in two half steps for stability.
 * `stiffness` 520 and `damping` 0.72 give the slightly under-damped snap the components use.
 */
export function springStep(state: { position: number; velocity: number }, target: number, delta: number, stiffness = 520, damping = 0.72) {
  const c = 2 * Math.sqrt(stiffness) * damping;
  for (let i = 0; i < 2; i++) {
    const acceleration = stiffness * (target - state.position) - c * state.velocity;
    state.velocity += (acceleration * delta) / 2;
    state.position += (state.velocity * delta) / 2;
  }
  return state;
}

/**
 * One explicit Euler step of a damped spring toward `target`, the integrator the Pixel UI indicators use
 * (tab underlines, pagination blocks, nav and list highlights). `damping` is the ratio to critical damping.
 */
export function springEuler(state: { position: number; velocity: number }, target: number, delta: number, stiffness: number, damping: number) {
  const c = 2 * Math.sqrt(stiffness) * damping;
  state.velocity += (stiffness * (target - state.position) - c * state.velocity) * delta;
  state.position += state.velocity * delta;
  return state;
}

/** A short horizontal shake, used to reject invalid input. No-op with reduced motion. */
export function shake(element: Element | null | undefined) {
  if (!element || prefersReducedMotion() || !("animate" in element)) return;
  element.animate(
    [
      { transform: "translateX(0)" },
      { transform: "translateX(-6px)" },
      { transform: "translateX(5px)" },
      { transform: "translateX(-3px)" },
      { transform: "translateX(2px)" },
      { transform: "translateX(0)" },
    ],
    { duration: 380, easing: "ease-out" },
  );
}
