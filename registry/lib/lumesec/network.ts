/**
 * LumeSec Elements · Network engine
 * https://elements.lumesec.ai
 *
 * Shared runtime for the Network components:
 * theme tokens, the custom-element base class, the animation loop and drawing helpers.
 * Importing this module has no side effects on the server.
 */

/** An sRGB colour as `[red, green, blue]`, each 0 to 255. */
export type RGB = [number, number, number];

/** A point in CSS pixels. */
export type Point = [x: number, y: number];

/** End points of a straight link, or the four control points of a cubic bezier. */
export type ControlPoints = readonly [Point, Point] | readonly [Point, Point, Point, Point];

/** A sampled path point with the path length travelled up to it. */
export type PathSample = [x: number, y: number, distance: number];

/** A path sampled into points with cumulative length, for moving particles along it. */
export interface SampledPath {
  pts: PathSample[];
  /** Total length in CSS pixels. */
  len: number;
}

/** A position on a sampled path and the unit tangent there. */
export type PathPosition = [x: number, y: number, tx: number, ty: number];

/* ============================================================== helpers */

/** The `prefers-reduced-motion` query. On the server a stand-in that never matches. */
export const RM: Pick<MediaQueryList, "matches" | "addEventListener"> =
  typeof matchMedia === "undefined"
    ? { matches: false, addEventListener() {} }
    : matchMedia("(prefers-reduced-motion: reduce)");

/** True when the user asked for reduced motion. */
export const reduced = (): boolean => RM.matches;

/** A full turn in radians. */
export const TAU = Math.PI * 2;

/** `value` limited to the range `min`..`max`. */
export const clamp = (value: number, min: number, max: number): number => Math.min(max, Math.max(min, value));

/** Linear interpolation from `a` to `b`. */
export const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;

/** A random number between `min` and `max`. */
export const rand = (min: number, max: number): number => min + Math.random() * (max - min);

/** The high-resolution clock in seconds. */
export const now = (): number => performance.now() / 1000;

/** Cubic ease-out for a progress value; clamps to 0..1. */
export const ease = (u: number): number => 1 - Math.pow(1 - clamp(u, 0, 1), 3);

/** Linear mix of two RGB colours. */
export const mix = (a: RGB, b: RGB, t: number): RGB => [
  a[0] + (b[0] - a[0]) * t,
  a[1] + (b[1] - a[1]) * t,
  a[2] + (b[2] - a[2]) * t,
];

/** CSS `rgba()` string for an RGB colour. */
export const rgba = (c: RGB, a = 1): string => `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a})`;

/** Deterministic pseudo-random number in 0..1 for a seed. */
export const hash = (n: number): number => {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
};

const HTML_ESCAPES: Record<string, string> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
};

