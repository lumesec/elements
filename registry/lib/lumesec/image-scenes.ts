/**
 * LumeSec Elements: procedural demo scenes for the Image Generation collection.
 *
 * Eight illustrated scenes (dusk ridges, ocean horizon, glass orb, aurora, dunes, night city, lone tree,
 * ringed planet), painted analytically at any resolution and for any viewport, with depth, subject and
 * region masks from the same geometry, plus the small noise toolkit they are built from. Every `img-*`
 * component shows one of these scenes when it has no `src`, and when a `src` fails to load.
 *
 * Coordinates
 * - Scenes live in world units: one unit is the height of the canonical 3:2 frame `SCENE_FRAME`
 *   (`{ x: 0, y: 0, width: 1.5, height: 1 }`), y points down. Every scene is defined over `SCENE_WORLD`
 *   (x -1.5 to 3, y -0.75 to 1.75), so crops, other aspect ratios and outpainting show real content.
 * - A `Point` is normalised 0 to 1 across a rectangle: `SceneInfo.focal` is normalised across
 *   `SCENE_FRAME`; use `remapPoint(focal, SCENE_FRAME, viewport)` to place it in a crop.
 * - Pixel `(i, j)` of a `width` x `height` paint samples the world at the centre of its cell in
 *   `viewport`. Keep `viewport.width / viewport.height` equal to `width / height` (as `fitViewport` does),
 *   or pixels are stretched. All masks are row-major `width * height` arrays aligned with that paint:
 *   call them with the same size and options as the paint they belong to.
 * - The default viewport is `fitViewport(width / height, { focal: getScene(id).focal })`, the same for
 *   paint, depth, subject and regions.
 *
 * Determinism and variety
 * - A result depends only on the arguments: the same id, size and options give the same pixels on every
 *   device (no Math.random, no clocks, no DOM reads).
 * - `seed` (an integer of any size, five-digit seeds are fine) moves the composition by bounded amounts,
 *   so every seed is composed. `variation` 0 to 1 perturbs only secondary features (clouds, mist,
 *   windows, stars, rays), smoothly, so `{ seed, variation: 0.35 }` resembles `{ seed }` and different
 *   variation values give different children of the same parent.
 * - `time` (seconds) drifts slow features: clouds and mist, waves and glitter, aurora rays, blinking
 *   lights. Leave it at 0 for still images; nothing animates on its own.
 * - Geometry is defined in world units, so a 4x paint has the same layout with more real detail: noise
 *   octaves follow the pixel footprint (finest octave about 3 px) and `detail` 1 adds about two more,
 *   for upscaling demos. Fine features fade to their average instead of aliasing at small sizes.
 *
 * Colour: scenes shade in linear light, then apply a filmic shoulder above 0.6, 1.2% seeded grain, a 6%
 * vignette in the corners of the viewport, sRGB encoding and triangular dither. Scene colours are
 * content and never read theme tokens.
 *
 * Runtime and cost
 * - Nothing runs at import time and nothing touches the DOM. `paintScene` and `createScenePainter`
 *   construct an `ImageData`, so call those in the browser only (effects, handlers, workers); the masks
 *   and the noise functions are pure and also run on the server or in tests.
 * - Cost on a laptop CPU: about 10 to 16 ms at 240x160, 55 to 100 ms at 640x400 and 0.3 to 0.4 s at
 *   1320x880. For paints over about 100k pixels use `createScenePainter` and paint row bands across
 *   frames; masks cost about a quarter to a half of a paint.
 *
 * @example
 * const image = paintScene("lone-tree", 480, 320, { seed: 48213 });
 * const depth = sceneDepth("lone-tree", 480, 320, { seed: 48213 }); // aligned with `image`
 * const painter = createScenePainter("aurora", 1280, 720);
 * // per frame: painter.paintRows(painter.rowsPainted, painter.rowsPainted + 24) until rowsPainted === 720
 */

/* ------------------------------------------------------------------------------------------------ */
/* Types                                                                                             */
/* ------------------------------------------------------------------------------------------------ */

/** A position, normalised 0 to 1 across the frame unless stated otherwise. */
export interface Point {
  /** 0 at the left edge to 1 at the right edge. */
  x: number;
  /** 0 at the top edge to 1 at the bottom edge. */
  y: number;
}

/** A rectangle in scene world units (one unit = canonical frame height, y down). */
export interface Viewport {
  /** Left edge in world units. */
  x: number;
  /** Top edge in world units. */
  y: number;
  /** Width in world units. */
  width: number;
  /** Height in world units. */
  height: number;
}

/** Id of a procedural scene. */
export type SceneId = "dusk-ridges" | "ocean-horizon" | "glass-orb" | "aurora" | "dunes" | "night-city" | "lone-tree" | "ringed-planet";

/** Title, alt text, sample prompt, prompt-stem to region map, region names, subject flag, focal point and its depth. */
export interface SceneInfo {
  /** Scene id. */
  readonly id: SceneId;
  /** Short title in sentence case, for example "Dusk ridges". */
  readonly title: string;
  /** Alt text describing the painted image. */
  readonly alt: string;
  /** A short, plain sample prompt that describes the scene. */
  readonly prompt: string;
  /** Word stems (as produced by `wordStem`) mapped to region names, for prompt matching and attention maps. */
  readonly words: Readonly<Record<string, string>>;
  /** Region names in a stable order: the keys of `sceneRegions`. */
  readonly regions: readonly string[];
  /** Whether the scene has a separable subject (`sceneSubject` is non-zero only then). */
  readonly subject: boolean;
  /** Focal point, normalised across `SCENE_FRAME`. */
  readonly focal: Point;
  /** Depth at the focal point, 0 near to 1 far, on the scale of `sceneDepth`. */
  readonly focalDepth: number;
}

/* ------------------------------------------------------------------------------------------------ */
/* Scene metadata                                                                                    */
/* ------------------------------------------------------------------------------------------------ */

/** All eight scenes in display order (static metadata; the order is the gallery and fallback order). */
export const SCENES: readonly SceneInfo[] = [
  {
    id: "dusk-ridges",
    title: "Dusk ridges",
    alt: "Layered mountain ridges at dusk under an indigo sky, a low sun and mist in the valleys, pines on the nearest crest.",
    prompt: "Mountain ridges at dusk, low mist, warm sun",
    words: {
      mountain: "ridges",
      ridge: "ridges",
      peak: "ridges",
      range: "ridges",
      pine: "ridges",
      dusk: "sky",
      sky: "sky",
      indigo: "sky",
      evening: "sky",
      mist: "mist",
      fog: "mist",
      valley: "mist",
      low: "mist",
      sun: "sun",
      warm: "sun",
      glow: "sun",
    },
    regions: ["sky", "sun", "ridges", "mist"],
    subject: false,
    focal: { x: 0.5, y: 0.72 },
    focalDepth: 0.72,
  },
  {
    id: "ocean-horizon",
    title: "Ocean horizon",
    alt: "A calm sea at sunset with a half-set sun on the horizon, clouds lit from below and a glitter path on the water.",
    prompt: "Calm ocean at sunset, clouds lit from below, glitter path",
    words: {
      ocean: "sea",
      sea: "sea",
      water: "sea",
      wave: "sea",
      calm: "sea",
      glitter: "sea",
      path: "sea",
      sunset: "sun",
      sun: "sun",
      cloud: "clouds",
      lit: "clouds",
      below: "clouds",
      sky: "sky",
      horizon: "sky",
      violet: "sky",
      peach: "sky",
    },
    regions: ["sky", "sun", "sea", "clouds"],
    subject: false,
    focal: { x: 0.55, y: 0.6 },
    focalDepth: 0.64,
  },
  {
    id: "glass-orb",
    title: "Glass orb",
    alt: "A teal glass sphere on a warm studio backdrop with two softbox reflections, a bright caustic and a soft contact shadow.",
    prompt: "Teal glass orb on a warm studio backdrop, soft reflections",
    words: {
      glass: "orb",
      orb: "orb",
      sphere: "orb",
      ball: "orb",
      teal: "orb",
      studio: "backdrop",
      backdrop: "backdrop",
      warm: "backdrop",
      background: "backdrop",
      floor: "floor",
      shadow: "floor",
      caustic: "floor",
      reflection: "highlight",
      highlight: "highlight",
      soft: "highlight",
      softbox: "highlight",
    },
    regions: ["orb", "floor", "backdrop", "highlight"],
    subject: true,
    focal: { x: 0.5, y: 0.5 },
    focalDepth: 0.33,
  },
  {
    id: "aurora",
    title: "Aurora",
    alt: "Green and violet aurora curtains in a starry sky over snowy hills with pines, mirrored in a still lake.",
    prompt: "Aurora over snowy hills with pines, still lake",
    words: {
      aurora: "aurora",
      northern: "aurora",
      curtain: "aurora",
      green: "aurora",
      violet: "aurora",
      night: "sky",
      sky: "sky",
      star: "stars",
      snow: "forest",
      snowy: "forest",
      hill: "forest",
      pine: "forest",
      forest: "forest",
      lake: "lake",
      still: "lake",
      reflection: "lake",
    },
    regions: ["sky", "aurora", "stars", "forest", "lake"],
    subject: false,
    focal: { x: 0.5, y: 0.4 },
    focalDepth: 0.98,
  },
  {
    id: "dunes",
    title: "Dunes",
    alt: "Layered sand dunes with sharp lit crests, rippled slopes and deep shadow faces under a pale sky in low side light.",
    prompt: "Sand dunes in low side light, sharp crests, pale sky",
    words: {
      sand: "dunes",
      dune: "dunes",
      desert: "dunes",
      crest: "dunes",
      sharp: "dunes",
      ripple: "dunes",
      slope: "dunes",
      shadow: "shadows",
      shade: "shadows",
      side: "shadows",
      low: "shadows",
      light: "dunes",
      pale: "sky",
      sky: "sky",
      haze: "sky",
      heat: "sky",
    },
    regions: ["sky", "dunes", "shadows"],
    subject: false,
    focal: { x: 0.5, y: 0.6 },
    focalDepth: 0.65,
  },
  {
    id: "night-city",
    title: "Night city",
    alt: "A city skyline at night with rows of towers and lit windows in warm haze, a bridge with a row of lamps and a river reflecting the lights.",
    prompt: "City skyline at night, lit windows, river and bridge lights",
    words: {
      city: "buildings",
      skyline: "buildings",
      building: "buildings",
      tower: "buildings",
      skyscraper: "buildings",
      night: "sky",
      sky: "sky",
      haze: "sky",
      window: "windows",
      lit: "windows",
      light: "windows",
      river: "river",
      water: "river",
      reflection: "river",
      bridge: "bridge",
      lamp: "bridge",
    },
    regions: ["sky", "buildings", "windows", "river", "bridge"],
    subject: false,
    focal: { x: 0.5, y: 0.815 },
    focalDepth: 0.42,
  },
  {
    id: "lone-tree",
    title: "Lone tree",
    alt: "A broad lone tree on a meadow hill at golden hour, with lit clouds, warm rim light and a long shadow across the grass.",
    prompt: "Lone tree on a meadow hill at golden hour",
    words: {
      lone: "tree",
      tree: "tree",
      leaf: "tree",
      oak: "tree",
      canopy: "tree",
      trunk: "tree",
      meadow: "meadow",
      hill: "meadow",
      grass: "meadow",
      field: "meadow",
      shadow: "meadow",
      golden: "sky",
      hour: "sky",
      sky: "sky",
      sun: "sky",
      cloud: "clouds",
    },
    regions: ["sky", "tree", "meadow", "clouds"],
    subject: true,
    focal: { x: 0.62, y: 0.42 },
    focalDepth: 0.48,
  },
  {
    id: "ringed-planet",
    title: "Ringed planet",
    alt: "A banded gas giant with tilted rings casting a shadow on it, against a violet and teal nebula full of stars.",
    prompt: "Ringed gas giant in a violet and teal nebula",
    words: {
      ringed: "rings",
      ring: "rings",
      planet: "planet",
      gas: "planet",
      giant: "planet",
      band: "planet",
      banded: "planet",
      nebula: "nebula",
      violet: "nebula",
      teal: "nebula",
      dust: "nebula",
      space: "stars",
      star: "stars",
      galaxy: "stars",
    },
    regions: ["planet", "rings", "stars", "nebula"],
    subject: true,
    focal: { x: 0.5, y: 0.5 },
    focalDepth: 0.45,
  },
];

const SCENE_INDEX: Readonly<Record<SceneId, number>> = {
  "dusk-ridges": 0,
  "ocean-horizon": 1,
  "glass-orb": 2,
  aurora: 3,
  dunes: 4,
  "night-city": 5,
  "lone-tree": 6,
  "ringed-planet": 7,
};

/** Whether a string is a scene id, for validating untyped input. */
export function isSceneId(value: string): value is SceneId {
  return Object.prototype.hasOwnProperty.call(SCENE_INDEX, value);
}

/** Scene metadata by id. */
export function getScene(id: SceneId): SceneInfo {
  return SCENES[SCENE_INDEX[id] ?? 0];
}

/**
 * Lower-case, punctuation stripped, trailing s removed. Used by matchScene and img-attention so matching is
 * identical. Everything but a to z and 0 to 9 is dropped; one trailing "s" goes from words longer than three
 * letters that do not end in "ss" ("Ridges," gives "ridge"; "glass", "gas" and "is" stay).
 */
export function wordStem(word: string): string {
  const plain = word.toLowerCase().replace(/[^a-z0-9]/g, "");
  return plain.length > 3 && plain.endsWith("s") && !plain.endsWith("ss") ? plain.slice(0, -1) : plain;
}

/** How many scenes list each stem (title or words), built on first use. */
let stemCounts: Map<string, number> | null = null;

function stemWeight(stem: string): number {
  if (!stemCounts) {
    const counts = new Map<string, number>();
    for (const scene of SCENES) {
      const stems = new Set([...Object.keys(scene.words), ...scene.title.split(/\s+/).map(wordStem)]);
      for (const key of stems) counts.set(key, (counts.get(key) ?? 0) + 1);
    }
    stemCounts = counts;
  }
  return 1 / (stemCounts.get(stem) ?? 1);
}

/**
 * Scene whose `words` and title stems best match a prompt; `fallback` (default "dusk-ridges") when nothing
 * matches. Each distinct prompt stem scores 1 for a `words` hit and 2 for a title hit, divided by the number
 * of scenes that share the stem, so specific words ("lake") outweigh shared ones ("light"). Ties keep the
 * earlier scene in `SCENES` order.
 */
