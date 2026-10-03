"use client";

/**
 * LumeSec Elements: the shared foundation of the Image Generation collection (`img-*` components).
 *
 * One import for everything an image component needs: the procedural demo scenes (re-exported from
 * `image-scenes`), CORS-safe loading into `ImageData` with a cached hook, a reveal clock, linear-light pixel
 * helpers, dither sources, contours with marching ants, reveal fronts that match the effort slider, a threshold
 * dissolve, bucketed dot drawing, an honest denoise preview, pointer mapping that survives CSS zoom and the
 * collection's SegmentedControl. Nothing runs at import time: tables, noise and canvases are built lazily on
 * first use, and only functions called from effects or handlers touch the DOM.
 *
 * Conventions
 * - `Point` positions are normalised 0 to 1 across the frame, y down.
 * - Pixel coordinates put pixel `i` on `[i, i + 1)`, so its centre is `i + 0.5`. Multiply by
 *   `cssWidth / imageWidth` to reach CSS px. Contours (`isoLines`) and `sampleBilinear` use this convention.
 * - `FloatImage` holds linear light 0 to 1; `ImageData` holds sRGB bytes. Average, blur and resample in linear
 *   light; threshold and dither in the space a component documents.
 * - Functions that take `target` or `out` write into it and allocate nothing when it has the right size. Pass
 *   them in per-frame code. Functions without one allocate their result: call them once per image, not per frame.
 * - Colours passed to the drawing helpers are `RGB` triples from `usePalette`. Scene colours are content and
 *   never read theme tokens.
 *
 * Collection rules (every `img-*` component follows them)
 * (a) Gallery fit: wide and fill demos are shown at CSS zoom 0.56 in a 248 px card, which leaves about
 *     620 x 380 CSS px. Wide components keep their whole UI within 380 px of height at 620 px width (frames
 *     default to 16:9 with tools in a floating bar on the frame, or 3:2 next to a side column); center
 *     components stay under 410 px tall.
 * (b) Every pointer handler maps through `localPoint`; canvases size from clientWidth (`useCanvas`).
 * (c) Chips on images use `IMAGE_CHIP_CLASS`, floating tool bars `IMAGE_TOOLBAR_CLASS`; below a 480 px
 *     container width (`@container`) tool bars move under the frame.
 * (d) Numbers are `RollText` in tabular figures, rolling in the direction of change.
 * (e) Effect colours: `--lumesec`, `--lumesec-glint`, `--lumesec-soft`; composite with `effectComposite(dark)`
 *     (`lighter` only on dark surfaces, else `source-over`).
 * (f) Every reveal pauses off screen (`useAnimationLoop`) and starts autoplay only when in view and ready.
 * (g) Demo data never names places or third-party brands.
 */
import * as React from "react";

import {
  createScenePainter,
  fbm,
  fitViewport,
  getScene,
  mulberry32,
  paintScene,
  type Point,
  type SceneId,
  type Viewport,
} from "@/lib/lumesec/image-scenes";
import { clamp, hash, rgba, TAU, type RGB } from "@/lib/lumesec/math";
import { prefersReducedMotion, springStep, useAnimationLoop } from "@/lib/lumesec/motion";
import { cn } from "@/lib/utils";

export * from "@/lib/lumesec/image-scenes";

const clamp01 = (value: number) => (value > 0 ? (value < 1 ? value : 1) : 0);

/* Shared props and classes --------------------------------------------------------------------------- */

/** The image props every component of the collection accepts. Extend your props interface with it. */
export interface ImageInputProps {
  /**
   * Image URL. It is requested with CORS (`crossOrigin="anonymous"`) so its pixels can be read: the server must
   * send `Access-Control-Allow-Origin`, or serve it from the same origin. On failure the component shows
   * `scene` and logs one warning that says what to fix.
   */
  src?: string;
  /** Procedural scene shown without `src`, and as the fallback when `src` fails to load. */
  scene?: SceneId;
  /** Variation of the scene: moves its composition by bounded amounts. Seeds 0 to 7 are all composed. */
  seed?: number;
  /** Description of the image for assistive technology. Defaults to the scene's; set it whenever you pass `src`. */
  alt?: string;
}

/** Classes of a readout chip on an image (rule c). Add position classes such as `absolute bottom-2 left-2`. */
export const IMAGE_CHIP_CLASS =
  "rounded-md border border-border/70 bg-card/85 px-2 py-1 font-mono text-[11.5px] tabular-nums text-foreground backdrop-blur";

/** Classes of a floating tool bar on an image (rule c). Below a 480 px container width it moves under the frame. */
export const IMAGE_TOOLBAR_CLASS =
  "rounded-xl border border-border/70 bg-card/85 p-1 backdrop-blur shadow-[0_8px_20px_-12px_rgb(0_0_0/0.35)]";

/** The composite operation for accent effects (rule e): `lighter` on dark surfaces, `source-over` on light ones. */
export function effectComposite(dark: boolean): GlobalCompositeOperation {
  return dark ? "lighter" : "source-over";
}

/* Loading ------------------------------------------------------------------------------------------------ */

/** Why an image could not be loaded. */
export type ImageLoadReason = "network" | "decode" | "cross-origin" | "aborted";

const shortSrc = (src: string) => (src.length > 96 ? `${src.slice(0, 93)}...` : src);

function loadErrorMessage(reason: ImageLoadReason, src: string) {
  const name = shortSrc(src);
  switch (reason) {
    case "cross-origin":
      return `The pixels of ${name} cannot be read: the server must send Access-Control-Allow-Origin (the image is requested with crossOrigin="anonymous"), or the image must come from the same origin.`;
    case "decode":
      return `${name} loaded but could not be decoded as an image with a size.`;
    case "aborted":
      return `Loading ${name} was cancelled.`;
    default:
      return `${name} could not be loaded: check that the URL is reachable and points to an image.`;
  }
}

/** A typed load failure. The message says what to fix, for example that the server must send `Access-Control-Allow-Origin`. */
export class ImageLoadError extends Error {
  /** What went wrong: the request failed, the data is not an image, CORS blocks reading the pixels, or it was cancelled. */
  readonly reason: ImageLoadReason;
  /** The URL that failed. */
  readonly src: string;

  constructor(reason: ImageLoadReason, src: string, options?: { cause?: unknown }) {
    super(loadErrorMessage(reason, src), options);
    this.name = "ImageLoadError";
    this.reason = reason;
    this.src = src;
  }
}

/** Target pixel size and fit for `loadImageData`. */
export interface LoadImageOptions {
  /** Width of the result in pixels. */
  width: number;
  /** Height of the result in pixels. */
  height: number;
  /** `cover` crops to fill (default); `contain` fits inside and leaves the rest transparent. */
  fit?: "cover" | "contain";
  /** Normalised point the cover crop centres on, clamped so the crop stays inside the image. Default the centre. */
  focal?: Point;
  /** Cancels the load; the promise then rejects with reason `aborted` and a late load is ignored. */
  signal?: AbortSignal;
}

/**
 * Pixel rectangles for a cover or contain `drawImage(image, source..., target...)`. Cover crops the source to
 * the target's aspect, centred on `focal` and clamped to the source; contain keeps the whole source and centres
 * it in the target.
 */
export function coverRect(
  sourceWidth: number,
  sourceHeight: number,
  targetWidth: number,
  targetHeight: number,
  fit: "cover" | "contain" = "cover",
  focal?: Point,
): { source: Viewport; target: Viewport } {
  const sw = Math.max(1e-6, sourceWidth);
  const sh = Math.max(1e-6, sourceHeight);
  const tw = Math.max(1e-6, targetWidth);
  const th = Math.max(1e-6, targetHeight);
  if (fit === "contain") {
    const scale = Math.min(tw / sw, th / sh);
    const width = sw * scale;
    const height = sh * scale;
    return {
      source: { x: 0, y: 0, width: sw, height: sh },
      target: { x: (tw - width) / 2, y: (th - height) / 2, width, height },
    };
  }
  const scale = Math.max(tw / sw, th / sh);
  const width = Math.min(sw, tw / scale);
  const height = Math.min(sh, th / scale);
  const fx = focal ? focal.x : 0.5;
  const fy = focal ? focal.y : 0.5;
  return {
    source: {
      x: clamp(fx * sw - width / 2, 0, sw - width),
      y: clamp(fy * sh - height / 2, 0, sh - height),
      width,
      height,
    },
    target: { x: 0, y: 0, width: tw, height: th },
  };
}

function throwIfAborted(signal: AbortSignal | undefined, src: string) {
  if (signal?.aborted) throw new ImageLoadError("aborted", src);
}

/** Loads and decodes an image element. Rejects with `network` (to be classified) or `decode`. */
function loadElement(src: string, anonymous: boolean, signal?: AbortSignal): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const image = new Image();
    if (anonymous) image.crossOrigin = "anonymous";
    image.decoding = "async";
    let settled = false;
    const settle = (error: ImageLoadError | null) => {
      if (settled) return;
      settled = true;
      signal?.removeEventListener("abort", onAbort);
      image.onload = null;
      image.onerror = null;
      if (error) reject(error);
      else resolve(image);
    };
    const onAbort = () => {
      settle(new ImageLoadError("aborted", src));
      image.src = "";
    };
    signal?.addEventListener("abort", onAbort, { once: true });
    image.onload = () => {
      image.decode().then(
        () => settle(image.naturalWidth > 0 && image.naturalHeight > 0 ? null : new ImageLoadError("decode", src)),
        (cause: unknown) => settle(new ImageLoadError("decode", src, { cause })),
      );
    };
    image.onerror = () => settle(new ImageLoadError("network", src));
    image.src = src;
  });
}

/** After a failed CORS load: does the same URL load without CORS? Then the server is missing the CORS header. */
async function classifyFailure(src: string, signal?: AbortSignal): Promise<ImageLoadReason> {
  if (/^(data|blob):/i.test(src)) return "decode";
  try {
    if (new URL(src, document.baseURI).origin === window.location.origin) return "network";
  } catch {
    return "network";
  }
  try {
    await loadElement(src, false, signal);
    return "cross-origin";
  } catch (error) {
    return error instanceof ImageLoadError && error.reason === "aborted" ? "aborted" : "network";
  }
}

/**
 * Loads `src` into an `ImageData` of exactly `width` x `height`. The image is requested with
 * `crossOrigin="anonymous"`, decoded with `img.decode()`, drawn once at up to twice the target size with
 * high-quality smoothing, read once and area-averaged in linear light to the exact size (alpha kept). Rejects
 * with an `ImageLoadError`. Browser only: call it from effects or handlers.
 */
export async function loadImageData(src: string, options: LoadImageOptions): Promise<ImageData> {
  const { fit = "cover", focal, signal } = options;
  const width = Math.max(1, Math.round(options.width));
  const height = Math.max(1, Math.round(options.height));
  throwIfAborted(signal, src);
  let image: HTMLImageElement;
  try {
    image = await loadElement(src, true, signal);
  } catch (error) {
    if (error instanceof ImageLoadError && error.reason === "network") {
      const reason = await classifyFailure(src, signal);
      throw new ImageLoadError(reason, src, { cause: error });
    }
    throw error;
  }
  throwIfAborted(signal, src);

  const { source, target } = coverRect(image.naturalWidth, image.naturalHeight, width, height, fit, focal);
  const drawWidth = Math.max(1, Math.round(target.width));
  const drawHeight = Math.max(1, Math.round(target.height));
  // draw at up to 2x when the source has the pixels, then area-average: sharper and truer than one smoothed draw
  const oversample = clamp(Math.min(source.width / drawWidth, source.height / drawHeight), 1, 2);
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(drawWidth * oversample));
  canvas.height = Math.max(1, Math.round(drawHeight * oversample));
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) throw new ImageLoadError("decode", src);
  context.imageSmoothingEnabled = true;
  context.imageSmoothingQuality = "high";
  context.drawImage(image, source.x, source.y, source.width, source.height, 0, 0, canvas.width, canvas.height);
  let pixels: ImageData;
  try {
    pixels = context.getImageData(0, 0, canvas.width, canvas.height);
  } catch (cause) {
    throw new ImageLoadError("cross-origin", src, { cause });
  } finally {
    canvas.width = 0;
    canvas.height = 0;
  }
  const drawn = pixels.width === drawWidth && pixels.height === drawHeight ? pixels : resampleRgba(pixels, drawWidth, drawHeight);
  if (drawWidth === width && drawHeight === height) return drawn;
  // contain: place the drawn rect in a transparent frame
  const out = new ImageData(width, height);
  const left = Math.round(target.x);
  const top = Math.round(target.y);
  const from = uint32View(drawn);
  const to = uint32View(out);
  for (let y = 0; y < drawHeight; y++) {
    const ty = y + top;
    if (ty < 0 || ty >= height) continue;
    for (let x = 0; x < drawWidth; x++) {
      const tx = x + left;
      if (tx >= 0 && tx < width) to[ty * width + tx] = from[y * drawWidth + x];
    }
  }
  return out;
}

/* Image source hook -------------------------------------------------------------------------------------- */

/** Load state of `useImageSource`. */
export type ImageStatus = "idle" | "loading" | "ready" | "error";

/** Input of `useImageSource`. A size of 0 or `enabled: false` keeps it idle. */
export interface ImageSourceOptions {
  /** Image URL, loaded with CORS. Without it the scene is painted. */
  src?: string;
  /** Scene painted without `src`, and the fallback when `src` fails. Default `"dusk-ridges"`. */
  scene?: SceneId;
  /** Scene seed. */
  seed?: number;
  /** Scene variation, 0 to 1 (secondary features only). */
  variation?: number;
  /** Alt text; defaults to the scene's description (or "Image" while a `src` is shown). */
  alt?: string;
  /** Width of the result in pixels (use `bufferSize`). */
  width: number;
  /** Height of the result in pixels. */
  height: number;
  /** Scene world rectangle. Defaults to `fitViewport(width / height, { focal })`. */
  viewport?: Viewport;
  /** How `src` fits the size. Default `cover`. */
  fit?: "cover" | "contain";
  /** Normalised point the `src` crop (and the default scene viewport) centres on. */
  focal?: Point;
  /** Scene detail 0 to 1: extra fbm octaves, for upscaled paints. */
  detail?: number;
  /** `false` keeps the hook idle, for images a component does not need yet. */
  enabled?: boolean;
}

/** Result of `useImageSource`. */
export interface ImageSource {
  /**
   * The latest image this hook produced. While a new one loads, the previous one stays here (null at first), so
   * a component can keep showing it; compare `version`, or check `status === "ready"`, before treating it as new.
   * On error it is the scene paint and `fromScene` is true. The object is shared through the cache with every
   * component that asked for the same image: treat it as read-only and copy before writing into it.
   */
  image: ImageData | null;
  /** `idle` on the server, on the first client render and while disabled; then `loading`, `ready` or `error`. */
  status: ImageStatus;
  /** Alt text for what is shown. */
  alt: string;
  /** Why `src` failed, or null. */
  error: ImageLoadError | null;
  /** Whether `image` is a procedural scene (no `src`, or `src` failed). */
  fromScene: boolean;
  /** Increments whenever `image` changes: a cheap effect dependency. */
  version: number;
}

const DEFAULT_SCENE: SceneId = "dusk-ridges";
const CACHE_ENTRIES = 24;
const CACHE_BYTES = 96 * 1024 * 1024;
const SLICE_PIXELS = 100_000;
const SLICE_BUDGET_MS = 6;

interface CacheEntry {
  readonly image: ImageData;
  readonly fromScene: boolean;
  readonly error: ImageLoadError | null;
}

interface SceneRequest {
  readonly id: SceneId;
  readonly seed: number;
  readonly variation: number;
  readonly width: number;
  readonly height: number;
  readonly viewport: Viewport | undefined;
  readonly detail: number;
}

interface SourceRequest {
  /** Identity of the request (state and job key). */
  readonly key: string;
  /** Where a successful `src` load is cached, or null for scenes. */
  readonly srcKey: string | null;
  /** Where the scene paint is cached. */
  readonly sceneKey: string;
  readonly src: string | undefined;
  readonly fit: "cover" | "contain";
  readonly focal: Point | undefined;
  readonly scene: SceneRequest;
}

const imageCache = new Map<string, CacheEntry>();
let cachedBytes = 0;
/** Sources that failed this session, so a resize does not refetch them. */
const failedSources = new Map<string, ImageLoadError>();
const warnedSources = new Set<string>();

function remember(key: string, entry: CacheEntry) {
  const previous = imageCache.get(key);
  if (previous) {
    cachedBytes -= previous.image.data.byteLength;
    imageCache.delete(key);
  }
  imageCache.set(key, entry);
  cachedBytes += entry.image.data.byteLength;
  for (const [oldest, old] of imageCache) {
    if (imageCache.size <= CACHE_ENTRIES && cachedBytes <= CACHE_BYTES) break;
    if (oldest === key) continue;
    imageCache.delete(oldest);
    cachedBytes -= old.image.data.byteLength;
  }
}