/** Escape a value for use in HTML text or a quoted attribute. */
export const esc = (value: unknown): string => String(value).replace(/[&<>"']/g, (char) => HTML_ESCAPES[char]);

/** Rounded integer with thousands separators: "12,480". */
export const fmtInt = (n: number): string => Math.round(n).toLocaleString("en-US");

/** Mbit/s → "412 Mb/s" / "1.24 Gb/s" / "820 kb/s"; `short` drops the unit to "G", "M" or "k". */
export const fmtRate = (mbps: number, short?: boolean): string => {
  if (mbps >= 1000) return `${(mbps / 1000).toFixed(mbps >= 10000 ? 1 : 2)} ${short ? "G" : "Gb/s"}`;
  if (mbps >= 1) return `${mbps >= 100 ? Math.round(mbps) : mbps.toFixed(mbps >= 10 ? 0 : 1)} ${short ? "M" : "Mb/s"}`;
  return `${Math.round(mbps * 1000)} ${short ? "k" : "kb/s"}`;
};

/** GB → "1.20 TB" / "96.0 GB" / "512 MB". */
export const fmtBytes = (gb: number): string => {
  if (gb >= 1000) return `${(gb / 1000).toFixed(2)} TB`;
  if (gb >= 1) return `${gb.toFixed(gb >= 100 ? 0 : 1)} GB`;
  return `${Math.round(gb * 1000)} MB`;
};

/** Seconds → "45d 0h" / "3h 12m" / "8m". */
export const fmtDur = (seconds: number): string => {
  const days = Math.floor(seconds / 86400);
  const hours = Math.floor((seconds % 86400) / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  if (days) return `${days}d ${hours}h`;
  if (hours) return `${hours}h ${minutes}m`;
  return `${minutes}m`;
};

const pad2 = (n: number): string => String(n).padStart(2, "0");

/** Local wall-clock time as "HH:MM:SS". */
export const isoTime = (date = new Date()): string =>
  `${pad2(date.getHours())}:${pad2(date.getMinutes())}:${pad2(date.getSeconds())}`;

/* ============================================================== tokens */

/**
 * Shadow-root CSS shared by every Network element: private `--_*` tokens and the common classes.
 * Each token reads the public `--ui-*` override first, then the shadcn theme or the LumeSec accent tokens,
 * then a fallback for pages without a theme.
 */
export const TOKENS = `
  :host {
    --_bg: var(--ui-surface, var(--card, #ffffff));
    --_page: var(--ui-page, var(--background, #fafafa));
    --_sunk: var(--ui-track, var(--muted, #f4f4f5));
    --_fg: var(--ui-fg, var(--foreground, #09090b));
    --_fg2: var(--ui-fg2, color-mix(in oklab, var(--foreground, #09090b) 30%, var(--muted-foreground, #71717b)));
    --_fg3: var(--ui-muted, var(--muted-foreground, #71717b));
    --_fg4: var(--ui-faint, color-mix(in oklab, var(--muted-foreground, #71717b) 68%, var(--background, #ffffff)));
    --_bd: var(--ui-border, var(--border, #e4e4e7));
    --_bd2: var(--ui-border-strong, var(--input, #d4d4d8));
    --_bd3: var(--ui-border-subtle, color-mix(in oklab, var(--border, #e4e4e7) 70%, var(--background, #ffffff)));
    --_ac: var(--ui-accent, var(--lumesec, #6219f3));
    --_acbg: var(--ui-accent-bg, color-mix(in oklab, var(--lumesec, #6219f3) 12%, transparent));
    --_acbd: var(--ui-accent-border, color-mix(in oklab, var(--lumesec, #6219f3) 40%, transparent));
    --_fgb: var(--ui-accent-text, var(--lumesec, #6219f3));
    --_e2: var(--electric-200, color-mix(in oklab, var(--lumesec-soft, #a685ff) 60%, #ffffff));
    --_e3: var(--electric-300, var(--lumesec-soft, #a685ff));
    --_e4: var(--electric-400, color-mix(in oklab, var(--lumesec, #6219f3) 45%, var(--lumesec-soft, #a685ff)));
    --_e5: var(--electric-500, var(--lumesec, #6219f3));
    --_ok: var(--ui-ok, var(--lumesec-success, #00a14b));
    --_bad: var(--ui-danger, var(--destructive, #e5484d));
    --_warn: var(--ui-warn, var(--lumesec-warning, #d97706));
    --_info: var(--ui-info, var(--lumesec-info, #1e40af));
    --_sans: var(--ui-font, var(--font-sans, 'Geist', ui-sans-serif, system-ui, sans-serif));
    --_mono: var(--ui-mono, var(--font-mono, 'Geist Mono', ui-monospace, 'SF Mono', monospace));
    --_r: var(--ui-radius, 10px); --_r2: var(--ui-radius-lg, 12px);
    --_sh: var(--shadow-sm, 0 1px 2px 0 rgba(23,23,23,.05), 0 0 0 1px rgba(23,23,23,.04));
    --_shm: var(--shadow-md, 0 4px 12px -2px rgba(23,23,23,.08), 0 0 0 1px rgba(23,23,23,.04));
    --_ease: var(--ease-out, cubic-bezier(.2,.6,.2,1));
    display: block; font-family: var(--_sans); color: var(--_fg); font-size: 13px; line-height: 1.4; -webkit-tap-highlight-color: transparent;
  }
  @media (prefers-color-scheme: dark) {
    :host {
      --_bg: var(--ui-surface, var(--card, #18181b));
      --_page: var(--ui-page, var(--background, #09090b));
      --_sunk: var(--ui-track, var(--muted, #09090b));
      --_fg: var(--ui-fg, var(--foreground, #fafafa));
      --_fg2: var(--ui-fg2, color-mix(in oklab, var(--foreground, #fafafa) 58%, var(--muted-foreground, #9f9fa9)));
      --_fg3: var(--ui-muted, var(--muted-foreground, #9f9fa9));
      --_fg4: var(--ui-faint, color-mix(in oklab, var(--muted-foreground, #9f9fa9) 68%, var(--background, #09090b)));
      --_bd: var(--ui-border, var(--border, #27272a));
      --_bd2: var(--ui-border-strong, var(--input, #3f3f46));
      --_bd3: var(--ui-border-subtle, color-mix(in oklab, var(--border, #27272a) 73%, var(--background, #09090b)));
      --_ac: var(--ui-accent, var(--lumesec, #8654fb));
      --_acbg: var(--ui-accent-bg, color-mix(in oklab, var(--lumesec, #8654fb) 12%, transparent));
      --_acbd: var(--ui-accent-border, color-mix(in oklab, var(--lumesec, #8654fb) 40%, transparent));
      --_fgb: var(--ui-accent-text, var(--lumesec, #8654fb));
      /* Electric 400 is the dark accent itself; on light themes it sits between the accent and the soft shade */
      --_e4: var(--electric-400, var(--lumesec, #8654fb));
      --_ok: var(--ui-ok, var(--lumesec-success, #00c758));
      --_warn: var(--ui-warn, var(--lumesec-warning, #eeb154));
      --_info: var(--ui-info, var(--lumesec-info, #4ab8e8));
    }
  }
  * { box-sizing: border-box; }
  [hidden] { display: none !important; }
  button, input, select { font: inherit; color: inherit; }
  button { cursor: pointer; }
  :focus { outline: none; }
  :focus-visible { outline: none; box-shadow: 0 0 0 3px color-mix(in srgb, var(--_ac) 28%, transparent); }
  .mono, .num { font-family: var(--_mono); }
  .num, .tn { font-variant-numeric: tabular-nums; }
  .eb { font-family: var(--_mono); font-size: 10.5px; letter-spacing: .14em; text-transform: uppercase; color: var(--_fg3); font-weight: 500; }
  .card { background: var(--_bg); border: 1px solid var(--_bd); border-radius: var(--_r2); box-shadow: var(--_sh); }
  .hd { display: flex; align-items: center; gap: 10px; }
  .ti { font-size: 14px; font-weight: 600; letter-spacing: -.01em; }
  .sub { font-size: 12px; color: var(--_fg3); }
  .btn { display: inline-flex; align-items: center; justify-content: center; gap: 6px; height: 30px; padding: 0 11px; border-radius: 8px; border: 1px solid var(--_bd); background: var(--_bg); color: var(--_fg); font-size: 12.5px; font-weight: 500; white-space: nowrap; transition: border-color .15s, background-color .15s, transform .12s; }
  .btn:hover { border-color: var(--_bd2); background: var(--_sunk); }
  .btn:active { transform: scale(.97); }
  .btn[aria-pressed="true"] { background: var(--_fg); color: var(--_bg); border-color: var(--_fg); }
  .btn.pri { background: var(--_fg); color: var(--_bg); border-color: var(--_fg); }
  .btn.pri:hover { opacity: .9; }
  .btn:disabled { opacity: .5; cursor: default; }
  .btn svg { width: 14px; height: 14px; }
  .dot { display: inline-block; width: 8px; height: 8px; border-radius: 50%; background: var(--c, var(--_ok)); flex: none; }
  .dot.live { box-shadow: 0 0 0 0 color-mix(in srgb, var(--c, var(--_ok)) 55%, transparent); animation: ping 2s infinite; }
  @keyframes ping { 70%, 100% { box-shadow: 0 0 0 6px transparent; } }
  .pill { display: inline-flex; align-items: center; gap: 5px; height: 20px; padding: 0 7px; border-radius: 99px; font-size: 11px; font-weight: 500; background: color-mix(in srgb, var(--c, var(--_fg3)) 12%, transparent); color: var(--c, var(--_fg2)); white-space: nowrap; }
  .ic { width: 18px; height: 18px; flex: none; color: var(--_fg2); }
  .ic svg { width: 100%; height: 100%; display: block; }
  canvas.fx { display: block; pointer-events: none; }
  .seg { display: inline-flex; gap: 2px; padding: 2px; border-radius: 8px; background: var(--_sunk); border: 1px solid var(--_bd3); }
  .seg button { border: 0; background: none; height: 24px; padding: 0 9px; border-radius: 6px; font-size: 11.5px; font-weight: 500; color: var(--_fg3); }
  .seg button[aria-pressed="true"] { background: var(--_bg); color: var(--_fg); box-shadow: 0 1px 2px rgba(0,0,0,.12); }
  .sw { position: relative; width: 30px; height: 18px; border-radius: 9px; border: 0; padding: 0; background: var(--_bd2); transition: background-color .2s; flex: none; }
  .sw::after { content: ''; position: absolute; top: 2px; left: 2px; width: 14px; height: 14px; border-radius: 50%; background: #fff; box-shadow: 0 1px 2px rgba(0,0,0,.3); transition: transform .2s var(--_ease); }
  .sw[aria-checked="true"] { background: var(--_fg); }
  .sw[aria-checked="true"]::after { transform: translateX(12px); }
  .bar { position: relative; height: 6px; border-radius: 3px; background: var(--_sunk); overflow: hidden; }
  .bar i { position: absolute; inset: 0 auto 0 0; border-radius: 3px; background: var(--c, var(--_fg2)); transition: width .5s var(--_ease); }
  .sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); white-space: nowrap; }
  @media (prefers-reduced-motion: reduce) { .dot.live { animation: none; } *, *::before, *::after { transition-duration: 0s !important; animation: none !important; } }
  `;

/* ============================================================== icons */

/** A 24×24 line icon (inline SVG markup) from one path's `d` attribute. */
export const P = (d: string): string =>
  `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>`;

/** Inline SVG markup for the device and action icons. */
export const ICON = {
  internet: P(
    "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z M3.6 9h16.8 M3.6 15h16.8 M12 3c2.5 2.5 3.6 5.5 3.6 9s-1.1 6.5-3.6 9c-2.5-2.5-3.6-5.5-3.6-9S9.5 5.5 12 3z",
  ),
  gateway: P("M3 13.5h18v6H3z M7 16.5h.01 M10 16.5h.01 M12 3v7 M9 6l3-3 3 3 M16 16.5h2"),
  switch: P("M2.5 8h19v8h-19z M5.5 11h2v2h-2z M9.5 11h2v2h-2z M13.5 11h2v2h-2z M17.5 11h1.5"),
  ap: P(
    "M5 14.5h14a0 0 0 0 1 0 0v1.5a3 3 0 0 1-3 3H8a3 3 0 0 1-3-3v-1.5z M8.6 10.6a4.8 4.8 0 0 1 6.8 0 M6.2 8.2a8.2 8.2 0 0 1 11.6 0 M12 13h.01",
  ),
  server: P("M4 4h16v7H4z M4 13h16v7H4z M8 7.5h.01 M8 16.5h.01 M12 7.5h5 M12 16.5h5"),
  gpu: P("M2.5 7h19v10h-19z M9 9.5a2.5 2.5 0 1 1 0 5 2.5 2.5 0 0 1 0-5z M14.5 10h4 M14.5 14h4 M5 17v3 M9 17v3"),
  storage: P(
    "M12 4c4.4 0 8 1.3 8 3s-3.6 3-8 3-8-1.3-8-3 3.6-3 8-3z M4 7v10c0 1.7 3.6 3 8 3s8-1.3 8-3V7 M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3",
  ),
  camera: P("M3.5 8h11a2 2 0 0 1 2 2v.8l4-2.3v7l-4-2.3v.8a2 2 0 0 1-2 2h-11z M7 11h.01"),
  laptop: P("M5 5.5h14v9.5H5z M3 18.5h18"),
  desktop: P("M3 4h18v12H3z M9 20h6 M12 16v4"),
  phone: P("M7.5 3h9a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1h-9a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1z M11 18h2"),
  firewall: P(
    "M3 5h18v14H3z M3 9.7h18 M3 14.3h18 M9 5v4.7 M15 5v4.7 M6 9.7v4.6 M12 9.7v4.6 M18 9.7v4.6 M9 14.3V19 M15 14.3V19",
  ),
  iot: P(
    "M12 14a2 2 0 1 0 0-4 2 2 0 0 0 0 4z M8.5 8.5a5 5 0 0 0 0 7 M15.5 8.5a5 5 0 0 1 0 7 M5.6 5.6a9 9 0 0 0 0 12.8 M18.4 5.6a9 9 0 0 1 0 12.8",
  ),
  printer: P(
    "M7 8V3.5h10V8 M7 17H4.5a1.5 1.5 0 0 1-1.5-1.5V9.5A1.5 1.5 0 0 1 4.5 8h15A1.5 1.5 0 0 1 21 9.5v6a1.5 1.5 0 0 1-1.5 1.5H17 M7 13.5h10v7H7z",
  ),
  site: P("M4 20.5V6l8-3v17.5 M12 9l8 3v8.5 M2.5 20.5h19 M7 8.5h2 M7 12.5h2 M7 16.5h2 M15 14.5h2"),
  vm: P("M12 3l8 4.5v9L12 21l-8-4.5v-9z M12 12l8-4.5 M12 12v9 M12 12L4 7.5"),
  shield: P("M12 3l7 3v6c0 4.5-3 7.5-7 9-4-1.5-7-4.5-7-9V6z M9 12l2 2 4-4"),
  vpn: P("M7 11V8a5 5 0 0 1 10 0v3 M5 11h14v9.5H5z M12 15v2"),
  tv: P("M3 5h18v12H3z M8 20.5h8"),
  plus: P("M12 5v14 M5 12h14"),
  minus: P("M5 12h14"),
  fit: P("M4 9V4h5 M20 9V4h-5 M4 15v5h5 M20 15v5h-5"),
  layout: P("M4 4h6v6H4z M14 14h6v6h-6z M10 7h4a3 3 0 0 1 3 3v4"),
  link: P("M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1 M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"),
  trash: P("M4 7h16 M10 11v6 M14 11v6 M6 7l1 13h10l1-13 M9 7V4h6v3"),
  close: P("M6 6l12 12 M18 6L6 18"),
  down: P("M12 5v14 M6 13l6 6 6-6"),
  up: P("M12 19V5 M6 11l6-6 6 6"),
  play: P("M7 5l12 7-12 7z"),
  refresh: P("M20 12a8 8 0 1 1-2.4-5.7 M20 4v5h-5"),
  check: P("M5 12.5l4.5 4.5L19 7.5"),
  bolt: P("M13 3L5 13.5h6L10 21l8-10.5h-6z"),
  search: P("M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14z M20 20l-4-4"),
  lock: P("M7 11V8a5 5 0 0 1 10 0v3 M5 11h14v9.5H5z"),
  globe: P("M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z M3 12h18 M12 3a14 14 0 0 1 0 18 M12 3a14 14 0 0 0 0 18"),
};

/** Name of an icon in `ICON`. */
export type IconName = keyof typeof ICON;

const isIconName = (name: string): name is IconName => Object.hasOwn(ICON, name);

/** Icon markup by name (usually a device type); unknown names get the server icon. */
export const icon = (name: string): string => (isIconName(name) ? ICON[name] : ICON.server);

/* ============================================================== shared demo network */

/** Device kinds that have an icon. */
export type DeviceType =
  | "internet"
  | "gateway"
  | "switch"
  | "ap"
  | "server"
  | "gpu"
  | "storage"
  | "camera"
  | "laptop"
  | "desktop"
  | "phone"
  | "firewall"
  | "iot"
  | "printer"
  | "site"
  | "vm"
  | "tv";

/** Device states understood by `statusColor` and `statusLabel`. */
export type DeviceStatus = "ok" | "online" | "warn" | "standby" | "offline" | "updating";

/** One device of the demo network. Uplinks (`internet`) carry no hardware metrics. */
export interface NetDevice {
  id: string;
  type: DeviceType;
  name: string;
  /** Hardware model, or the line description for an uplink. */
  model: string;
  ip: string;
  status: DeviceStatus;
  mac?: string;
  /** Firmware or software version. */
  fw?: string;
  /** Seconds since the last boot. */
  uptime?: number;
  /** CPU load in percent. */
  cpu?: number;
  /** Memory use in percent. */
  mem?: number;
}

/** The demo network shared by the Network elements. */
export interface NetworkData {
  /** Site name shown in titles. */
  site: string;
  devices: NetDevice[];
}

/** One demo site (Innsbruck HQ) so every Network element tells the same story. */
export const NET: NetworkData = {
  site: "Innsbruck HQ",
  devices: [
    {
      id: "wan1",
      type: "internet",
      name: "Fibre · WAN 1",
      model: "1 Gb/s symmetric",
      ip: "81.10.214.66",
      status: "ok",
    },
    {
      id: "wan2",
      type: "internet",
      name: "LTE · WAN 2",
      model: "Backup · 300 Mb/s",
      ip: "100.64.12.9",
      status: "standby",
    },
    {
      id: "gw",
      type: "gateway",
      name: "Edge Gateway",
      model: "GW-8 Pro",
      ip: "10.0.0.1",
      mac: "d8:3a:91:04:7e:01",
      status: "ok",
      fw: "4.2.1",
      uptime: 3888000,
      cpu: 23,
      mem: 41,
    },
    {
      id: "core",
      type: "switch",
      name: "Core Switch",
      model: "SW-24 PoE",
      ip: "10.0.0.2",
      mac: "d8:3a:91:04:7e:12",
      status: "ok",
      fw: "7.1.4",
      uptime: 3887100,
      cpu: 11,
      mem: 33,
    },
    {
      id: "srv",
      type: "switch",
      name: "Server Switch",
      model: "SW-16 · 10G",
      ip: "10.0.0.3",
      mac: "d8:3a:91:04:7e:13",
      status: "ok",
      fw: "7.1.4",
      uptime: 1214000,
      cpu: 18,
      mem: 29,
    },
    {
      id: "aiop1",
      type: "server",
      name: "AIOP Node 01",
      model: "Platform Core",
      ip: "10.0.20.11",
      mac: "3c:ec:ef:12:a0:11",
      status: "ok",
      fw: "AIOP 3.4",
      uptime: 1213800,
      cpu: 64,
      mem: 71,
    },
    {
      id: "aiop2",
      type: "server",
      name: "AIOP Node 02",
      model: "Platform Core",
      ip: "10.0.20.12",
      mac: "3c:ec:ef:12:a0:12",
      status: "ok",
      fw: "AIOP 3.4",
      uptime: 1213790,
      cpu: 58,
      mem: 66,
    },
    {
      id: "gpu",
      type: "gpu",
      name: "GPU Server",
      model: "4 × L40S",
      ip: "10.0.20.21",
      mac: "3c:ec:ef:12:b0:21",
      status: "ok",
      fw: "Driver 560",
      uptime: 640000,
      cpu: 37,
      mem: 52,
    },
    {
      id: "nas",
      type: "storage",
      name: "Evidence Store",
      model: "NAS-4 · 96 TB",
      ip: "10.0.20.31",
      mac: "00:11:32:aa:01:31",
      status: "ok",
      fw: "7.2",
      uptime: 5184000,
      cpu: 9,
      mem: 24,
    },
    {
      id: "ap1",
      type: "ap",
      name: "AP Lobby",
      model: "AP-7 · Wi-Fi 7",
      ip: "10.0.10.11",
      mac: "d8:3a:91:10:aa:11",
      status: "ok",
      fw: "8.0.2",
      uptime: 864000,
      cpu: 14,
      mem: 38,
    },
    {
      id: "ap2",
      type: "ap",
      name: "AP Office",
      model: "AP-7 · Wi-Fi 7",
      ip: "10.0.10.12",
      mac: "d8:3a:91:10:aa:12",
      status: "ok",
      fw: "8.0.2",
      uptime: 864000,
      cpu: 21,
      mem: 44,
    },
    {
      id: "ap3",
      type: "ap",
      name: "AP Lab",
      model: "AP-6 · Wi-Fi 6E",
      ip: "10.0.10.13",
      mac: "d8:3a:91:10:aa:13",
      status: "offline",
      fw: "7.9.8",
      uptime: 0,
      cpu: 0,
      mem: 0,
    },
    {
      id: "cam",
      type: "camera",
      name: "Entry Camera",
      model: "CAM-4K",
      ip: "10.0.30.41",
      mac: "d8:3a:91:20:cc:41",
      status: "ok",
      fw: "4.7",
      uptime: 2592000,
      cpu: 31,
      mem: 40,
    },
  ],
};

/* ============================================================== palette */

/** The private tokens the canvas palette reads, by palette key. */
export const PAL = {
  bg: "--_bg",
  page: "--_page",
  sunk: "--_sunk",
  fg: "--_fg",
  fg2: "--_fg2",
  fg3: "--_fg3",
  fg4: "--_fg4",
  bd: "--_bd",
  bd2: "--_bd2",
  ac: "--_ac",
  e2: "--_e2",
  e3: "--_e3",
  e4: "--_e4",
  e5: "--_e5",
  ok: "--_ok",
  bad: "--_bad",
  warn: "--_warn",
  info: "--_info",
};

/** A colour of the canvas palette. */
export type PaletteKey = keyof typeof PAL;

/** Theme colours resolved for canvas drawing (`LnBase.P`). */
export interface Palette extends Record<PaletteKey, RGB> {
  /** True on a dark theme (light foreground). */
  dark: boolean;
  /** Downstream traffic colour. */
  down: RGB;
  /** Upstream traffic colour, a bluer Electric. */
  upc: RGB;
  /** Glow around traffic pixels. */
  halo: RGB;
}

const WHITE: RGB = [255, 255, 255];

/** 1×1 canvas that resolves CSS colours to RGB. Created on import in the browser; null on the server. */
export const _probe: CanvasRenderingContext2D | null = typeof document === "undefined" ? null : createProbe();

function createProbe(): CanvasRenderingContext2D | null {
  const canvas = document.createElement("canvas");
  canvas.width = 1;
  canvas.height = 1;
  return canvas.getContext("2d", { willReadFrequently: true });
}

const colorCache = new Map<string, RGB>();

/**
 * Paint a CSS colour into the probe pixel and read it back, so every format the browser knows works
 * (hex, `rgb()`, `oklch()`, `color-mix()`). A translucent colour is composited over `backdrop` when one is
 * given; without one its alpha is dropped.
 */
function paintColor(value: string, backdrop?: RGB): RGB {
  const key = backdrop ? `${value}|${backdrop.join(",")}` : value;
  const cached = colorCache.get(key);
  if (cached) return [...cached];
  if (!_probe) return [128, 128, 128];
  _probe.clearRect(0, 0, 1, 1);
  if (backdrop) {
    _probe.fillStyle = rgba(backdrop);
    _probe.fillRect(0, 0, 1, 1);
  }
  // an unparseable value keeps the previous fill style, so it reads as black
  _probe.fillStyle = "#000";
  _probe.fillStyle = value;
  _probe.fillRect(0, 0, 1, 1);
  const [red, green, blue] = _probe.getImageData(0, 0, 1, 1).data;
  const rgb: RGB = [red, green, blue];
  if (colorCache.size >= 256) colorCache.clear();
  colorCache.set(key, rgb);
  return [...rgb];
}

/**
 * RGB of a custom property (`"--_bg"`) as resolved on `el`, including `var()` chains. Unset properties read
 * as `#888`. Pass `backdrop` to read a translucent colour as it shows on that surface.
 */
export function rgbOf(el: Element, variable: string, backdrop?: RGB): RGB {
  const value = getComputedStyle(el).getPropertyValue(variable).trim() || "#888";
  return paintColor(value, backdrop);
}

function readPalette(el: Element): Palette {
  const bg = rgbOf(el, PAL.bg);
  // translucent theme colours (shadcn's dark border and input) are read as they show on the card
  const read = (key: PaletteKey): RGB => rgbOf(el, PAL[key], bg);
  const colors: Record<PaletteKey, RGB> = {
    bg,
    page: read("page"),
    sunk: read("sunk"),
    fg: read("fg"),
    fg2: read("fg2"),
    fg3: read("fg3"),
    fg4: read("fg4"),
    bd: read("bd"),
    bd2: read("bd2"),
    ac: read("ac"),
    e2: read("e2"),
    e3: read("e3"),
    e4: read("e4"),
    e5: read("e5"),
    ok: read("ok"),
    bad: read("bad"),
    warn: read("warn"),
    info: read("info"),
  };
  const dark = (colors.fg[0] + colors.fg[1] + colors.fg[2]) / 3 > 128;
  return {
    ...colors,
    dark,
    // traffic colours: Electric for downstream, a bluer Electric for upstream
    down: dark ? mix(colors.e3, WHITE, 0.08) : colors.e5,
    upc: dark ? mix(mix(colors.e3, colors.info, 0.35), WHITE, 0.22) : mix(colors.e5, colors.info, 0.45),
    halo: dark ? colors.e4 : colors.e3,
  };
}

/* ============================================================== base class */

/**
 * The class the elements extend: `HTMLElement` in the browser. On the server a bare class stands in, so this
 * module and the element classes can be imported during SSR; no element is constructed there.
 */
export const HTMLElementBase: new () => object = typeof HTMLElement === "undefined" ? class {} : HTMLElement;

/** Elements that are connected; the theme watcher repaints them. */
export const LIVE = new Set<LnBase>();

/** Drop every live element's cached palette and draw a frame with the current theme. */
export const repaint = (): void => {
  for (const el of LIVE) {
    el.pal = null;
    el.kick();
  }
};

/** A `canvas.fx` in an element's shadow root, after `sizeCanvases` has measured it. */
export interface FxCanvas extends HTMLCanvasElement {
  /** Width in CSS pixels. */
  _w?: number;
  /** Height in CSS pixels. */
  _h?: number;
  /** 2D context pre-scaled to CSS pixels. */
  _g?: CanvasRenderingContext2D;
}

/** Elements are only constructed in the browser, where `HTMLElementBase` is `HTMLElement`. */
export interface LnBase extends HTMLElement {}

/**
 * Base class of the Network elements: an open shadow root with the shared tokens, the theme palette,
 * DPR-sized canvases, an animation loop that runs only while visible, and live data timers.
 */
export class LnBase extends HTMLElementBase {
  /** The open shadow root holding the element's template. */
  readonly root: ShadowRoot;
  /** Cached palette; `null` until read and after a theme change. */
  pal: Palette | null = null;
  /** Device pixel ratio the canvases were sized for (capped at 3). */
  dpr = 1;
  /** True once `init()` has run; it runs on the first connect only. */
  protected _inited = false;
  private frameId = 0;
  private lastFrame = 0;
  private visible = true;
  private resizeObserver?: ResizeObserver;
  private intersectionObserver?: IntersectionObserver;
  /** Timers registered with `every`, re-armed when the element is connected again. */
  private readonly timers: Array<[ms: number, fn: () => void]> = [];
  /** Intervals currently running. */
  private intervals: number[] = [];

  /** Renders `html` into the shadow root, styled by the shared tokens followed by `style`. */
  constructor(style: string, html: string) {
    super();
    this.root = this.attachShadow({ mode: "open" });
    this.root.innerHTML = `<style>${TOKENS}${style}</style>${html}`;
  }

  /** Runs once, on the first connect: wire events, start timers. */
  protected init?(): void;

  /** Runs after the element is resized (canvases are already re-sized). */
  protected layout?(): void;

  /**
   * Draws one animation frame. `t` is the frame time and `dt` the time since the last frame, both in
   * seconds (`dt` capped at 50 ms). Return true to request another frame.
   */
  protected frame?(t: number, dt: number): boolean;

  /** First node in the shadow root matching `selector`. Elements only query their own template. */
  $<T extends Element = HTMLElement>(selector: string): T {
    return this.root.querySelector<T>(selector)!;
  }

  /** All nodes in the shadow root matching `selector`. */
  $$<T extends Element = HTMLElement>(selector: string): T[] {
    return [...this.root.querySelectorAll<T>(selector)];
  }

  /** Dispatch a `CustomEvent` that bubbles out of the shadow root; `detail` defaults to `{}`. */
  emit<D = Record<string, never>>(type: string, detail?: D, options?: EventInit): void {
    const payload = detail === undefined ? {} : detail;
    this.dispatchEvent(new CustomEvent(type, { bubbles: true, composed: true, ...options, detail: payload }));
  }

  /** Numeric attribute, or `fallback` when it is missing or not a number. */
  num(name: string, fallback: number): number {
    const value = parseFloat(this.getAttribute(name) ?? "");
    return Number.isFinite(value) ? value : fallback;
  }

  /** Theme colours for canvas drawing, resolved on first use and again after a theme change. */
  get P(): Palette {
    this.pal ??= readPalette(this);
    return this.pal;
  }

  /** Observes size and visibility, runs `init()` the first time and restarts the timers on re-insertion. */
  connectedCallback(): void {
    LIVE.add(this);
    this.resizeObserver ??= new ResizeObserver(() => {
      this.sizeCanvases();
      this.layout?.();
      this.kick();
    });
    this.intersectionObserver ??= new IntersectionObserver((entries) => {
      this.visible = entries[entries.length - 1].isIntersecting;
      if (this.visible) this.kick();
    });
    this.resizeObserver.observe(this);
    this.intersectionObserver.observe(this);
    if (!this._inited) {
      this._inited = true;
      this.init?.();
    } else if (this.intervals.length === 0) {
      for (const [ms, fn] of this.timers) this.arm(ms, fn);
    }
    this.sizeCanvases();
    this.kick();
  }

  /** Stops observers, the animation frame and the timers. */
  disconnectedCallback(): void {
    LIVE.delete(this);
    this.resizeObserver?.disconnect();
    this.intersectionObserver?.disconnect();
    cancelAnimationFrame(this.frameId);
    this.frameId = 0;
    this.stop();
  }

  /** Every canvas.fx gets a DPR-sized backing store; ctx is pre-scaled to CSS pixels. */
  sizeCanvases(): void {
    const dpr = Math.min(devicePixelRatio || 1, 3);
    this.dpr = dpr;
    for (const canvas of this.$$<FxCanvas>("canvas.fx")) {
      const width = canvas.clientWidth;
      const height = canvas.clientHeight;
      if (!width || !height) continue;
      const backingWidth = Math.round(width * dpr);
      const backingHeight = Math.round(height * dpr);
      if (canvas.width !== backingWidth || canvas.height !== backingHeight) {
        canvas.width = backingWidth;
        canvas.height = backingHeight;
      }
      const context = canvas.getContext("2d");
      if (!context) continue;
      context.setTransform(dpr, 0, 0, dpr, 0, 0);
      canvas._w = width;
      canvas._h = height;
      canvas._g = context;
    }
  }

  /** Request an animation frame unless one is pending or the element is hidden or detached. */
  kick(): void {
    if (this.frameId || !this.isConnected || !this.visible) return;
    this.lastFrame = performance.now();
    this.frameId = requestAnimationFrame(this.tick);
  }

  /** Live data timers that pause while the component is off-screen; re-armed when the element is connected again. */
  every(ms: number, fn: () => void): number {
    this.timers.push([ms, fn]);
    return this.arm(ms, fn);
  }

  /** Clear the running timers (on disconnect). */
  stop(): void {
    for (const id of this.intervals) window.clearInterval(id);
    this.intervals = [];
  }

  // an arrow function so requestAnimationFrame can call it without binding
  private readonly tick = (time: number): void => {
    this.frameId = 0;
    const dt = Math.min(0.05, Math.max(0, (time - this.lastFrame) / 1000));
    this.lastFrame = time;
    if (this.frame?.(time / 1000, dt)) this.kick();
  };

  private arm(ms: number, fn: () => void): number {
    const id = window.setInterval(() => {
      if (this.visible && this.isConnected) fn();
    }, ms);
    this.intervals.push(id);
    return id;
  }
}

if (typeof window !== "undefined") {
  // older Safari has no addEventListener on MediaQueryList
  matchMedia("(prefers-color-scheme: dark)").addEventListener?.("change", repaint);
  // shadcn toggles `.dark` on <html>; other setups switch data-theme or set variables inline
  new MutationObserver(repaint).observe(document.documentElement, {
    attributes: true,
    attributeFilter: ["data-theme", "class", "style"],
  });
}

/* ============================================================== traffic pixels */

/** Halo sprites by colour. */
export const _halo = new Map<string, HTMLCanvasElement>();

/** A 32×32 radial glow in colour `c`, cached per colour. */
export function haloSprite(c: RGB): HTMLCanvasElement {
  const key = c.join(",");
  const cached = _halo.get(key);
  if (cached) return cached;
  const sprite = document.createElement("canvas");
  sprite.width = 32;
  sprite.height = 32;
  const g = sprite.getContext("2d");
  if (g) {
    const gradient = g.createRadialGradient(16, 16, 0, 16, 16, 16);
    gradient.addColorStop(0, rgba(c, 0.9));
    gradient.addColorStop(0.35, rgba(c, 0.35));
    gradient.addColorStop(1, rgba(c, 0));
    g.fillStyle = gradient;
    g.fillRect(0, 0, 32, 32);
  }
  _halo.set(key, sprite);
  return sprite;
}

/**
 * Draw one traffic pixel: a crisp square snapped to the device-pixel grid, a short fading tail
 * along (tx, ty) and a soft halo. Additive in dark mode, normal blending in light mode.
 */
export function pixel(
  g: CanvasRenderingContext2D,
  palette: Palette,
  x: number,
  y: number,
  c: RGB,
  a = 1,
  size = 2.5,
  tx = 0,
  ty = 0,
  dpr = 2,
): void {
  const snap = (v: number) => Math.round(v * dpr) / dpr;
  g.save();
  g.globalCompositeOperation = palette.dark ? "lighter" : "source-over";
  g.globalAlpha = a * (palette.dark ? 0.32 : 0.16);
  const haloSize = size * 2.8;
  g.drawImage(haloSprite(palette.halo), x - haloSize, y - haloSize, haloSize * 2, haloSize * 2);
  g.globalCompositeOperation = "source-over";
  g.globalAlpha = a * 0.35;
  g.fillStyle = rgba(c);
  const tailSize = size * 0.8;
  g.fillRect(snap(x - tx * size * 1.4 - tailSize / 2), snap(y - ty * size * 1.4 - tailSize / 2), tailSize, tailSize);
  g.globalAlpha = a;
  g.fillStyle = rgba(palette.dark ? mix(c, WHITE, 0.3) : c);
  g.fillRect(snap(x - size / 2), snap(y - size / 2), size, size);
  g.restore();
}

/** Spawn rate (particles/s) for a rate in Mb/s: logarithmic so 10 Mb/s and 1 Gb/s both read. */
export const spawnRate = (mbps: number): number => (mbps <= 0.05 ? 0 : clamp(0.6 + Math.log10(mbps + 1) * 2.3, 0, 10));

/** Point on a straight link (two points) or a cubic bezier (four control points) at `u` in 0..1. */
export function bezier(points: ControlPoints, u: number): Point {
  if (points.length === 2) {
    const [a, b] = points;
    return [lerp(a[0], b[0], u), lerp(a[1], b[1], u)];
  }
  const [a, b, c, d] = points;
  const v = 1 - u;
  return [
    v * v * v * a[0] + 3 * v * v * u * b[0] + 3 * v * u * u * c[0] + u * u * u * d[0],
    v * v * v * a[1] + 3 * v * v * u * b[1] + 3 * v * u * u * c[1] + u * u * u * d[1],
  ];
}

/** A polyline/bezier path sampled into points with cumulative length, for moving particles along it. */
export function samplePath(points: ControlPoints, n = 40): SampledPath {
  const pts: PathSample[] = [];
  let len = 0;
  for (let k = 0; k <= n; k++) {
    const [x, y] = bezier(points, k / n);
    if (k) {
      const previous = pts[k - 1];
      len += Math.hypot(x - previous[0], y - previous[1]);
    }
    pts.push([x, y, len]);
  }
  return { pts, len };
}

/** Position and unit tangent at distance `d` along a sampled path; clamps to the ends. */
export function along(path: SampledPath, d: number): PathPosition {
  const pts = path.pts;
  if (d <= 0) return [pts[0][0], pts[0][1], 0, 1];
  if (d >= path.len) {
    const a = pts[pts.length - 2];
    const b = pts[pts.length - 1];
    const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    return [b[0], b[1], (b[0] - a[0]) / l, (b[1] - a[1]) / l];
  }
  // binary search for the segment that contains d
  let lo = 0;
  let hi = pts.length - 1;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (pts[mid][2] < d) lo = mid;
    else hi = mid;
  }
  const a = pts[lo];
  const b = pts[hi];
  const f = (d - a[2]) / (b[2] - a[2] || 1);
  const l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
  return [lerp(a[0], b[0], f), lerp(a[1], b[1], f), (b[0] - a[0]) / l, (b[1] - a[1]) / l];
}

/** One traffic pixel of a `Stream`. */
export interface TrafficParticle {
  /** Distance along the path in CSS pixels. */
  d: number;
  /** Direction: 0 travels start→end (down), 1 travels end→start (up). */
  k: 0 | 1;
  /** Speed in CSS pixels per second. */
  v: number;
  /** Size in CSS pixels; larger for higher rates. */
  s: number;
}

/**
 * A two-way stream of traffic pixels on one path. down travels start→end, up travels end→start.
 * Lanes sit either side of the line so both directions stay readable.
 */
export class Stream {
  /** Particles in flight. */
  ps: TrafficParticle[] = [];
  /** Fractional particles owed per direction, so low rates still spawn. */
  private readonly acc: [down: number, up: number] = [Math.random(), Math.random()];

  /**
   * Advance by `dt` seconds with `down` and `up` rates in Mb/s. `speed` is in CSS pixels per second and
   * `mult` scales the spawn rate. Clears the stream when there is no path or motion is reduced.
   */
  step(dt: number, path: SampledPath | null | undefined, down: number, up: number, speed = 70, mult = 1): void {
    if (!path || reduced()) {
      this.ps = [];
      return;
    }
    this.spawn(0, down, path, dt, speed, mult);
    this.spawn(1, up, path, dt, speed, mult);
    for (const p of this.ps) p.d += (p.k ? -1 : 1) * p.v * dt;
    this.ps = this.ps.filter((p) => p.d >= -2 && p.d <= path.len + 2);
  }

  /** Draw the particles at opacity `a`, `lane` CSS pixels either side of the path. */
  draw(
    g: CanvasRenderingContext2D,
    palette: Palette,
    path: SampledPath | null | undefined,
    dpr: number,
    a = 1,
    lane = 2.2,
  ): void {
    if (!path) return;
    for (const p of this.ps) {
      const [x, y, tx, ty] = along(path, p.d);
      const side = p.k ? -lane : lane;
      // fade in and out over the first and last 10 px
      const fade = clamp(Math.min(p.d, path.len - p.d) / 10, 0, 1);
      const alpha = a * (0.35 + 0.65 * fade);
      const color = p.k ? palette.upc : palette.down;
      pixel(g, palette, x - ty * side, y + tx * side, color, alpha, p.s, p.k ? -tx : tx, p.k ? -ty : ty, dpr);
    }
  }

  private spawn(k: 0 | 1, rate: number, path: SampledPath, dt: number, speed: number, mult: number): void {
    this.acc[k] += spawnRate(rate) * mult * dt;
    while (this.acc[k] >= 1) {
      this.acc[k] -= 1;
      const size = rate > 400 ? 3 : rate > 40 ? 2.5 : 2;
      this.ps.push({ d: k ? path.len : 0, k, v: speed * rand(0.85, 1.15), s: size });
    }
  }
}

/** Small live series helper for sparklines and charts. */
export class Series {
  /** Values, oldest first. */
  v: number[];

  /** `n` values, each from `f(index)`. */
  constructor(n: number, f: (k: number) => number) {
    this.v = Array.from({ length: n }, (_, k) => f(k));
  }

  /** Append a value and drop the oldest. */
  push(x: number): void {
    this.v.shift();
    this.v.push(x);
  }

  /** The newest value. */
  get last(): number {
    return this.v[this.v.length - 1];
  }

  /** The largest value. */
  get max(): number {
    return Math.max(...this.v);
  }
}

/** Crisp SVG sparkline path for values in a w×h box; `max` defaults to the largest value (at least 1). */
export function sparkPath(vals: readonly number[], w: number, h: number, max?: number, pad = 1): string {
  const top = max || Math.max(...vals, 1);
  const n = vals.length;
  const px = (k: number) => ((k / (n - 1)) * w).toFixed(1);
  const py = (v: number) => (h - pad - (v / top) * (h - pad * 2)).toFixed(1);
  return vals.map((v, k) => `${k ? "L" : "M"}${px(k)},${py(v)}`).join(" ");
}

/** Registers a tag once, so several modules (or two copies of one) can share a page. Safe on the server. */
export const define = (name: string, ctor: CustomElementConstructor): void => {
  if (typeof customElements !== "undefined" && !customElements.get(name)) customElements.define(name, ctor);
};

const STATUS_COLORS: Record<string, string> = {
  ok: "var(--_ok)",
  online: "var(--_ok)",
  warn: "var(--_warn)",
  standby: "var(--_fg4)",
  offline: "var(--_bad)",
  updating: "var(--_e4)",
};

const STATUS_LABELS: Record<string, string> = {
  ok: "Online",
  online: "Online",
  warn: "Degraded",
  standby: "Standby",
  offline: "Offline",
  updating: "Updating",
};

/** CSS colour for a device status; unknown states are faint. */
export const statusColor = (status: string): string => STATUS_COLORS[status] || "var(--_fg4)";

/** Display label for a device status; unknown states are shown as given. */
export const statusLabel = (status: string): string => STATUS_LABELS[status] || status;

/** Random walk for live demo values: drifts around `v`, pulled 30 % towards `base`, never negative. */
export const walk = (v: number, base: number, vol = 0.18): number =>
  Math.max(0, v * Math.exp(rand(-vol, vol)) * 0.7 + base * 0.3);

/** Demo device by id; unknown ids get the gateway. */
export const dev = (id: string): NetDevice => NET.devices.find((d) => d.id === id) || NET.devices[2];

/** Four-bar signal strength icon with `q` (0 to 4) bars lit. */
export const signalSvg = (q: number): string => {
  const bars = [0, 1, 2, 3].map((k) => {
    const opacity = k < q ? 1 : 0.22;
    return `<rect x="${k * 4}" y="${9 - k * 3}" width="3" height="${3 + k * 3}" rx=".6" fill="currentColor" opacity="${opacity}"/>`;
  });
  return `<svg viewBox="0 0 16 12" width="16" height="12" aria-hidden="true">${bars.join("")}</svg>`;
};

/** Draw a plain link line along a sampled path. */
export function strokePath(g: CanvasRenderingContext2D, path: SampledPath, c: RGB, w = 1.5, dash: number[] = []): void {
  g.save();
  g.setLineDash(dash);
  g.strokeStyle = rgba(c);
  g.lineWidth = w;
  g.lineCap = "round";
  g.beginPath();
  path.pts.forEach((p, k) => (k ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])));
  g.stroke();
  g.restore();
}

/** An element's box relative to a canvas, in CSS pixels. */
export interface RelativeBox {
  /** Left edge. */
  x: number;
  /** Top edge. */
  y: number;
  w: number;
  h: number;
  /** Horizontal centre. */
  cx: number;
  /** Vertical centre. */
  cy: number;
  /** Right edge. */
  r: number;
  /** Left edge (same as `x`). */
  l: number;
}

/** Position of an element's box relative to a canvas. */
export const rel = (el: Element, cv: Element): RelativeBox => {
  const a = el.getBoundingClientRect();
  const b = cv.getBoundingClientRect();
  return {
    x: a.left - b.left,
    y: a.top - b.top,
    w: a.width,
    h: a.height,
    cx: a.left - b.left + a.width / 2,
    cy: a.top - b.top + a.height / 2,
    r: a.right - b.left,
    l: a.left - b.left,
  };
};