export function matchScene(prompt: string, fallback: SceneId = "dusk-ridges"): SceneId {
  const stems = new Set(prompt.split(/[\s,.;:!?/()"'-]+/).map(wordStem).filter(Boolean));
  if (!stems.size) return fallback;
  let best: SceneId = fallback;
  let bestScore = 0;
  for (const scene of SCENES) {
    const title = scene.title.split(/\s+/).map(wordStem);
    let score = 0;
    for (const stem of stems) {
      if (title.includes(stem)) score += 2 * stemWeight(stem);
      else if (Object.prototype.hasOwnProperty.call(scene.words, stem)) score += stemWeight(stem);
    }
    if (score > bestScore + 1e-9) {
      bestScore = score;
      best = scene.id;
    }
  }
  return best;
}

/* ------------------------------------------------------------------------------------------------ */
/* Frame and viewports                                                                               */
/* ------------------------------------------------------------------------------------------------ */

/** Canonical 3:2 frame `{ x: 0, y: 0, width: 1.5, height: 1 }`. Scenes are defined from x -1.5 to 3 and y -0.75 to 1.75. */
export const SCENE_FRAME: Readonly<Viewport> = Object.freeze({ x: 0, y: 0, width: 1.5, height: 1 });

/** The whole defined world `{ x: -1.5, y: -0.75, width: 4.5, height: 2.5 }`: keep viewports inside it (outpainting clamps to it). */
export const SCENE_WORLD: Readonly<Viewport> = Object.freeze({ x: -1.5, y: -0.75, width: 4.5, height: 2.5 });

/**
 * Largest viewport of `aspect` that cover-crops `frame` around `focal` (clamped to the frame); `zoom` > 1 crops
 * tighter. `aspect` is width / height (invalid values use the frame's); `focal` is normalised across `frame`
 * (default the centre); `frame` defaults to `SCENE_FRAME`. Pass `{ frame: SCENE_WORLD }` to crop from the whole
 * world instead. The result is a new object.
 */
export function fitViewport(aspect: number, options: { focal?: Point; zoom?: number; frame?: Viewport } = {}): Viewport {
  const frame = options.frame ?? SCENE_FRAME;
  const focal = options.focal ?? { x: 0.5, y: 0.5 };
  const zoom = Number.isFinite(options.zoom) ? Math.max(1, options.zoom ?? 1) : 1;
  const a = aspect > 0 && Number.isFinite(aspect) ? aspect : frame.width / frame.height;
  let width = frame.width;
  let height = width / a;
  if (height > frame.height) {
    height = frame.height;
    width = height * a;
  }
  width /= zoom;
  height /= zoom;
  const cx = frame.x + frame.width * focal.x;
  const cy = frame.y + frame.height * focal.y;
  const x = Math.min(Math.max(cx - width / 2, frame.x), frame.x + frame.width - width);
  const y = Math.min(Math.max(cy - height / 2, frame.y), frame.y + frame.height - height);
  return { x, y, width, height };
}

/** Maps a point normalised across `from` to the same world position normalised across `to` (for example a scene's focal point into a crop). */
export function remapPoint(point: Point, from: Viewport, to: Viewport): Point {
  return {
    x: (from.x + point.x * from.width - to.x) / to.width,
    y: (from.y + point.y * from.height - to.y) / to.height,
  };
}

/* ------------------------------------------------------------------------------------------------ */
/* Noise toolkit                                                                                     */
/* ------------------------------------------------------------------------------------------------ */

/** 32-bit integer hash of three integers. */
function hashInt(x: number, y: number, z: number): number {
  let h = Math.imul(x | 0, 0x27d4eb2d) ^ Math.imul(y | 0, 0x165667b1) ^ Math.imul(z | 0, 0x3c6ef372) ^ 0x9e3779b9;
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39);
  return (h ^ (h >>> 15)) >>> 0;
}

/** Hash of three integers as a float in [0, 1). */
function hash01(x: number, y: number, z: number): number {
  return hashInt(x, y, z) / 4294967296;
}

/** Final avalanche of a lattice hash (two multiplies). */
function mix32(h: number): number {
  h = Math.imul(h ^ (h >>> 16), 0x7feb352d);
  h = Math.imul(h ^ (h >>> 15), 0x846ca68b);
  return (h ^ (h >>> 16)) >>> 0;
}

/**
 * Smooth 2D value noise, quintic, 0 to 1. Lattice spacing 1; `seed` (an integer) selects an independent field.
 * Deterministic, continuous and allocation-free (about 10 ns a call), so it is safe in per-pixel loops.
 */
export function valueNoise(x: number, y: number, seed = 0): number {
  const fx = Math.floor(x);
  const fy = Math.floor(y);
  const tx = x - fx;
  const ty = y - fy;
  const ux = tx * tx * tx * (tx * (tx * 6 - 15) + 10);
  const uy = ty * ty * ty * (ty * (ty * 6 - 15) + 10);
  const s = Math.imul(seed | 0, 0x3c6ef372);
  const ax = Math.imul(fx, 0x27d4eb2d);
  const x0 = ax ^ s;
  const x1 = (ax + 0x27d4eb2d) ^ s;
  const y0 = Math.imul(fy, 0x165667b1);
  const y1 = y0 + 0x165667b1;
  const a = mix32(x0 ^ y0);
  const b = mix32(x1 ^ y0);
  const c = mix32(x0 ^ y1);
  const d = mix32(x1 ^ y1);
  const ab = a + (b - a) * ux;
  const cd = c + (d - c) * ux;
  return (ab + (cd - ab) * uy) * 2.3283064365386963e-10;
}

/** Smooth 1D value noise, 0 to 1. */
function noise1(x: number, seed: number): number {
  const fx = Math.floor(x);
  const t = x - fx;
  const u = t * t * t * (t * (t * 6 - 15) + 10);
  const s = Math.imul(seed | 0, 0x3c6ef372) ^ 0x51ed270b;
  const ax = Math.imul(fx, 0x27d4eb2d);
  const a = mix32(ax ^ s);
  const b = mix32((ax + 0x27d4eb2d) ^ s);
  return (a + (b - a) * u) * 2.3283064365386963e-10;
}

/**
 * Fractal value noise 0 to 1 (4 octaves default), mean 0.5. Each octave doubles the frequency, halves the
 * amplitude and rotates the lattice, so there are no axis-aligned seams. Fractional `octaves` fade the last
 * octave in, so detail can follow resolution smoothly; 0 octaves returns 0.5. `seed` as in `valueNoise`.
 */
export function fbm(x: number, y: number, octaves = 4, seed = 0): number {
  let sum = 0;
  let norm = 0;
  let amp = 0.5;
  let px = x;
  let py = y;
  const count = Math.ceil(Math.max(0, octaves));
  for (let i = 0; i < count; i++) {
    const weight = i < count - 1 ? amp : amp * (octaves - (count - 1));
    sum += weight * valueNoise(px, py, seed + i * 1013);
    norm += weight;
    const nx = 1.6 * px - 1.2 * py + 17.3;
    py = 1.2 * px + 1.6 * py - 8.9;
    px = nx;
    amp *= 0.5;
  }
  return norm > 0 ? sum / norm : 0.5;
}

/** 1D fractal noise 0 to 1, fractional octaves as in `fbm`. */
function fbm1(x: number, octaves: number, seed: number, gain = 0.5): number {
  let sum = 0;
  let norm = 0;
  let amp = 0.5;
  let f = 1;
  const count = Math.ceil(Math.max(0, octaves));
  for (let i = 0; i < count; i++) {
    const weight = i < count - 1 ? amp : amp * (octaves - (count - 1));
    sum += weight * noise1(x * f + i * 31.7, seed + i * 977);
    norm += weight;
    amp *= gain;
    f *= 2.03;
  }
  return norm > 0 ? sum / norm : 0.5;
}

/** Seeded PRNG in [0, 1). `seed` is taken as an unsigned 32-bit integer; the same seed gives the same sequence. */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/* ------------------------------------------------------------------------------------------------ */
/* Shading toolkit (internal)                                                                        */
/* ------------------------------------------------------------------------------------------------ */

type V3 = readonly [number, number, number];

const sat = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);

function sstep(a: number, b: number, v: number): number {
  const t = sat((v - a) / (b - a));
  return t * t * (3 - 2 * t);
}

function srgbChannelToLinear(byte: number): number {
  const v = byte / 255;
  return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
}

/** Linear-light colour from 0xRRGGBB. */
function lin(hex: number): V3 {
  return [srgbChannelToLinear((hex >> 16) & 255), srgbChannelToLinear((hex >> 8) & 255), srgbChannelToLinear(hex & 255)];
}

/** A gradient lookup: linear-light colours over a domain, interpolated perceptually between stops. */
interface Ramp {
  readonly lut: Float32Array;
  readonly start: number;
  readonly scale: number;
  readonly last: number;
}

function ramp(stops: readonly (readonly [number, number])[], size = 256): Ramp {
  const start = stops[0][0];
  const end = stops[stops.length - 1][0];
  const lut = new Float32Array(size * 3);
  let k = 0;
  for (let i = 0; i < size; i++) {
    const t = start + ((end - start) * i) / (size - 1);
    while (k < stops.length - 2 && t > stops[k + 1][0]) k++;
    const [t0, c0] = stops[k];
    const [t1, c1] = stops[k + 1];
    const f = sstep(0, 1, t1 > t0 ? (t - t0) / (t1 - t0) : 0) * 0.65 + sat(t1 > t0 ? (t - t0) / (t1 - t0) : 0) * 0.35;
    for (let ch = 0; ch < 3; ch++) {
      const shift = 16 - ch * 8;
      const a = (c0 >> shift) & 255;
      const b = (c1 >> shift) & 255;
      lut[i * 3 + ch] = srgbChannelToLinear(a + (b - a) * f);
    }
  }
  return { lut, start, scale: (size - 1) / (end - start), last: size - 1 };
}

/** Per-pixel scene output. One instance is reused for every pixel. */
class Sample {
  r = 0;
  g = 0;
  b = 0;
  depth = 1;
  subject = 0;
  readonly regions = new Float32Array(8);
}

function rampSet(s: Sample, gradient: Ramp, t: number): void {
  let f = (t - gradient.start) * gradient.scale;
  if (f < 0) f = 0;
  else if (f > gradient.last) f = gradient.last;
  const i = Math.min(gradient.last - 1, f | 0);
  const u = f - i;
  const lut = gradient.lut;
  const o = i * 3;
  s.r = lut[o] + (lut[o + 3] - lut[o]) * u;
  s.g = lut[o + 1] + (lut[o + 4] - lut[o + 1]) * u;
  s.b = lut[o + 2] + (lut[o + 5] - lut[o + 2]) * u;
}

function setRgb(s: Sample, c: V3, k: number): void {
  s.r = c[0] * k;
  s.g = c[1] * k;
  s.b = c[2] * k;
}

function addRgb(s: Sample, c: V3, k: number): void {
  s.r += c[0] * k;
  s.g += c[1] * k;
  s.b += c[2] * k;
}

function mixRgb(s: Sample, c: V3, t: number): void {
  s.r += (c[0] - s.r) * t;
  s.g += (c[1] - s.g) * t;
  s.b += (c[2] - s.b) * t;
}

function mulRgb(s: Sample, k: number): void {
  s.r *= k;
  s.g *= k;
  s.b *= k;
}

/** Bits that say what a shader must compute. */
const COLOR = 1;
const DEPTH = 2;
const SUBJECT = 4;
const REGIONS = 8;

/** Evaluates the scene at a world point. `column` indexes the per-column tables of the build. */
type Shader = (x: number, y: number, column: number, s: Sample, flags: number) => void;

/** Everything a scene builder may use. */
interface SceneContext {
  readonly width: number;
  readonly height: number;
  /** The painted world rectangle. */
  readonly view: Viewport;
  /** World x at the centre of each column. */
  readonly xs: Float64Array;
  /** World size of one pixel (viewport height / pixel height). */
  readonly px: number;
  readonly time: number;
  readonly detail: number;
  /** 32-bit scene seed. */
  readonly seed: number;
  /** Composition random numbers in [0, 1): call in a fixed order. */
  readonly rand: () => number;
  /** A smooth secondary perturbation in [-1, 1] for feature `key`; 0 when `variation` is 0. */
  vary(key: number): number;
  /** Fractional fbm octaves that resolve a feature of `wavelength` world units down to about two pixels. */
  oct(wavelength: number, max?: number): number;
}

type SceneBuilder = (context: SceneContext) => Shader;

/** Sun disc, halo and glow terms at distance `d` (world units). */
function sunDisc(d: number, radius: number, px: number): number {
  return sat((radius - d) / Math.max(px, 1e-6) + 0.5);
}

/**
 * Stars on a world-space cell grid with a steep magnitude distribution (many faint, few bright).
 * Flux spreads over at least one pixel, so stars stay points at any resolution and fainter ones
 * appear as the paint gets larger. One hash per pixel.
 */
function starField(x: number, y: number, px: number, seed: number, density: number, time: number): number {
  const gx = x * 50;
  const gy = y * 50;
  const cx = Math.floor(gx);
  const cy = Math.floor(gy);
  const h = hashInt(cx, cy, seed);
  if ((h & 0xffff) * 0.0000152587890625 >= density) return 0;
  const dx = (gx - cx - 0.2 - ((h >>> 16) & 0xff) * 0.00235294) * 0.02;
  const dy = (gy - cy - 0.2 - (h >>> 24) * 0.00235294) * 0.02;
  const d2 = dx * dx + dy * dy;
  const m = mix32(h ^ 0x5bd1e995) * 2.3283064365386963e-10;
  const bright = m > 0.86;
  if (d2 > (bright ? 0.0001 : 0.0000144)) return 0;
  const sigma = px * 0.6 > 0.0007 ? px * 0.6 : 0.0007;
  const q = d2 / (2 * sigma * sigma);
  const m2 = m * m;
  const m4 = m2 * m2;
  const mag = 0.035 + 2.8 * m4 * m4;
  const spread = Math.pow(0.0007 / sigma, 1.2);
  const twinkle = time === 0 ? 1 : 1 + 0.22 * Math.sin(time * (0.7 + 2.3 * m) + m * 61);
  return mag * twinkle * ((q < 9 ? spread * Math.exp(-q) : 0) + (bright ? 0.014 * Math.exp(-Math.sqrt(d2) / 0.005) : 0));
}

/**
 * A smooth field sampled every few pixels over the viewport (with a margin) and read back bilinearly.
 * Grid rows are filled on demand, so a painter that works top-down spreads the cost over its bands.
 */
class CoarseField {
  readonly data: Float32Array;
  readonly channels: number;
  readonly cols: number;
  readonly rows: number;
  readonly x0: number;
  readonly y0: number;
  readonly spacing: number;
  readonly inv: number;
  /** Channels of the last `sample`. */
  readonly out: Float32Array;
  private filled = 0;
  private readonly fill: (x: number, y: number, out: Float32Array, offset: number) => void;

  constructor(c: SceneContext, step: number, channels: number, fill: (x: number, y: number, out: Float32Array, offset: number) => void) {
    this.spacing = c.px * step;
    const pad = this.spacing * 2;
    this.channels = channels;
    this.x0 = c.view.x - pad;
    this.y0 = c.view.y - pad;
    this.cols = Math.ceil((c.view.width + pad * 2) / this.spacing) + 2;
    this.rows = Math.ceil((c.view.height + pad * 2) / this.spacing) + 2;
    this.inv = 1 / this.spacing;
    this.data = new Float32Array(this.cols * this.rows * channels);
    this.out = new Float32Array(channels);
    this.fill = fill;
  }

  private fillTo(row: number): void {
    const end = Math.min(this.rows, row + 1);
    for (let j = this.filled; j < end; j++) {
      for (let i = 0; i < this.cols; i++) this.fill(this.x0 + i * this.spacing, this.y0 + j * this.spacing, this.data, (j * this.cols + i) * this.channels);
    }
    if (end > this.filled) this.filled = end;
  }

  /** Bilinear sample at a world point (clamped to the grid) into `out`; returns channel 0. */
  sample(x: number, y: number): number {
    let fx = (x - this.x0) * this.inv;
    let fy = (y - this.y0) * this.inv;
    const maxX = this.cols - 1.001;
    const maxY = this.rows - 1.001;
    fx = fx < 0 ? 0 : fx > maxX ? maxX : fx;
    fy = fy < 0 ? 0 : fy > maxY ? maxY : fy;
    const i = fx | 0;
    const j = fy | 0;
    if (j + 1 >= this.filled) this.fillTo(j + 1);
    const u = fx - i;
    const v = fy - j;
    const ch = this.channels;
    const d = this.data;
    const o00 = (j * this.cols + i) * ch;
    const o01 = o00 + ch;
    const o10 = o00 + this.cols * ch;
    const o11 = o10 + ch;
    for (let k = 0; k < ch; k++) {
      const top = d[o00 + k] + (d[o01 + k] - d[o00 + k]) * u;
      const bottom = d[o10 + k] + (d[o11 + k] - d[o10 + k]) * u;
      this.out[k] = top + (bottom - top) * v;
    }
    return this.out[0];
  }
}

/** Coverage of a tiered pine silhouette with its tip at (cx, top). */
function pineCoverage(x: number, y: number, cx: number, top: number, height: number, halfWidth: number, px: number): number {
  const dy = y - top;
  if (dy < -px || dy > height * 1.4) return 0;
  const t = dy / height;
  const tier = t * 5.2 + 0.35;
  const frac = tier - Math.floor(tier);
  const w = halfWidth * Math.min(1, Math.max(0, t)) * (0.6 + 0.4 * frac) + px * 0.15;
  return sat((w - Math.abs(x - cx)) / px + 0.5) * sat(dy / px + 0.5);
}

/* ------------------------------------------------------------------------------------------------ */
/* Scene 1: dusk ridges                                                                              */
/* ------------------------------------------------------------------------------------------------ */

const duskRidges: SceneBuilder = (c) => {
  const { width, px, rand, xs } = c;
  const LAYERS = 5;
  const sunX = 0.5 + rand() * 0.6;
  const sunY = 0.535 + rand() * 0.04;
  const sunR = 0.026;
  const ridgeSeed = (rand() * 0x7fffffff) | 0;
  const base = [0.605, 0.665, 0.74, 0.83, 0.95];
  const amp = [0.07, 0.09, 0.11, 0.13, 0.16];
  const wave = [0.36, 0.44, 0.56, 0.74, 1.0];
  const shift: number[] = [];
  for (let k = 0; k < LAYERS; k++) {
    shift.push(rand() * 64);
    base[k] += (rand() - 0.5) * 0.024;
  }
  const mistShift = c.vary(2) * 0.9 + c.time * 0.008;
  const cloudShift = c.vary(3) * 1.4 + c.time * 0.005;
  const cloudCover = 0.55 - c.vary(4) * 0.05;
  const starSeed = ridgeSeed + 7 + Math.round(c.vary(5) * 50);

  const sky = ramp([
    [-0.75, 0x070a20],
    [-0.25, 0x0e1236],
    [0.05, 0x1f2459],
    [0.22, 0x403a77],
    [0.36, 0x845283],
    [0.46, 0xcf7480],
    [0.54, 0xf59d7b],
    [0.6, 0xffc493],
    [0.75, 0xffdcae],
  ]);
  const layerColor = [lin(0xd08a90), lin(0xa16b8c), lin(0x6f4f80), lin(0x41365e), lin(0x1b1730)];
  const layerDepth = [0.93, 0.85, 0.73, 0.58, 0.4];
  const mistAmount = [0.62, 0.66, 0.62, 0.48, 0];
  const mistDepth = [0.045, 0.06, 0.085, 0.11, 1];
  const rimAmount = [0.75, 0.5, 0.34, 0.24, 0.2];
  const mistWarm = lin(0xffc8a6);
  const mistCool = lin(0xe6a9b2);
  const rimColor = lin(0xffbd85);
  const sunColor = lin(0xffe7bf);
  const haloColor = lin(0xffb27a);
  const glowColor = lin(0xff8a5c);
  const cloudLit = lin(0xffb39b);
  const cloudDim = lin(0x8d6a9e);
  const starColor = lin(0xdde4ff);

  const ridgeOct = wave.map((w) => c.oct(w * 0.5, 9));
  const cloudOct = c.oct(0.45, 7);
  const mistOct = c.oct(0.2, 6);
  const forestOct = c.oct(0.033, 5);
  const ridge = (k: number, x: number): number => {
    const u = x / wave[k] + shift[k];
    const oct = ridgeOct[k];
    const count = Math.ceil(oct);
    let h = 0;
    let norm = 0;
    let a = 0.5;
    let f = 1;
    for (let q = 0; q < count; q++) {
      const weight = q < count - 1 ? a : a * (oct - (count - 1));
      const v = noise1(u * f + q * 13.1, ridgeSeed + k * 131 + q * 17);
      const r = 1 - Math.abs(2 * v - 1);
      h += weight * r * r;
      norm += weight;
      a *= 0.47;
      f *= 2.09;
    }
    h /= norm;
    const env = noise1(u * 0.31 + 7.7, ridgeSeed + k * 29 + 5);
    return base[k] - amp[k] * (0.2 + 0.8 * h) * (0.45 + 1.1 * env);
  };

  const crest = new Float32Array(width * LAYERS);
  const edge = new Float32Array(width * LAYERS);
  for (let k = 0; k < LAYERS; k++) {
    for (let i = 0; i < width; i++) {
      const y0 = ridge(k, xs[i] - px * 0.25);
      const y1 = ridge(k, xs[i] + px * 0.25);
      const slope = (y1 - y0) / (px * 0.5);
      crest[k * width + i] = (y0 + y1) / 2;
      edge[k * width + i] = 1 / (px * Math.sqrt(1 + slope * slope));
    }
  }

  // Pines on the two nearest crests: up to three candidates per column and layer.
  const pineCell = [0.0105, 0.0155];
  const pineHeight = [0.019, 0.036];
  const pineFill = [0.55, 0.8];
  const pines = new Float32Array(width * 2 * 3 * 4);
  let pineMax = 0;
  for (let p = 0; p < 2; p++) {
    const k = 3 + p;
    const cell = pineCell[p];
    for (let i = 0; i < width; i++) {
      const kc = Math.floor(xs[i] / cell);
      for (let q = 0; q < 3; q++) {
        const id = kc - 1 + q;
        const o = ((i * 2 + p) * 3 + q) * 4;
        const h = hash01(id, k, ridgeSeed);
        if (h > pineFill[p]) continue;
        const h2 = hash01(id, k + 7, ridgeSeed);
        const cx = (id + 0.15 + 0.7 * h2) * cell;
        const tall = hash01(id, k + 13, ridgeSeed);
        const height = pineHeight[p] * (0.5 + 0.75 * tall * tall);
        pines[o] = cx;
        pines[o + 1] = ridge(k, cx) - height * 0.88;
        pines[o + 2] = height;
        pines[o + 3] = height * (0.24 + 0.09 * h2);
        pineMax = Math.max(pineMax, height);
      }
    }
  }

  const skyRegionSun = { value: 0 };
  const paintSky = (x: number, y: number, s: Sample): void => {
    rampSet(s, sky, y);
    const dx = x - sunX;
    const dy = y - sunY;
    const d = Math.sqrt(dx * dx + dy * dy * 1.4);
    const glow = Math.exp(-d / 0.35);
    const halo = Math.exp(-d / 0.06);
    addRgb(s, glowColor, glow * 0.42 * sstep(-0.2, 0.55, y));
    addRgb(s, haloColor, halo * 0.95);
    const disc = sunDisc(Math.sqrt(dx * dx + dy * dy), sunR, px);
    addRgb(s, sunColor, disc * 3.6);
    skyRegionSun.value = Math.max(disc, sstep(0.25, 0.9, halo));
    if (y > -0.3 && y < 0.5) {
      const band = sstep(-0.25, 0.1, y) * (1 - sstep(0.3, 0.47, y));
      if (band > 0.001) {
        const n = fbm(x * 1.1 + cloudShift, y * 8.5 - cloudShift * 0.3, cloudOct, ridgeSeed + 40);
        const cover = sstep(cloudCover, cloudCover + 0.2, n) * band;
        if (cover > 0.001) {
          const lit = sat(glow * 1.6 + sstep(0.15, 0.45, y) * 0.5);
          const cr = cloudDim[0] + (cloudLit[0] - cloudDim[0]) * lit;
          const cg = cloudDim[1] + (cloudLit[1] - cloudDim[1]) * lit;
          const cb = cloudDim[2] + (cloudLit[2] - cloudDim[2]) * lit;
          const a = cover * 0.62;
          s.r += (cr * (0.7 + glow) - s.r) * a;
          s.g += (cg * (0.7 + glow) - s.g) * a;
          s.b += (cb * (0.7 + glow) - s.b) * a;
        }
      }
    }
    if (y < 0.32) {
      const stars = starField(x, y, px, starSeed, 0.55, c.time) * (1 - sstep(-0.05, 0.32, y));
      if (stars > 0.0005) addRgb(s, starColor, stars);
    }
  };

  const layer = new Sample();
  return (x, y, i, s, flags) => {
    let remain = 1;
    let r = 0;
    let g = 0;
    let b = 0;
    let depth = 0;
    let ridges = 0;
    let mist = 0;
    for (let k = LAYERS - 1; k >= 0 && remain > 0.001; k--) {
      const top = crest[k * width + i];
      if (y < top - pineMax - px) continue;
      const dy = y - top;
      let cover = sat(dy * edge[k * width + i] + 0.5);
      if (k >= 3 && cover < 1) {
        const p = k - 3;
        for (let q = 0; q < 3; q++) {
          const o = ((i * 2 + p) * 3 + q) * 4;
          if (pines[o + 2] === 0) continue;
          const pc = pineCoverage(x, y, pines[o], pines[o + 1], pines[o + 2], pines[o + 3], px);
          if (pc > cover) cover = pc;
        }
      }
      if (cover <= 0) continue;
      const a = cover * remain;
      const below = dy > 0 ? dy : 0;
      let fog = 0;
      if (mistAmount[k] > 0) {
        fog = mistAmount[k] * sstep(-0.004, mistDepth[k], below);
        if (fog > 0.002 && flags & (COLOR | REGIONS)) {
          const wisp = fbm(x * 3.2 + mistShift + k * 3.7, y * 15 - k * 1.3, mistOct, ridgeSeed + 60 + k);
          fog *= 0.45 + 1.1 * sstep(0.3, 0.75, wisp);
          fog = sat(fog);
        }
      }
      if (flags & COLOR) {
        const col = layerColor[k];
        let shade = 1 - 0.18 * sstep(0, 0.22, below);
        if (k === LAYERS - 1 && below > 0.004) shade *= 0.88 + 0.24 * fbm(x * 30, y * 30, forestOct, ridgeSeed + 80);
        setRgb(layer, col, shade);
        const sunNear = Math.exp(-Math.abs(x - sunX) / 0.42);
        // aerial light scattered toward the sun
        addRgb(layer, glowColor, sunNear * 0.12 * (1 - k / LAYERS));
        const rimW = Math.max(0.0035, px * 0.9);
        const rim = Math.exp(-below / rimW) * (0.35 + 0.65 * sunNear) * rimAmount[k] * (dy < 0 ? 0.3 : 1);
        addRgb(layer, rimColor, rim);
        if (fog > 0) {
          const warm = sat(sunNear * 1.3);
          const mr = mistCool[0] + (mistWarm[0] - mistCool[0]) * warm;
          const mg = mistCool[1] + (mistWarm[1] - mistCool[1]) * warm;
          const mb = mistCool[2] + (mistWarm[2] - mistCool[2]) * warm;
          const dim = 0.78 - k * 0.07;
          layer.r += (mr * dim - layer.r) * fog;
          layer.g += (mg * dim - layer.g) * fog;
          layer.b += (mb * dim - layer.b) * fog;
        }
        r += layer.r * a;
        g += layer.g * a;
        b += layer.b * a;
      }
      depth += (layerDepth[k] - 0.07 * sstep(0, 0.25, below)) * a;
      ridges += a * (1 - fog);
      mist += a * fog;
      remain -= a;
    }
    let sun = 0;
    if (remain > 0.001) {
      if (flags & (COLOR | REGIONS)) paintSky(x, y, layer);
      sun = skyRegionSun.value * remain;
      r += layer.r * remain;
      g += layer.g * remain;
      b += layer.b * remain;
      depth += remain;
    }
    s.r = r;
    s.g = g;
    s.b = b;
    s.depth = depth;
    s.subject = 0;
    if (flags & REGIONS) {
      s.regions[0] = sat(remain - sun);
      s.regions[1] = sun;
      s.regions[2] = ridges;
      s.regions[3] = mist;
    }
  };
};

/* ------------------------------------------------------------------------------------------------ */
/* Scene 2: ocean horizon                                                                            */
/* ------------------------------------------------------------------------------------------------ */

const oceanHorizon: SceneBuilder = (c) => {
  const { px, rand } = c;
  const horizon = 0.52 + (rand() - 0.5) * 0.06;
  const sunX = 0.42 + rand() * 0.66;
  const sunR = 0.04;
  const sunDrop = 0.004 + rand() * 0.012;
  const waveSeed = (rand() * 0x7fffffff) | 0;
  const time = c.time;
  const cloudShiftX = c.vary(1) * 2.5 + time * 0.01;
  const cloudShiftZ = c.vary(2) * 1.5;
  const cloudCover = 0.55 - c.vary(3) * 0.05;
  const swellShift = c.vary(4) * 40;

  const skyRamp = ramp([
    [-0.02, 0xffd8a6],
    [0, 0xffd1a0],
    [0.04, 0xffb88c],
    [0.11, 0xf59487],
    [0.22, 0xc6718e],
    [0.36, 0x83558a],
    [0.58, 0x4a3a7b],
    [0.95, 0x241e50],
    [1.4, 0x131133],
  ]);
  const sunColor = lin(0xffe6bb);
  const haloColor = lin(0xffb27a);
  const glowColor = lin(0xff9068);
  const bandColor = lin(0xffc597);
  const cloudDark = lin(0x46355f);
  const cloudMid = lin(0x8d5b84);
  const cloudLit = lin(0xffa47c);
  const deep = lin(0x121332);
  const shallow = lin(0x241f4c);
  const glitter = lin(0xffe7c2);

  /** Sky gradient and sun at elevation `e` above the horizon; returns the sun mask. */
  const skyColor = (x: number, e: number, s: Sample, withDisc: boolean): number => {
    rampSet(s, skyRamp, e);
    const dx = x - sunX;
    const dy = e + sunDrop;
    const d = Math.sqrt(dx * dx + dy * dy);
    // Terms below 1e-5 are skipped: they cannot change a byte.
    const halo = d < 0.65 ? Math.exp(-d / 0.055) : 0;
    addRgb(s, glowColor, Math.exp(-d / 0.35) * 0.5);
    if (halo > 0) addRgb(s, haloColor, halo * 1.05);
    const ae = e < 0 ? -e : e;
    if (ae < 0.33) addRgb(s, bandColor, Math.exp(-ae / 0.03 - (dx < 0 ? -dx : dx) / 0.7) * 0.32);
    let disc = 0;
    if (withDisc) {
      disc = sunDisc(d, sunR, px);
      addRgb(s, sunColor, disc * 3.4);
    }
    return Math.max(disc, sstep(0.3, 0.9, halo));
  };

  /** Stretched clouds on a plane above the sea, thinning toward the horizon; `cloud.thin` is 1 at edges. */
  const cloud = { thin: 0, n: 0 };
  const cloudAt = (x: number, e: number, oct: number): number => {
    if (e < 0.012) {
      cloud.n = 0;
      return 0;
    }
    const z = 0.16 / (e + 0.015);
    const n = fbm((x - 0.75) * z * 0.7 + cloudShiftX, z * 3 + cloudShiftZ, oct, waveSeed + 3);
    cloud.thin = 1 - sstep(cloudCover, cloudCover + 0.2, n);
    cloud.n = n;
    return sstep(cloudCover - 0.02, cloudCover + 0.1, n) * sstep(0.02, 0.09, e) * (1 - sstep(0.42, 0.72, e));
  };

  // Everything that depends only on the row is computed once per row.
  const camera = 0.06;
  const row = { y: Number.NaN, e: 0, above: 0, cloudOct: 1, d: 0, gv: 0, footV: 0, waveOct: 0, fade: 0, fresnel: 0, near: 0, haze: 0, lines: 0, depth: 1 };
  const horizonColor = new Sample();
  rampSet(horizonColor, skyRamp, 0);
  const setRow = (y: number): void => {
    row.y = y;
    const e = horizon - y;
    row.e = e;
    row.above = sat(e / px + 0.5);
    row.cloudOct = c.oct((0.5 * (Math.max(e, 0.012) + 0.015)) / 0.16, 6);
    const d = Math.max(-e, px * 0.5);
    row.d = d;
    row.gv = camera / d;
    row.footV = (px * camera) / (d * d);
    row.waveOct = Math.log2(1 / 60 / (row.footV * 2.5));
    row.fade = sat(row.waveOct);
    const f1 = 1 - sat(d * 2.2);
    const f2 = f1 * f1;
    row.fresnel = 0.05 + 0.95 * f2 * f2 * f1;
    row.near = sat(d / 0.45);
    row.haze = Math.exp(-d / 0.018) * 0.6;
    const lineN = valueNoise(row.gv * 14 - time * 0.3, 0.5, waveSeed + 6);
    const lineRes = sat(1 / 14 / (row.footV * 2) - 0.5);
    row.lines = 0.18 + 0.82 * (0.5 + (sstep(0.3, 0.75, lineN) - 0.5) * lineRes);
    row.depth = 1 - 0.93 * sat(Math.pow(Math.max(0, -e) / 0.5, 0.6));
  };

  const wispOct = c.oct(1 / 95, 5);
  const tmp = new Sample();
  return (x, y, _i, s, flags) => {
    const color = (flags & COLOR) !== 0;
    const regions = (flags & REGIONS) !== 0;
    if (y !== row.y) setRow(y);
    s.subject = 0;
    const e = row.e;
    const above = row.above;
    let sun = 0;
    let clouds = 0;
    if (above > 0 && (color || regions)) {
      sun = skyColor(x, Math.max(0, e), s, true);
      // The first three octaves decide whether a cloud can be here at all.
      const broad = cloudAt(x, e, 3);
      let dens = cloud.n > cloudCover - 0.15 ? cloudAt(x, e, row.cloudOct) : 0;
      // Fine wisps, resolved down to the pixel, so large paints have real texture in the clouds.
      let wisp = 0.5;
      if (dens > 0.001) {
        // A slanted lattice so the stretched noise never lines up into bricks.
        wisp = fbm(x * 38 + y * 21 + cloudShiftX, y * 95 - x * 14, wispOct, waveSeed + 9);
        dens *= sat(0.92 + (wisp - 0.5) * 0.35);
      }
      if (dens > 0.001) {
        // Lit from below and from behind: bright undersides and thin edges, darker cores.
        const thin = cloud.thin;
        const lower = cloudAt(x, e - 0.016, 3);
        const under = sat((broad - lower) * 3);
        const sunNear = Math.exp(-Math.abs(x - sunX) / 0.5);
        const lit = sat(under * (0.7 + 0.5 * sunNear) + thin * (0.35 + 0.5 * sunNear) + sunNear * 0.2 * sstep(0.35, 0.05, e));
        const high = sstep(0.55, 0.05, e);
        tmp.r = cloudDark[0] + (cloudMid[0] - cloudDark[0]) * high;
        tmp.g = cloudDark[1] + (cloudMid[1] - cloudDark[1]) * high;
        tmp.b = cloudDark[2] + (cloudMid[2] - cloudDark[2]) * high;
        mixRgb(tmp, cloudLit, lit);
        mulRgb(tmp, (0.85 + 0.9 * sunNear * lit) * (0.93 + 0.14 * wisp));
        const a = dens * 0.94;
        s.r += (tmp.r - s.r) * a;
        s.g += (tmp.g - s.g) * a;
        s.b += (tmp.b - s.b) * a;
        clouds = dens;
        sun *= 1 - a;
      }
    }
    let glints = 0;
    if (above < 1 && (color || regions)) {
      // Waves in ground coordinates (crests long across the view), resolved down to the pixel; their
      // slopes tilt the reflected ray, and facets that catch the sun make the glitter path.
      const d = row.d;
      const gv = row.gv;
      const gu = (x - 0.75) * gv;
      const fade = row.fade;
      const slope = fade > 0 ? (fbm(gu * 22 + time * 0.05, gv * 70 - time * 0.4, Math.max(1, Math.min(4, row.waveOct)), waveSeed) - 0.5) * 2.8 * fade : 0;
      const swell = fade > 0 ? Math.sin(gu * 3 + gv * 9 + swellShift + time * 0.3) * 0.12 * fade : 0;
      const er = Math.max(0.0005, d * (1 + (slope + swell) * 1.3));
      const xr = x + slope * (0.012 + d * 0.2);
      const reflectedSun = skyColor(xr, er, tmp, false);
      const near = row.near;
      const wr = deep[0] + (shallow[0] - deep[0]) * (1 - near);
      const wg = deep[1] + (shallow[1] - deep[1]) * (1 - near);
      const wb = deep[2] + (shallow[2] - deep[2]) * (1 - near);
      const k = row.fresnel * (0.85 + 0.3 * sat(0.5 - slope));
      let r = wr + (tmp.r - wr) * k;
      let g = wg + (tmp.g - wg) * k;
      let b = wb + (tmp.b - wb) * k;
      // Glitter: sparse bright facets at three scales; each scale fades to its mean below the pixel,
      // and far away the facets blur into horizontal shimmer lines.
      const w = 0.012 + d * 0.36;
      const gx = (xr - sunX) / w;
      const column = gx * gx < 30 ? Math.exp(-gx * gx) : 0;
      let glint = 0;
      if (column > 0.004) {
        const footV = row.footV;
        const mean = 0.0559 * row.lines * 0.7;
        let sparkle = 0;
        for (let q = 0; q < 3; q++) {
          const f = 70 * (1 << q);
          const n = valueNoise(gu * f, gv * f * 3.2 - time * (0.5 + q), waveSeed + 7 + q);
          const n2 = n * n;
          const n4 = n2 * n2;
          const resolved = sat(1 / (f * 3.2) / (footV * 2) - 0.5);
          sparkle += (mean + (n4 * n4 - mean) * resolved) * (q === 0 ? 1 : 0.8);
        }
        glint = column * sparkle * (5 + 6 * (1 - near));
      }
      const bw = 0.04 + d * 0.5;
      const bx = x - sunX;
      const broad = bx * bx < bw * bw * 30 ? Math.exp(-(bx * bx) / (bw * bw)) * 0.18 * Math.exp(-d / 0.3) : 0;
      r += glitter[0] * (glint + broad);
      g += glitter[1] * (glint + broad);
      b += glitter[2] * (glint + broad);
      glints = sat(glint * 0.8 + reflectedSun * 0.3);
      // Haze where the sea meets the sky.
      const haze = row.haze;
      r += (horizonColor.r - r) * haze;
      g += (horizonColor.g - g) * haze;
      b += (horizonColor.b - b) * haze;
      if (above > 0) {
        s.r += (r - s.r) * (1 - above);
        s.g += (g - s.g) * (1 - above);
        s.b += (b - s.b) * (1 - above);
      } else {
        s.r = r;
        s.g = g;
        s.b = b;
      }
    }
    s.depth = above + row.depth * (1 - above);
    if (regions) {
      s.regions[0] = sat(above - sun - clouds * above);
      s.regions[1] = Math.max(sun * above, glints * (1 - above));
      s.regions[2] = 1 - above;
      s.regions[3] = clouds * above;
    }
  };
};

/* ------------------------------------------------------------------------------------------------ */
/* Scene 3: glass orb                                                                                */
/* ------------------------------------------------------------------------------------------------ */

const glassOrb: SceneBuilder = (c) => {
  const { px, rand } = c;
  const radius = 0.255 + rand() * 0.03;
  const cx = 0.75 + (rand() - 0.5) * 0.24;
  const floorY = 0.81 + (rand() - 0.5) * 0.03;
  const cy = floorY - radius;
  const cove = 0.47 + (rand() - 0.5) * 0.04;
  // The key light is on the left (-1) or the right (1); everything lit mirrors with it.
  const side = rand() < 0.65 ? -1 : 1;
  const lightX = cx + side * 0.42 + c.vary(1) * 0.05;
  const keyTilt = c.vary(2) * 0.06;
  const hue = c.vary(3) * 0.12;

  const wallTop = lin(0x7c4430);
  const wallMid = lin(0xe7a07a);
  const wallLit = lin(0xf8d3b3);
  const floorFar = lin(0xeeb58f);
  const floorNear = lin(0xc98462);
  const shadowTint = lin(0x6b3a33);
  const causticColor = lin(0x9ff5df);
  const envDark = lin(0x3a2620);
  const envFloor = lin(0xd59a74);
  const softbox = lin(0xfff6ea);
  const absorb: V3 = [2.1 + hue * 4, 0.42, 0.5 - hue * 2];

  const studio = (x: number, y: number, s: Sample, withShadow: boolean): number => {
    // Wall to floor through a lit cove; a key-light pool on the upper left.
    const t = sstep(cove - 0.09, cove + 0.07, y);
    const wallT = sstep(-0.6, cove, y);
    s.r = wallTop[0] + (wallMid[0] - wallTop[0]) * wallT;
    s.g = wallTop[1] + (wallMid[1] - wallTop[1]) * wallT;
    s.b = wallTop[2] + (wallMid[2] - wallTop[2]) * wallT;
    const fy = sat((y - cove) / 0.6);
    const fr = floorFar[0] + (floorNear[0] - floorFar[0]) * fy;
    const fg = floorFar[1] + (floorNear[1] - floorFar[1]) * fy;
    const fb = floorFar[2] + (floorNear[2] - floorFar[2]) * fy;
    s.r += (fr - s.r) * t;
    s.g += (fg - s.g) * t;
    s.b += (fb - s.b) * t;
    const pdx = x - lightX;
    const pdy = (y - (cove - 0.12)) * 1.5;
    const pool = Math.exp(-(pdx * pdx + pdy * pdy) / 0.42);
    mixRgb(s, wallLit, pool * 0.75);
    const coveGlow = Math.exp(-Math.abs(y - cove - 0.01) / 0.05) * 0.09;
    addRgb(s, wallLit, coveGlow * (0.4 + pool));
    // Fall-off toward the far sides of the sweep.
    mulRgb(s, 0.62 + 0.38 * Math.exp(-((x - 0.75) * (x - 0.75)) / 1.8));
    if (!withShadow || y < cove) return 0;
    // Contact shadow, a cast shadow that softens away from the ball, and the caustic inside it.
    const dx = x - cx;
    const sy = (y - floorY) / 0.013;
    const cx2 = dx / (radius * 0.48);
    const contact = Math.exp(-(cx2 * cx2 + sy * sy));
    const along = sat(((x - cx) * -side) / (radius * 2.6) + 0.15);
    const cdx = (x - (cx - side * radius * 0.95)) / (radius * 1.5);
    const cdy = (y - (floorY - 0.014)) / (radius * (0.16 + 0.1 * along));
    const cast = sstep(1.05, 0.25 - along * 0.2, Math.sqrt(cdx * cdx + cdy * cdy)) * (1 - along * 0.5);
    const shade = sat(contact * 0.85 + cast * 0.62);
    s.r += (s.r * shadowTint[0] * 1.6 - s.r) * shade;
    s.g += (s.g * shadowTint[1] * 2.2 - s.g) * shade;
    s.b += (s.b * shadowTint[2] * 2.3 - s.b) * shade;
    const kx = ((x - (cx - side * radius * 0.68)) / (radius * 0.6)) * -side;
    const ky = (y - (floorY - 0.01)) / (radius * 0.085);
    const skew = 1 + 0.6 * sat(-kx);
    const caustic = Math.exp(-(kx * kx + ky * ky) * 1.7 * skew) * 0.85;
    addRgb(s, causticColor, caustic * 0.75);
    return caustic;
  };

  const backdrop = new Sample();
  return (x, y, _i, s, flags) => {
    const dx = x - cx;
    const dy = y - cy;
    const dist = Math.sqrt(dx * dx + dy * dy);
    const cover = sat((radius - dist) / px + 0.5);
    const floorW = sstep(cove - 0.05, cove + 0.05, y);
    let caustic = 0;
    if (cover < 1 && flags & COLOR) caustic = studio(x, y, s, true);
    const bgDepth = y < cove ? 0.92 - 0.06 * sstep(-0.5, cove, y) : 0.86 - 0.8 * Math.sqrt(sat((y - cove) / (1.75 - cove)));
    s.depth = bgDepth;
    s.subject = cover;
    let highlight = 0;
    if (cover > 0) {
      const nx = Math.max(-1, Math.min(1, dx / radius));
      const ny = Math.max(-1, Math.min(1, dy / radius));
      const r2 = Math.min(1, nx * nx + ny * ny);
      const nz = Math.sqrt(1 - r2);
      // Reflection direction for the environment: softboxes upper left and right.
      const rx = 2 * nz * nx * -side;
      const ry = 2 * nz * ny;
      const ax = (rx + 0.46) / 0.2;
      const ay = (ry + 0.5 + keyTilt) / 0.24;
      const soft = Math.max(0.02, (px / radius) * 6);
      const keyBox = sstep(1 + soft, 1 - soft, Math.sqrt(Math.sqrt(ax * ax * ax * ax + ay * ay * ay * ay)));
      const bx = (rx - 0.66) / 0.075;
      const by = (ry + 0.06) / 0.38;
      const fillBox = sstep(1 + soft * 2, 1 - soft * 2, Math.sqrt(Math.sqrt(bx * bx * bx * bx + by * by * by * by)));
      highlight = Math.max(keyBox, fillBox * 0.8) * cover;
      if (flags & COLOR) {
        // Refraction: the backdrop seen through the ball, inverted and magnified.
        const k = 0.62 + 0.55 * r2;
        studio(cx - dx * k * 1.25, cy - dy * k * 1.1 + 0.05, backdrop, true);
        const thick = 0.35 + 1.65 * nz;
        const tr = Math.exp(-absorb[0] * thick);
        const tg = Math.exp(-absorb[1] * thick);
        const tb = Math.exp(-absorb[2] * thick);
        const f1 = 1 - nz;
        const f2 = f1 * f1;
        const fres = 0.04 + 0.96 * f2 * f2 * f1;
        let r = backdrop.r * tr * (1 - fres);
        let g = backdrop.g * tg * (1 - fres);
        let b = backdrop.b * tb * (1 - fres);
        // Environment reflection.
        const floorRef = sstep(-0.1, 0.5, ry);
        const er = envDark[0] + (envFloor[0] - envDark[0]) * floorRef;
        const eg = envDark[1] + (envFloor[1] - envDark[1]) * floorRef;
        const eb = envDark[2] + (envFloor[2] - envDark[2]) * floorRef;
        const spec = keyBox * 9 + fillBox * 4.5;
        r += (er + softbox[0] * spec) * fres + softbox[0] * spec * 0.06;
        g += (eg + softbox[1] * spec) * fres + softbox[1] * spec * 0.06;
        b += (eb + softbox[2] * spec) * fres + softbox[2] * spec * 0.06;
        // Focused light inside the ball, opposite the key.
        const ix = (nx * -side - 0.42) / 0.3;
        const iy = (ny - 0.5) / 0.26;
        const inner = Math.exp(-(ix * ix + iy * iy)) * (0.55 + 0.45 * nz);
        r += causticColor[0] * inner * 0.45;
        g += causticColor[1] * inner * 0.62;
        b += causticColor[2] * inner * 0.55;
        // Dark rim where light reflects internally.
        const rim = sstep(0.82, 1, Math.sqrt(r2)) * (1 - keyBox) * 0.5;
        r *= 1 - rim;
        g *= 1 - rim * 0.8;
        b *= 1 - rim * 0.8;
        s.r += (r - s.r) * cover;
        s.g += (g - s.g) * cover;
        s.b += (b - s.b) * cover;
      }
      s.depth = bgDepth + (0.36 - 0.03 * nz - bgDepth) * cover;
    }
    if (flags & REGIONS) {
      s.regions[0] = cover;
      s.regions[1] = sat(floorW * (1 - cover) + caustic * 0.2 * (1 - cover));
      s.regions[2] = (1 - floorW) * (1 - cover);
      s.regions[3] = highlight;
    }
  };
};

/* ------------------------------------------------------------------------------------------------ */
/* Scene 4: aurora                                                                                   */
/* ------------------------------------------------------------------------------------------------ */

const aurora: SceneBuilder = (c) => {
  const { width, px, rand, xs } = c;
  const time = c.time;
  const shore = 0.7 + (rand() - 0.5) * 0.04;
  const landSeed = (rand() * 0x7fffffff) | 0;
  const hillSide = rand() < 0.5 ? -1 : 1;
  const hillX = hillSide < 0 ? 0.02 + rand() * 0.26 : 1.22 + rand() * 0.26;
  const hillH = 0.15 + rand() * 0.06;
  const tilt = (rand() - 0.5) * 0.24;
  const baseA = 0.37 + rand() * 0.06;
  const phaseA = rand() * 6.28;
  const baseB = baseA - 0.14 - rand() * 0.05;
  const phaseB = rand() * 6.28;
  const raySeed = landSeed + 31 + Math.round(c.vary(1) * 40);
  const drift = c.vary(2) * 0.8 + time * 0.015;
  const starSeed = landSeed + 77 + Math.round(c.vary(3) * 30);
  const envShift = c.vary(4) * 2.5;

  const skyRamp = ramp([
    [-0.75, 0x01030a],
    [-0.1, 0x030714],
    [0.25, 0x071229],
    [0.55, 0x0c2142],
    [0.72, 0x163556],
  ]);
  const green = lin(0x52ffb0);
  const teal = lin(0x2fd8c8);
  const violet = lin(0x8a5cff);
  const snowLit = lin(0x5d7f99);
  const snowShade = lin(0x121d33);
  const ridgeColor = lin(0x0c1729);
  const pineColor = lin(0x050b10);
  const starColor = lin(0xe6ecff);
  const lakeTint = lin(0x040a17);

  // Per column: two curtain base lines with their fold brightness, ray texture, height and envelope.
  const CURTAINS = 2;
  const cBase = new Float32Array(width * CURTAINS);
  const cGain = new Float32Array(width * CURTAINS);
  const cRay = new Float32Array(width * CURTAINS);
  const cHeight = new Float32Array(width * CURTAINS);
  const curtainLine = (k: number, x: number): number =>
    k === 0
      ? baseA + tilt * (x - 0.75) - 0.05 * Math.sin(x * 2.4 + phaseA + time * 0.04) - 0.022 * Math.sin(x * 7.3 + phaseB + time * 0.07) - 0.13 * (fbm1(x * 1.6 + drift * 0.4, 5, landSeed + 1) - 0.5)
      : baseB - tilt * 0.5 * (x - 0.75) - 0.04 * Math.sin(x * 3.1 + phaseB + time * 0.03) - 0.09 * (fbm1(x * 2 + 3 + drift * 0.3, 5, landSeed + 2) - 0.5);
  const rayOct = c.oct(1 / 42, 6);
  const farOct = c.oct(0.4, 8);
  const nearOct = c.oct(0.3, 8);
  const snowOct = c.oct(0.03, 5);
  const far = (x: number): number => shore - 0.016 - 0.04 * fbm1(x * 2.2 + 3.3, farOct, landSeed + 9);
  const near = (x: number): number => {
    const u = (x - hillX) / (x < hillX === hillSide < 0 ? 0.62 : 0.34);
    return shore + 0.004 - hillH * Math.exp(-u * u) - 0.024 * (fbm1(x * 3 + 1.1, nearOct, landSeed + 19) - 0.5) * Math.exp(-u * u * 0.5);
  };
  const farTop = new Float32Array(width);
  const nearTop = new Float32Array(width);
  const nearEdge = new Float32Array(width);
  const SLOTS = 6;
  const pines = new Float32Array(width * SLOTS * 4);
  let pineMax = 0;
  for (let i = 0; i < width; i++) {
    const x = xs[i];
    for (let k = 0; k < CURTAINS; k++) {
      const y0 = curtainLine(k, x - px);
      const y1 = curtainLine(k, x + px);
      const slope = Math.abs(y1 - y0) / (2 * px);
      const o = k * width + i;
      cBase[o] = (y0 + y1) / 2;
      const env = sstep(0.3, 0.68, 0.65 * noise1(x * 1.1 + envShift + k * 4.1, raySeed + 20 + k) + 0.35 * noise1(x * 3.3 + k, raySeed + 23 + k));
      cGain[o] = (k === 0 ? 1 : 0.5) * (0.04 + 0.96 * env) * (1 + Math.min(2.2, slope * 2.4));
      const fine = fbm1(x * 42 + k * 17 + drift * 3, rayOct, raySeed + k, 0.68);
      const broad = noise1(x * 7 + k * 5 + drift, raySeed + 9 + k);
      cRay[o] = 0.35 + 1.2 * sstep(0.3, 0.8, fine) * (0.4 + 0.6 * broad);
      cHeight[o] = (k === 0 ? 0.19 : 0.13) * (0.7 + 0.6 * noise1(x * 1.3 + k * 2.7, raySeed + 30 + k));
    }
    farTop[i] = far(x);
    const n0 = near(x - px * 0.25);
    const n1 = near(x + px * 0.25);
    const slope = (n1 - n0) / (px * 0.5);
    nearTop[i] = (n0 + n1) / 2;
    nearEdge[i] = 1 / (px * Math.sqrt(1 + slope * slope));
    // A dense tree line on the far shore and scattered pines on the near hill.
    for (let layer = 0; layer < 2; layer++) {
      const cell = layer === 0 ? 0.0062 : 0.013;
      const kc = Math.floor(x / cell);
      for (let q = 0; q < 3; q++) {
        const id = kc - 1 + q;
        const o = (i * SLOTS + layer * 3 + q) * 4;
        const cx = (id + 0.2 + 0.6 * hash01(id, layer * 7 + 4, landSeed)) * cell;
        const ground = layer === 0 ? far(cx) : near(cx);
        const fill = layer === 0 ? 0.9 : ground < shore - 0.035 ? 0.42 : 0;
        if (hash01(id, layer * 7 + 3, landSeed) > fill) continue;
        const size = hash01(id, layer * 7 + 5, landSeed);
        const height = (layer === 0 ? 0.011 + 0.014 * size : 0.02 + 0.026 * size * size);
        pines[o] = cx;
        pines[o + 1] = ground - height * 0.92;
        pines[o + 2] = height;
        pines[o + 3] = height * (layer === 0 ? 0.3 : 0.26);
        if (height > pineMax) pineMax = height;
      }
    }
  }

  /** The scene above the water line at (x, y), using column `i`; region weights go to `land`. */
  const land = { aurora: 0, stars: 0, solid: 0, depth: 1 };
  let airglowY = Number.NaN;
  let airglow = 0;
  const upper = (x: number, y: number, i: number, s: Sample, color: boolean): void => {
    const nearCover = sat((y - nearTop[i]) * nearEdge[i] + 0.5);
    const farCover = sat((y - farTop[i]) / px + 0.5);
    let pineNear = 0;
    let pineFar = 0;
    if (y > Math.min(farTop[i], nearTop[i]) - pineMax - px) {
      for (let q = 0; q < SLOTS; q++) {
        const o = (i * SLOTS + q) * 4;
        if (pines[o + 2] === 0) continue;
        const p = pineCoverage(x, y, pines[o], pines[o + 1], pines[o + 2], pines[o + 3], px);
        if (q < 3) pineFar = Math.max(pineFar, p);
        else pineNear = Math.max(pineNear, p);
      }
    }
    const nearSolid = Math.max(nearCover, pineNear);
    const farSolid = Math.max(farCover, pineFar) * (1 - nearSolid);
    const solid = nearSolid + farSolid;
    land.solid = solid;
    const nearDepth = 0.66 - 0.08 * sat((y - nearTop[i]) / 0.2);
    land.depth = 1 + (0.86 - 1) * farSolid + (nearDepth - 1) * nearSolid;
    land.aurora = 0;
    land.stars = 0;
    if (!color) return;
    rampSet(s, skyRamp, y);
    let glow = 0;
    if (solid < 1) {
      for (let k = 0; k < CURTAINS; k++) {
        const o = k * width + i;
        const up = cBase[o] - y;
        const h = cHeight[o];
        if (up < -0.035 || up > h * 4.5) continue;
        let profile: number;
        let rays: number;
        if (up < 0) {
          profile = Math.exp(up / 0.0055);
          rays = 1;
        } else {
          profile = Math.exp(-up / h) * (0.45 + 0.55 * Math.exp(-up / (h * 0.3)));
          rays = 1 + (cRay[o] - 1) * sstep(0, h * 0.5, up);
        }
        const intensity = profile * rays * cGain[o];
        const halo = 0.022 * cGain[o] * Math.exp(-Math.abs(up - h * 0.4) / 0.1);
        if (intensity + halo < 0.0004) continue;
        const t = up / h;
        const gw = 1 - sstep(0.2, 0.9, t);
        const vw = sstep(0.8, 1.9, t);
        const tw = sat(1 - gw - vw);
        const e = intensity * 0.62;
        s.r += (green[0] * gw + teal[0] * tw + violet[0] * vw * 0.8) * e + green[0] * halo;
        s.g += (green[1] * gw + teal[1] * tw + violet[1] * vw * 0.8) * e + green[1] * halo;
        s.b += (green[2] * gw + teal[2] * tw + violet[2] * vw * 0.8) * e + green[2] * halo;
        glow += intensity;
      }
      if (y !== airglowY) {
        airglowY = y;
        airglow = 0.025 * Math.exp(-Math.abs(shore - 0.02 - y) / 0.09);
      }
      addRgb(s, green, airglow);
      land.aurora = sat(glow * 1.2);
      const stars = starField(x, y, px, starSeed, 0.58, time) * (1 - sat(glow * 1.5));
      if (stars > 0.0004) addRgb(s, starColor, stars);
      land.stars = sat(stars * 8);
    }
    if (solid > 0) {
      let r = 0;
      let g = 0;
      let b = 0;
      if (nearSolid > 0) {
        // Snow on the near hill, lit from above by the sky and the aurora.
        const below = Math.max(0, y - nearTop[i]);
        const lit = Math.exp(-below / 0.045);
        const drift2 = fbm(x * 26, y * 70, snowOct, landSeed + 51);
        const k = 0.8 + 0.4 * drift2;
        r = (snowShade[0] + (snowLit[0] - snowShade[0]) * lit) * k + green[0] * 0.05 * lit;
        g = (snowShade[1] + (snowLit[1] - snowShade[1]) * lit) * k + green[1] * 0.05 * lit;
        b = (snowShade[2] + (snowLit[2] - snowShade[2]) * lit) * k + green[2] * 0.05 * lit;
        // Darker rocks where the hill meets the water.
        const foot = sstep(shore - 0.012, shore, y) * 0.6;
        r *= 1 - foot;
        g *= 1 - foot;
        b *= 1 - foot;
        if (pineNear > 0) {
          const tip = pineNear * Math.exp(-Math.max(0, nearTop[i] - y) / 0.03);
          r += (pineColor[0] - r) * pineNear;
          g += (pineColor[1] + green[1] * 0.02 * tip - g) * pineNear;
          b += (pineColor[2] + green[2] * 0.01 * tip - b) * pineNear;
        }
        r *= nearSolid;
        g *= nearSolid;
        b *= nearSolid;
      }
      if (farSolid > 0) {
        const below = Math.max(0, y - farTop[i]);
        const snow = Math.exp(-below / 0.02) * 0.35 * (1 - pineFar);
        r += (ridgeColor[0] + snowLit[0] * snow * 0.4) * farSolid;
        g += (ridgeColor[1] + snowLit[1] * snow * 0.4) * farSolid;
        b += (ridgeColor[2] + snowLit[2] * snow * 0.4) * farSolid;
      }
      s.r = s.r * (1 - solid) + r;
      s.g = s.g * (1 - solid) + g;
      s.b = s.b * (1 - solid) + b;
    }
  };

  const mirror = new Sample();
  return (x, y, i, s, flags) => {
    const color = (flags & COLOR) !== 0;
    const regions = (flags & REGIONS) !== 0;
    s.subject = 0;
    const water = sat((y - shore) / px + 0.5);
    if (water < 1) {
      upper(x, y, i, s, color || regions);
      s.depth = land.depth;
      if (regions) {
        const sky = (1 - land.solid) * (1 - water);
        s.regions[0] = sat(sky - land.aurora * sky - land.stars * sky);
        s.regions[1] = land.aurora * sky;
        s.regions[2] = land.stars * sky;
        s.regions[3] = land.solid * (1 - water);
        s.regions[4] = water;
      }
      if (water <= 0) return;
    }
    // The lake mirrors the scene about the shore, darker, with fine ripples near the viewer.
    const d = Math.max(0, y - shore);
    const wobble = valueNoise(x * 24, d * 140, landSeed + 3);
    const ripple = Math.sin(d * 330 + wobble * 5 + time * 0.8) * (0.0005 + d * 0.006);
    const mi = Math.max(0, Math.min(width - 1, i + Math.round(ripple / px)));
    if (color) {
      upper(x + ripple, shore - d, mi, mirror, true);
      const fres = 0.3 + 0.28 * Math.exp(-d / 0.05);
      const sheen = 1 + 0.12 * Math.sin(d * 900 + wobble * 3) * sat(d / 0.05);
      const r = lakeTint[0] + mirror.r * fres * sheen;
      const g = lakeTint[1] + mirror.g * fres * sheen;
      const b = lakeTint[2] + mirror.b * fres * sheen;
      if (water >= 1) {
        s.r = r;
        s.g = g;
        s.b = b;
      } else {
        s.r += (r - s.r) * water;
        s.g += (g - s.g) * water;
        s.b += (b - s.b) * water;
      }
    }
    const lakeDepth = 0.86 - 0.78 * Math.sqrt(sat(d / (1.75 - shore)));
    s.depth = water >= 1 ? lakeDepth : s.depth + (lakeDepth - s.depth) * water;
    if (regions && water >= 1) {
      s.regions[0] = 0;
      s.regions[1] = 0;
      s.regions[2] = 0;
      s.regions[3] = 0;
      s.regions[4] = 1;
    }
  };
};

/* ------------------------------------------------------------------------------------------------ */
/* Scene 5: dunes                                                                                    */
/* ------------------------------------------------------------------------------------------------ */

const dunes: SceneBuilder = (c) => {
  const { width, px, rand, xs } = c;
  const horizon = 0.38 + (rand() - 0.5) * 0.05;
  const sunSide = rand() < 0.5 ? -1 : 1;
  const duneSeed = (rand() * 0x7fffffff) | 0;
  const BANDS = 5;
  const base = [horizon + 0.032, horizon + 0.095, horizon + 0.19, horizon + 0.35, horizon + 0.6];
  const amp = [0.03, 0.05, 0.085, 0.14, 0.24];
  const span = [0.26, 0.38, 0.52, 0.74, 1.15];
  const lean: number[] = [];
  for (let k = 0; k < BANDS; k++) lean.push((0.45 + 0.4 * rand()) * (rand() < 0.5 ? -1 : 1) * (0.7 + k * 0.12) * (1 + c.vary(10 + k) * 0.3));
  const ripple = [0.003, 0.004, 0.0055, 0.008, 0.012];
  const haze = [0.46, 0.33, 0.2, 0.09, 0.02];
  const depthOf = [0.9, 0.8, 0.67, 0.5, 0.3];
  const time = c.time;
  const rippleShift = c.vary(1) * 7;
  const hazeShift = c.vary(2) * 0.05;

  const skyRamp = ramp([
    [-0.75, 0x5e93c4],
    [-0.1, 0x7aa9d0],
    [0.15, 0xa5c6da],
    [0.3, 0xd8dcd2],
    [0.4, 0xf3e0c4],
    [0.48, 0xf6dcbc],
  ]);
  const hazeColor = lin(0xf2d9bf);
  const litNear = lin(0xf0954c);
  const litFar = lin(0xf2bd8b);
  const crestLit = lin(0xffdcaa);
  const shadeNear = lin(0x76352c);
  const shadeFar = lin(0xb98478);
  const bounce = lin(0xc0705a);
  const sunGlow = lin(0xfff1d8);

  // Profiles over the whole world: the max of asymmetric dunes (gentle windward side toward the sun,
  // steep slip face away from it), plus the crest each sample belongs to.
  const lo = -2.8;
  const hi = 4.3;
  const step = Math.max(0.0005, Math.min(0.003, px * 0.5));
  const n = Math.ceil((hi - lo) / step) + 2;
  const height = new Float32Array(n * BANDS);
  const crestAt = new Float32Array(n * BANDS);
  for (let k = 0; k < BANDS; k++) {
    const r = mulberry32(duneSeed + k * 7919);
    const o = k * n;
    for (let j = 0; j < n; j++) {
      height[o + j] = 0.1 * fbm1((lo + j * step) / span[k] + k * 3.1, 3, duneSeed + k);
      crestAt[o + j] = Number.NaN;
    }
    let x = lo - span[k];
    while (x < hi + span[k]) {
      const w = span[k] * (0.55 + r() * 0.9);
      const h = 0.35 + r() * 0.65;
      const leeW = 0.22 + r() * 0.12;
      const cx = x + w;
      const j0 = Math.max(0, Math.floor((cx - w * (sunSide < 0 ? 1 : leeW) - lo) / step));
      const j1 = Math.min(n - 1, Math.ceil((cx + w * (sunSide < 0 ? leeW : 1) - lo) / step));
      for (let j = j0; j <= j1; j++) {
        const v = ((lo + j * step - cx) / w) * -sunSide;
        const p = v <= 0 ? h * (1 - v * v * (1.6 + 0.6 * v)) : h * Math.pow(Math.max(0, 1 - v / leeW), 1.25);
        if (p > height[o + j]) {
          height[o + j] = p;
          crestAt[o + j] = cx;
        }
      }
      x += w * (0.85 + r() * 0.7);
    }
  }
  const lookup = (x: number): number => {
    const f = (x - lo) / step;
    return f < 0 ? 0 : f > n - 2 ? n - 2 : f;
  };

  const silhouette = new Float32Array(width * BANDS);
  const edge = new Float32Array(width * BANDS);
  const leanAt = new Float32Array(width * BANDS);
  for (let k = 0; k < BANDS; k++) {
    for (let i = 0; i < width; i++) {
      const f = lookup(xs[i]);
      const j = f | 0;
      const u = f - j;
      const h0 = height[k * n + j];
      const h1 = height[k * n + j + 1];
      silhouette[k * width + i] = base[k] - amp[k] * (h0 + (h1 - h0) * u);
      const slope = ((h1 - h0) / step) * amp[k];
      edge[k * width + i] = 1 / (px * Math.sqrt(1 + slope * slope));
      leanAt[k * width + i] = lean[k] * (0.55 + 0.9 * noise1(xs[i] / (span[k] * 1.3) + k * 7.7, duneSeed + 40 + k));
    }
  }

  const band = new Sample();
  return (x, y, i, s, flags) => {
    s.subject = 0;
    const color = (flags & COLOR) !== 0;
    let remain = 1;
    let r = 0;
    let g = 0;
    let b = 0;
    let depth = 0;
    let lit = 0;
    let shadow = 0;
    // Heat shimmer just above the farthest dunes.
    const shimmer = sstep(horizon + 0.06, horizon + 0.01, y) * sstep(horizon - 0.05, horizon, y);
    const hx = shimmer > 0 ? x + 0.0014 * shimmer * Math.sin(y * 700 + time * 3 + valueNoise(x * 20, y * 80, duneSeed) * 6) : x;
    for (let k = BANDS - 1; k >= 0 && remain > 0.001; k--) {
      const top = silhouette[k * width + i];
      if (y < top - px) continue;
      const cover = sat((y - top) * edge[k * width + i] + 0.5);
      if (cover <= 0) continue;
      const a = cover * remain;
      const below = Math.max(0, y - top);
      // The band extrudes its profile along a curving direction, so crest lines sweep down across it.
      // The sweep saturates far below the crest, so crops that extend downward stay calm.
      const sweep = below * (1 + below * 4);
      const bx = hx + leanAt[k * width + i] * (sweep / (1 + sweep * 1.4));
      const f = lookup(bx);
      const j = f | 0;
      const o = k * n;
      const crest = crestAt[o + j];
      const slope = ((height[o + j + 1] - height[o + j]) / step) * amp[k];
      let side = 0;
      if (!Number.isNaN(crest)) side = sstep(-px * 0.8, px * 0.8, (bx - crest) * -sunSide);
      if (color) {
        const t = k / (BANDS - 1);
        const facing = sat(0.45 + slope * -sunSide * 1.4);
        const fall = 1 - 0.22 * sstep(0, 0.1 + 0.25 * t, below);
        const brightness = (0.68 + 0.55 * facing) * fall;
        band.r = (litFar[0] + (litNear[0] - litFar[0]) * t) * brightness;
        band.g = (litFar[1] + (litNear[1] - litFar[1]) * t) * brightness;
        band.b = (litFar[2] + (litNear[2] - litFar[2]) * t) * brightness;
        addRgb(band, crestLit, Math.exp(-below / (0.003 + 0.008 * t)) * 0.3);
        // Ripples parallel to the crests on the lit slopes, faded before they alias.
        const wl = ripple[k];
        const rf = sat(wl / (px * 3.5) - 0.5);
        if (rf > 0) {
          const warp = (valueNoise(bx * 14, y * 40, duneSeed + 70 + k) - 0.5) * 3.2;
          const rp = Math.sin((bx * 0.8 - below * 1.2 * leanAt[k * width + i]) / wl + warp + rippleShift);
          const crisp = rp * rp * rp;
          const rr = 1 + (rp * 0.45 + crisp * 0.55) * 0.08 * rf * (0.35 + facing);
          band.r *= rr;
          band.g *= rr;
          band.b *= rr;
        }
        // Shadow faces: deep and warm, lifted near the foot by light bounced from the lit sand.
        if (side > 0) {
          // Darkest just under the crest, lifted toward the foot by light bounced from the lit sand.
          const footBounce = sstep(0, 0.1 + 0.14 * t, below) * 0.22;
          const deep = 0.8 + 0.2 * sstep(0, 0.05 + 0.08 * t, below);
          const sr = (shadeFar[0] + (shadeNear[0] - shadeFar[0]) * t) * deep + bounce[0] * footBounce;
          const sg = (shadeFar[1] + (shadeNear[1] - shadeFar[1]) * t) * deep + bounce[1] * footBounce;
          const sb = (shadeFar[2] + (shadeNear[2] - shadeFar[2]) * t) * deep + bounce[2] * footBounce;
          band.r += (sr - band.r) * side;
          band.g += (sg - band.g) * side;
          band.b += (sb - band.b) * side;
        }
        const grain = sat(0.004 / (px * 2) - 0.3);
        if (grain > 0) mulRgb(band, 1 + (valueNoise(x * 900, y * 1100, duneSeed + 90) - 0.5) * 0.06 * grain);
        mixRgb(band, hazeColor, sat(haze[k] + hazeShift) * (0.85 + 0.15 * side));
        r += band.r * a;
        g += band.g * a;
        b += band.b * a;
      }
      depth += (depthOf[k] - 0.08 * sat(below / 0.2)) * a;
      lit += (1 - side) * a;
      shadow += side * a;
      remain -= a;
    }
    if (remain > 0.001) {
      if (color) {
        rampSet(band, skyRamp, y);
        const dx = x - (sunSide < 0 ? -0.35 : 1.85);
        const dy = (y - (horizon - 0.1)) * 1.4;
        addRgb(band, sunGlow, Math.exp(-Math.sqrt(dx * dx + dy * dy) / 0.55) * 0.5);
        addRgb(band, hazeColor, shimmer * 0.2);
        r += band.r * remain;
        g += band.g * remain;
        b += band.b * remain;
      }
      depth += remain;
    }
    s.r = r;
    s.g = g;
    s.b = b;
    s.depth = depth;
    if (flags & REGIONS) {
      s.regions[0] = remain;
      s.regions[1] = lit;
      s.regions[2] = shadow;
    }
  };
};

/* ------------------------------------------------------------------------------------------------ */
/* Scene 6: night city                                                                               */
/* ------------------------------------------------------------------------------------------------ */

interface Building {
  x0: number;
  x1: number;
  top: number;
  tier: number;
  inset: number;
  antenna: number;
  crown: number;
  style: number;
  lit: number;
  id: number;
  side: number;
}

const nightCity: SceneBuilder = (c) => {
  const { width, px, rand, xs } = c;
  const bank = 0.71 + (rand() - 0.5) * 0.03;
  const citySeed = (rand() * 0x7fffffff) | 0;
  const deckY = bank + 0.1;
  const tilt = (rand() - 0.5) * 0.05;
  const lampPhase = rand();
  const time = c.time;
  const windowShift = Math.round(c.vary(1) * 1000);
  const litShift = c.vary(2) * 0.08;
  const ROWS = 3;
  const rowScale = [0.55, 0.78, 1];
  const rowHeight = [0.21, 0.3, 0.38];
  const rowDepth = [0.86, 0.74, 0.62];
  const rowHaze = [0.6, 0.34, 0.1];
  const lampSpacing = 0.095;
  const lampHeight = 0.03;
  const pierSpacing = 0.32;

  const skyRamp = ramp([
    [-0.75, 0x020309],
    [-0.1, 0x060915],
    [0.25, 0x0f132b],
    [0.45, 0x251f3c],
    [0.6, 0x523545],
    [0.72, 0x8a5040],
  ]);
  const hazeColor = lin(0xb8653a);
  const facadeNear = lin(0x10131d);
  const facadeFar = lin(0x272739);
  const warm = lin(0xffc27a);
  const cool = lin(0xc6e2ff);
  const red = lin(0xff3b30);
  const lamp = lin(0xffd49a);
  const waterColor = lin(0x04060d);
  const deckColor = lin(0x090a10);

  // Buildings over the whole world, so every viewport and crop shows the same city.
  const rows: Building[][] = [];
  for (let row = 0; row < ROWS; row++) {
    const r = mulberry32(citySeed + row * 104729);
    const list: Building[] = [];
    let x = -1.7;
    let id = row * 1000;
    while (x < 3.2) {
      const sc = rowScale[row];
      const w = (0.035 + r() * 0.06) * sc * (r() < 0.12 ? 1.6 : 1);
      const tall = r();
      const h = rowHeight[row] * (0.3 + 0.7 * tall * tall) * (r() < 0.08 ? 1.45 : 1);
      list.push({
        x0: x,
        x1: x + w,
        top: bank - h,
        tier: r() < 0.45 ? h * (0.06 + r() * 0.12) : 0,
        inset: 0.18 + r() * 0.16,
        antenna: tall > 0.8 && r() < 0.6 ? 0.03 + r() * 0.04 : 0,
        crown: tall > 0.6 && r() < 0.3 ? (r() < 0.5 ? 1 : 2) : 0,
        style: Math.floor(r() * 3),
        lit: 0.16 + r() * 0.3 + litShift,
        id: id++,
        side: r() < 0.5 ? 0 : 0.12 + r() * 0.1,
      });
      x += w + (r() < 0.3 ? r() * 0.012 * sc : 0);
    }
    rows.push(list);
  }

  /** Window coverage at a facade point; the window colour goes to `out`. */
  const windowAt = (b: Building, sc: number, lx: number, ly: number, out: Sample): number => {
    const cw = (b.style === 2 ? 0.0055 : 0.0085) * sc;
    const fh = (b.style === 1 ? 0.0085 : 0.011) * sc;
    const margin = 0.006 * sc;
    const w = b.x1 - b.x0;
    if (lx < margin || lx > w - margin || ly < 0.006) return 0;
    const wx0 = b.style === 1 ? 0.02 : 0.24;
    const wx1 = b.style === 1 ? 0.98 : 0.76;
    const wy0 = 0.3;
    const wy1 = b.style === 2 ? 0.9 : 0.78;
    const fpx = px / cw;
    const fpy = px / fh;
    // When a pixel spans several windows, show their expected light instead of one window's.
    const blend = sat((Math.max(fpx, fpy) - 0.7) / 0.8);
    const average = (wx1 - wx0) * (wy1 - wy0) * b.lit * 0.86;
    const col = Math.floor((lx - margin) / cw);
    const floor = Math.floor(ly / fh);
    let cover = 0;
    if (blend < 1) {
      const fx = (lx - margin) / cw - col;
      const fy = ly / fh - floor;
      cover = sat((Math.min(fx + fpx / 2, wx1) - Math.max(fx - fpx / 2, wx0)) / fpx) * sat((Math.min(fy + fpy / 2, wy1) - Math.max(fy - fpy / 2, wy0)) / fpy);
      if (cover > 0) {
        const toggles = hash01(col, floor, b.id) < 0.06 ? Math.floor(time / 9 + hash01(b.id, col, floor) * 7) : 0;
        const h = hash01(b.id * 7 + col + windowShift, floor, citySeed + toggles);
        const floorDark = hash01(b.id, floor, citySeed + 5) < 0.18 ? 0.25 : 1;
        if (h > b.lit * floorDark) cover = 0;
      }
    }
    if (cover > 0) {
      const tone = hash01(b.id, col * 31 + floor, citySeed + 9);
      setRgb(out, tone > 0.78 ? cool : warm, 0.45 + 1.2 * tone * tone);
    } else setRgb(out, warm, 0.85);
    if (blend <= 0) return cover;
    out.r += (warm[0] * 0.85 - out.r) * blend;
    out.g += (warm[1] * 0.85 - out.g) * blend;
    out.b += (warm[2] * 0.85 - out.b) * blend;
    return cover + (average - cover) * blend;
  };

  // Per column and row: the building and its roof line; per column the light that streaks the river.
  const colBuilding = new Int32Array(width * ROWS).fill(-1);
  const colTop = new Float32Array(width * ROWS).fill(bank);
  const emission = new Float32Array(width);
  const emissionWide = new Float32Array(width);
  const lampLight = new Float32Array(width);
  const scratch = new Sample();
  for (let row = 0; row < ROWS; row++) {
    const list = rows[row];
    let p = 0;
    for (let i = 0; i < width; i++) {
      const x = xs[i];
      while (p < list.length - 1 && list[p].x1 <= x) p++;
      const b = list[p];
      if (x < b.x0 || x >= b.x1) continue;
      colBuilding[row * width + i] = p;
      const w = b.x1 - b.x0;
      const lx = x - b.x0;
      const top = b.tier > 0 && (lx < w * b.inset || lx > w * (1 - b.inset)) ? b.top + b.tier : b.top;
      colTop[row * width + i] = top;
      let sum = 0;
      for (let q = 0; q < 16; q++) {
        const cover = windowAt(b, rowScale[row], lx, (bank - top) * ((q + 0.5) / 16), scratch);
        if (cover > 0) sum += cover * (scratch.r + scratch.g + scratch.b) * 0.33;
      }
      emission[i] += (sum / 16) * (1 - rowHaze[row]) * ((bank - top) / 0.3);
    }
  }
  const lampAt = (x: number): number => {
    const phase = lampPhase * lampSpacing;
    return Math.round((x - phase) / lampSpacing) * lampSpacing + phase;
  };
  for (let i = 0; i < width; i++) {
    const dx = xs[i] - lampAt(xs[i]);
    lampLight[i] = Math.exp(-(dx * dx) / (0.0035 * 0.0035)) + 0.1 * Math.exp(-(dx * dx) / (0.008 * 0.008));
  }
  // A wider copy of the city light, for reflections nearer the viewer where ripples spread it.
  const spread = Math.max(1, Math.round(0.006 / px));
  let acc = 0;
  for (let i = -spread; i < width + spread; i++) {
    if (i + spread < width) acc += emission[Math.max(0, i + spread)];
    if (i - spread - 1 >= 0) acc -= emission[i - spread - 1];
    if (i >= 0 && i < width) emissionWide[i] = acc / (spread * 2 + 1);
  }

  const building = new Sample();
  return (x, y, i, s, flags) => {
    const color = (flags & COLOR) !== 0;
    s.subject = 0;
    let remain = 1;
    let r = 0;
    let g = 0;
    let b = 0;
    let depth = 0;
    let facade = 0;
    let windows = 0;
    let bridge = 0;
    // The bridge: a slightly tilted deck on piers with arches, a rail and lamp posts.
    const deck = deckY + tilt * (x - 0.75);
    const pierPhase = (x - 0.12) / pierSpacing;
    const pier = Math.abs(pierPhase - Math.round(pierPhase)) * pierSpacing;
    const arch = 0.016 * (1 - (pier / (pierSpacing / 2)) ** 2);
    let bridgeCover = 0;
    let railLight = 0;
    if (y > deck - lampHeight - 0.006 && y < deck + 0.1) {
      bridgeCover = sat((y - deck) / px + 0.5) * sat((deck + 0.014 + arch - y) / px + 0.5);
      bridgeCover = Math.max(bridgeCover, sat((0.011 - pier) / px + 0.5) * sat((y - deck) / px + 0.5) * sat((deck + 0.045 - y) / px + 0.5));
      const lx = x - lampAt(x);
      const post = sat((0.001 - Math.abs(lx)) / px + 0.5) * sat((y - (deck - lampHeight)) / px + 0.5) * sat((deck - y) / px + 0.5);
      const rail = sat((0.0011 - Math.abs(y - (deck - 0.009))) / px + 0.5);
      bridgeCover = Math.max(bridgeCover, post, rail);
      railLight = rail * (1 - post);
    }
    const lx = x - lampAt(x);
    const ly = y - (deck - lampHeight - 0.002);
    const lampD = Math.sqrt(lx * lx + ly * ly);
    if (bridgeCover > 0) {
      if (color) {
        setRgb(building, deckColor, 1);
        addRgb(building, lamp, 0.07 * Math.exp(-Math.abs(y - deck) / 0.004) * (0.3 + lampLight[i]) + railLight * 0.22);
        r += building.r * bridgeCover;
        g += building.g * bridgeCover;
        b += building.b * bridgeCover;
      }
      depth += 0.42 * bridgeCover;
      bridge = bridgeCover;
      remain -= bridgeCover;
    }
    if (remain > 0.001 && y < bank + px) {
      for (let row = ROWS - 1; row >= 0 && remain > 0.001; row--) {
        const p = colBuilding[row * width + i];
        if (p < 0) continue;
        const bl = rows[row][p];
        const top = colTop[row * width + i];
        const w = bl.x1 - bl.x0;
        const bx = x - bl.x0;
        let cover = sat((y - top) / px + 0.5) * sat((bank - y) / px + 0.5);
        let antenna = 0;
        if (bl.antenna > 0) {
          antenna = sat((0.0009 * rowScale[row] - Math.abs(bx - w / 2)) / px + 0.5) * sat((y - (bl.top - bl.antenna)) / px + 0.5) * sat((bl.top + px - y) / px + 0.5);
          cover = Math.max(cover, antenna);
        }
        cover *= sat(bx / px + 0.5) * sat((w - bx) / px + 0.5);
        if (cover <= 0) continue;
        const a = cover * remain;
        let wc = 0;
        if (color || flags & REGIONS) wc = windowAt(bl, rowScale[row], bx, bank - y, scratch);
        if (color) {
          const t = row / (ROWS - 1);
          building.r = facadeFar[0] + (facadeNear[0] - facadeFar[0]) * t;
          building.g = facadeFar[1] + (facadeNear[1] - facadeFar[1]) * t;
          building.b = facadeFar[2] + (facadeNear[2] - facadeFar[2]) * t;
          const sideFace = bl.side > 0 && bx < w * bl.side;
          if (sideFace) mulRgb(building, 1.5);
          const street = Math.exp(-(bank - y) / 0.07);
          addRgb(building, hazeColor, street * 0.07);
          if (wc > 0) {
            const k = wc * (sideFace ? 0.6 : 1);
            building.r += (scratch.r - building.r) * k;
            building.g += (scratch.g - building.g) * k;
            building.b += (scratch.b - building.b) * k;
          }
          if (bl.crown > 0 && y - top < 0.006 * rowScale[row] && y > top) {
            addRgb(building, bl.crown === 1 ? cool : warm, 0.45);
            wc = Math.max(wc, 0.6);
          }
          mixRgb(building, hazeColor, rowHaze[row] * (0.3 + 0.7 * street) * 0.5 + rowHaze[row] * 0.12);
          if (antenna > 0) {
            const blink = time === 0 ? 1 : 0.5 + 0.5 * Math.sin(time * 2.4 + bl.id);
            const ady = y - (bl.top - bl.antenna);
            const adx = bx - w / 2;
            addRgb(building, red, Math.exp(-(ady * ady + adx * adx) / (0.0016 * 0.0016)) * 3 * blink);
          }
          r += building.r * a;
          g += building.g * a;
          b += building.b * a;
        }
        windows += wc * a;
        depth += rowDepth[row] * a;
        facade += a;
        remain -= a;
      }
    }
    let river = 0;
    if (remain > 0.001) {
      const water = sat((y - bank) / px + 0.5);
      if (water < 1) {
        if (color) {
          rampSet(building, skyRamp, y);
          if (y < 0.4) addRgb(building, cool, starField(x, y, px, citySeed + 3, 0.2, time) * (1 - sstep(0.1, 0.4, y)) * 0.6);
          addRgb(building, hazeColor, Math.exp(-Math.max(0, bank - y) / 0.12) * 0.1);
          r += building.r * remain * (1 - water);
          g += building.g * remain * (1 - water);
          b += building.b * remain * (1 - water);
        }
        depth += remain * (1 - water);
      }
      if (water > 0) {
        const d = Math.max(0, y - bank);
        if (color) {
          // The mirrored skyline glow, then streaks of every light, broken into ripples.
          setRgb(building, waterColor, 1);
          // Ripples: bands in perspective, each with its own sideways displacement, so every light
          // becomes a column of short horizontal glints.
          const k0 = 0.015 + d * 0.6;
          const bands = (d / k0) * 90;
          const bandPx = k0 * k0 / (0.015 * 90) / px;
          const fine = sat(bandPx / 2.5 - 0.4);
          const band = Math.floor(bands + time * 0.8);
          const within = bands + time * 0.8 - band;
          const jitter = (valueNoise(x * 28, band * 0.37, citySeed + 1) - 0.5) * (0.003 + d * 0.035) * fine;
          const shift = Math.round(jitter / px);
          const ci = i + shift < 0 ? 0 : i + shift >= width ? width - 1 : i + shift;
          const mirrored = 2 * bank - y;
          const skyGlow = mirrored < colTop[(ROWS - 1) * width + ci] ? Math.exp(-(bank - mirrored) / 0.1) : 0.12;
          addRgb(building, hazeColor, skyGlow * 0.09 * Math.exp(-d / 0.18));
          const glint = sstep(0, 0.3, within) * sstep(1, 0.55, within) * (0.45 + 0.55 * hash01(band, Math.floor(x * 40), citySeed + 2));
          const dash = 0.55 + (glint - 0.55) * fine;
          const near = sat(d / 0.12);
          const city = (emission[ci] + (emissionWide[ci] - emission[ci]) * near) * 0.75 * Math.exp(-d / 0.16);
          const lamps = y > deck ? lampLight[ci] * 1.4 * Math.exp(-(y - deck) / 0.22) : 0;
          addRgb(building, warm, (city + lamps) * dash);
          r += building.r * remain * water;
          g += building.g * remain * water;
          b += building.b * remain * water;
        }
        depth += remain * water * (0.62 - 0.54 * Math.sqrt(sat(d / (1.75 - bank))));
        river = remain * water;
      }
    }
    if (color) {
      // Lamp heads and their halos over everything near them; sodium haze over the lower city.
      const core = sat((0.0024 - lampD) / px + 0.5);
      const glow = Math.exp(-lampD / 0.006) * 0.5 + Math.exp(-lampD / 0.03) * 0.08;
      r += lamp[0] * (core * 4.5 + glow);
      g += lamp[1] * (core * 4.5 + glow);
      b += lamp[2] * (core * 4.5 + glow);
      const haze = Math.exp(-Math.abs(y - (bank - 0.035)) / 0.1) * 0.03;
      r += hazeColor[0] * haze;
      g += hazeColor[1] * haze;
      b += hazeColor[2] * haze;
    }
    s.r = r;
    s.g = g;
    s.b = b;
    s.depth = depth;
    if (flags & REGIONS) {
      const lampMask = sat((0.004 - lampD) / Math.max(px, 0.002) + 0.5);
      s.regions[0] = sat(1 - facade - bridge - river);
      s.regions[1] = sat(facade - windows);
      s.regions[2] = windows;
      s.regions[3] = river;
      s.regions[4] = Math.max(bridge, lampMask);
    }
  };
};

/* ------------------------------------------------------------------------------------------------ */
/* Scene 7: lone tree                                                                                */
/* ------------------------------------------------------------------------------------------------ */

const loneTree: SceneBuilder = (c) => {
  const { width, px, rand, xs } = c;
  const hillX = 0.86 + (rand() - 0.5) * 0.24;
  const hillTop = 0.6 + (rand() - 0.5) * 0.04;
  const treeX = hillX + (rand() - 0.5) * 0.1;
  const sunSide = rand() < 0.6 ? -1 : 1;
  const sunX = treeX + sunSide * (0.5 + rand() * 0.2);
  const sunY = 0.45 + rand() * 0.05;
  const treeSeed = (rand() * 0x7fffffff) | 0;
  const scale = 0.95 + rand() * 0.12;
  const cloudShift = c.vary(1) * 1.5 + c.time * 0.006;
  const cloudCover = 0.53 - c.vary(2) * 0.05;
  const leafShift = Math.round(c.vary(3) * 9);
  const time = c.time;

  const hill = (x: number): number => {
    const u = (x - hillX) / 0.78;
    return hillTop + 0.17 * (1 - Math.exp(-u * u)) + 0.01 * (fbm1(x * 3 + 2, 3, treeSeed + 1) - 0.5);
  };
  const ridgeOct = c.oct(0.014, 4);
  const farOct = c.oct(0.4, 7);
  const cloudOct = c.oct(0.3, 7);
  const midHill = (x: number): number =>
    hillTop - 0.004 - 0.05 * fbm1(x * 2.4 + 9, 3, treeSeed + 2) - 0.008 * fbm1(x * 70, ridgeOct, treeSeed + 7);
  const farHill = (x: number): number => hillTop - 0.035 - 0.075 * fbm1(x * 1.5 + 4, farOct, treeSeed + 3);
  const baseY = hill(treeX) + 0.006;
  const trunkH = 0.15 * scale;
  const crownY = baseY - trunkH - 0.075 * scale;
  // Nine overlapping discs make a broad dome; fbm roughens the outline into leaves.
  const layout = [0, -0.1, 0.095, -0.1, -0.065, 0.085, 0.1, -0.07, 0.09, -0.175, -0.005, 0.07, 0, -0.012, 0.11, 0.175, 0, 0.075, -0.1, 0.05, 0.075, 0.09, 0.055, 0.08, 0.2, 0.04, 0.05];
  const BLOBS = 9;
  const blobs = new Float64Array(BLOBS * 3);
  for (let k = 0; k < BLOBS; k++) {
    blobs[k * 3] = treeX + (layout[k * 3] * sunSide * -1 + (rand() - 0.5) * 0.02) * scale;
    blobs[k * 3 + 1] = crownY + (layout[k * 3 + 1] + (rand() - 0.5) * 0.015) * scale;
    blobs[k * 3 + 2] = layout[k * 3 + 2] * (0.92 + rand() * 0.16) * scale;
  }
  const crownW = 0.29 * scale;
  const crownH = 0.22 * scale;

  const skyRamp = ramp([
    [-0.75, 0x3e6aa6],
    [-0.1, 0x5b88bf],
    [0.2, 0x9bbad4],
    [0.38, 0xdcd2b4],
    [0.5, 0xf8d39a],
    [0.62, 0xffca86],
  ]);
  const sunColor = lin(0xfff0cf);
  const glowColor = lin(0xffc070);
  const cloudLit = lin(0xfff0da);
  const cloudShade = lin(0xa49daf);
  const cloudGold = lin(0xffc983);
  const farColor = lin(0xaab0c6);
  const midColor = lin(0x86998a);
  const grassCrest = lin(0xd9c25a);
  const grassMid = lin(0x9fae47);
  const grassNear = lin(0x587a2a);
  const grassShade = lin(0x34502f);
  const leafDark = lin(0x1e3418);
  const leafMid = lin(0x3f6126);
  const leafLit = lin(0x8c9a3a);
  const rimColor = lin(0xffd27a);
  const bark = lin(0x2b1f17);
  const flower = lin(0xfff3c4);

  const hillTable = new Float32Array(width);
  const hillEdge = new Float32Array(width);
  const hillSlope = new Float32Array(width);
  const midTable = new Float32Array(width);
  const farTable = new Float32Array(width);
  for (let i = 0; i < width; i++) {
    const h0 = hill(xs[i] - px * 0.25);
    const h1 = hill(xs[i] + px * 0.25);
    const slope = (h1 - h0) / (px * 0.5);
    hillTable[i] = (h0 + h1) / 2;
    hillEdge[i] = 1 / (px * Math.sqrt(1 + slope * slope));
    hillSlope[i] = slope;
    midTable[i] = midHill(xs[i]);
    farTable[i] = farHill(xs[i]);
  }

  const leafOct = c.oct(0.045, 8);
  const groundPatch = sat(0.2 / (px * 20));
  /** Signed distance to the crown (negative inside) with a leafy edge; also the nearest disc's normal. */
  const crown = { nx: 0, ny: 0, leaf: 0.5 };
  const clumpOct = c.oct(0.07, 6);
  const leafDetail = sat((0.03 / px - 4) / 8);
  const crownDistance = (x: number, y: number): number => {
    let d = 1e9;
    // The crown's overall dome normal, refined near each disc's own surface.
    let nx = ((x - treeX) / crownW) * 0.9;
    let ny = ((y - crownY) / crownH) * 0.9;
    for (let k = 0; k < BLOBS; k++) {
      const dx = x - blobs[k * 3];
      const dy = y - blobs[k * 3 + 1];
      const len = Math.sqrt(dx * dx + dy * dy);
      const dk = len - blobs[k * 3 + 2];
      const h = sat(0.5 + (0.5 * (d - dk)) / 0.035);
      d = d * (1 - h) + dk * h - 0.035 * h * (1 - h);
      const q = dk / 0.035;
      const w = q * q < 9 ? Math.exp(-q * q) : 0;
      nx += (dx / (len || 1)) * w;
      ny += (dy / (len || 1)) * w;
    }
    const nl = Math.sqrt(nx * nx + ny * ny) || 1;
    crown.nx = nx / nl;
    crown.ny = ny / nl;
    if (d < 0.05) {
      const leaf = fbm(x * 34 + leafShift, y * 34, leafOct, treeSeed + 11);
      crown.leaf = leaf;
      d += (leaf - 0.5) * 0.055 * (1 - 0.5 * sstep(crownY, crownY + 0.12, y));
    } else crown.leaf = 0.5;
    return d;
  };

  const sky = (x: number, y: number, s: Sample): number => {
    rampSet(s, skyRamp, y);
    const dx = x - sunX;
    const dy = y - sunY;
    const d = Math.sqrt(dx * dx + dy * dy);
    addRgb(s, glowColor, Math.exp(-d / 0.4) * 0.45 + Math.exp(-d / 0.07) * 0.65);
    addRgb(s, sunColor, sunDisc(d, 0.022, px) * 3.2);
    // Cumulus with flat bases, lit from the sun's side.
    if (y > -0.45 && y < 0.5) {
      const bandMask = sstep(-0.42, -0.15, y) * (1 - sstep(0.36, 0.48, y));
      if (bandMask > 0.001) {
        const oct = cloudOct;
        const n = fbm(x * 2.1 + cloudShift, y * 3.3, oct, treeSeed + 21);
        const flat = sstep(0.43, 0.37, y + (n - 0.5) * 0.05);
        const dens = sstep(cloudCover, cloudCover + 0.07, n) * bandMask * flat;
        if (dens > 0.001) {
          // Shading from the broad shape only: brighter toward the sun and on top, grey at the base.
          const broad = fbm(x * 2.1 + cloudShift, y * 3.3, 3, treeSeed + 21);
          const toward = fbm((x + sunSide * 0.04) * 2.1 + cloudShift, (y - 0.03) * 3.3, 3, treeSeed + 21);
          const lit = sat(0.55 + (broad - toward) * 6 + (0.4 - y) * 0.6 - sstep(0.3, 0.42, y) * 0.35);
          const near = Math.exp(-d / 0.5);
          s.r += (cloudShade[0] + (cloudLit[0] - cloudShade[0]) * lit + cloudGold[0] * near * lit * 0.7 - s.r) * dens;
          s.g += (cloudShade[1] + (cloudLit[1] - cloudShade[1]) * lit + cloudGold[1] * near * lit * 0.7 - s.g) * dens;
          s.b += (cloudShade[2] + (cloudLit[2] - cloudShade[2]) * lit + cloudGold[2] * near * lit * 0.7 - s.b) * dens;
          return dens;
        }
      }
    }
    return 0;
  };

  return (x, y, i, s, flags) => {
    const color = (flags & COLOR) !== 0;
    // The tree: a tapered trunk with two limbs, under the crown.
    let tree = 0;
    let trunk = 0;
    const tdy = (y - (baseY - trunkH)) / trunkH;
    if (tdy > -0.6 && tdy < 1.05 && Math.abs(x - treeX) < 0.08 * scale) {
      const flare = Math.max(0, tdy - 0.88) * 0.06;
      const half = (0.0075 + 0.006 * tdy * tdy) * scale + flare;
      const bend = Math.sin(tdy * 2.4) * 0.004 * sunSide;
      const t = sat((half - Math.abs(x - treeX - bend)) / px + 0.5) * sat((baseY - y) / px + 0.5) * sat((tdy + 0.3) * 4);
      const lx = x - treeX - bend;
      const up = 0.25 - tdy;
      const limbA = up > 0 ? sat((0.0045 * scale * (1 - up * 1.5) - Math.abs(lx - up * 0.3 * scale)) / px + 0.5) : 0;
      const limbB = up > 0 ? sat((0.004 * scale * (1 - up * 1.5) - Math.abs(-lx - up * 0.24 * scale)) / px + 0.5) : 0;
      trunk = Math.max(t, limbA, limbB);
      tree = trunk;
    }
    let inside = 1;
    let rim = 0;
    let leafy = 0;
    if (Math.abs(x - treeX) < crownW && Math.abs(y - crownY) < crownH) {
      const d = crownDistance(x, y);
      const cover = sat(-d / px + 0.5);
      if (cover > 0) {
        leafy = cover;
        inside = d;
        const facing = crown.nx * sunSide - crown.ny * 0.35;
        rim = sat(facing) * Math.exp(Math.min(0, d) / 0.014) * leafy;
        trunk *= 1 - leafy;
        tree = Math.max(trunk, leafy);
      }
    }
    s.subject = tree;
    const top = hillTable[i];
    const groundCover = sat((y - top) * hillEdge[i] + 0.5);
    const midCover = sat((y - midTable[i]) / px + 0.5);
    const farCover = sat((y - farTable[i]) / px + 0.5);
    let clouds = 0;
    if (color || flags & REGIONS) {
      if (groundCover < 1) {
        clouds = sky(x, y, s);
        if (farCover > 0) {
          const k = farCover * (0.42 + 0.2 * sat((y - farTable[i]) / 0.05));
          const warm = Math.exp(-Math.abs(x - sunX) / 0.5) * 0.3;
          s.r += (farColor[0] * (1 + warm) - s.r) * k;
          s.g += (farColor[1] * (1 + warm * 0.8) - s.g) * k;
          s.b += (farColor[2] - s.b) * k;
        }
        if (midCover > 0) {
          const below = y - midTable[i];
          const k = midCover * (0.6 + 0.25 * sat(below / 0.05));
          const fields = 0.86 + 0.24 * fbm1(x * 14 + 3, 3, treeSeed + 8);
          const shade = (0.78 + 0.32 * Math.exp(-below / 0.01) * (0.4 + Math.exp(-Math.abs(x - sunX) / 0.5))) * fields;
          s.r += (midColor[0] * shade - s.r) * k;
          s.g += (midColor[1] * shade - s.g) * k;
          s.b += (midColor[2] * shade - s.b) * k;
        }
      }
      if (groundCover > 0 && color) {
        const below = Math.max(0, y - top);
        const t = sat(below / 0.55);
        const t1 = sat(t * 2.2);
        // Broad patches of richer and paler grass.
        const patch = groundPatch > 0 ? (fbm(x * 5 + 3, y * 13, 3, treeSeed + 33) - 0.5) * groundPatch : 0;
        let r = grassCrest[0] + (grassMid[0] - grassCrest[0]) * t1;
        let g = grassCrest[1] + (grassMid[1] - grassCrest[1]) * t1;
        let b = grassCrest[2] + (grassMid[2] - grassCrest[2]) * t1;
        const t2 = sstep(0.3, 1, t);
        r += (grassNear[0] - r) * t2;
        g += (grassNear[1] - g) * t2;
        b += (grassNear[2] - b) * t2;
        // The side of the hill turned from the sun is darker.
        const facing = sat(0.5 + hillSlope[i] * sunSide * -1.2 * Math.exp(-below / 0.3));
        const light = (0.72 + 0.45 * facing) * (1 + patch * 0.5);
        g *= 1 + patch * 0.15;
        r *= light;
        g *= light;
        b *= light;
        // Grass streaks, finer toward the crest, swaying slowly.
        const scaleG = 0.2 + below * 3.5;
        const fine = sat((0.0035 * scaleG) / (px * 2.5) - 0.3);
        if (fine > 0) {
          const sway = Math.sin(x * 3 + time * 0.4) * 0.15;
          const streak = valueNoise((x * 300) / scaleG + sway, (y * 24) / scaleG, treeSeed + 31);
          const k = 1 + (streak - 0.5) * 0.4 * fine;
          r *= k;
          g *= k;
          b *= k;
        }
        // Sparse wildflowers in the foreground.
        if (below > 0.08) {
          const cell = 0.006 + below * 0.012;
          const fx = Math.floor(x / cell);
          const fy = Math.floor(y / (cell * 0.6));
          const h = hashInt(fx, fy, treeSeed + 41);
          if ((h & 255) < 6) {
            const ox = (fx + 0.5 + (((h >>> 8) & 255) / 255 - 0.5) * 0.6) * cell;
            const oy = (fy + 0.5) * cell * 0.6;
            const dd = Math.sqrt((x - ox) * (x - ox) + (y - oy) * (y - oy));
            const f = sat((cell * 0.08 - dd) / px + 0.5) * 0.7;
            r += (flower[0] * 0.8 - r) * f;
            g += (flower[1] * 0.75 - g) * f;
            b += (flower[2] * 0.55 - b) * f;
          }
        }
        // Warm light along the crest from the low sun.
        const crest = Math.exp(-below / 0.025) * 0.3 * (0.5 + facing);
        r += glowColor[0] * crest;
        g += glowColor[1] * crest;
        b += glowColor[2] * crest;
        // The long shadow of the tree, away from the sun.
        const along = (x - treeX) * -sunSide;
        if (along > -0.02) {
          const off = y - (baseY + along * 0.045);
          const t3 = sat(along / 0.62);
          const widthAt = 0.005 + 0.048 * sstep(0.18, 0.55, t3) * (1 - sstep(0.85, 1.05, t3));
          const shadow = sstep(widthAt + 0.012, widthAt - 0.004, Math.abs(off)) * (1 - sstep(0.88, 1.08, t3)) * 0.72;
          r += (grassShade[0] * 0.8 - r) * shadow;
          g += (grassShade[1] * 0.85 - g) * shadow;
          b += (grassShade[2] * 1.2 - b) * shadow;
        }
        s.r += (r - s.r) * groundCover;
        s.g += (g - s.g) * groundCover;
        s.b += (b - s.b) * groundCover;
      }
      if (tree > 0 && color) {
        let r: number;
        let g: number;
        let b: number;
        if (leafy <= 0) {
          const lit = (x - treeX) * sunSide > 0.002 ? 1 : 0;
          r = bark[0] + rimColor[0] * lit * 0.12;
          g = bark[1] + rimColor[1] * lit * 0.09;
          b = bark[2] + rimColor[2] * lit * 0.04;
        } else {
          // Leaf clumps: lighter toward the sun and the top, darker underneath and inside.
          const broadClump = fbm(x * 15 + leafShift, y * 15, clumpOct, treeSeed + 12);
          const clump = sstep(0.36, 0.66, broadClump * (1 - 0.4 * leafDetail) + crown.leaf * 0.4 * leafDetail);
          const sunward = sat(0.5 + ((x - treeX) / crownW) * sunSide * 0.75 - ((y - crownY) / crownH) * 0.45);
          const under = sstep(-0.02, 0.1, y - crownY);
          const depthIn = sstep(0, -0.05, inside);
          const tone = sat(clump * (0.45 + 0.75 * sunward) * (1 - under * 0.65) * (1 - depthIn * 0.25));
          r = leafDark[0] + (leafMid[0] - leafDark[0]) * tone + (leafLit[0] - leafMid[0]) * sstep(0.55, 1, tone);
          g = leafDark[1] + (leafMid[1] - leafDark[1]) * tone + (leafLit[1] - leafMid[1]) * sstep(0.55, 1, tone);
          b = leafDark[2] + (leafMid[2] - leafDark[2]) * tone + (leafLit[2] - leafMid[2]) * sstep(0.55, 1, tone);
          r += rimColor[0] * rim * 0.9;
          g += rimColor[1] * rim * 0.75;
          b += rimColor[2] * rim * 0.3;
          if (trunk > 0) {
            r += (bark[0] - r) * trunk;
            g += (bark[1] - g) * trunk;
            b += (bark[2] - b) * trunk;
          }
        }
        s.r += (r - s.r) * tree;
        s.g += (g - s.g) * tree;
        s.b += (b - s.b) * tree;
      }
    }
    const groundDepth = 0.64 - 0.56 * Math.sqrt(sat((y - top) / (1.75 - top)));
    const backDepth = 1 - 0.1 * farCover - 0.12 * midCover;
    let depth = backDepth + (groundDepth - backDepth) * groundCover;
    depth += (0.48 - depth) * tree;
    s.depth = depth;
    if (flags & REGIONS) {
      const back = Math.max(farCover, midCover);
      const skyPart = (1 - groundCover) * (1 - back) * (1 - tree);
      s.regions[0] = sat(skyPart - clouds * skyPart);
      s.regions[1] = tree;
      s.regions[2] = sat((groundCover + back * (1 - groundCover) * 0.5) * (1 - tree));
      s.regions[3] = clouds * skyPart;
    }
  };
};

/* ------------------------------------------------------------------------------------------------ */
/* Scene 8: ringed planet                                                                            */
/* ------------------------------------------------------------------------------------------------ */

const ringedPlanet: SceneBuilder = (c) => {
  const { px, rand } = c;
  const pcx = 0.74 + (rand() - 0.5) * 0.22;
  const pcy = 0.52 + (rand() - 0.5) * 0.08;
  const radius = 0.24 + rand() * 0.04;
  const incline = 0.24 + rand() * 0.12;
  const roll = -0.32 + rand() * 0.28;
  const spaceSeed = (rand() * 0x7fffffff) | 0;
  const nebulaShift = c.vary(1) * 1.2;
  const bandShift = c.vary(2) * 0.3 + c.time * 0.004;
  const starSeed = spaceSeed + 5 + Math.round(c.vary(3) * 40);
  const ringSeed = spaceSeed + 9;
  // Ring plane normal (the planet's axis) in view space: x right, y down, z toward the viewer.
  const cr = Math.cos(roll);
  const sr = Math.sin(roll);
  const nY0 = -Math.cos(incline);
  const nX = -sr * nY0;
  const nY = cr * nY0;
  const nZ = Math.sin(incline);
  // An equatorial axis for band turbulence.
  const eX = cr;
  const eY = sr;
  // Light from the upper left, slightly in front.
  const ll = Math.sqrt(0.72 * 0.72 + 0.42 * 0.42 + 0.55 * 0.55);
  const LX = -0.72 / ll;
  const LY = -0.42 / ll;
  const LZ = 0.55 / ll;
  const LN = LX * nX + LY * nY + LZ * nZ;

  const bandRamp = ramp([
    [-1, 0x8c93ad],
    [-0.75, 0xb8a49a],
    [-0.5, 0xe2c7a3],
    [-0.36, 0xb98260],
    [-0.24, 0xf0dcbc],
    [-0.12, 0xc99872],
    [-0.02, 0xf6e6c8],
    [0.1, 0xd7a07a],
    [0.2, 0x9e5f48],
    [0.3, 0xe9cfae],
    [0.45, 0xc18e70],
    [0.62, 0xe4ccae],
    [0.8, 0xa7a0aa],
    [1, 0x8a90ab],
  ]);
  const space = lin(0x03030a);
  const violet = lin(0x6a32a6);
  const rose = lin(0xb4508e);
  const teal = lin(0x138a8e);
  const glowViolet = lin(0xc79cff);
  const dust = lin(0x07050d);
  const starColor = lin(0xeef0ff);
  const atmosphere = lin(0x9fd4ff);
  const ringLight = lin(0xeadcc2);
  const ringDark = lin(0x8a7563);
  const night = lin(0x0b0a12);

  // Ring density and tone over the ring radius (in planet radii). The raw profile has fine ringlets;
  // two box-filtered copies (one pixel wide along the ring, one across its narrow axis) are blended
  // per pixel by the local footprint, so ringlets stay sharp where they are wide on screen and
  // average out instead of aliasing where they are compressed.
  const ringIn = 1.38;
  const ringOut = 2.3;
  const ringLo = ringIn - 0.12;
  const ringHi = ringOut + 0.12;
  const footSharp = px / radius;
  const footWide = footSharp / Math.max(0.12, Math.sin(incline));
  const rawStep = Math.min(0.0008, footSharp / 3);
  const rawN = Math.ceil((ringHi - ringLo) / rawStep) + 1;
  const prefix = new Float64Array(rawN + 1);
  const prefixTone = new Float64Array(rawN + 1);
  for (let j = 0; j < rawN; j++) {
    const rho = ringLo + j * rawStep;
    const t = (rho - ringIn) / (ringOut - ringIn);
    let dens = 0.3 + 0.5 * fbm1(rho * 14, 3, ringSeed + 1) + (fbm1(rho * 90, 4, ringSeed) - 0.5) * 0.4;
    dens *= 0.5 + 0.5 * sstep(0, 0.35, t);
    dens *= 1 - 0.95 * sstep(0.03, 0.02, Math.abs(rho - 1.93));
    dens *= 1 - 0.75 * sstep(0.008, 0.006, Math.abs(rho - 2.17));
    const inside = rho >= ringIn && rho <= ringOut ? 1 : 0;
    prefix[j + 1] = prefix[j] + sat(dens) * inside;
    prefixTone[j + 1] = prefixTone[j] + (0.4 + 0.6 * fbm1(rho * 22, 2, ringSeed + 3)) * (0.75 + 0.25 * sat(t));
  }
  const RING_N = 2048;
  const ringStep = (ringHi - ringLo) / (RING_N - 1);
  const ringSharp = new Float32Array(RING_N);
  const ringWide = new Float32Array(RING_N);
  const ringTone = new Float32Array(RING_N);
  const boxAverage = (table: Float64Array, rho: number, width: number): number => {
    const w = Math.max(width, rawStep);
    const j0 = Math.max(0, Math.min(rawN, Math.round((rho - w / 2 - ringLo) / rawStep)));
    const j1 = Math.max(0, Math.min(rawN, Math.round((rho + w / 2 - ringLo) / rawStep)));
    return j1 > j0 ? (table[j1] - table[j0]) / (j1 - j0) : 0;
  };
  for (let j = 0; j < RING_N; j++) {
    const rho = ringLo + j * ringStep;
    ringSharp[j] = boxAverage(prefix, rho, footSharp);
    ringWide[j] = boxAverage(prefix, rho, footWide);
    ringTone[j] = boxAverage(prefixTone, rho, footSharp * 2);
  }
  /** Ring density at `rho`; `blur` 0 uses the sharp table, 1 the wide one. */
  const ringAt = (rho: number, blur: number): number => {
    const f = (rho - ringLo) / ringStep;
    if (f <= 0 || f >= RING_N - 1) return 0;
    const j = f | 0;
    const u = f - j;
    const sharp = ringSharp[j] + (ringSharp[j + 1] - ringSharp[j]) * u;
    if (blur <= 0) return sharp;
    const wide = ringWide[j] + (ringWide[j + 1] - ringWide[j]) * u;
    return sharp + (wide - sharp) * blur;
  };

  // The nebula is soft, so it is computed every three pixels and interpolated.
  const nebOct = Math.max(1, c.oct(0.5, 7) - 1.5);
  let nebulaField: CoarseField | null = null;
  const fillNebula = (x: number, y: number, out: Float32Array, o: number): void => {
    const warp = fbm(x * 0.8 + 11, y * 0.8 - 4, 3, spaceSeed + 3) - 0.5;
    const n1 = fbm(x * 1.15 + warp * 0.9 + nebulaShift, y * 1.15 + warp * 0.7, nebOct, spaceSeed + 1);
    const n2 = fbm(x * 2.2 - 3 + nebulaShift * 0.5, y * 2.2 + 1.7, nebOct, spaceSeed + 2);
    const fil = 1 - Math.abs(2 * fbm(x * 2.6 + warp * 1.6, y * 2.6 - warp, nebOct, spaceSeed + 4) - 1);
    const cloud = sstep(0.36, 0.8, n1);
    const lane = sstep(0.5, 0.64, n2) * cloud;
    const mixT = sstep(0.32, 0.7, n2);
    const hot = sstep(0.62, 0.9, n1);
    const amount = cloud * cloud * 0.4;
    const filament = fil * fil * fil * fil * cloud * 0.22;
    let r = space[0] + ((violet[0] + (rose[0] - violet[0]) * hot) * (1 - mixT) + teal[0] * mixT) * amount + glowViolet[0] * filament;
    let g = space[1] + ((violet[1] + (rose[1] - violet[1]) * hot) * (1 - mixT) + teal[1] * mixT) * amount + glowViolet[1] * filament;
    let b = space[2] + ((violet[2] + (rose[2] - violet[2]) * hot) * (1 - mixT) + teal[2] * mixT) * amount + glowViolet[2] * filament;
    r += (dust[0] - r) * lane * 0.75;
    g += (dust[1] - g) * lane * 0.75;
    b += (dust[2] - b) * lane * 0.75;
    out[o] = r;
    out[o + 1] = g;
    out[o + 2] = b;
    out[o + 3] = lane;
  };

  const bandOct = c.oct(0.08 * radius, 7);
  const ring = new Sample();
  const ringShade = (u: number, v: number, rz: number, rho: number, dens: number): void => {
    const f = Math.min(RING_N - 1, Math.max(0, (rho - ringLo) / ringStep));
    const tone = ringTone[f | 0];
    ring.r = ringDark[0] + (ringLight[0] - ringDark[0]) * tone;
    ring.g = ringDark[1] + (ringLight[1] - ringDark[1]) * tone;
    ring.b = ringDark[2] + (ringLight[2] - ringDark[2]) * tone;
    // The planet's shadow on the rings: does the ray toward the light hit the sphere?
    const b = u * LX + v * LY + rz * LZ;
    const disc = b * b - (u * u + v * v + rz * rz - 1);
    let k = 0.72 + 0.45 * dens;
    if (disc > 0 && b < 0) k *= 1 - 0.92 * sat(Math.sqrt(disc) / 0.06);
    mulRgb(ring, k);
  };

  return (x, y, _i, s, flags) => {
    const color = (flags & COLOR) !== 0;
    const u = (x - pcx) / radius;
    const v = (y - pcy) / radius;
    const r2 = u * u + v * v;
    const dist = Math.sqrt(r2);
    const pr = px / radius;
    const planetCover = sat((1 - dist) / pr + 0.5);
    // Where the view ray (orthographic, along z) meets the ring plane.
    const rz = -(u * nX + v * nY) / nZ;
    const rho = Math.sqrt(r2 + rz * rz);
    let dens = 0;
    let blur = 0;
    if (rho > ringLo && rho < ringHi) {
      // Footprint of this pixel in ring radii, from the gradient of rho across the screen.
      const gu = (u - (rz * nX) / nZ) / rho;
      const gv = (v - (rz * nY) / nZ) / rho;
      const foot = Math.sqrt(gu * gu + gv * gv) * footSharp;
      blur = footWide > footSharp ? sat((foot - footSharp) / (footWide - footSharp)) : 0;
      dens = ringAt(rho, blur);
    }
    const pz = r2 < 1 ? Math.sqrt(1 - r2) : 0;
    const ringFront = rz > pz;
    const ringAlpha = dens * 0.92 * (planetCover > 0 && !ringFront ? 1 - planetCover : 1);
    let stars = 0;
    if (color || flags & REGIONS) {
      nebulaField ??= new CoarseField(c, 3, 4, fillNebula);
      nebulaField.sample(x, y);
      const out = nebulaField.out;
      const lane = out[3];
      s.r = out[0];
      s.g = out[1];
      s.b = out[2];
      stars = starField(x, y, px, starSeed, 0.5, c.time) * (1 - lane * 0.85);
      if (stars > 0.0003) addRgb(s, starColor, stars);
    }
    if (color) {
      // Atmosphere halo outside the lit limb.
      if (dist > 0.96 && dist < 1.25) {
        const lit = sat(0.3 + (u * LX + v * LY) / Math.max(dist, 1e-3));
        const atmo = Math.exp(-(dist - 1) / 0.03) * lit * (dist > 1 ? 1 : sat((dist - 0.96) / 0.04));
        addRgb(s, atmosphere, atmo * 0.32);
      }
      if (dens > 0 && !ringFront) {
        ringShade(u, v, rz, rho, dens);
        s.r += (ring.r - s.r) * ringAlpha;
        s.g += (ring.g - s.g) * ringAlpha;
        s.b += (ring.b - s.b) * ringAlpha;
      }
      if (planetCover > 0) {
        // Latitude bands with turbulence, a soft terminator, limb darkening and the rings' shadow.
        const lat = u * nX + v * nY + pz * nZ;
        const lon = u * eX + v * eY;
        const oct = bandOct;
        const turb = fbm(lon * 3 + bandShift, lat * 16, oct, spaceSeed + 30) - 0.5;
        const swirl = fbm(lon * 7 - bandShift, lat * 40, Math.max(1, oct - 1), spaceSeed + 31) - 0.5;
        rampSet(ring, bandRamp, lat + turb * 0.07 + swirl * 0.022);
        const lambert = LX * u + LY * v + LZ * pz;
        const terminator = sstep(-0.08, 0.32, lambert);
        let k = terminator * (0.5 + 0.5 * Math.sqrt(pz)) * (0.55 + 0.6 * sat(lambert));
        if (Math.abs(LN) > 1e-3) {
          const t = -(u * nX + v * nY + pz * nZ) / LN;
          if (t > 0) {
            const qx = u + LX * t;
            const qy = v + LY * t;
            const qz = pz + LZ * t;
            k *= 1 - 0.8 * ringAt(Math.sqrt(qx * qx + qy * qy + qz * qz), 1);
          }
        }
        const rim = (1 - pz) * (1 - pz) * (1 - pz) * sat(lambert + 0.25) * 0.55;
        s.r += (ring.r * k + night[0] * (1 - terminator) + atmosphere[0] * rim - s.r) * planetCover;
        s.g += (ring.g * k + night[1] * (1 - terminator) + atmosphere[1] * rim - s.g) * planetCover;
        s.b += (ring.b * k + night[2] * (1 - terminator) + atmosphere[2] * rim - s.b) * planetCover;
      }
      if (dens > 0 && ringFront) {
        ringShade(u, v, rz, rho, dens);
        s.r += (ring.r - s.r) * ringAlpha;
        s.g += (ring.g - s.g) * ringAlpha;
        s.b += (ring.b - s.b) * ringAlpha;
      }
    }
    const planetDepth = 0.5 - 0.06 * pz;
    const ringDepth = 0.5 - rz * 0.06;
    let depth = 1 - 0.03 * (1 - sat(stars * 6));
    if (!ringFront) depth += (ringDepth - depth) * ringAlpha;
    depth += (planetDepth - depth) * planetCover;
    if (ringFront) depth += (ringDepth - depth) * ringAlpha;
    s.depth = depth;
    s.subject = Math.max(planetCover, ringAlpha);
    if (flags & REGIONS) {
      const behind = 1 - Math.max(planetCover, ringAlpha);
      const starMask = sat(stars * 6) * behind;
      s.regions[0] = ringFront ? planetCover * (1 - ringAlpha) : planetCover;
      s.regions[1] = ringAlpha;
      s.regions[2] = starMask;
      s.regions[3] = sat(behind - starMask);
    }
  };
};

const BUILDERS: readonly SceneBuilder[] = [duskRidges, oceanHorizon, glassOrb, aurora, dunes, nightCity, loneTree, ringedPlanet];

/* ------------------------------------------------------------------------------------------------ */
/* Painting                                                                                          */
/* ------------------------------------------------------------------------------------------------ */

/** Options of every scene function. */
export interface SceneOptions {
  /** Integer of any size (rounded; negative and five-digit seeds work); moves the composition by bounded amounts, so every seed is composed. Default 0. */
  seed?: number;
  /** 0 to 1: perturbs only secondary features (clouds, mist, windows, stars, rays), smoothly, so children of one `seed` resemble it and each value gives a different child. Default 0. */
  variation?: number;
  /** Seconds; animates slow features (drifting clouds and mist, waves, aurora rays, blinking lights). Default 0. */
  time?: number;
  /** World rectangle to paint, ideally with the aspect of the pixel size and inside `SCENE_WORLD`. Defaults to `fitViewport(width / height, { focal: getScene(id).focal })`. */
  viewport?: Viewport;
  /** 0 to 1: adds up to two fbm octaves beyond the pixel footprint, for upscaling demos. Default 0. */
  detail?: number;
}

/** Incremental paint for time-slicing. */
export interface ScenePainter {
  /** The target image. Opaque pixels appear row by row; unpainted rows are transparent black. */
  readonly image: ImageData;
  /** Rows painted so far, counted contiguously from the top. */
  readonly rowsPainted: number;
  /** Paints rows `[from, to)` (clamped). Paint top-down: `paintRows(p.rowsPainted, p.rowsPainted + 24)`. */
  paintRows(from: number, to: number): void;
}

/** Resolved scene inputs shared by the paint and the masks. */
interface Prepared {
  readonly width: number;
  readonly height: number;
  readonly y0: number;
  readonly sy: number;
  readonly context: SceneContext;
  readonly shader: Shader;
  readonly seed: number;
}

function mixSeed(seed: number, salt: number): number {
  const s = Number.isFinite(seed) ? Math.round(seed) : 0;
  const lo = s % 4294967296;
  const hi = Math.floor(s / 4294967296);
  return hashInt(lo, hi, salt * 0x632be5ab + 0x5bd1e995);
}

function prepare(id: SceneId, width: number, height: number, options: SceneOptions): Prepared {
  const w = Math.max(1, Math.round(Number.isFinite(width) ? width : 1));
  const h = Math.max(1, Math.round(Number.isFinite(height) ? height : 1));
  const index = SCENE_INDEX[id] ?? 0;
  const info = SCENES[index];
  const view = options.viewport ?? fitViewport(w / h, { focal: info.focal });
  const vw = view.width > 0 ? view.width : SCENE_FRAME.width;
  const vh = view.height > 0 ? view.height : SCENE_FRAME.height;
  const sx = vw / w;
  const sy = vh / h;
  const px = sy;
  const xs = new Float64Array(w);
  for (let i = 0; i < w; i++) xs[i] = view.x + (i + 0.5) * sx;
  const seed = mixSeed(options.seed ?? 0, index + 1);
  const variation = sat(options.variation ?? 0);
  const detail = sat(options.detail ?? 0);
  const time = Number.isFinite(options.time) ? (options.time ?? 0) : 0;
  const context: SceneContext = {
    width: w,
    height: h,
    view: { x: view.x, y: view.y, width: vw, height: vh },
    xs,
    px,
    time,
    detail,
    seed,
    rand: mulberry32(seed),
    vary(key: number) {
      if (variation <= 0) return 0;
      return (valueNoise(variation * 5.3, key * 7.13 + 0.5, seed ^ 0x2545f491) * 2 - 1) * Math.min(1, variation * 1.6);
    },
    oct(wavelength: number, max = 8) {
      const o = Math.log2(wavelength / (px * (3 - 1.5 * detail)));
      const top = max + 2 * detail;
      return o < 1 ? 1 : o > top ? top : o;
    },
  };
  return { width: w, height: h, y0: view.y + sy * 0.5, sy, context, shader: BUILDERS[index](context), seed };
}

let encodeTable: Float32Array | null = null;

/** Linear 0 to 1 to sRGB 0 to 255 (fractional), 16384 steps, read as nearest. */
function encodeLut(): Float32Array {
  if (encodeTable) return encodeTable;
  const table = new Float32Array(16385);
  for (let i = 0; i <= 16384; i++) {
    const v = i / 16384;
    table[i] = 255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * Math.pow(v, 1 / 2.4) - 0.055);
  }
  encodeTable = table;
  return table;
}