/** A cached result for a request, without touching the LRU order (safe during render). */
function lookup(request: SourceRequest): CacheEntry | undefined {
  if (request.src && request.srcKey) {
    const loaded = imageCache.get(request.srcKey);
    if (loaded) return loaded;
    const failure = failedSources.get(request.src);
    const fallback = imageCache.get(request.sceneKey);
    return failure && fallback ? { image: fallback.image, fromScene: true, error: failure } : undefined;
  }
  return imageCache.get(request.sceneKey);
}

/** Moves a request's entries to the young end of the LRU. */
function touch(request: SourceRequest) {
  for (const key of [request.srcKey, request.sceneKey]) {
    const entry = key ? imageCache.get(key) : undefined;
    if (key && entry) {
      imageCache.delete(key);
      imageCache.set(key, entry);
    }
  }
}

function buildRequest(options: ImageSourceOptions): SourceRequest | null {
  const width = Math.round(options.width);
  const height = Math.round(options.height);
  if (options.enabled === false || !(width > 0) || !(height > 0)) return null;
  const id = options.scene ?? DEFAULT_SCENE;
  const viewport = options.viewport ?? (options.focal ? fitViewport(width / height, { focal: options.focal }) : undefined);
  const scene: SceneRequest = {
    id,
    seed: options.seed ?? 0,
    variation: options.variation ?? 0,
    width,
    height,
    viewport,
    detail: options.detail ?? 0,
  };
  const frame = viewport ? [viewport.x, viewport.y, viewport.width, viewport.height] : null;
  const sceneKey = `scene:${JSON.stringify([id, scene.seed, scene.variation, width, height, frame, scene.detail])}`;
  const fit = options.fit ?? "cover";
  const focal = options.focal;
  if (!options.src) return { key: sceneKey, srcKey: null, sceneKey, src: undefined, fit, focal, scene };
  const srcKey = `src:${JSON.stringify([options.src, width, height, fit, focal ? [focal.x, focal.y] : null])}`;
  return { key: `${srcKey}|${sceneKey}`, srcKey, sceneKey, src: options.src, fit, focal, scene };
}

/** Paints a scene, in 6 ms slices per frame when it is large. Returns a cancel function. */
function paintSliced(request: SceneRequest, done: (image: ImageData) => void): () => void {
  const { id, width, height, seed, variation, viewport, detail } = request;
  const sceneOptions = { seed, variation, viewport, detail };
  let frame = 0;
  if (width * height <= SLICE_PIXELS) {
    frame = requestAnimationFrame(() => done(paintScene(id, width, height, sceneOptions)));
    return () => cancelAnimationFrame(frame);
  }
  const painter = createScenePainter(id, width, height, sceneOptions);
  let row = 0;
  let rowsPerChunk = Math.max(1, Math.round(6000 / width));
  const slice = () => {
    const start = performance.now();
    while (row < height) {
      const chunkStart = performance.now();
      const to = Math.min(height, row + rowsPerChunk);
      painter.paintRows(row, to);
      row = to;
      const spent = performance.now() - chunkStart;
      // keep chunks near 1 ms so a slice ends close to its budget
      if (spent > 0) rowsPerChunk = clamp(Math.round(rowsPerChunk / spent), 1, height);
      if (performance.now() - start > SLICE_BUDGET_MS) break;
    }
    if (row >= height) done(painter.image);
    else frame = requestAnimationFrame(slice);
  };
  frame = requestAnimationFrame(slice);
  return () => cancelAnimationFrame(frame);
}

interface Job {
  readonly listeners: Set<(entry: CacheEntry) => void>;
  cancel(): void;
}

const jobs = new Map<string, Job>();

function warnOnce(error: ImageLoadError, scene: SceneId) {
  if (warnedSources.has(error.src)) return;
  warnedSources.add(error.src);
  console.warn(`LumeSec image: ${error.message} Showing the "${scene}" scene instead.`);
}

function startJob(request: SourceRequest): Job {
  const controller = new AbortController();
  const listeners = new Set<(entry: CacheEntry) => void>();
  let cancelPaint: (() => void) | null = null;

  const finish = (entry: CacheEntry) => {
    if (controller.signal.aborted) return;
    jobs.delete(request.key);
    for (const listener of listeners) listener(entry);
  };
  const paintFallback = (error: ImageLoadError | null) => {
    const cached = imageCache.get(request.sceneKey);
    if (cached) {
      finish({ image: cached.image, fromScene: true, error });
      return;
    }
    cancelPaint = paintSliced(request.scene, (image) => {
      if (controller.signal.aborted) return;
      remember(request.sceneKey, { image, fromScene: true, error: null });
      finish({ image, fromScene: true, error });
    });
  };

  // start after the caller has subscribed, so even an instant result reaches it
  queueMicrotask(() => {
    if (controller.signal.aborted) return;
    const { src, srcKey } = request;
    if (!src || !srcKey) {
      paintFallback(null);
      return;
    }
    const failure = failedSources.get(src);
    if (failure) {
      paintFallback(failure);
      return;
    }
    const { width, height } = request.scene;
    loadImageData(src, { width, height, fit: request.fit, focal: request.focal, signal: controller.signal }).then(
      (image) => {
        if (controller.signal.aborted) return;
        const entry: CacheEntry = { image, fromScene: false, error: null };
        remember(srcKey, entry);
        finish(entry);
      },
      (cause: unknown) => {
        if (controller.signal.aborted) return;
        const error = cause instanceof ImageLoadError ? cause : new ImageLoadError("network", src, { cause });
        if (error.reason === "aborted") return;
        if (failedSources.size > 64) failedSources.clear();
        failedSources.set(src, error);
        warnOnce(error, request.scene.id);
        paintFallback(error);
      },
    );
  });

  return {
    listeners,
    cancel() {
      controller.abort();
      cancelPaint?.();
    },
  };
}

/** Subscribes to the result of a request; shares work between components asking for the same image. */
function requestImage(request: SourceRequest, listener: (entry: CacheEntry) => void): () => void {
  const hit = lookup(request);
  if (hit) {
    touch(request);
    let live = true;
    queueMicrotask(() => {
      if (live) listener(hit);
    });
    return () => {
      live = false;
    };
  }
  let job = jobs.get(request.key);
  if (!job) {
    job = startJob(request);
    jobs.set(request.key, job);
  }
  const current = job;
  current.listeners.add(listener);
  return () => {
    current.listeners.delete(listener);
    if (current.listeners.size === 0 && jobs.get(request.key) === current) {
      current.cancel();
      jobs.delete(request.key);
    }
  };
}

interface SourceState {
  readonly key: string | null;
  readonly image: ImageData | null;
  readonly status: ImageStatus;
  readonly error: ImageLoadError | null;
  readonly fromScene: boolean;
  readonly version: number;
}

const IDLE_SOURCE: SourceState = { key: null, image: null, status: "idle", error: null, fromScene: false, version: 0 };
const subscribeNothing = () => () => {};
const onClient = () => true;
const onServer = () => false;

function settledState(previous: SourceState, key: string, entry: CacheEntry): SourceState {
  return {
    key,
    image: entry.image,
    status: entry.error ? "error" : "ready",
    error: entry.error,
    fromScene: entry.fromScene,
    version: previous.image === entry.image ? previous.version : previous.version + 1,
  };
}

/**
 * The image a component shows: `src` loaded with CORS, or a procedural scene, at an exact pixel size. Work
 * happens after mount (the server and the first client render are idle), changes abort the previous load, a
 * failed `src` falls back to the scene with one console warning per URL, scene paints over 100k pixels are
 * time-sliced at 6 ms per frame, and results live in a module LRU of 24 entries (about 96 MB), so a second
 * component asking for the same image gets it in the same render.
 *
 * @example
 * const size = useElementSize(frameRef);
 * const buffer = bufferSize(size.width, size.height);
 * const source = useImageSource({ src, scene, seed, alt, ...buffer });
 * React.useEffect(() => loop.kick(), [source.version, loop]);
 */
export function useImageSource(options: ImageSourceOptions): ImageSource {
  const hydrated = React.useSyncExternalStore(subscribeNothing, onClient, onServer);
  const request = hydrated ? buildRequest(options) : null;
  const key = request ? request.key : null;
  const [state, setState] = React.useState<SourceState>(IDLE_SOURCE);

  // derive the state for a new request during render, so cache hits show without an extra frame
  if (state.key !== key) {
    const hit = request ? lookup(request) : undefined;
    if (!request || !key) setState({ ...state, key: null, status: "idle", error: null });
    else if (hit) setState(settledState(state, key, hit));
    else setState({ ...state, key, status: "loading", error: null });
  }

  const requestRef = React.useRef(request);
  React.useEffect(() => {
    requestRef.current = request;
  });
  React.useEffect(() => {
    const current = requestRef.current;
    if (!key || !current || current.key !== key) return;
    return requestImage(current, (entry) => {
      setState((previous) => {
        if (previous.key !== key) return previous;
        if (previous.image === entry.image && previous.error === entry.error && previous.status !== "loading") return previous;
        return settledState(previous, key, entry);
      });
    });
  }, [key]);

  const id = options.scene ?? DEFAULT_SCENE;
  const alt = options.alt ?? (options.src && !state.fromScene ? "Image" : getScene(id).alt);
  return React.useMemo(
    () => ({ image: state.image, status: state.status, alt, error: state.error, fromScene: state.fromScene, version: state.version }),
    [state, alt],
  );
}

/* Sizes and pointers ------------------------------------------------------------------------------------- */

/**
 * A stable pixel buffer size for a CSS box: the long side is CSS size x `scale` rounded to `step` (16) and capped
 * at `max` (1280); the short side keeps the box's aspect. Small resizes therefore keep the buffer (and its
 * caches). A box of 0 gives 0 x 0, which keeps `useImageSource` idle until layout.
 */
export function bufferSize(
  cssWidth: number,
  cssHeight: number,
  options: { scale?: number; step?: number; max?: number } = {},
): { width: number; height: number } {
  const { scale = 1, step = 16, max = 1280 } = options;
  if (!(cssWidth > 0) || !(cssHeight > 0)) return { width: 0, height: 0 };
  const landscape = cssWidth >= cssHeight;
  const long = landscape ? cssWidth : cssHeight;
  const short = landscape ? cssHeight : cssWidth;
  const quantum = Math.max(1, step);
  const longSide = clamp(Math.round((long * scale) / quantum) * quantum, Math.max(16, quantum), Math.max(16, max));
  const shortSide = Math.max(1, Math.round((longSide * short) / long));
  return landscape ? { width: longSide, height: shortSide } : { width: shortSide, height: longSide };
}

const ZERO_SIZE = { width: 0, height: 0 };

/**
 * Layout size of an element in CSS px (`clientWidth` / `clientHeight`, which ancestor CSS zoom and transforms do
 * not change), kept current with a ResizeObserver. 0 x 0 on the server and the first render.
 */
export function useElementSize(ref: React.RefObject<Element | null>): { width: number; height: number } {
  const [size, setSize] = React.useState(ZERO_SIZE);
  React.useEffect(() => {
    const element = ref.current;
    if (!element) return;
    const observer = new ResizeObserver(() => {
      const width = element.clientWidth;
      const height = element.clientHeight;
      setSize((previous) => (previous.width === width && previous.height === height ? previous : { width, height }));
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, [ref]);
  return size;
}

/**
 * Pointer position in the element's own CSS px (the space of `clientWidth` and of a `useCanvas` surface). Gallery
 * cards use CSS zoom, which scales `getBoundingClientRect` but not layout sizes, so raw offsets are wrong there:
 * every pointer handler maps through this.
 */
export function localPoint(element: Element, clientX: number, clientY: number): { x: number; y: number } {
  const rect = element.getBoundingClientRect();
  const layoutWidth = element instanceof HTMLElement ? element.offsetWidth : element.clientWidth;
  const layoutHeight = element instanceof HTMLElement ? element.offsetHeight : element.clientHeight;
  const scaleX = rect.width > 0 && layoutWidth > 0 ? layoutWidth / rect.width : 1;
  const scaleY = rect.height > 0 && layoutHeight > 0 ? layoutHeight / rect.height : 1;
  return { x: (clientX - rect.left) * scaleX, y: (clientY - rect.top) * scaleY };
}

/* Reveal fronts ---------------------------------------------------------------------------------------- */

/** Where a front starts: a named edge, corner or the centre, or a normalised point. */
export type RevealOrigin =
  | "center"
  | "top"
  | "bottom"
  | "left"
  | "right"
  | "top-left"
  | "top-right"
  | "bottom-left"
  | "bottom-right"
  | Point;

const ORIGINS: Record<Exclude<RevealOrigin, Point>, Point> = {
  center: { x: 0.5, y: 0.5 },
  top: { x: 0.5, y: 0 },
  bottom: { x: 0.5, y: 1 },
  left: { x: 0, y: 0.5 },
  right: { x: 1, y: 0.5 },
  "top-left": { x: 0, y: 0 },
  "top-right": { x: 1, y: 0 },
  "bottom-left": { x: 0, y: 1 },
  "bottom-right": { x: 1, y: 1 },
};

/** Normalised point of an origin (a copy; points outside 0 to 1 are kept). */
export function resolveOrigin(origin: RevealOrigin): Point {
  const point = typeof origin === "string" ? (ORIGINS[origin] ?? ORIGINS.center) : origin;
  return { x: point.x, y: point.y };
}

/**
 * The effort slider's front constants, shared so every front in the collection looks the same: thresholds mix
 * distance and noise as `n x (1 - unevenness) + noise x unevenness`, a pixel fades in over `softness` of progress,
 * and the glint behind the front decays over `band`.
 */
export const REVEAL_FRONT = { unevenness: 0.18, softness: 0.07, band: 0.05 } as const;

/** Largest threshold `revealField` produces, so `revealAmount` with the default softness reaches 1 at progress 1. */
const FIELD_MAX = 1 - REVEAL_FRONT.softness;

/**
 * What a front grows from: a normalised point (radial), a sweep `angle` in radians (0 runs left to right,
 * `Math.PI / 2` top to bottom), outward from a normalised `rect`, or outward from a `mask` of the field's size
 * (pixels at or above `threshold`, default 0.5).
 */
export type RevealSource =
  | Point
  | { readonly angle: number }
  | { readonly rect: Viewport }
  | { readonly mask: Float32Array; readonly threshold?: number };

/** Options of `revealField`. */
export interface RevealFieldOptions {
  /** Share of noise in the threshold, 0 to 1. Default 0.18, the effort slider's split. */
  unevenness?: number;
  /** Noise frequency multiplier: 1 is about three blobs across the long side. */
  noiseScale?: number;
  /** Noise seed. */
  seed?: number;
  /** Runs the front inward (from the far edge toward the source). */
  invert?: boolean;
  /** Share of per-pixel white noise in the noise term, 0 to 1, for a speckled front like the effort slider's dots. Default 0. */
  grain?: number;
}

function sourceDistances(width: number, height: number, source: RevealSource): Float32Array {
  const n = new Float32Array(width * height);
  if ("mask" in source) {
    const distance = distanceField(source.mask, width, height, source.threshold ?? 0.5);
    // an empty mask has no outward direction: grow from the centre instead
    if (distance.every((value) => value === Infinity)) {
      return sourceDistances(width, height, { x: 0.5, y: 0.5 });
    }
    let max = 0;
    for (let i = 0; i < distance.length; i++) if (distance[i] > max) max = distance[i];
    // a mask that covers everything leaves n at 0, so only the noise orders the reveal
    if (max > 0) for (let i = 0; i < n.length; i++) n[i] = distance[i] / max;
    return n;
  }
  if ("angle" in source) {
    const dx = Math.cos(source.angle);
    const dy = Math.sin(source.angle);
    const corners = [0, width * dx, height * dy, width * dx + height * dy];
    const min = Math.min(...corners);
    const span = Math.max(...corners) - min || 1;
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) n[y * width + x] = ((x + 0.5) * dx + (y + 0.5) * dy - min) / span;
    }
    return n;
  }
  if ("rect" in source) {
    const left = source.rect.x * width;
    const top = source.rect.y * height;
    const right = left + source.rect.width * width;
    const bottom = top + source.rect.height * height;
    const outside = (x: number, y: number) => {
      const dx = x < left ? left - x : x > right ? x - right : 0;
      const dy = y < top ? top - y : y > bottom ? y - bottom : 0;
      return Math.sqrt(dx * dx + dy * dy);
    };
    const max = Math.max(outside(0, 0), outside(width, 0), outside(0, height), outside(width, height)) || 1;
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) n[y * width + x] = outside(x + 0.5, y + 0.5) / max;
    }
    return n;
  }
  const px = source.x * width;
  const py = source.y * height;
  const far = Math.max(Math.hypot(px, py), Math.hypot(width - px, py), Math.hypot(px, height - py), Math.hypot(width - px, height - py)) || 1;
  const inverse = 1 / far;
  for (let y = 0; y < height; y++) {
    const dy = y + 0.5 - py;
    for (let x = 0; x < width; x++) {
      const dx = x + 0.5 - px;
      n[y * width + x] = Math.sqrt(dx * dx + dy * dy) * inverse;
    }
  }
  return n;
}

