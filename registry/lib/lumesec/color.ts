"use client";

/**
 * LumeSec Elements: theme-aware colours for canvas drawing.
 *
 * Canvas code cannot use CSS variables directly, so components resolve the theme tokens they need into
 * RGB and re-read them when the theme changes. Resolution goes through a 1x1 canvas, so any CSS colour
 * works: hex, `rgb()`, `oklch()` (shadcn's default), `color-mix()` and `var()` chains.
 */
import * as React from "react";

import { luminance, type RGB } from "@/lib/lumesec/math";

let probe: CanvasRenderingContext2D | null = null;
const cache = new Map<string, RGB>();

/** RGB for a CSS colour string. Unparseable values resolve to mid grey. */
export function parseColor(value: string): RGB {
  const key = value.trim();
  const hit = cache.get(key);
  if (hit) return hit;
  if (typeof document === "undefined") return [128, 128, 128];
  probe ??= document.createElement("canvas").getContext("2d", { willReadFrequently: true });
  if (!probe) return [128, 128, 128];
  probe.clearRect(0, 0, 1, 1);
  probe.fillStyle = "#808080";
  probe.fillStyle = key;
  probe.fillRect(0, 0, 1, 1);
  const [r, g, b] = probe.getImageData(0, 0, 1, 1).data;
  const rgb: RGB = [r, g, b];
  if (cache.size > 256) cache.clear();
  cache.set(key, rgb);
  return rgb;
}

/**
 * Resolve a colour for an element. `token` is a custom property (`"--lumesec"`) or any CSS colour;
 * `fallback` is used when the property is not set.
 */
export function readColor(element: Element, token: string, fallback = "#808080"): RGB {
  if (!token.startsWith("--")) return parseColor(token);
  const value = getComputedStyle(element).getPropertyValue(token).trim();
  return parseColor(value || fallback);
}

/** A theme token with the fallback used when the page does not define it. */
export type ColorToken = readonly [token: string, fallback: string];

/**
 * The colours most canvas components need. Each entry is a CSS variable from the shadcn theme or the
 * LumeSec accent tokens, with a light-theme fallback.
 */
export const THEME_TOKENS = {
  foreground: ["--foreground", "#09090b"],
  muted: ["--muted-foreground", "#71717b"],
  background: ["--background", "#ffffff"],
  card: ["--card", "#ffffff"],
  track: ["--muted", "#f4f4f5"],
  border: ["--border", "#e4e4e7"],
  destructive: ["--destructive", "#e5484d"],
  accent: ["--lumesec", "#6219f3"],
  accentSoft: ["--lumesec-soft", "#a685ff"],
  glint: ["--lumesec-glint", "#c9bdff"],
  shine: ["--lumesec-shine", "#3f12b0"],
  success: ["--lumesec-success", "#00a14b"],
  warning: ["--lumesec-warning", "#d97706"],
  info: ["--lumesec-info", "#1e40af"],
} as const satisfies Record<string, ColorToken>;

export type ThemeColorName = keyof typeof THEME_TOKENS;

const KNOWN_FALLBACKS = new Map<string, string>(Object.values(THEME_TOKENS).map(([token, fallback]) => [token, fallback]));

/**
 * Resolve a theme variable (`"--lumesec"`) or a CSS colour on an element, using the documented fallback
 * when the variable is one of the theme tokens and the page does not define it.
 */
export const resolveColor = (element: Element, tokenOrColor: string): RGB =>
  readColor(element, tokenOrColor, KNOWN_FALLBACKS.get(tokenOrColor));

/** Resolved theme colours plus whether the surface is dark. */
export type Palette<K extends string = ThemeColorName> = Record<K, RGB> & { dark: boolean };

/** Resolve a set of tokens on an element. */
export function readPalette<K extends string>(element: Element, tokens: Record<K, ColorToken>): Palette<K> {
  const palette = {} as Record<K, RGB>;
  for (const key of Object.keys(tokens) as K[]) {
    const [token, fallback] = tokens[key];
    palette[key] = readColor(element, token, fallback);
  }
  const foreground = readColor(element, "--foreground", "#09090b");
  return Object.assign(palette, { dark: luminance(foreground) > 0.5 });
}

/* ------------------------------------------------------------ theme changes */

const listeners = new Set<() => void>();
let watching = false;

function watchTheme() {
  if (watching || typeof window === "undefined") return;
  watching = true;
  const notify = () => listeners.forEach((listener) => listener());
  // shadcn toggles `.dark`; other setups use data-theme or inline style variables
  new MutationObserver(notify).observe(document.documentElement, { attributes: true, attributeFilter: ["class", "data-theme", "style"] });
  matchMedia("(prefers-color-scheme: dark)").addEventListener("change", notify);
}

/** Subscribe to theme changes. Returns an unsubscribe function. */
export function onThemeChange(listener: () => void) {
  watchTheme();
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/**
 * Theme colours for the element behind `ref`, resolved after mount and again on every theme change.
 * Returns a ref so animation loops read the current palette without re-rendering.
 */
export function usePalette<K extends string = ThemeColorName>(
  ref: React.RefObject<Element | null>,
  tokens: Record<K, ColorToken> = THEME_TOKENS as unknown as Record<K, ColorToken>,
  onChange?: () => void,
) {
  const palette = React.useRef<Palette<K> | null>(null);
  const changed = React.useRef(onChange);
  React.useEffect(() => {
    changed.current = onChange;
  });
  React.useEffect(() => {
    const element = ref.current;
    if (!element) return;
    const read = () => {
      palette.current = readPalette(element, tokens);
      changed.current?.();
    };
    read();
    return onThemeChange(read);
    // tokens are static per component
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ref]);
  return palette;
}