/** Whether a Uint32Array view writes RGBA bytes in memory order (little-endian). */
let littleEndian: boolean | null = null;

/**
 * Allocates the ImageData and per-scene constants (a few ms at most: column tables, profiles); paint with
 * `paintRows`, top-down, a band per frame. Sizes are rounded and at least 1. Browser only (constructs an
 * `ImageData`). Banded and one-shot paints are identical pixel for pixel.
 */
export function createScenePainter(id: SceneId, width: number, height: number, options: SceneOptions = {}): ScenePainter {
  const prepared = prepare(id, width, height, options);
  const { width: w, height: h, y0, sy, context, shader } = prepared;
  const image = new ImageData(w, h);
  const data = image.data;
  littleEndian ??= new Uint8Array(new Uint32Array([1]).buffer)[0] === 1;
  const words = littleEndian ? new Uint32Array(data.buffer, data.byteOffset, w * h) : null;
  const sample = new Sample();
  const table = encodeLut();
  const grainSeed = prepared.seed ^ 0x6a09e667;
  const xs = context.xs;
  const vignetteX = new Float32Array(w);
  for (let i = 0; i < w; i++) {
    const v = ((i + 0.5) / w) * 2 - 1;
    vignetteX[i] = v * v * 0.5;
  }
  let painted = 0;
  /** Filmic shoulder above 0.6, sRGB encode, triangular dither; returns a byte. */
  const encode = (v: number, dither: number): number => {
    const x = v <= 0.6 ? v : 0.6 + (v - 0.6) / (1 + (v - 0.6) / 0.45);
    if (x <= 0) return 0;
    const out = table[x >= 1 ? 16384 : (x * 16384 + 0.5) | 0] + dither + 0.5;
    return out <= 0 ? 0 : out >= 255 ? 255 : out | 0;
  };
  return {
    image,
    get rowsPainted() {
      return painted;
    },
    paintRows(from: number, to: number) {
      const start = Math.max(0, Math.floor(from));
      const end = Math.min(h, Math.ceil(to));
      for (let j = start; j < end; j++) {
        const y = y0 + j * sy;
        const vy = ((j + 0.5) / h) * 2 - 1;
        const vyy = vy * vy * 0.5;
        let p = j * w;
        for (let i = 0; i < w; i++, p++) {
          shader(xs[i], y, i, sample, COLOR);
          const r2 = vignetteX[i] + vyy;
          const hsh = hashInt(i, j, grainSeed);
          const k = (1 - 0.06 * r2 * r2) * (1 + ((hsh & 1023) * 0.0009765625 - 0.5) * 0.024);
          const red = encode(sample.r * k, ((hsh >>> 10) & 127) * 0.0078125 - ((hsh >>> 17) & 127) * 0.0078125);
          const green = encode(sample.g * k, ((hsh >>> 12) & 127) * 0.0078125 - ((hsh >>> 19) & 127) * 0.0078125);
          const blue = encode(sample.b * k, ((hsh >>> 14) & 127) * 0.0078125 - ((hsh >>> 21) & 127) * 0.0078125);
          if (words) words[p] = 0xff000000 | (blue << 16) | (green << 8) | red;
          else {
            const o = p * 4;
            data[o] = red;
            data[o + 1] = green;
            data[o + 2] = blue;
            data[o + 3] = 255;
          }
        }
      }
      if (start <= painted && end > painted) painted = end;
    },
  };
}