/**
 * Per-pixel reveal thresholds for a front growing from `source`: `n x (1 - u) + noise x u` with n the normalised
 * distance and noise a smooth fbm (u default 0.18, the effort slider's split), rescaled to [0, 0.93] so that
 * `revealAmount(1, t)` is 1 everywhere. A pixel shows once `progress` passes its threshold. Allocates; build it
 * once per size and origin (a 660 x 440 field takes a few ms).
 */
export function revealField(width: number, height: number, source: RevealSource, options: RevealFieldOptions = {}): Float32Array {
  const w = Math.max(0, Math.floor(width));
  const h = Math.max(0, Math.floor(height));
  if (w === 0 || h === 0) return new Float32Array(0);
  const { unevenness = REVEAL_FRONT.unevenness, noiseScale = 1, seed = 0, invert = false, grain = 0 } = options;
  const field = sourceDistances(w, h, source);
  const u = clamp01(unevenness);
  if (u > 0) {
    // smooth noise on a coarse grid (its finest octave spans many pixels), bilinear between grid points
    const long = Math.max(w, h);
    const spacing = Math.max(1, Math.floor(long / 160));
    const columns = Math.ceil(w / spacing) + 1;
    const rows = Math.ceil(h / spacing) + 1;
    const frequency = (3 * Math.max(0.05, noiseScale)) / long;
    const offset = hash(seed + 0.5) * 97;
    const grid = new Float32Array(columns * rows);
    let low = Infinity;
    let high = -Infinity;
    for (let row = 0; row < rows; row++) {
      for (let column = 0; column < columns; column++) {
        const value = fbm(column * spacing * frequency + offset, row * spacing * frequency + offset * 0.7, 4, seed);
        grid[row * columns + column] = value;
        if (value < low) low = value;
        if (value > high) high = value;
      }
    }
    const range = high - low || 1;
    const speckle = clamp01(grain);
    for (let y = 0; y < h; y++) {
      const gy = y / spacing;
      const row = Math.floor(gy);
      const ty = gy - row;
      for (let x = 0; x < w; x++) {
        const gx = x / spacing;
        const column = Math.floor(gx);
        const tx = gx - column;
        const i0 = row * columns + column;
        const top = grid[i0] + (grid[i0 + 1] - grid[i0]) * tx;
        const bottom = grid[i0 + columns] + (grid[i0 + columns + 1] - grid[i0 + columns]) * tx;
        let noise = (top + (bottom - top) * ty - low) / range;
        if (speckle > 0) noise = noise * (1 - speckle) + hash(x * 12.9898 + y * 78.233 + seed * 3.7) * speckle;
        const index = y * w + x;
        field[index] = field[index] * (1 - u) + noise * u;
      }
    }
  }
  let low = Infinity;
  let high = -Infinity;
  for (let i = 0; i < field.length; i++) {
    if (field[i] < low) low = field[i];
    if (field[i] > high) high = field[i];
  }
  const scale = high > low ? FIELD_MAX / (high - low) : 0;
  for (let i = 0; i < field.length; i++) {
    const t = (field[i] - low) * scale;
    field[i] = invert ? FIELD_MAX - t : t;
  }
  return field;
}

/**
 * How far a pixel with `threshold` is revealed at `progress`: `clamp((progress - threshold) / softness)`, softness
 * 0.07 by default. Always 1 at progress 1.
 */
export function revealAmount(progress: number, threshold: number, softness: number = REVEAL_FRONT.softness): number {
  if (progress >= 1) return 1;
  return clamp01((progress - threshold) / Math.max(1e-6, softness));
}

/**
 * The glint just behind the front: `exp(-(progress - threshold) / band)` once revealed, 0 ahead of the front and
 * at progress 1 (band 0.05 by default). Mix it toward `--lumesec-glint`.
 */
export function glintAmount(progress: number, threshold: number, band: number = REVEAL_FRONT.band): number {
  if (progress >= 1 || progress < threshold) return 0;
  return Math.exp(-(progress - threshold) / Math.max(1e-6, band));
}

/**
 * Position of a damped spring released from 0 toward 1 after `time` seconds (closed form; mass 1, `damping` is the
 * ratio to critical, as in `springStep`). Use it for many independent springs that start at known times, such as
 * dot gain or shapes scaling in.
 */
export function springResponse(time: number, stiffness: number, damping: number): number {
  if (!(time > 0)) return 0;
  const omega = Math.sqrt(Math.max(0, stiffness));
  const zeta = Math.max(0, damping);
  if (zeta < 1) {
    const damped = omega * Math.sqrt(1 - zeta * zeta);
    const decay = Math.exp(-zeta * omega * time);
    return 1 - decay * (Math.cos(damped * time) + ((zeta * omega) / damped) * Math.sin(damped * time));
  }
  if (zeta === 1) return 1 - Math.exp(-omega * time) * (1 + omega * time);
  const root = omega * Math.sqrt(zeta * zeta - 1);
  const fast = -zeta * omega - root;
  const slow = -zeta * omega + root;
  return 1 + (slow * Math.exp(fast * time) - fast * Math.exp(slow * time)) / (fast - slow);
}

/* Dot lattice -------------------------------------------------------------------------------------------- */

/** The effort slider's dot lattice: positions plus per-dot random values for thinning, fronts and twinkle. */
export interface DotLattice {
  /** Number of dots. Index `row * columns + column`. */
  readonly count: number;
  readonly columns: number;
  readonly rows: number;
  /** Distance between dot centres in CSS px. */
  readonly pitch: number;
  /** Dot centres in CSS px. */
  readonly x: Float32Array;
  readonly y: Float32Array;
  /** Random 0 to 1: the dot shows where a density exceeds it. */
  readonly density: Float32Array;
  /** Random 0 to 1 for uneven fronts: `threshold = n x 0.82 + jitter x 0.18`. */
  readonly jitter: Float32Array;
  /** Twinkle phase in radians. */
  readonly phase: Float32Array;
  /** Twinkle speed in radians per second (2 to 7). */
  readonly speed: Float32Array;
}

/**
 * A centred dot lattice over a `width` x `height` CSS px box, `inset` px clear of the edges, with the effort
 * slider's per-dot hashes (pitch 3.5 and dot size 1.5 there). Same `seed`, same lattice.
 */
export function createDotLattice(width: number, height: number, options: { pitch?: number; inset?: number; seed?: number } = {}): DotLattice {
  const { pitch = 3.5, inset = 2, seed = 0 } = options;
  const step = Math.max(0.5, pitch);
  const columns = Math.max(0, Math.floor((width - inset * 2) / step));
  const rows = Math.max(0, Math.floor((height - inset * 2) / step));
  const count = columns * rows;
  const left = (width - (columns - 1) * step) / 2;
  const top = (height - (rows - 1) * step) / 2;
  const x = new Float32Array(count);
  const y = new Float32Array(count);
  const density = new Float32Array(count);
  const jitter = new Float32Array(count);
  const phase = new Float32Array(count);
  const speed = new Float32Array(count);
  for (let row = 0; row < rows; row++) {
    for (let column = 0; column < columns; column++) {
      const i = row * columns + column;
      const key = column * 31 + row * 7 + 1 + seed * 1013;
      x[i] = left + column * step;
      y[i] = top + row * step;
      density[i] = hash(key);
      jitter[i] = hash(key + 1.13);
      phase[i] = hash(key + 0.37) * TAU;
      speed[i] = 2 + hash(key + 0.71) * 5;
    }
  }
  return { count, columns, rows, pitch: step, x, y, density, jitter, phase, speed };
}

/* Reveal playback ------------------------------------------------------------------------------------------ */

/** Playback options of a reveal component. */
export interface RevealPlaybackOptions {
  /** Controlled progress 0 to 1: the clock follows it on a critically damped spring and autoplay is off. */
  progress?: number;
  /** Plays once ready and in view (default true). Without it the reveal starts finished and `replay()` plays it. */
  autoPlay?: boolean;
  /** Seconds for a full run (default 2.8). */
  duration?: number;
  /** Replays after `loopDelay` seconds. */
  loop?: boolean;
  /** Seconds to hold the finished image before a loop replays (default 2.4). */
  loopDelay?: number;
  /** Called once per run when progress reaches 1. */
  onComplete?: () => void;
}

/** Mutable clock state, read by the animation loop. */
export interface RevealPlaybackState {
  /** 0 to 1. */
  progress: number;
  /** Whether the clock is advancing (or following a controlled value). */
  playing: boolean;
  /** Whether this run reached 1. */
  completed: boolean;
  /** Increments per replay or loop, for components that reset per run. */
  run: number;
}

/** The reveal clock returned by `useRevealPlayback`. Methods are bound and stable. */
export interface RevealPlayback {
  /** Live state; read it in the loop, not during render. */
  readonly state: RevealPlaybackState;
  /** Call once per frame with the frame delta in seconds and whether the image is ready. Returns whether more frames are needed. */
  advance(delta: number, ready: boolean): boolean;
  /** Starts over from 0 and plays. */
  replay(): void;
  /** Stops advancing. */
  pause(): void;
  /** Continues after `pause`. */
  resume(): void;
  /** Jumps to 1 and completes the run (fires `onComplete` if it had not). */
  finish(): void;
  /** Moves to `progress` without changing whether it plays. */
  seek(progress: number): void;
}

/** Imperative handle of reveal components (`ref` prop). */
export interface RevealHandle {
  /** Starts the reveal over. */
  replay(): void;
  /** Pauses it. */
  pause(): void;
  /** Continues it. */
  resume(): void;
  /** Shows the final state at once. */
  finish(): void;
}

const FOLLOW_OMEGA = 18;

class PlaybackClock implements RevealPlayback {
  readonly state: RevealPlaybackState;
  private options: RevealPlaybackOptions;
  private kick: () => void = () => {};
  private velocity = 0;
  private holdUntil = 0;
  private timer: ReturnType<typeof setTimeout> | undefined;

  constructor(options: RevealPlaybackOptions) {
    this.options = options;
    if (options.progress !== undefined) {
      const progress = clamp01(options.progress);
      this.state = { progress, playing: false, completed: progress >= 1, run: 0 };
    } else if (options.autoPlay ?? true) {
      this.state = { progress: 0, playing: true, completed: false, run: 0 };
    } else {
      this.state = { progress: 1, playing: false, completed: true, run: 0 };
    }
  }

  configure(options: RevealPlaybackOptions, kick: () => void) {
    const previous = this.options.progress;
    this.options = options;
    this.kick = kick;
    if (options.progress !== undefined && options.progress !== previous) kick();
  }

  dispose() {
    clearTimeout(this.timer);
    this.timer = undefined;
  }

  private complete() {
    const state = this.state;
    state.progress = 1;
    state.playing = false;
    if (state.completed) return;
    state.completed = true;
    this.options.onComplete?.();
  }

  private clearHold() {
    this.holdUntil = 0;
    clearTimeout(this.timer);
    this.timer = undefined;
  }

  advance = (delta: number, ready: boolean): boolean => {
    const state = this.state;
    const options = this.options;
    if (options.progress !== undefined) {
      const target = clamp01(options.progress);
      if (state.completed && target < 1) {
        state.completed = false;
        state.run += 1;
      }
      const dt = Math.min(0.05, Math.max(0, delta)) / 2;
      for (let i = 0; i < 2; i++) {
        const acceleration = FOLLOW_OMEGA * FOLLOW_OMEGA * (target - state.progress) - 2 * FOLLOW_OMEGA * this.velocity;
        this.velocity += acceleration * dt;
        state.progress += this.velocity * dt;
      }
      const moving = Math.abs(target - state.progress) > 1e-4 || Math.abs(this.velocity) > 1e-3;
      if (!moving) {
        state.progress = target;
        this.velocity = 0;
      }
      state.progress = clamp01(state.progress);
      state.playing = moving;
      if (state.progress >= 1 && !state.completed) this.complete();
      return moving;
    }
    if (!ready) return false;
    if (state.completed) {
      if (!options.loop) return false;
      const now = performance.now();
      const hold = Math.max(0, options.loopDelay ?? 2.4) * 1000;
      if (!this.holdUntil) {
        this.holdUntil = now + hold;
        clearTimeout(this.timer);
        this.timer = setTimeout(() => this.kick(), hold + 20);
        return false;
      }
      if (now < this.holdUntil) return false;
      this.clearHold();
      state.progress = 0;
      state.completed = false;
      state.playing = true;
      state.run += 1;
      return true;
    }
    if (!state.playing) return false;
    const duration = Math.max(0.05, options.duration ?? 2.8);
    state.progress = Math.min(1, state.progress + Math.max(0, delta) / duration);
    if (state.progress >= 1) this.complete();
    return !state.completed || Boolean(options.loop);
  };

  replay = () => {
    const state = this.state;
    this.clearHold();
    this.velocity = 0;
    state.progress = 0;
    state.completed = false;
    state.playing = true;
    state.run += 1;
    this.kick();
  };

  pause = () => {
    this.state.playing = false;
  };

  resume = () => {
    if (!this.state.completed) this.state.playing = true;
    this.kick();
  };

  finish = () => {
    this.clearHold();
    this.velocity = 0;
    this.complete();
    this.kick();
  };

  seek = (progress: number) => {
    const state = this.state;
    this.velocity = 0;
    state.progress = clamp01(progress);
    if (state.progress < 1) state.completed = false;
    else this.complete();
    this.kick();
  };
}

/**
 * The shared reveal clock. Controlled `progress` is followed on a critically damped spring (omega 18) with
 * autoplay off; otherwise autoplay adds `delta / duration` while playing and ready, `onComplete` fires once per
 * run, and `loop` holds `loopDelay` seconds before replaying from 0 with `run + 1`. The clock lives in a ref and
 * its methods call `kick` (the animation loop's), so they are safe in handlers and imperative handles. Reduced
 * motion is the component's call: `finish()` or step discretely.
 *
 * @example
 * const loop = useAnimationLoop(frameRef, step);
 * const playback = useRevealPlayback({ progress, autoPlay, duration, loop: looping, onComplete }, loop.kick);
 * React.useImperativeHandle(ref, () => ({ replay: playback.replay, pause: playback.pause, resume: playback.resume, finish: playback.finish }), [playback]);
 * function step(_time: number, delta: number) {
 *   const more = playback.advance(delta, source.image !== null);
 *   draw(playback.state.progress);
 *   return more;
 * }
 */
export function useRevealPlayback(options: RevealPlaybackOptions, kick: () => void): RevealPlayback {
  const [clock] = React.useState(() => new PlaybackClock(options));
  React.useEffect(() => {
    clock.configure(options, kick);
  });
  React.useEffect(() => () => clock.dispose(), [clock]);
  return clock;
}

/* Linear-light images ---------------------------------------------------------------------------------- */

/** A linear-light image, values 0 to 1, channels interleaved row-major (1 = luma, 3 = RGB). */
export interface FloatImage {
  readonly width: number;
  readonly height: number;
  readonly channels: 1 | 3;
  readonly data: Float32Array;
}

/** A zeroed float image. */
export function createFloatImage(width: number, height: number, channels: 1 | 3): FloatImage {
  const w = Math.max(0, Math.floor(width));
  const h = Math.max(0, Math.floor(height));
  return { width: w, height: h, channels, data: new Float32Array(w * h * channels) };
}

const isFloatImage = (image: ImageData | FloatImage): image is FloatImage => "channels" in image;

const fits = (image: FloatImage | undefined, width: number, height: number, channels: number): image is FloatImage =>
  image !== undefined && image.width === width && image.height === height && image.channels === channels;

let decodeTable: Float32Array | null = null;
let encodeTable: Uint8Array | null = null;
let encodeFloatTable: Float32Array | null = null;

function linearTable() {
  if (!decodeTable) {
    decodeTable = new Float32Array(256);
    for (let i = 0; i < 256; i++) {
      const c = i / 255;
      decodeTable[i] = c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
    }
  }
  return decodeTable;
}

const encode = (linear: number) => (linear <= 0.0031308 ? linear * 12.92 : 1.055 * Math.pow(linear, 1 / 2.4) - 0.055);

function srgbTable() {
  if (!encodeTable) {
    encodeTable = new Uint8Array(4096);
    for (let i = 0; i < 4096; i++) encodeTable[i] = Math.round(encode(i / 4095) * 255);
  }
  return encodeTable;
}

/** Linear to display (sRGB-encoded) value 0 to 1, unrounded, for maths in display space. */
function displayTable() {
  if (!encodeFloatTable) {
    encodeFloatTable = new Float32Array(4096);
    for (let i = 0; i < 4096; i++) encodeFloatTable[i] = encode(i / 4095);
  }
  return encodeFloatTable;
}

/** Index into a 4096-entry table for a linear value (NaN and negatives give 0). */
const tableIndex = (value: number) => (value > 0 ? (value < 1 ? (value * 4095 + 0.5) | 0 : 4095) : 0);

/** sRGB byte (0 to 255) to linear light 0 to 1, through a lazy 256-entry table. */
export function srgbToLinear(value: number): number {
  return linearTable()[value > 0 ? (value < 255 ? Math.round(value) : 255) : 0];
}

/** Linear light 0 to 1 to a clamped sRGB byte, through a lazy 4096-entry table (within one step of exact). */
export function linearToSrgb(value: number): number {
  return srgbTable()[tableIndex(value)];
}

const uint32Views = new WeakMap<ImageData, Uint32Array>();

/** A cached `Uint32Array` view of an ImageData's pixels, for one write per pixel with `packRgba`. */
export function uint32View(image: ImageData): Uint32Array {
  let view = uint32Views.get(image);
  if (!view) {
    view = new Uint32Array(image.data.buffer, image.data.byteOffset, image.width * image.height);
    uint32Views.set(image, view);
  }
  return view;
}

/**
 * A pixel packed for a `Uint32Array` view of ImageData (little-endian byte order, which every browser platform
 * uses): channels 0 to 255, `alpha` default 255.
 */
export function packRgba(red: number, green: number, blue: number, alpha = 255): number {
  const r = red > 0 ? (red < 255 ? (red + 0.5) | 0 : 255) : 0;
  const g = green > 0 ? (green < 255 ? (green + 0.5) | 0 : 255) : 0;
  const b = blue > 0 ? (blue < 255 ? (blue + 0.5) | 0 : 255) : 0;
  const a = alpha > 0 ? (alpha < 255 ? (alpha + 0.5) | 0 : 255) : 0;
  return ((a << 24) | (b << 16) | (g << 8) | r) >>> 0;
}

/** ImageData to linear float. `channels` 1 gives linear luminance Y (Rec. 709 weights). Alpha is ignored. */
export function toFloatImage(image: ImageData, channels: 1 | 3 = 3, target?: FloatImage): FloatImage {
  const { width, height } = image;
  const out = fits(target, width, height, channels) ? target : createFloatImage(width, height, channels);
  const table = linearTable();
  const source = image.data;
  const data = out.data;
  const count = width * height;
  if (channels === 3) {
    for (let i = 0; i < count; i++) {
      data[i * 3] = table[source[i * 4]];
      data[i * 3 + 1] = table[source[i * 4 + 1]];
      data[i * 3 + 2] = table[source[i * 4 + 2]];
    }
  } else {
    for (let i = 0; i < count; i++) {
      data[i] = 0.2126 * table[source[i * 4]] + 0.7152 * table[source[i * 4 + 1]] + 0.0722 * table[source[i * 4 + 2]];
    }
  }
  return out;
}

/** Linear float to opaque sRGB, one Uint32 write per pixel. One channel gives grey. */
export function toImageData(image: FloatImage, target?: ImageData): ImageData {
  const { width, height, channels, data } = image;
  const out = target && target.width === width && target.height === height ? target : new ImageData(Math.max(1, width), Math.max(1, height));
  const pixels = uint32View(out);
  const table = srgbTable();
  const count = width * height;
  if (channels === 3) {
    for (let i = 0; i < count; i++) {
      const r = table[tableIndex(data[i * 3])];
      const g = table[tableIndex(data[i * 3 + 1])];
      const b = table[tableIndex(data[i * 3 + 2])];
      pixels[i] = (0xff000000 | (b << 16) | (g << 8) | r) >>> 0;
    }
  } else {
    for (let i = 0; i < count; i++) {
      const v = table[tableIndex(data[i])];
      pixels[i] = (0xff000000 | (v << 16) | (v << 8) | v) >>> 0;
    }
  }
  return out;
}

const toPerceptual = (y: number) => (y > 0.008856 ? 1.16 * Math.cbrt(y) - 0.16 : y * 9.033);

/** Luminance per pixel: linear Y (default) or perceptual lightness (CIE L* scaled to 0 to 1). Allocates. */
export function lumaOf(image: ImageData | FloatImage, space: "linear" | "perceptual" = "linear"): Float32Array {
  const count = image.width * image.height;
  const out = new Float32Array(count);
  if (isFloatImage(image)) {
    const { data, channels } = image;
    if (channels === 1) out.set(data.subarray(0, count));
    else for (let i = 0; i < count; i++) out[i] = 0.2126 * data[i * 3] + 0.7152 * data[i * 3 + 1] + 0.0722 * data[i * 3 + 2];
  } else {
    const table = linearTable();
    const data = image.data;
    for (let i = 0; i < count; i++) out[i] = 0.2126 * table[data[i * 4]] + 0.7152 * table[data[i * 4 + 1]] + 0.0722 * table[data[i * 4 + 2]];
  }
  if (space === "perceptual") for (let i = 0; i < count; i++) out[i] = toPerceptual(out[i]);
  return out;
}

interface AxisWeights {
  readonly first: Int32Array;
  readonly count: Int32Array;
  readonly weights: Float32Array;
  readonly stride: number;
}

/** Exact area-average weights from `source` cells to `target` cells along one axis (fractional coverage). */
function axisWeights(source: number, target: number): AxisWeights {
  const ratio = source / target;
  const stride = Math.ceil(ratio) + 2;
  const first = new Int32Array(target);
  const count = new Int32Array(target);
  const weights = new Float32Array(target * stride);
  for (let i = 0; i < target; i++) {
    const start = i * ratio;
    const end = Math.min(source, (i + 1) * ratio);
    let k = Math.min(source - 1, Math.floor(start));
    first[i] = k;
    let n = 0;
    let total = 0;
    for (; k < end - 1e-9 && n < stride; k++) {
      const overlap = Math.min(end, k + 1) - Math.max(start, k);
      weights[i * stride + n] = Math.max(0, overlap);
      total += Math.max(0, overlap);
      n++;
    }
    if (n === 0) {
      weights[i * stride] = 1;
      n = 1;
      total = 1;
    }
    for (let j = 0; j < n; j++) weights[i * stride + j] /= total || 1;
    count[i] = n;
  }
  return { first, count, weights, stride };
}

/** Separable area average of interleaved channels; upscaling repeats cells (box). */
function resampleArea(data: Float32Array, sw: number, sh: number, channels: number, tw: number, th: number, target?: Float32Array): Float32Array {
  const length = tw * th * channels;
  const out = target && target.length >= length ? target : new Float32Array(length);
  if (sw === tw && sh === th) {
    out.set(data.subarray(0, length));
    return out;
  }
  const xs = axisWeights(sw, tw);
  const ys = axisWeights(sh, th);
  const middle = new Float32Array(tw * sh * channels);
  for (let y = 0; y < sh; y++) {
    const row = y * sw;
    for (let x = 0; x < tw; x++) {
      const first = xs.first[x];
      const n = xs.count[x];
      const base = x * xs.stride;
      const o = (y * tw + x) * channels;
      for (let c = 0; c < channels; c++) {
        let sum = 0;
        for (let k = 0; k < n; k++) sum += data[(row + first + k) * channels + c] * xs.weights[base + k];
        middle[o + c] = sum;
      }
    }
  }
  const rowLength = tw * channels;
  out.fill(0, 0, length);
  for (let y = 0; y < th; y++) {
    const first = ys.first[y];
    const n = ys.count[y];
    const base = y * ys.stride;
    const to = y * rowLength;
    for (let k = 0; k < n; k++) {
      const weight = ys.weights[base + k];
      const from = (first + k) * rowLength;
      for (let i = 0; i < rowLength; i++) out[to + i] += middle[from + i] * weight;
    }
  }
  return out;
}

/** RGBA area average in premultiplied linear light, for loading (keeps alpha). */
function resampleRgba(image: ImageData, width: number, height: number): ImageData {
  const table = linearTable();
  const source = image.data;
  const count = image.width * image.height;
  const linear = new Float32Array(count * 4);
  for (let i = 0; i < count; i++) {
    const alpha = source[i * 4 + 3] / 255;
    linear[i * 4] = table[source[i * 4]] * alpha;
    linear[i * 4 + 1] = table[source[i * 4 + 1]] * alpha;
    linear[i * 4 + 2] = table[source[i * 4 + 2]] * alpha;
    linear[i * 4 + 3] = alpha;
  }
  const averaged = resampleArea(linear, image.width, image.height, 4, width, height);
  const out = new ImageData(width, height);
  const pixels = uint32View(out);
  const encodeByte = srgbTable();
  for (let i = 0; i < width * height; i++) {
    const alpha = averaged[i * 4 + 3];
    if (alpha <= 1 / 512) continue;
    const r = encodeByte[tableIndex(averaged[i * 4] / alpha)];
    const g = encodeByte[tableIndex(averaged[i * 4 + 1] / alpha)];
    const b = encodeByte[tableIndex(averaged[i * 4 + 2] / alpha)];
    pixels[i] = ((((alpha * 255 + 0.5) | 0) << 24) | (b << 16) | (g << 8) | r) >>> 0;
  }
  return out;
}

/**
 * Exact separable area average in linear light with fractional coverage, to `width` x `height`. ImageData gives
 * 3 channels; a FloatImage keeps its channels. Meant for shrinking (enlarging repeats pixels). Allocates.
 */
export function downsample(image: ImageData | FloatImage, width: number, height: number): FloatImage {
  const source = isFloatImage(image) ? image : toFloatImage(image, 3);
  const w = Math.max(1, Math.round(width));
  const h = Math.max(1, Math.round(height));
  if (source.width === 0 || source.height === 0) return createFloatImage(w, h, source.channels);
  const data = resampleArea(source.data, source.width, source.height, source.channels, w, h);
  return { width: w, height: h, channels: source.channels, data };
}

/**
 * Edge-clamped bilinear sample at pixel coordinates (pixel `i` spans `[i, i + 1)`, so `x = i + 0.5` hits its
 * centre). Writes one value per channel into `out` and returns it.
 */
export function sampleBilinear(image: FloatImage, x: number, y: number, out: Float32Array): Float32Array {
  const { width, height, channels, data } = image;
  if (width === 0 || height === 0) {
    out.fill(0);
    return out;
  }
  const fx = clamp(x - 0.5, 0, width - 1);
  const fy = clamp(y - 0.5, 0, height - 1);
  const x0 = Math.floor(fx);
  const y0 = Math.floor(fy);
  const x1 = Math.min(x0 + 1, width - 1);
  const y1 = Math.min(y0 + 1, height - 1);
  const tx = fx - x0;
  const ty = fy - y0;
  const a = (y0 * width + x0) * channels;
  const b = (y0 * width + x1) * channels;
  const c = (y1 * width + x0) * channels;
  const d = (y1 * width + x1) * channels;
  for (let k = 0; k < channels; k++) {
    const top = data[a + k] + (data[b + k] - data[a + k]) * tx;
    const bottom = data[c + k] + (data[d + k] - data[c + k]) * tx;
    out[k] = top + (bottom - top) * ty;
  }
  return out;
}

/**
 * An unattached canvas holding `image`, for scaled `drawImage` (putImageData ignores transforms and smoothing).
 * Pass the previous canvas as `reuse` to avoid allocating. Browser only.
 */
export function imageCanvas(image: ImageData, reuse?: HTMLCanvasElement | null): HTMLCanvasElement {
  const canvas = reuse ?? document.createElement("canvas");
  if (canvas.width !== image.width || canvas.height !== image.height) {
    canvas.width = image.width;
    canvas.height = image.height;
  }
  canvas.getContext("2d")?.putImageData(image, 0, 0);
  return canvas;
}

/* Scalar fields and masks ---------------------------------------------------------------------------- */

/** A grid of numbers with its size (depth, attention or mask data of any resolution), row-major. */
export interface ScalarField {
  readonly width: number;
  readonly height: number;
  readonly data: ArrayLike<number>;
}

/**
 * A field resampled to `width` x `height`: area average when shrinking, bilinear when enlarging, so maps of any
 * resolution line up with a component's buffer.
 */
export function resampleField(field: ScalarField, width: number, height: number, target?: Float32Array): Float32Array {
  const w = Math.max(1, Math.round(width));
  const h = Math.max(1, Math.round(height));
  const out = target && target.length === w * h ? target : new Float32Array(w * h);
  const sw = Math.max(0, Math.floor(field.width));
  const sh = Math.max(0, Math.floor(field.height));
  if (sw === 0 || sh === 0 || field.data.length < sw * sh) {
    out.fill(0);
    return out;
  }
  const source = field.data instanceof Float32Array ? field.data : Float32Array.from({ length: sw * sh }, (_, i) => field.data[i]);
  if (w <= sw && h <= sh) return resampleArea(source, sw, sh, 1, w, h, out);
  const image: FloatImage = { width: sw, height: sh, channels: 1, data: source };
  const sample = new Float32Array(1);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) out[y * w + x] = sampleBilinear(image, ((x + 0.5) * sw) / w, ((y + 0.5) * sh) / h, sample)[0];
  }
  return out;
}

/** Values rescaled to 0 to 1 by their minimum and maximum (a constant field gives zeros). */
export function normalizeField(values: Float32Array, target?: Float32Array): Float32Array {
  const out = target && target.length === values.length ? target : new Float32Array(values.length);
  let low = Infinity;
  let high = -Infinity;
  for (let i = 0; i < values.length; i++) {
    if (values[i] < low) low = values[i];
    if (values[i] > high) high = values[i];
  }
  const scale = high > low ? 1 / (high - low) : 0;
  for (let i = 0; i < values.length; i++) out[i] = (values[i] - low) * scale;
  return out;
}

/**
 * A 0 to 1 mask from an image: its alpha, or its luminance (white is 1). `auto` uses alpha when any pixel is
 * not opaque, else luminance.
 */
export function maskFromImageData(image: ImageData, channel: "auto" | "alpha" | "luminance" = "auto"): Float32Array {
  const data = image.data;
  const count = image.width * image.height;
  let useAlpha = channel === "alpha";
  if (channel === "auto") {
    for (let i = 0; i < count && !useAlpha; i++) if (data[i * 4 + 3] < 255) useAlpha = true;
  }
  const out = new Float32Array(count);
  const table = linearTable();
  for (let i = 0; i < count; i++) {
    out[i] = useAlpha
      ? data[i * 4 + 3] / 255
      : toPerceptual(0.2126 * table[data[i * 4]] + 0.7152 * table[data[i * 4 + 1]] + 0.0722 * table[data[i * 4 + 2]]);
  }
  return out;
}

/** A mask as opaque grey ImageData (1 is white), for callbacks such as `onMaskChange`. */
export function maskToImageData(mask: Float32Array, width: number, height: number, target?: ImageData): ImageData {
  const out = target && target.width === width && target.height === height ? target : new ImageData(Math.max(1, width), Math.max(1, height));
  const pixels = uint32View(out);
  const count = Math.min(mask.length, width * height);
  for (let i = 0; i < count; i++) {
    const v = mask[i] > 0 ? (mask[i] < 1 ? (mask[i] * 255 + 0.5) | 0 : 255) : 0;
    pixels[i] = (0xff000000 | (v << 16) | (v << 8) | v) >>> 0;
  }
  return out;
}

/* Summed-area tables ------------------------------------------------------------------------------------- */

/** Summed-area tables of values and of squares, `(width + 1) x (height + 1)` per channel, interleaved. */
export interface SummedArea {
  readonly width: number;
  readonly height: number;
  readonly channels: 1 | 3;
  readonly sum: Float64Array;
  readonly sumSquares: Float64Array;
}

/** Both tables in one pass. */
export function summedArea(image: FloatImage): SummedArea {
  const { width, height, channels, data } = image;
  const stride = (width + 1) * channels;
  const sum = new Float64Array(stride * (height + 1));
  const sumSquares = new Float64Array(stride * (height + 1));
  for (let c = 0; c < channels; c++) {
    for (let y = 0; y < height; y++) {
      let row = 0;
      let rowSquares = 0;
      for (let x = 0; x < width; x++) {
        const v = data[(y * width + x) * channels + c];
        row += v;
        rowSquares += v * v;
        const o = (y + 1) * stride + (x + 1) * channels + c;
        sum[o] = sum[o - stride] + row;
        sumSquares[o] = sumSquares[o - stride] + rowSquares;
      }
    }
  }
  return { width, height, channels, sum, sumSquares };
}

/** O(1) mean per channel of the pixel rectangle `[x0, x1) x [y0, y1)` (clamped), written into `out`. */
export function areaMean(table: SummedArea, x0: number, y0: number, x1: number, y1: number, out: Float32Array): Float32Array {
  const { width, height, channels, sum } = table;
  const left = clamp(Math.round(x0), 0, width);
  const right = clamp(Math.round(x1), 0, width);
  const top = clamp(Math.round(y0), 0, height);
  const bottom = clamp(Math.round(y1), 0, height);
  const area = (right - left) * (bottom - top);
  if (area <= 0) {
    out.fill(0, 0, channels);
    return out;
  }
  const stride = (width + 1) * channels;
  for (let c = 0; c < channels; c++) {
    const total = sum[bottom * stride + right * channels + c] - sum[top * stride + right * channels + c] - sum[bottom * stride + left * channels + c] + sum[top * stride + left * channels + c];
    out[c] = total / area;
  }
  return out;
}