/** Synchronous paint (about 10 to 16 ms at 240x160, 55 to 100 ms at 640x400). Browser only (constructs an `ImageData`). */
export function paintScene(id: SceneId, width: number, height: number, options: SceneOptions = {}): ImageData {
  const painter = createScenePainter(id, width, height, options);
  painter.paintRows(0, painter.image.height);
  return painter.image;
}

function evaluate(id: SceneId, width: number, height: number, options: SceneOptions, flags: number, write: (index: number, s: Sample) => void): number {
  const { width: w, height: h, y0, sy, context, shader } = prepare(id, width, height, options);
  const sample = new Sample();
  for (let j = 0; j < h; j++) {
    const y = y0 + j * sy;
    for (let i = 0; i < w; i++) {
      shader(context.xs[i], y, i, sample, flags);
      write(j * w + i, sample);
    }
  }
  return w * h;
}

/** Depth 0 near to 1 far, same geometry as the paint (sky and space are 1); row-major, `width * height` values. Runs anywhere. */
export function sceneDepth(id: SceneId, width: number, height: number, options: SceneOptions = {}): Float32Array {
  const size = Math.max(1, Math.round(width)) * Math.max(1, Math.round(height));
  const out = new Float32Array(size);
  evaluate(id, width, height, options, DEPTH, (index, s) => {
    out[index] = s.depth < 0 ? 0 : s.depth > 1 ? 1 : s.depth;
  });
  return out;
}