/** O(1) variance of the rectangle `[x0, x1) x [y0, y1)`, summed across channels. */
export function areaVariance(table: SummedArea, x0: number, y0: number, x1: number, y1: number): number {
  const { width, height, channels, sum, sumSquares } = table;
  const left = clamp(Math.round(x0), 0, width);
  const right = clamp(Math.round(x1), 0, width);
  const top = clamp(Math.round(y0), 0, height);
  const bottom = clamp(Math.round(y1), 0, height);
  const area = (right - left) * (bottom - top);
  if (area <= 0) return 0;
  const stride = (width + 1) * channels;
  let variance = 0;
  for (let c = 0; c < channels; c++) {
    const a = top * stride + left * channels + c;
    const b = top * stride + right * channels + c;
    const d = bottom * stride + left * channels + c;
    const e = bottom * stride + right * channels + c;
    const mean = (sum[e] - sum[b] - sum[d] + sum[a]) / area;
    const meanSquares = (sumSquares[e] - sumSquares[b] - sumSquares[d] + sumSquares[a]) / area;
    variance += Math.max(0, meanSquares - mean * mean);
  }
  return variance;
}

/* Filters ------------------------------------------------------------------------------------------------ */

/** 3x3 Sobel gradient, edge-clamped. `magnitude` is unnormalised (up to about 5.7 for 0 to 1 input); `angle` is `atan2(gy, gx)`. */
export function sobel(luma: Float32Array, width: number, height: number): { magnitude: Float32Array; angle: Float32Array } {
  const magnitude = new Float32Array(width * height);
  const angle = new Float32Array(width * height);
  for (let y = 0; y < height; y++) {
    const above = Math.max(0, y - 1) * width;
    const row = y * width;
    const below = Math.min(height - 1, y + 1) * width;
    for (let x = 0; x < width; x++) {
      const left = Math.max(0, x - 1);
      const right = Math.min(width - 1, x + 1);
      const gx = luma[above + right] + 2 * luma[row + right] + luma[below + right] - luma[above + left] - 2 * luma[row + left] - luma[below + left];
      const gy = luma[below + left] + 2 * luma[below + x] + luma[below + right] - luma[above + left] - 2 * luma[above + x] - luma[above + right];
      magnitude[row + x] = Math.sqrt(gx * gx + gy * gy);
      angle[row + x] = Math.atan2(gy, gx);
    }
  }
  return { magnitude, angle };
}

let blurScratch: Float32Array | null = null;
let columnSums: Float64Array | null = null;

function scratch(length: number) {
  if (!blurScratch || blurScratch.length < length) blurScratch = new Float32Array(length);
  return blurScratch;
}

/**
 * One horizontal box pass with fractional half-width `reach` (end taps weighted by the fraction), edge-clamped.
 * The running sum moves along each row; only the ends clamp.
 */
function boxRows(source: Float32Array, target: Float32Array, width: number, height: number, channels: number, reach: number) {
  const whole = Math.floor(reach);
  const part = reach - whole;
  const norm = 1 / (2 * reach + 1);
  const last = width - 1;
  const clampX = (x: number) => (x < 0 ? 0 : x > last ? last : x);
  if (channels === 3) {
    // three running sums in locals: one sweep per row
    for (let y = 0; y < height; y++) {
      const origin = y * width * 3;
      let s0 = 0;
      let s1 = 0;
      let s2 = 0;
      for (let k = -whole; k <= whole; k++) {
        const i = origin + clampX(k) * 3;
        s0 += source[i];
        s1 += source[i + 1];
        s2 += source[i + 2];
      }
      for (let x = 0; x < width; x++) {
        const a = origin + clampX(x + whole + 1) * 3;
        const b = origin + clampX(x - whole - 1) * 3;
        const n = origin + clampX(x - whole) * 3;
        const o = origin + x * 3;
        const a0 = source[a];
        const a1 = source[a + 1];
        const a2 = source[a + 2];
        target[o] = (s0 + part * (source[b] + a0)) * norm;
        target[o + 1] = (s1 + part * (source[b + 1] + a1)) * norm;
        target[o + 2] = (s2 + part * (source[b + 2] + a2)) * norm;
        s0 += a0 - source[n];
        s1 += a1 - source[n + 1];
        s2 += a2 - source[n + 2];
      }
    }
    return;
  }
  for (let y = 0; y < height; y++) {
    const origin = y * width;
    let sum = 0;
    for (let k = -whole; k <= whole; k++) sum += source[origin + clampX(k)];
    for (let x = 0; x < width; x++) {
      const ahead = source[origin + clampX(x + whole + 1)];
      target[origin + x] = (sum + part * (source[origin + clampX(x - whole - 1)] + ahead)) * norm;
      sum += ahead - source[origin + clampX(x - whole)];
    }
  }
}

/** One vertical box pass, row by row with a running sum per column (cache friendly). */
function boxColumns(source: Float32Array, target: Float32Array, width: number, height: number, channels: number, reach: number) {
  const whole = Math.floor(reach);
  const part = reach - whole;
  const norm = 1 / (2 * reach + 1);
  const last = height - 1;
  const row = width * channels;
  if (!columnSums || columnSums.length < row) columnSums = new Float64Array(row);
  const sums = columnSums;
  sums.fill(0, 0, row);
  for (let k = -whole; k <= whole; k++) {
    const from = (k < 0 ? 0 : k > last ? last : k) * row;
    for (let j = 0; j < row; j++) sums[j] += source[from + j];
  }
  for (let y = 0; y < height; y++) {
    const aheadRow = Math.min(last, y + whole + 1) * row;
    const beforeRow = Math.max(0, y - whole - 1) * row;
    const innerRow = Math.max(0, y - whole) * row;
    const out = y * row;
    for (let j = 0; j < row; j++) {
      const ahead = source[aheadRow + j];
      target[out + j] = (sums[j] + part * (source[beforeRow + j] + ahead)) * norm;
      sums[j] += ahead - source[innerRow + j];
    }
  }
}

/**
 * Half-width of a fractional box (end taps weighted by the fraction) whose variance is `variance`. A box of
 * whole half-width h has variance h(h + 1) / 3; between whole widths the end-tap weight p solves
 * `(2S + 2p(h + 1)²) / (2h + 1 + 2p) = variance` with `S = h(h + 1)(2h + 1) / 6`, so small radii stay exact.
 */
function boxReach(variance: number) {
  let whole = Math.max(0, Math.floor((Math.sqrt(1 + 12 * variance) - 1) / 2));
  while ((whole + 1) * (whole + 2) <= 3 * variance) whole++;
  while (whole > 0 && whole * (whole + 1) > 3 * variance) whole--;
  const next = whole + 1;
  const squares = (whole * next * (2 * whole + 1)) / 6;
  const part = (variance * (2 * whole + 1) - 2 * squares) / (2 * next * next - 2 * variance);
  return whole + clamp(part, 0, 1);
}

/**
 * Gaussian-like blur in linear light: three fractional box passes per axis whose combined spread equals `radius`
 * as a standard deviation in pixels (like CSS `blur()`), so any radius, fractional included, is smooth. Edges are
 * clamped. `target` may be the input itself; it then allocates nothing.
 */
export function blur(image: FloatImage, radius: number, target?: FloatImage): FloatImage {
  const { width, height, channels } = image;
  const out = fits(target, width, height, channels) ? target : createFloatImage(width, height, channels);
  const sigma = Math.max(0, radius);
  if (sigma < 0.05 || width === 0 || height === 0) {
    if (out !== image) out.data.set(image.data);
    return out;
  }
  const reach = boxReach((sigma * sigma) / 3);
  const temp = scratch(width * height * channels);
  boxRows(image.data, temp, width, height, channels, reach);
  boxRows(temp, out.data, width, height, channels, reach);
  boxRows(out.data, temp, width, height, channels, reach);
  boxColumns(temp, out.data, width, height, channels, reach);
  boxColumns(out.data, temp, width, height, channels, reach);
  boxColumns(temp, out.data, width, height, channels, reach);
  return out;
}

let unsharpScratch: FloatImage | null = null;

/** Sharpening: `image + amount x (image - blur(image, radius))`, clamped to 0 to 1. `target` may be the input. */
export function unsharpMask(image: FloatImage, radius: number, amount: number, target?: FloatImage): FloatImage {
  const { width, height, channels } = image;
  if (!fits(unsharpScratch ?? undefined, width, height, channels)) unsharpScratch = createFloatImage(width, height, channels);
  const blurred = blur(image, radius, unsharpScratch ?? undefined).data;
  const out = fits(target, width, height, channels) ? target : createFloatImage(width, height, channels);
  const source = image.data;
  const data = out.data;
  for (let i = 0; i < data.length; i++) data[i] = clamp01(source[i] + amount * (source[i] - blurred[i]));
  return out;
}

/* Dither sources ---------------------------------------------------------------------------------------- */

const bayerCache = new Map<number, Float32Array>();

/** Ordered-dither thresholds `(rank + 0.5) / n²`, row-major `size x size`, built recursively and cached. */
export function bayerMatrix(size: 2 | 4 | 8 | 16): Float32Array {
  const cached = bayerCache.get(size);
  if (cached) return cached;
  let ranks = [0];
  let n = 1;
  while (n < size) {
    const next = new Array<number>(n * 2 * n * 2);
    for (let y = 0; y < n; y++) {
      for (let x = 0; x < n; x++) {
        const r = ranks[y * n + x] * 4;
        next[y * 2 * n + x] = r;
        next[y * 2 * n + x + n] = r + 2;
        next[(y + n) * 2 * n + x] = r + 3;
        next[(y + n) * 2 * n + x + n] = r + 1;
      }
    }
    ranks = next;
    n *= 2;
  }
  const out = Float32Array.from(ranks, (rank) => (rank + 0.5) / (n * n));
  bayerCache.set(size, out);
  return out;
}

const blueNoiseCache = new Map<number, Float32Array>();

/**
 * Blue-noise thresholds `(rank + 0.5) / n²` by void and cluster (toroidal gaussian, sigma 1.5): tileable, with no
 * visible structure. Built lazily once per size (64 x 64 takes some tens of ms) and cached.
 */
export function blueNoise(size: 32 | 64 = 64): Float32Array {
  const cached = blueNoiseCache.get(size);
  if (cached) return cached;
  const count = size * size;
  const sigma = 1.5;
  const radius = Math.min(Math.floor(size / 2) - 1, 6);
  const span = radius * 2 + 1;
  const kernel = new Float32Array(span * span);
  for (let dy = -radius; dy <= radius; dy++) {
    for (let dx = -radius; dx <= radius; dx++) kernel[(dy + radius) * span + dx + radius] = Math.exp(-(dx * dx + dy * dy) / (2 * sigma * sigma));
  }
  const bits = new Uint8Array(count);
  const energy = new Float32Array(count);
  const toggle = (index: number, sign: number) => {
    const x0 = index % size;
    const y0 = (index - x0) / size;
    for (let dy = -radius; dy <= radius; dy++) {
      const row = ((y0 + dy + size) % size) * size;
      const kernelRow = (dy + radius) * span + radius;
      for (let dx = -radius; dx <= radius; dx++) energy[row + ((x0 + dx + size) % size)] += sign * kernel[kernelRow + dx];
    }
  };
  const tightestCluster = () => {
    let best = 0;
    let max = -Infinity;
    for (let i = 0; i < count; i++) {
      if (bits[i] && energy[i] > max) {
        max = energy[i];
        best = i;
      }
    }
    return best;
  };
  const largestVoid = () => {
    let best = 0;
    let min = Infinity;
    for (let i = 0; i < count; i++) {
      if (!bits[i] && energy[i] < min) {
        min = energy[i];
        best = i;
      }
    }
    return best;
  };

  // initial pattern: 10% seeded points, relaxed until the tightest point is also the largest void
  const random = mulberry32(0x9e3779b9 ^ size);
  const ones = Math.round(count * 0.1);
  for (let placed = 0; placed < ones; ) {
    const index = Math.floor(random() * count);
    if (bits[index]) continue;
    bits[index] = 1;
    toggle(index, 1);
    placed++;
  }
  for (let guard = 0; guard < count; guard++) {
    const cluster = tightestCluster();
    bits[cluster] = 0;
    toggle(cluster, -1);
    const hole = largestVoid();
    bits[hole] = 1;
    toggle(hole, 1);
    if (hole === cluster) break;
  }
  const prototype = bits.slice();
  const prototypeEnergy = energy.slice();
  const ranks = new Float32Array(count);
  // ranks below the prototype: remove the tightest clusters
  for (let rank = ones - 1; rank >= 0; rank--) {
    const cluster = tightestCluster();
    bits[cluster] = 0;
    toggle(cluster, -1);
    ranks[cluster] = rank;
  }
  // ranks above: fill the largest voids
  bits.set(prototype);
  energy.set(prototypeEnergy);
  for (let rank = ones; rank < count; rank++) {
    const hole = largestVoid();
    bits[hole] = 1;
    toggle(hole, 1);
    ranks[hole] = rank;
  }
  for (let i = 0; i < count; i++) ranks[i] = (ranks[i] + 0.5) / count;
  blueNoiseCache.set(size, ranks);
  return ranks;
}

/** Jimenez's interleaved gradient noise in [0, 1): a cheap, even per-pixel threshold for integer pixel coordinates. */
export function interleavedGradientNoise(x: number, y: number): number {
  const f = 0.06711056 * x + 0.00583715 * y;
  const g = 52.9829189 * (f - Math.floor(f));
  return g - Math.floor(g);
}

/** One standard normal sample from a uniform generator such as `mulberry32(seed)` (Box-Muller). */
export function randomNormal(random: () => number): number {
  const u = 1 - random();
  const v = random();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(TAU * v);
}

const NORMAL_STEPS = 4096;
let normalTable: Float32Array | null = null;

/** Acklam's rational approximation of the standard normal quantile (relative error about 1e-9). */
function normalQuantile(p: number): number {
  const a = [-39.69683028665376, 220.9460984245205, -275.9285104469687, 138.357751867269, -30.66479806614716, 2.506628277459239];
  const b = [-54.47609879822406, 161.5858368580409, -155.6989798598866, 66.80131188771972, -13.28068155288572];
  const c = [-0.007784894002430293, -0.3223964580411365, -2.400758277161838, -2.549732539343734, 4.374664141464968, 2.938163982698783];
  const d = [0.007784695709041462, 0.3224671290700398, 2.445134137142996, 3.754408661907416];
  if (p < 0.02425) {
    const q = Math.sqrt(-2 * Math.log(p));
    return (((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1);
  }
  if (p > 1 - 0.02425) return -normalQuantile(1 - p);
  const q = p - 0.5;
  const r = q * q;
  return ((((((a[0] * r + a[1]) * r + a[2]) * r + a[3]) * r + a[4]) * r + a[5]) * q) / (((((b[0] * r + b[1]) * r + b[2]) * r + b[3]) * r + b[4]) * r + 1);
}

/**
 * `length` deterministic standard normal samples for `seed`: a seeded mulberry32 stream mapped through a
 * 4096-step quantile table with linear interpolation (tails end near 3.5 sigma). Fast enough for one sample per
 * pixel and channel. Allocates.
 */
export function gaussianNoise(length: number, seed: number): Float32Array {
  if (!normalTable) {
    normalTable = new Float32Array(NORMAL_STEPS + 1);
    for (let i = 0; i <= NORMAL_STEPS; i++) normalTable[i] = normalQuantile((i + 0.5) / (NORMAL_STEPS + 1));
  }
  const table = normalTable;
  const out = new Float32Array(Math.max(0, Math.floor(length)));
  // mulberry32, inlined for speed
  let state = (Math.floor(seed) ^ 0x2545f491) >>> 0;
  for (let i = 0; i < out.length; i++) {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    const position = (((t ^ (t >>> 14)) >>> 0) / 4294967296) * NORMAL_STEPS;
    const index = position | 0;
    out[i] = table[index] + (table[index + 1] - table[index]) * (position - index);
  }
  return out;
}

/** Error-diffusion kernel. */
export type DiffusionKernel = "floyd-steinberg" | "atkinson" | "jarvis-judice-ninke" | "sierra-lite";

/** Taps `[dx, dy, weight]`; dx mirrors on reversed rows. Atkinson diffuses only 6/8 of the error, by design. */
const KERNELS: Record<DiffusionKernel, readonly (readonly [number, number, number])[]> = {
  "floyd-steinberg": [
    [1, 0, 7 / 16],
    [-1, 1, 3 / 16],
    [0, 1, 5 / 16],
    [1, 1, 1 / 16],
  ],
  atkinson: [
    [1, 0, 1 / 8],
    [2, 0, 1 / 8],
    [-1, 1, 1 / 8],
    [0, 1, 1 / 8],
    [1, 1, 1 / 8],
    [0, 2, 1 / 8],
  ],
  "jarvis-judice-ninke": [
    [1, 0, 7 / 48],
    [2, 0, 5 / 48],
    [-2, 1, 3 / 48],
    [-1, 1, 5 / 48],
    [0, 1, 7 / 48],
    [1, 1, 5 / 48],
    [2, 1, 3 / 48],
    [-2, 2, 1 / 48],
    [-1, 2, 3 / 48],
    [0, 2, 5 / 48],
    [1, 2, 3 / 48],
    [2, 2, 1 / 48],
  ],
  "sierra-lite": [
    [1, 0, 2 / 4],
    [-1, 1, 1 / 4],
    [0, 1, 1 / 4],
  ],
};

/** A resumable error-diffusion run. */
export interface ErrorDiffusion {
  /** Level index per pixel (0 to `levels - 1`), valid for rows before `row`. Level value = index / (levels - 1). */
  readonly output: Uint8Array;
  readonly width: number;
  readonly height: number;
  readonly levels: number;
  /** The next row to process (the real serpentine order: odd rows run right to left). */
  readonly row: number;
  /** Whether every row is done. */
  readonly done: boolean;
  /** Processes up to `rows` rows and returns how many it did. */
  step(rows: number): number;
}

/**
 * Error diffusion of `luma` (0 to 1, in the space you want the average to hold, usually linear) into `levels`
 * levels: `round(v x (levels - 1))`. Default Floyd-Steinberg, 2 levels, serpentine. The input is copied.
 */
export function createErrorDiffusion(
  luma: Float32Array,
  width: number,
  height: number,
  options: { kernel?: DiffusionKernel; levels?: number; serpentine?: boolean } = {},
): ErrorDiffusion {
  const { kernel = "floyd-steinberg", serpentine = true } = options;
  const levels = clamp(Math.round(options.levels ?? 2), 2, 256);
  const top = levels - 1;
  const buffer = new Float32Array(width * height);
  buffer.set(luma.subarray(0, width * height));
  const output = new Uint8Array(width * height);
  const taps = KERNELS[kernel];
  let row = 0;
  return {
    output,
    width,
    height,
    levels,
    get row() {
      return row;
    },
    get done() {
      return row >= height;
    },
    step(rows: number) {
      const end = Math.min(height, row + Math.max(0, Math.floor(rows)));
      const processed = end - row;
      for (; row < end; row++) {
        const reverse = serpentine && (row & 1) === 1;
        for (let i = 0; i < width; i++) {
          const x = reverse ? width - 1 - i : i;
          const index = row * width + x;
          const value = buffer[index];
          const level = value > 0 ? (value < 1 ? Math.round(value * top) : top) : 0;
          output[index] = level;
          const error = value - level / top;
          if (error === 0) continue;
          for (const [dx, dy, weight] of taps) {
            const tx = reverse ? x - dx : x + dx;
            const ty = row + dy;
            if (tx < 0 || tx >= width || ty >= height) continue;
            buffer[ty * width + tx] += error * weight;
          }
        }
      }
      return processed;
    },
  };
}

/* Lines and contours ------------------------------------------------------------------------------------- */

/** A polyline as flat `x, y` pairs. Closed lines do not repeat their first point. */
export type Polyline = Float32Array;

function segmentDistanceSquared(px: number, py: number, ax: number, ay: number, bx: number, by: number) {
  const dx = bx - ax;
  const dy = by - ay;
  const lengthSquared = dx * dx + dy * dy;
  const t = lengthSquared > 0 ? clamp01(((px - ax) * dx + (py - ay) * dy) / lengthSquared) : 0;
  const ex = ax + dx * t - px;
  const ey = ay + dy * t - py;
  return ex * ex + ey * ey;
}

/** Marks the points Ramer-Douglas-Peucker keeps between `first` and `last` (indices modulo `count`). */
function markKept(points: Polyline, count: number, first: number, last: number, toleranceSquared: number, keep: Uint8Array) {
  const stack = new Int32Array(count * 2 + 8);
  let top = 0;
  stack[top++] = first;
  stack[top++] = last;
  keep[first % count] = 1;
  keep[last % count] = 1;
  while (top > 0) {
    const end = stack[--top];
    const start = stack[--top];
    const a = (start % count) * 2;
    const b = (end % count) * 2;
    let worst = -1;
    let worstDistance = toleranceSquared;
    for (let i = start + 1; i < end; i++) {
      const p = (i % count) * 2;
      const distance = segmentDistanceSquared(points[p], points[p + 1], points[a], points[a + 1], points[b], points[b + 1]);
      if (distance > worstDistance) {
        worstDistance = distance;
        worst = i;
      }
    }
    if (worst >= 0 && top + 4 <= stack.length) {
      keep[worst % count] = 1;
      stack[top++] = start;
      stack[top++] = worst;
      stack[top++] = worst;
      stack[top++] = end;
    }
  }
}

/** Ramer-Douglas-Peucker simplification: drops points closer than `tolerance` to the simplified line. */
export function simplifyPolyline(points: Polyline, tolerance: number, closed: boolean): Polyline {
  const count = Math.floor(points.length / 2);
  if (count <= 2 || !(tolerance > 0)) return points.slice(0, count * 2);
  const keep = new Uint8Array(count);
  const toleranceSquared = tolerance * tolerance;
  if (closed) {
    let far = 0;
    let farDistance = -1;
    for (let i = 1; i < count; i++) {
      const distance = (points[i * 2] - points[0]) ** 2 + (points[i * 2 + 1] - points[1]) ** 2;
      if (distance > farDistance) {
        farDistance = distance;
        far = i;
      }
    }
    markKept(points, count, 0, far, toleranceSquared, keep);
    markKept(points, count, far, count, toleranceSquared, keep);
  } else {
    markKept(points, count, 0, count - 1, toleranceSquared, keep);
  }
  let kept = 0;
  for (let i = 0; i < count; i++) kept += keep[i];
  const out = new Float32Array(kept * 2);
  let o = 0;
  for (let i = 0; i < count; i++) {
    if (!keep[i]) continue;
    out[o++] = points[i * 2];
    out[o++] = points[i * 2 + 1];
  }
  return out;
}

/** Chaikin corner cutting, `iterations` times (each roughly doubles the points). Open lines keep their endpoints. */
export function smoothPolyline(points: Polyline, iterations: number, closed: boolean): Polyline {
  let current = points.slice(0, Math.floor(points.length / 2) * 2);
  for (let iteration = 0; iteration < iterations; iteration++) {
    const count = current.length / 2;
    if (count < 3) break;
    const out = new Float32Array(closed ? count * 4 : (count - 1) * 4);
    let o = 0;
    const cut = (from: number, to: number, t: number) => {
      out[o++] = current[from * 2] + (current[to * 2] - current[from * 2]) * t;
      out[o++] = current[from * 2 + 1] + (current[to * 2 + 1] - current[from * 2 + 1]) * t;
    };
    if (closed) {
      for (let i = 0; i < count; i++) {
        const next = (i + 1) % count;
        cut(i, next, 0.25);
        cut(i, next, 0.75);
      }
    } else {
      out[o++] = current[0];
      out[o++] = current[1];
      for (let i = 0; i < count - 1; i++) {
        if (i > 0) cut(i, i + 1, 0.25);
        if (i < count - 2) cut(i, i + 1, 0.75);
      }
      out[o++] = current[(count - 1) * 2];
      out[o++] = current[(count - 1) * 2 + 1];
    }
    current = out.slice(0, o);
  }
  return current;
}

/** A chained contour in field pixel units (sample centres at +0.5) with its length (closing segment included). */
export interface IsoLine {
  readonly points: Polyline;
  readonly closed: boolean;
  readonly length: number;
}

/**
 * Pairs of cell edges crossed by the contour, per marching-squares case (corners tl 8, tr 4, br 2, bl 1; edges
 * top 0, right 1, bottom 2, left 3). Saddles 5 and 10 are resolved separately.
 */
const CASE_SEGMENTS: readonly (readonly number[])[] = [
  [],
  [3, 2],
  [2, 1],
  [3, 1],
  [0, 1],
  [],
  [0, 2],
  [3, 0],
  [3, 0],
  [0, 2],
  [],
  [0, 1],
  [3, 1],
  [2, 1],
  [3, 2],
  [],
];

/**
 * Contours of `field` at `level` (inside is `>= level`) by marching squares with linear interpolation; saddles are
 * decided by the cell-centre average and segments are chained into polylines through an edge index. Points are in
 * field pixels with sample centres at +0.5, so `x * cssWidth / width` maps to CSS px. Lines that reach the border
 * stay open. Allocates; recompute only when the field changes.
 */
export function isoLines(field: Float32Array, width: number, height: number, level: number): IsoLine[] {
  if (width < 2 || height < 2) return [];
  const horizontalEdges = (width - 1) * height;
  const edgeCount = horizontalEdges + width * (height - 1);
  const edgeX = new Float32Array(edgeCount);
  const edgeY = new Float32Array(edgeCount);
  const crossed = new Uint8Array(edgeCount);
  const segmentsA: number[] = [];
  const segmentsB: number[] = [];

  const edgeId = (cx: number, cy: number, side: number) => {
    switch (side) {
      case 0:
        return cy * (width - 1) + cx;
      case 2:
        return (cy + 1) * (width - 1) + cx;
      case 3:
        return horizontalEdges + cy * width + cx;
      default:
        return horizontalEdges + cy * width + cx + 1;
    }
  };
  const crossing = (id: number) => {
    if (crossed[id]) return;
    crossed[id] = 1;
    if (id < horizontalEdges) {
      const y = Math.floor(id / (width - 1));
      const x = id - y * (width - 1);
      const a = field[y * width + x];
      const b = field[y * width + x + 1];
      edgeX[id] = x + clamp01((level - a) / (b - a)) + 0.5;
      edgeY[id] = y + 0.5;
    } else {
      const local = id - horizontalEdges;
      const y = Math.floor(local / width);
      const x = local - y * width;
      const a = field[y * width + x];
      const b = field[(y + 1) * width + x];
      edgeX[id] = x + 0.5;
      edgeY[id] = y + clamp01((level - a) / (b - a)) + 0.5;
    }
  };
  const addSegment = (cx: number, cy: number, from: number, to: number) => {
    const a = edgeId(cx, cy, from);
    const b = edgeId(cx, cy, to);
    crossing(a);
    crossing(b);
    segmentsA.push(a);
    segmentsB.push(b);
  };

  for (let cy = 0; cy < height - 1; cy++) {
    for (let cx = 0; cx < width - 1; cx++) {
      const tl = field[cy * width + cx];
      const tr = field[cy * width + cx + 1];
      const br = field[(cy + 1) * width + cx + 1];
      const bl = field[(cy + 1) * width + cx];
      const index = (tl >= level ? 8 : 0) | (tr >= level ? 4 : 0) | (br >= level ? 2 : 0) | (bl >= level ? 1 : 0);
      if (index === 0 || index === 15) continue;
      if (index === 5 || index === 10) {
        const centreInside = (tl + tr + br + bl) / 4 >= level;
        // inside corners joined through the centre isolate the outside corners, and the other way round
        const isolateTopLeftAndBottomRight = (index === 5) === centreInside;
        if (isolateTopLeftAndBottomRight) {
          addSegment(cx, cy, 3, 0);
          addSegment(cx, cy, 2, 1);
        } else {
          addSegment(cx, cy, 0, 1);
          addSegment(cx, cy, 3, 2);
        }
        continue;
      }
      const sides = CASE_SEGMENTS[index];
      addSegment(cx, cy, sides[0], sides[1]);
    }
  }

  const segmentCount = segmentsA.length;
  // each crossed edge joins at most two segments
  const edgeFirst = new Int32Array(edgeCount).fill(-1);
  const edgeSecond = new Int32Array(edgeCount).fill(-1);
  for (let s = 0; s < segmentCount; s++) {
    for (const id of [segmentsA[s], segmentsB[s]]) {
      if (edgeFirst[id] < 0) edgeFirst[id] = s;
      else edgeSecond[id] = s;
    }
  }
  const visited = new Uint8Array(segmentCount);
  const otherEnd = (s: number, id: number) => (segmentsA[s] === id ? segmentsB[s] : segmentsA[s]);
  const nextSegment = (id: number, from: number) => {
    const first = edgeFirst[id];
    const second = edgeSecond[id];
    const candidate = first === from ? second : first;
    return candidate >= 0 && !visited[candidate] ? candidate : -1;
  };

  const lines: IsoLine[] = [];
  for (let s = 0; s < segmentCount; s++) {
    if (visited[s]) continue;
    visited[s] = 1;
    const forward: number[] = [segmentsA[s], segmentsB[s]];
    let closed = false;
    let edge = segmentsB[s];
    let previous = s;
    for (;;) {
      const next = nextSegment(edge, previous);
      if (next < 0) {
        const first = edgeFirst[edge] === previous ? edgeSecond[edge] : edgeFirst[edge];
        if (first === s) closed = true;
        break;
      }
      visited[next] = 1;
      edge = otherEnd(next, edge);
      previous = next;
      if (edge === segmentsA[s]) {
        closed = true;
        break;
      }
      forward.push(edge);
    }
    const backward: number[] = [];
    if (!closed) {
      edge = segmentsA[s];
      previous = s;
      for (;;) {
        const next = nextSegment(edge, previous);
        if (next < 0) break;
        visited[next] = 1;
        edge = otherEnd(next, edge);
        previous = next;
        backward.push(edge);
      }
    }
    const ids = backward.reverse().concat(forward);
    const points = new Float32Array(ids.length * 2);
    let length = 0;
    for (let i = 0; i < ids.length; i++) {
      points[i * 2] = edgeX[ids[i]];
      points[i * 2 + 1] = edgeY[ids[i]];
      if (i > 0) length += Math.hypot(points[i * 2] - points[i * 2 - 2], points[i * 2 + 1] - points[i * 2 - 1]);
    }
    if (closed && ids.length > 2) length += Math.hypot(points[0] - points[ids.length * 2 - 2], points[1] - points[ids.length * 2 - 1]);
    lines.push({ points, closed: closed && ids.length > 2, length });
  }
  return lines;
}

/** Adds `drawn` (0 to 1) of a line to the current path, scaled and offset. */
function traceLine(context: CanvasRenderingContext2D, line: IsoLine, scale: number, offsetX: number, offsetY: number, drawn: number) {
  const { points, closed } = line;
  const count = points.length / 2;
  if (count < 2) return;
  context.moveTo(points[0] * scale + offsetX, points[1] * scale + offsetY);
  if (drawn >= 1) {
    for (let i = 1; i < count; i++) context.lineTo(points[i * 2] * scale + offsetX, points[i * 2 + 1] * scale + offsetY);
    if (closed) context.closePath();
    return;
  }
  let remaining = line.length * drawn;
  const segments = closed ? count : count - 1;
  for (let i = 1; i <= segments && remaining > 0; i++) {
    const a = (i - 1) * 2;
    const b = (i % count) * 2;
    const length = Math.hypot(points[b] - points[a], points[b + 1] - points[a + 1]);
    const t = length > remaining ? remaining / length : 1;
    context.lineTo((points[a] + (points[b] - points[a]) * t) * scale + offsetX, (points[a + 1] + (points[b + 1] - points[a + 1]) * t) * scale + offsetY);
    remaining -= length;
  }
}

/** Options of `drawMarchingAnts`. */
export interface MarchingAntsOptions {
  /** CSS px per field pixel. */
  scale: number;
  /** Offset in CSS px. */
  offsetX?: number;
  offsetY?: number;
  /** Dash offset in CSS px; advance it by about 14 px per second to crawl. */
  phase: number;
  /** Dash and gap length in CSS px (default 4). */
  dash?: number;
  /** Line width in CSS px (default 1). */
  width?: number;
  /** Dash colour, usually `--foreground`. */
  ink: RGB;
  /** Colour under the gaps, usually `--card`. */
  paper: RGB;
  /** Share of each line drawn, 0 to 1, for a draw-on (default 1). */
  drawn?: number;
}

/** Marching ants: a solid `paper` stroke with a dashed `ink` stroke on top, offset by `phase`. One path for all lines. */
export function drawMarchingAnts(context: CanvasRenderingContext2D, lines: readonly IsoLine[], options: MarchingAntsOptions): void {
  const { scale, offsetX = 0, offsetY = 0, phase, dash = 4, width = 1, ink, paper, drawn = 1 } = options;
  if (!(drawn > 0) || lines.length === 0) return;
  context.save();
  context.beginPath();
  for (const line of lines) traceLine(context, line, scale, offsetX, offsetY, Math.min(1, drawn));
  context.lineWidth = width;
  context.lineJoin = "round";
  context.lineCap = "butt";
  context.setLineDash([]);
  context.strokeStyle = rgba(paper);
  context.stroke();
  context.setLineDash([dash, dash]);
  context.lineDashOffset = -phase;
  context.strokeStyle = rgba(ink);
  context.stroke();
  context.restore();
}

/**
 * Chamfer 3-4 distance in pixels from the nearest pixel with `mask >= threshold` (0 on the mask). An empty mask
 * gives Infinity everywhere.
 */
export function distanceField(mask: Float32Array, width: number, height: number, threshold = 0.5): Float32Array {
  const count = width * height;
  const far = 1e9;
  const d = new Float32Array(count);
  for (let i = 0; i < count; i++) d[i] = mask[i] >= threshold ? 0 : far;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = y * width + x;
      let v = d[i];
      if (v === 0) continue;
      if (x > 0) v = Math.min(v, d[i - 1] + 3);
      if (y > 0) {
        v = Math.min(v, d[i - width] + 3);
        if (x > 0) v = Math.min(v, d[i - width - 1] + 4);
        if (x < width - 1) v = Math.min(v, d[i - width + 1] + 4);
      }
      d[i] = v;
    }
  }
  for (let y = height - 1; y >= 0; y--) {
    for (let x = width - 1; x >= 0; x--) {
      const i = y * width + x;
      let v = d[i];
      if (v === 0) continue;
      if (x < width - 1) v = Math.min(v, d[i + 1] + 3);
      if (y < height - 1) {
        v = Math.min(v, d[i + width] + 3);
        if (x < width - 1) v = Math.min(v, d[i + width + 1] + 4);
        if (x > 0) v = Math.min(v, d[i + width - 1] + 4);
      }
      d[i] = v;
    }
  }
  for (let i = 0; i < count; i++) d[i] = d[i] >= far / 2 ? Infinity : d[i] / 3;
  return d;
}