/** Antialiased subject coverage 0 to 1 (orb, tree, planet with rings); zeros without a subject (`getScene(id).subject`). Row-major. Runs anywhere. */
export function sceneSubject(id: SceneId, width: number, height: number, options: SceneOptions = {}): Float32Array {
  const size = Math.max(1, Math.round(width)) * Math.max(1, Math.round(height));
  const out = new Float32Array(size);
  if (!getScene(id).subject) return out;
  evaluate(id, width, height, options, SUBJECT, (index, s) => {
    out[index] = s.subject;
  });
  return out;
}

/**
 * Soft masks 0 to 1 per region name (`getScene(id).regions`, in that key order), row-major, same geometry as the
 * paint. Masks may overlap (a sun inside the sky, windows on buildings) and fine features average out at small
 * sizes (32x18 works). Runs anywhere.
 */
export function sceneRegions(id: SceneId, width: number, height: number, options: SceneOptions = {}): Readonly<Record<string, Float32Array>> {
  const names = getScene(id).regions;
  const size = Math.max(1, Math.round(width)) * Math.max(1, Math.round(height));
  const masks = names.map(() => new Float32Array(size));
  evaluate(id, width, height, options, REGIONS, (index, s) => {
    for (let k = 0; k < masks.length; k++) masks[k][index] = sat(s.regions[k]);
  });
  const out: Record<string, Float32Array> = {};
  names.forEach((name, k) => {
    out[name] = masks[k];
  });
  return out;
}