/* Canvas drawing ------------------------------------------------------------------------------------------ */

/** A reusable threshold dissolve (see `createThresholdDissolve`). */
export interface ThresholdDissolve {
  /**
   * Draws `source` scaled into `(0, 0, width, height)` of the context (CSS px; the context's transform and
   * smoothing apply), only where the tiled threshold is below `progress`. Nothing at 0, plain `drawImage` at 1.
   */
  draw(context: CanvasRenderingContext2D, source: CanvasImageSource, width: number, height: number, progress: number): void;
  /** Fills the texels that switched within the last `band` of progress (default 0.04) with `color`, for a one-time sparkle. */
  drawFront(context: CanvasRenderingContext2D, width: number, height: number, progress: number, color: RGB, options?: { band?: number; alpha?: number }): void;
  /** Releases the mask and work canvases. */
  dispose(): void;
}

/** Options of `createThresholdDissolve`. */
export interface ThresholdDissolveOptions {
  /** CSS px per mask texel (default 2). */
  cell?: number;
  /** A front mixed into the thresholds: a reveal source (`{ x: 0.5, y: 0.5 }` starts in the middle) or a field of any size. */
  field?: RevealSource | ScalarField;
  /** Share of `field` in the threshold, 0 to 1 (default 0.1). */
  fieldWeight?: number;
}

/**
 * A dissolve through a tiled threshold matrix (`bayerMatrix(8)` with tile 8, or `blueNoise(64)` with tile 64): a
 * mask canvas at `cell` CSS px per texel, composited with `destination-in` and smoothing off, so texels switch
 * crisply. Mosaic, interlace, placeholder, strokes, halftone and particles use it for the same final dissolve.
 * Canvases are created on the first draw (browser only).
 */
export function createThresholdDissolve(thresholds: Float32Array, tile: number, options: ThresholdDissolveOptions = {}): ThresholdDissolve {
  const cell = Math.max(0.5, options.cell ?? 2);
  const size = Math.max(1, Math.round(tile));
  const weight = options.field ? clamp01(options.fieldWeight ?? 0.1) : 0;
  let columns = 0;
  let rows = 0;
  let combined = new Float32Array(0);
  let mask: HTMLCanvasElement | null = null;
  let maskContext: CanvasRenderingContext2D | null = null;
  let maskImage: ImageData | null = null;
  let work: HTMLCanvasElement | null = null;
  let workContext: CanvasRenderingContext2D | null = null;
  let maskProgress = -1;

  function fieldValues(field: RevealSource | ScalarField): Float32Array {
    const values = "data" in field ? resampleField(field, columns, rows) : revealField(columns, rows, field);
    return normalizeField(values, values);
  }

  function prepare(width: number, height: number) {
    const nextColumns = Math.max(1, Math.ceil(width / cell));
    const nextRows = Math.max(1, Math.ceil(height / cell));
    if (nextColumns === columns && nextRows === rows && maskContext && maskImage) return true;
    columns = nextColumns;
    rows = nextRows;
    combined = new Float32Array(columns * rows);
    const field = options.field && weight > 0 ? fieldValues(options.field) : null;
    const length = thresholds.length || 1;
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < columns; x++) {
        const i = y * columns + x;
        const t = thresholds[((y % size) * size + (x % size)) % length] ?? 0.5;
        combined[i] = field ? t * (1 - weight) + field[i] * weight : t;
      }
    }
    mask ??= document.createElement("canvas");
    mask.width = columns;
    mask.height = rows;
    maskContext = mask.getContext("2d");
    maskImage = maskContext ? maskContext.createImageData(columns, rows) : null;
    maskProgress = -1;
    return Boolean(maskContext && maskImage);
  }

  return {
    draw(context, source, width, height, progress) {
      if (!(width > 0) || !(height > 0) || !(progress > 0)) return;
      if (progress >= 1) {
        context.drawImage(source, 0, 0, width, height);
        return;
      }
      if (!prepare(width, height) || !mask || !maskContext || !maskImage) return;
      if (progress !== maskProgress) {
        const pixels = uint32View(maskImage);
        for (let i = 0; i < combined.length; i++) pixels[i] = combined[i] < progress ? 0xffffffff : 0;
        maskContext.putImageData(maskImage, 0, 0);
        maskProgress = progress;
      }
      const transform = context.getTransform();
      const scale = Math.hypot(transform.a, transform.b) || 1;
      const workWidth = Math.max(1, Math.round(width * scale));
      const workHeight = Math.max(1, Math.round(height * scale));
      work ??= document.createElement("canvas");
      if (work.width !== workWidth || work.height !== workHeight) {
        work.width = workWidth;
        work.height = workHeight;
        workContext = work.getContext("2d");
      }
      workContext ??= work.getContext("2d");
      if (!workContext) return;
      workContext.globalCompositeOperation = "copy";
      workContext.imageSmoothingEnabled = context.imageSmoothingEnabled;
      workContext.imageSmoothingQuality = context.imageSmoothingQuality;
      workContext.drawImage(source, 0, 0, workWidth, workHeight);
      workContext.globalCompositeOperation = "destination-in";
      workContext.imageSmoothingEnabled = false;
      workContext.drawImage(mask, 0, 0, columns * cell * scale, rows * cell * scale);
      workContext.globalCompositeOperation = "source-over";
      context.drawImage(work, 0, 0, width, height);
    },
    drawFront(context, width, height, progress, color, frontOptions = {}) {
      const band = frontOptions.band ?? 0.04;
      if (!(width > 0) || !(height > 0) || !(progress > 0) || progress >= 1) return;
      prepare(width, height);
      context.save();
      context.globalAlpha *= frontOptions.alpha ?? 0.5;
      context.fillStyle = rgba(color);
      context.beginPath();
      for (let y = 0; y < rows; y++) {
        for (let x = 0; x < columns; x++) {
          const age = progress - combined[y * columns + x];
          if (age >= 0 && age < band) context.rect(x * cell, y * cell, cell, cell);
        }
      }
      context.fill();
      context.restore();
    },
    dispose() {
      if (mask) mask.width = mask.height = 0;
      if (work) work.width = work.height = 0;
      mask = null;
      work = null;
      maskContext = null;
      workContext = null;
      maskImage = null;
      columns = 0;
      rows = 0;
    },
  };
}

let bucketKeys = new Uint16Array(0);
let bucketOrder = new Uint32Array(0);
let bucketStarts = new Uint32Array(0);

/** Groups `count` items by key (0 to `buckets`) into `bucketOrder` with a counting sort; key 0 is skipped. */
function sortBuckets(count: number, buckets: number) {
  if (bucketOrder.length < count) bucketOrder = new Uint32Array(Math.max(count, bucketOrder.length * 2));
  if (bucketStarts.length < buckets + 2) bucketStarts = new Uint32Array(buckets + 2);
  bucketStarts.fill(0, 0, buckets + 2);
  for (let i = 0; i < count; i++) bucketStarts[bucketKeys[i] + 1]++;
  for (let b = 1; b <= buckets + 1; b++) bucketStarts[b] += bucketStarts[b - 1];
  for (let i = 0; i < count; i++) bucketOrder[bucketStarts[bucketKeys[i]]++] = i;
  // after the scatter, starts[b] is the end of bucket b, so bucket b spans [starts[b - 1], starts[b])
}

function ensureKeys(count: number) {
  if (bucketKeys.length < count) bucketKeys = new Uint16Array(Math.max(count, bucketKeys.length * 2));
}

/**
 * Dots as `x, y, alpha` triples (CSS px centres), quantised into `buckets` (8) alpha levels and drawn with one path
 * and one fill per level. `size` is the side (square) or diameter (circle). The context's globalAlpha multiplies.
 */
export function fillDots(
  context: CanvasRenderingContext2D,
  dots: Float32Array,
  count: number,
  size: number,
  color: RGB,
  options: { buckets?: number; shape?: "square" | "circle" } = {},
): void {
  const buckets = clamp(Math.round(options.buckets ?? 8), 1, 255);
  const shape = options.shape ?? "square";
  const n = Math.min(Math.max(0, Math.floor(count)), Math.floor(dots.length / 3));
  if (n === 0 || !(size > 0)) return;
  ensureKeys(n);
  for (let i = 0; i < n; i++) {
    const alpha = dots[i * 3 + 2];
    bucketKeys[i] = alpha > 0 ? Math.round(Math.min(1, alpha) * buckets) : 0;
  }
  sortBuckets(n, buckets);
  const half = size / 2;
  const baseAlpha = context.globalAlpha;
  context.fillStyle = rgba(color);
  for (let b = 1; b <= buckets; b++) {
    const start = bucketStarts[b - 1];
    const end = bucketStarts[b];
    if (end <= start) continue;
    context.globalAlpha = baseAlpha * (b / buckets);
    context.beginPath();
    for (let k = start; k < end; k++) {
      const i = bucketOrder[k] * 3;
      if (shape === "circle") {
        context.moveTo(dots[i] + half, dots[i + 1]);
        context.arc(dots[i], dots[i + 1], half, 0, TAU);
      } else {
        context.rect(dots[i] - half, dots[i + 1] - half, size, size);
      }
    }
    context.fill();
  }
  context.globalAlpha = baseAlpha;
}

/**
 * Dots as `x, y, radius` triples (CSS px), radii quantised to `step` (0.25 px) and drawn with one path and one fill
 * per radius: the halftone, stipple and attention lattices. Radii under `minRadius` (0.15) are skipped; squares
 * have side `2 x radius`. The context's globalAlpha multiplies `alpha`.
 */
export function fillSizedDots(
  context: CanvasRenderingContext2D,
  dots: Float32Array,
  count: number,
  color: RGB,
  options: { alpha?: number; step?: number; minRadius?: number; shape?: "square" | "circle" } = {},
): void {
  const step = Math.max(0.05, options.step ?? 0.25);
  const minRadius = options.minRadius ?? 0.15;
  const shape = options.shape ?? "circle";
  const n = Math.min(Math.max(0, Math.floor(count)), Math.floor(dots.length / 3));
  if (n === 0) return;
  ensureKeys(n);
  let buckets = 0;
  for (let i = 0; i < n; i++) {
    const radius = dots[i * 3 + 2];
    const key = radius >= minRadius ? Math.min(65535, Math.max(1, Math.round(radius / step))) : 0;
    bucketKeys[i] = key;
    if (key > buckets) buckets = key;
  }
  if (buckets === 0) return;
  sortBuckets(n, buckets);
  const baseAlpha = context.globalAlpha;
  context.globalAlpha = baseAlpha * clamp01(options.alpha ?? 1);
  context.fillStyle = rgba(color);
  for (let b = 1; b <= buckets; b++) {
    const start = bucketStarts[b - 1];
    const end = bucketStarts[b];
    if (end <= start) continue;
    const radius = b * step;
    context.beginPath();
    for (let k = start; k < end; k++) {
      const i = bucketOrder[k] * 3;
      if (shape === "circle") {
        context.moveTo(dots[i] + radius, dots[i + 1]);
        context.arc(dots[i], dots[i + 1], radius, 0, TAU);
      } else {
        context.rect(dots[i] - radius, dots[i + 1] - radius, radius * 2, radius * 2);
      }
    }
    context.fill();
  }
  context.globalAlpha = baseAlpha;
}

/* Diffusion preview ------------------------------------------------------------------------------------------ */

/** Noise schedule family. */
export type ScheduleKind = "karras" | "cosine" | "linear";

/** A sampling schedule: `steps + 1` descending sigmas ending at 0, and `alphaBar = 1 / (1 + sigma²)`. */
export interface DiffusionSchedule {
  readonly kind: ScheduleKind;
  readonly steps: number;
  readonly sigmas: Float32Array;
  readonly alphaBar: Float32Array;
}

const SIGMA_CAP = 80;
const trainingTables = new Map<"cosine" | "linear", Float64Array>();

/** Cumulative alpha over 1000 training steps: scaled-linear betas 0.00085 to 0.012, or cosine (s 0.008, betas clipped at 0.999). */
function trainingAlphaBar(kind: "cosine" | "linear") {
  const cached = trainingTables.get(kind);
  if (cached) return cached;
  const table = new Float64Array(1000);
  let product = 1;
  const cosine = (t: number) => Math.cos(((t / 1000 + 0.008) / 1.008) * (Math.PI / 2)) ** 2;
  for (let t = 0; t < 1000; t++) {
    const beta =
      kind === "linear"
        ? (Math.sqrt(0.00085) + (t / 999) * (Math.sqrt(0.012) - Math.sqrt(0.00085))) ** 2
        : Math.min(1 - cosine(t + 1) / cosine(t), 0.999);
    product *= 1 - beta;
    table[t] = product;
  }
  trainingTables.set(kind, table);
  return table;
}

/**
 * A sampling schedule as sigmas: Karras (rho 7, sigma 14.6 to 0.03), cosine (s 0.008) or scaled-linear (betas
 * 0.00085 to 0.012 over 1000 steps), the last two sampled at evenly spaced training steps from 999 down. Sigmas
 * are capped at 80.
 */
export function diffusionSchedule(steps: number, kind: ScheduleKind = "karras"): DiffusionSchedule {
  const n = Math.max(1, Math.round(steps));
  const sigmas = new Float32Array(n + 1);
  if (kind === "karras") {
    const rho = 7;
    const high = Math.pow(14.6, 1 / rho);
    const low = Math.pow(0.03, 1 / rho);
    for (let i = 0; i < n; i++) sigmas[i] = Math.pow(high + (n === 1 ? 0 : i / (n - 1)) * (low - high), rho);
  } else {
    const table = trainingAlphaBar(kind);
    for (let i = 0; i < n; i++) {
      const t = clamp(Math.round(1000 - (i * 1000) / n) - 1, 0, 999);
      sigmas[i] = Math.min(SIGMA_CAP, Math.sqrt((1 - table[t]) / table[t]));
    }
  }
  sigmas[n] = 0;
  const alphaBar = Float32Array.from(sigmas, (sigma) => 1 / (1 + sigma * sigma));
  return { kind, steps: n, sigmas, alphaBar };
}

/** Sigma at `progress` 0 (first step, most noise) to 1 (clean), interpolated in log space between steps. */
export function scheduleSigma(schedule: DiffusionSchedule, progress: number): number {
  const position = clamp01(progress) * schedule.steps;
  const index = Math.floor(position);
  if (index >= schedule.steps) return 0;
  const t = position - index;
  const a = schedule.sigmas[index];
  const b = schedule.sigmas[index + 1];
  if (b <= 0 || a <= 0) return a + (b - a) * t;
  return Math.exp(Math.log(a) + (Math.log(b) - Math.log(a)) * t);
}

/** Generation preview of a known image, from pure noise (progress 0) to the clean image (1). */
export interface DenoisePreview {
  readonly width: number;
  readonly height: number;
  readonly schedule: DiffusionSchedule;
  /** Sigma at a progress (see `scheduleSigma`). */
  sigmaAt(progress: number): number;
  /**
   * One pass: `noisy` shows x_t = x0 + sigma x eps normalised to the display range (grey noise converging on the
   * image); `predicted` shows the denoiser's guess of x0 (blur growing with sigma, residual noise, lower
   * saturation). Writes into `target` when it has the size.
   */
  render(progress: number, mode: "noisy" | "predicted", target?: ImageData): ImageData;
}

/**
 * A wide blur computed on a grid reduced by a power of two (keeping at least 1.5 px of blur there) and enlarged
 * bilinearly: the same look as `blur` for radii of a few pixels and up, at a fraction of the cost.
 */
function wideBlur(image: FloatImage, radius: number): FloatImage {
  const { width, height } = image;
  let factor = 1;
  while (factor * 2 <= radius / 1.5 && width / (factor * 2) >= 8 && height / (factor * 2) >= 8) factor *= 2;
  if (factor === 1) return blur(image, radius);
  const sw = Math.max(1, Math.round(width / factor));
  const sh = Math.max(1, Math.round(height / factor));
  const small = downsample(image, sw, sh);
  // the area average already spreads by (factor² - 1) / 12 px² per axis
  blur(small, Math.sqrt(Math.max(0, radius * radius - (factor * factor - 1) / 12)) / factor, small);
  const out = createFloatImage(width, height, 3);
  const data = small.data;
  const target = out.data;
  for (let y = 0; y < height; y++) {
    const fy = clamp(((y + 0.5) * sh) / height - 0.5, 0, sh - 1);
    const y0 = Math.floor(fy);
    const y1 = Math.min(y0 + 1, sh - 1);
    const ty = fy - y0;
    for (let x = 0; x < width; x++) {
      const fx = clamp(((x + 0.5) * sw) / width - 0.5, 0, sw - 1);
      const x0 = Math.floor(fx);
      const x1 = Math.min(x0 + 1, sw - 1);
      const tx = fx - x0;
      const a = (y0 * sw + x0) * 3;
      const b = (y0 * sw + x1) * 3;
      const c = (y1 * sw + x0) * 3;
      const d = (y1 * sw + x1) * 3;
      const o = (y * width + x) * 3;
      for (let k = 0; k < 3; k++) {
        const top = data[a + k] + (data[b + k] - data[a + k]) * tx;
        const bottom = data[c + k] + (data[d + k] - data[c + k]) * tx;
        target[o + k] = top + (bottom - top) * ty;
      }
    }
  }
  return out;
}

/**
 * An honest denoise preview of a known image: seeded gaussian noise per pixel and channel is drawn once and a blur
 * stack (radii 0, 1, 2, 4, 8, 16 x width / 320, up to `maxBlur`) is built level by level as renders first need
 * them (a few ms each at 300 x 200, wide levels on a reduced grid); each render is then one pass (about 1 ms at
 * 300 x 200). Default 30 Karras steps. The maths runs in display space, so pure noise is mid grey.
 */
export function createDenoisePreview(
  image: ImageData | FloatImage,
  options: { seed?: number; steps?: number; schedule?: ScheduleKind; maxBlur?: number } = {},
): DenoisePreview {
  const { seed = 0, steps = 30, schedule: kind = "karras" } = options;
  const linear = isFloatImage(image) ? image : toFloatImage(image, 3);
  const { width, height } = linear;
  const count = width * height;
  let colour = linear;
  if (linear.channels === 1) {
    colour = createFloatImage(width, height, 3);
    for (let i = 0; i < count; i++) colour.data[i * 3] = colour.data[i * 3 + 1] = colour.data[i * 3 + 2] = linear.data[i];
  }
  const unit = width / 320;
  const maxBlur = Math.max(0, options.maxBlur ?? 16 * unit);
  const radii: number[] = [];
  for (const base of [0, 1, 2, 4, 8, 16]) if (base * unit < maxBlur - 1e-6) radii.push(base * unit);
  radii.push(maxBlur);
  if (radii[0] !== 0) radii.unshift(0);
  const display = displayTable();
  // stack levels in display space, built on first use so the cost spreads over the frames that need them
  const levels: (Float32Array | null)[] = radii.map(() => null);
  const level = (index: number) => {
    const cached = levels[index];
    if (cached) return cached;
    const radius = radii[index];
    const blurred = radius > 0 ? wideBlur(colour, radius) : colour;
    const out = new Float32Array(count * 3);
    for (let i = 0; i < out.length; i++) out[i] = display[tableIndex(blurred.data[i])];
    levels[index] = out;
    return out;
  };
  const noise = gaussianNoise(count * 3, seed);
  const schedule = diffusionSchedule(steps, kind);
  const logMax = Math.log1p(schedule.sigmas[0]);
  const sigmaAt = (progress: number) => scheduleSigma(schedule, progress);

  return {
    width,
    height,
    schedule,
    sigmaAt,
    render(progress, mode, target) {
      const out = target && target.width === width && target.height === height ? target : new ImageData(Math.max(1, width), Math.max(1, height));
      const pixels = uint32View(out);
      const sigma = sigmaAt(progress);
      const byte = (value: number) => (value > 0 ? (value < 1 ? (value * 255 + 0.5) | 0 : 255) : 0);
      if (mode === "noisy") {
        const clean = level(0);
        const k = 1 / Math.sqrt(1 + (sigma / 0.5) ** 2);
        for (let i = 0; i < count; i++) {
          const j = i * 3;
          const r = (clean[j] + sigma * noise[j] - 0.5) * k + 0.5;
          const g = (clean[j + 1] + sigma * noise[j + 1] - 0.5) * k + 0.5;
          const b = (clean[j + 2] + sigma * noise[j + 2] - 0.5) * k + 0.5;
          pixels[i] = (0xff000000 | (byte(b) << 16) | (byte(g) << 8) | byte(r)) >>> 0;
        }
        return out;
      }
      const radius = logMax > 0 ? (maxBlur * Math.log1p(sigma)) / logMax : 0;
      let below = 0;
      while (below < radii.length - 2 && radii[below + 1] < radius) below++;
      const above = Math.min(below + 1, radii.length - 1);
      const span = radii[above] - radii[below];
      const t = span > 0 ? clamp01((radius - radii[below]) / span) : 0;
      const sharp = level(below);
      const soft = t > 0 ? level(above) : sharp;
      const residual = (0.12 * sigma) / (1 + sigma);
      const saturation = 1 / (1 + 0.35 * sigma);
      for (let i = 0; i < count; i++) {
        const j = i * 3;
        let r = sharp[j] + (soft[j] - sharp[j]) * t + residual * noise[j];
        let g = sharp[j + 1] + (soft[j + 1] - sharp[j + 1]) * t + residual * noise[j + 1];
        let b = sharp[j + 2] + (soft[j + 2] - sharp[j + 2]) * t + residual * noise[j + 2];
        const y = 0.2126 * r + 0.7152 * g + 0.0722 * b;
        r = y + (r - y) * saturation;
        g = y + (g - y) * saturation;
        b = y + (b - y) * saturation;
        pixels[i] = (0xff000000 | (byte(b) << 16) | (byte(g) << 8) | byte(r)) >>> 0;
      }
      return out;
    },
  };
}

/* SegmentedControl ---------------------------------------------------------------------------------------- */

/** An option of `SegmentedControl`. */
export interface SegmentedOption<T extends string> {
  /** The value reported by `onValueChange`. */
  readonly value: T;
  /** Visible label and accessible name. */
  readonly label: string;
  /** Shown instead of `label` when the control is narrower than its natural width (the full label stays the accessible name). */
  readonly shortLabel?: string;
  /** Makes the option unselectable; arrow keys skip it. */
  readonly disabled?: boolean;
  /** Icon before the label, sized 14 px when it is an `svg`. */
  readonly icon?: React.ReactNode;
}

/** Props of `SegmentedControl`. */
export interface SegmentedControlProps<T extends string> extends Omit<React.ComponentProps<"div">, "onChange" | "defaultValue"> {
  /** The options, in order. */
  options: readonly SegmentedOption<T>[];
  /** The selected value. Always controlled: hold it with `useControllableState` in the component. */
  value: T;
  /** Called with the option the user picks by click or arrow key. */
  onValueChange: (value: T) => void;
  /** Accessible name of the radio group. */
  label: string;
  /** `sm` (28 px, 12 px text, the default) or `md` (32 px, 12.5 px text). */
  size?: "sm" | "md";
  /** Disables every option. */
  disabled?: boolean;
}

const SEGMENT_SIZES = {
  sm: { root: "h-7 rounded-[9px]", option: "gap-1 px-2.5 text-[12px] leading-none" },
  md: { root: "h-8 rounded-[10px]", option: "gap-1.5 px-3 text-[12.5px] leading-none" },
} as const;

const SEGMENT_OPTION =
  "flex min-w-0 flex-auto items-center justify-center rounded-[6px] font-medium whitespace-nowrap select-none [&_svg]:size-3.5 [&_svg]:shrink-0";

const SEGMENT_PILL_SHADOW = "shadow-[0_1px_2px_rgba(0,0,0,.16),0_0_0_.5px_color-mix(in_srgb,var(--foreground)_12%,transparent)]";

/**
 * The collection's segmented control: a `radiogroup` of roving radios whose selection pill rides two springs, the
 * leading edge fast (k 700, damping 0.8) and the trailing edge slower (k 380, damping 0.9), so it stretches toward
 * the new option and settles. Labels recolour exactly where the pill covers them. When the control is narrower
 * than its natural width it shows each option's `shortLabel`. Arrow keys move the selection and skip disabled
 * options; Home and End jump. With reduced motion the pill jumps.
 *
 * @example
 * <SegmentedControl
 *   label="Algorithm"
 *   value={algorithm}
 *   onValueChange={setAlgorithm}
 *   options={[
 *     { value: "bayer", label: "Bayer" },
 *     { value: "floyd-steinberg", label: "Floyd-Steinberg", shortLabel: "F-S" },
 *   ]}
 * />
 */
export function SegmentedControl<T extends string>({
  options,
  value,
  onValueChange,
  label,
  size = "sm",
  disabled = false,
  className,
  ...props
}: SegmentedControlProps<T>): React.JSX.Element {
  const sizes = SEGMENT_SIZES[size];
  const selected = options.findIndex((option) => option.value === value);
  const optionsKey = options.map((option) => `${option.value}\u0001${option.label}\u0001${option.shortLabel ?? ""}`).join("\u0000");
  const isEnabled = (index: number) => !disabled && !options[index]?.disabled;
  const tabStop = selected >= 0 && isEnabled(selected) ? selected : options.findIndex((_, index) => isEnabled(index));

  const [compact, setCompact] = React.useState(false);
  const [measured, setMeasured] = React.useState(false);
  const sizerRef = React.useRef<HTMLDivElement>(null);
  const rowRef = React.useRef<HTMLDivElement>(null);
  const pillRef = React.useRef<HTMLDivElement>(null);
  const topRef = React.useRef<HTMLDivElement>(null);
  const buttons = React.useRef<(HTMLButtonElement | null)[]>([]);
  const indexRef = React.useRef(selected);
  const edges = React.useRef({
    left: { position: 0, velocity: 0 },
    right: { position: 0, velocity: 0 },
    leftTarget: 0,
    rightTarget: 0,
    direction: 1,
  });

  const loop = useAnimationLoop(rowRef, step);

  const paint = React.useCallback(() => {
    const pill = pillRef.current;
    const top = topRef.current;
    const row = rowRef.current;
    if (!pill || !top || !row) return;
    const state = edges.current;
    const left = state.left.position;
    const right = Math.max(left, state.right.position);
    const visible = indexRef.current >= 0;
    pill.style.opacity = visible ? "1" : "0";
    pill.style.width = `${(right - left).toFixed(2)}px`;
    pill.style.transform = `translateX(${(3 + left).toFixed(2)}px)`;
    top.style.clipPath = visible ? `inset(0 ${Math.max(0, row.offsetWidth - right).toFixed(2)}px 0 ${left.toFixed(2)}px round 6px)` : "inset(0 100% 0 0)";
  }, []);

  /** Aims both edges at the selected option; `snap` jumps there. */
  const measure = React.useCallback(
    (snap: boolean) => {
      const state = edges.current;
      const button = indexRef.current >= 0 ? buttons.current[indexRef.current] : null;
      if (button) {
        state.leftTarget = button.offsetLeft;
        state.rightTarget = button.offsetLeft + button.offsetWidth;
      }
      if (snap || !button) {
        state.left = { position: state.leftTarget, velocity: 0 };
        state.right = { position: state.rightTarget, velocity: 0 };
        paint();
        return;
      }
      loop.kick();
    },
    [paint, loop],
  );

  function step(_time: number, delta: number) {
    const state = edges.current;
    const dt = Math.min(0.04, delta);
    const leftLeads = state.direction < 0;
    springStep(state.left, state.leftTarget, dt, leftLeads ? 700 : 380, leftLeads ? 0.8 : 0.9);
    springStep(state.right, state.rightTarget, dt, leftLeads ? 380 : 700, leftLeads ? 0.9 : 0.8);
    const moving =
      Math.abs(state.left.position - state.leftTarget) > 0.05 ||
      Math.abs(state.right.position - state.rightTarget) > 0.05 ||
      Math.abs(state.left.velocity) + Math.abs(state.right.velocity) > 0.5;
    if (!moving) {
      state.left = { position: state.leftTarget, velocity: 0 };
      state.right = { position: state.rightTarget, velocity: 0 };
    }
    paint();
    return moving;
  }

  // the natural width decides between full and short labels; the pill snaps on every resize
  React.useEffect(() => {
    const sizer = sizerRef.current;
    const root = sizer?.parentElement;
    if (!sizer || !root) return;
    const observer = new ResizeObserver(() => {
      setCompact(sizer.offsetWidth > root.clientWidth - 6 + 0.5);
      setMeasured(true);
      measure(true);
    });
    observer.observe(root);
    observer.observe(sizer);
    return () => observer.disconnect();
  }, [measure]);

  // new options or labels snap the pill; a new selection springs it (or jumps with reduced motion)
  const previous = React.useRef<{ index: number; layout: string } | null>(null);
  React.useLayoutEffect(() => {
    const layout = `${optionsKey}\u0002${compact}\u0002${size}`;
    const last = previous.current;
    previous.current = { index: selected, layout };
    indexRef.current = selected;
    if (!last || last.layout !== layout || last.index < 0 || selected < 0) {
      measure(true);
      return;
    }
    if (last.index === selected) return;
    edges.current.direction = selected > last.index ? 1 : -1;
    measure(prefersReducedMotion());
  }, [selected, optionsKey, compact, size, measure]);

  function move(from: number, key: string) {
    const enabled = options.map((_, index) => index).filter(isEnabled);
    if (enabled.length === 0) return -1;
    const position = enabled.indexOf(from);
    switch (key) {
      case "ArrowRight":
      case "ArrowDown":
        return enabled[(position + 1) % enabled.length];
      case "ArrowLeft":
      case "ArrowUp":
        return enabled[(position - 1 + enabled.length) % enabled.length];
      case "Home":
        return enabled[0];
      case "End":
        return enabled[enabled.length - 1];
      default:
        return -1;
    }
  }

  function handleKeyDown(event: React.KeyboardEvent<HTMLButtonElement>, index: number) {
    const next = move(index, event.key);
    if (next < 0) return;
    event.preventDefault();
    buttons.current[next]?.focus();
    if (options[next].value !== value) onValueChange(options[next].value);
  }

  const text = (option: SegmentedOption<T>) => (compact && option.shortLabel ? option.shortLabel : option.label);

  return (
    <div
      data-slot="segmented-control"
      data-size={size}
      data-disabled={disabled ? "" : undefined}
      role="radiogroup"
      aria-label={label}
      aria-disabled={disabled || undefined}
      className={cn(
        "relative inline-flex max-w-full min-w-0 shrink overflow-hidden bg-muted p-[3px] align-middle shadow-[inset_0_0_0_1px_color-mix(in_srgb,var(--foreground)_6%,transparent)] data-[disabled]:opacity-50",
        sizes.root,
        className,
      )}
      {...props}
    >
      {/* full labels in the flow: the control's natural width, so it can grow back after showing short labels */}
      <div ref={sizerRef} aria-hidden="true" className="invisible flex h-full">
        {options.map((option) => (
          <span key={option.value} className={cn(SEGMENT_OPTION, sizes.option)}>
            {option.icon}
            {option.label}
          </span>
        ))}
      </div>
      <div
        ref={pillRef}
        aria-hidden="true"
        className={cn(
          "absolute top-[3px] bottom-[3px] left-0 w-0 rounded-[6px] bg-card will-change-[transform,width]",
          SEGMENT_PILL_SHADOW,
          measured ? "" : "invisible",
        )}
      />
      <div ref={rowRef} className="absolute inset-[3px] flex">
        {options.map((option, index) => {
          const checked = index === selected;
          return (
            <button
              key={option.value}
              ref={(node) => {
                buttons.current[index] = node;
              }}
              type="button"
              role="radio"
              aria-checked={checked}
              aria-label={compact && option.shortLabel ? option.label : undefined}
              tabIndex={index === tabStop ? 0 : -1}
              disabled={!isEnabled(index)}
              data-state={checked ? "checked" : "unchecked"}
              onClick={() => {
                if (!checked) onValueChange(option.value);
              }}
              onKeyDown={(event) => handleKeyDown(event, index)}
              className={cn(
                SEGMENT_OPTION,
                sizes.option,
                "cursor-pointer border-0 bg-transparent [font-family:inherit] text-muted-foreground transition-colors duration-150 outline-none hover:text-[color-mix(in_srgb,var(--foreground)_75%,var(--muted-foreground))] focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-solid focus-visible:outline-lumesec disabled:cursor-default disabled:opacity-45 disabled:hover:text-muted-foreground",
                // before the pill is measured (server render) the selected option carries its own card
                !measured && checked && cn("bg-card text-foreground", SEGMENT_PILL_SHADOW),
              )}
            >
              {option.icon}
              <span className="min-w-0 truncate">{text(option)}</span>
            </button>
          );
        })}
      </div>
      {/* the same labels in the foreground colour, clipped to the pill */}
      <div ref={topRef} aria-hidden="true" className="pointer-events-none absolute inset-[3px] flex [clip-path:inset(0_100%_0_0)]">
        {options.map((option, index) => (
          <span
            key={option.value}
            className={cn(SEGMENT_OPTION, sizes.option, "text-foreground", !isEnabled(index) && "opacity-45")}
          >
            {option.icon}
            <span className="min-w-0 truncate">{text(option)}</span>
          </span>
        ))}
      </div>
    </div>
  );
}
