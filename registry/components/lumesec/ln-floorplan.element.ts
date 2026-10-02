/**
 * <ln-floorplan> · Coverage plan
 * LumeSec Elements · Network · https://elements.lumesec.ai/components/network/floorplan
 *
 * A framework-free custom element. Importing this module registers the tag.
 * The React wrapper is ./ln-floorplan.tsx.
 *
 * Demo data: The floor plan, access points, clients and their rates are invented; nothing can be set. It
 * cannot show your own data yet; use it as a template and replace the invented data before it shows anything
 * real.
 */
import {
  LnBase,
  Stream,
  TAU,
  clamp,
  define,
  esc,
  icon,
  rand,
  reduced,
  rgba,
  samplePath,
  walk,
  type FxCanvas,
} from "@/lib/lumesec/network";

/** Detail of the `move` event. */
export interface FloorplanMoveDetail {
  /** Access point name. */
  ap: string;
  /** Plan coordinate from 0 to 600. */
  x: number;
  /** Plan coordinate from 0 to 360. */
  y: number;
}

/** Detail of the `radio` event. */
export interface FloorplanRadioDetail {
  /** Access point name. */
  ap: string;
  /** True when the radio is on. */
  on: boolean;
}

/** Events fired by `<ln-floorplan>`. */
export interface LnFloorplanEventMap {
  /**
   * Fires when a pointer drag of an access point ends and its position changed; a press without movement does not
   * fire it. `x` and `y` are plan coordinates (0 to 600 by 0 to 360). Arrow-key moves do not fire it.
   */
  move: CustomEvent<FloorplanMoveDetail>;
  /** Fires when the radio of the selected access point is switched. */
  radio: CustomEvent<FloorplanRadioDetail>;
}

/** Wi-Fi band in GHz. */
type Band = "2.4" | "5" | "6";

interface BandInfo {
  /** Coverage radius in plan units. */
  range: number;
  /** Channel shown in the detail line. */
  channel: string;
}

interface AccessPoint {
  id: string;
  name: string;
  x: number;
  y: number;
  /** Radio switched on. */
  on: boolean;
  /** Reachable; an offline AP never radiates. */
  live: boolean;
}

interface Client {
  x: number;
  y: number;
  /** Demand in Mb/s. */
  rate: number;
  stream: Stream;
  /** Index of the access point it is joined to; -1 for none. */
  ap: number;
  /** Signal quality from 0 (edge of range) to 1 (at the access point). */
  quality: number;
}

const FP_W = 600;
const FP_H = 360;

/** Interior walls as [x1, y1, x2, y2]; gaps between segments are doors. */
const FP_WALLS: readonly [number, number, number, number][] = [
  [170, 10, 170, 120],
  [170, 145, 170, 250],
  [170, 275, 170, 350],
  [10, 170, 70, 170],
  [95, 170, 170, 170],
  [430, 10, 430, 100],
  [430, 125, 430, 270],
  [430, 295, 430, 350],
  [430, 210, 480, 210],
  [505, 210, 590, 210],
];

/** Room labels as [name, x, y]. */
const FP_ROOMS: readonly [string, number, number][] = [
  ["Lobby", 18, 18],
  ["Meeting", 18, 178],
  ["Open office", 178, 18],
  ["Lab", 438, 18],
  ["Server room", 438, 218],
];

/** Desks and racks as [x, y, width, height]. */
const FP_DESKS: readonly [number, number, number, number][] = [
  [200, 60, 90, 24],
  [310, 60, 90, 24],
  [200, 130, 90, 24],
  [310, 130, 90, 24],
  [200, 230, 90, 24],
  [310, 230, 90, 24],
  [40, 230, 100, 60],
  [460, 250, 24, 80],
  [520, 250, 24, 80],
  [455, 60, 110, 26],
];

const FP_CLIENTS: readonly [number, number][] = [
  [60, 70],
  [120, 120],
  [230, 95],
  [270, 50],
  [350, 100],
  [380, 160],
  [240, 195],
  [330, 270],
  [400, 300],
  [60, 260],
  [120, 300],
  [470, 140],
  [540, 80],
  [500, 170],
];

const BANDS: Record<Band, BandInfo> = {
  "2.4": { range: 230, channel: "Ch 6" },
  "5": { range: 165, channel: "Ch 44 · 80 MHz" },
  "6": { range: 120, channel: "Ch 37 · 160 MHz" },
};

/** Band buttons in display order (integer-like keys come first, as object key order puts them). */
const BAND_ORDER: readonly Band[] = ["5", "6", "2.4"];

/** Plan units an arrow key moves an access point. */
const ARROW_STEPS: Partial<Record<string, [number, number]>> = {
  ArrowLeft: [-10, 0],
  ArrowRight: [10, 0],
  ArrowUp: [0, -10],
  ArrowDown: [0, 10],
};

/** A client below this quality counts as weak or without signal. */
const MIN_QUALITY = 0.12;

const isBand = (value: string | undefined): value is Band => value === "2.4" || value === "5" || value === "6";

/** Keep an access point inside the outer walls. */
const clampX = (x: number): number => clamp(x, 22, FP_W - 22);
const clampY = (y: number): number => clamp(y, 22, FP_H - 22);

/**
 * Wi-Fi coverage on a floor plan for the selected band; drag access points and clients join the strongest one in
 * range.
 */
class LnFloorplan extends LnBase {
  private readonly aps: AccessPoint[] = [
    { id: "ap1", name: "AP Lobby", x: 92, y: 88, on: true, live: true },
    { id: "ap2", name: "AP Office", x: 300, y: 180, on: true, live: true },
    { id: "ap3", name: "AP Lab", x: 512, y: 112, on: true, live: false },
  ];
  private band: Band = "5";
  /** Index of the selected access point. */
  private selected = 1;
  private readonly clients: Client[] = FP_CLIENTS.map(([x, y]) => ({
    x,
    y,
    rate: rand(0.6, 9),
    stream: new Stream(),
    ap: -1,
    quality: 0,
  }));
  /** Share of the plan with good coverage, 0 to 1. */
  private coverage = 0;

  constructor() {
    super(
      `
      :host { container-type: inline-size; }
      .card { padding: 14px; display: grid; gap: 12px; }
      .hd { justify-content: space-between; flex-wrap: wrap; }
      .stage { position: relative; aspect-ratio: ${FP_W} / ${FP_H}; border-radius: 10px; border: 1px solid var(--_bd3); background: var(--_bg); overflow: hidden; touch-action: none; }
      .stage svg.pl, .stage canvas.fx { position: absolute; inset: 0; width: 100%; height: 100%; }
      .stage svg.pl .w { stroke: var(--_fg3); stroke-width: 2.5; stroke-linecap: square; fill: none; }
      .stage svg.pl .o { stroke: var(--_fg2); stroke-width: 3; fill: none; }
      .stage svg.pl .dk { fill: color-mix(in srgb, var(--_fg) 5%, transparent); stroke: var(--_bd); stroke-width: 1; }
      .rm { position: absolute; font-size: 11px; color: var(--_fg3); pointer-events: none; white-space: nowrap; }
      .ap { position: absolute; transform: translate(-50%, -50%); width: 30px; height: 30px; border-radius: 50%; border: 1px solid var(--_bd2); background: var(--_bg); display: grid; place-items: center; color: var(--_fg); padding: 0; cursor: grab; box-shadow: var(--_shm); z-index: 2; }
      .ap svg { width: 16px; height: 16px; }
      .ap:active { cursor: grabbing; }
      .ap[aria-pressed="true"] { border-color: var(--_fg); box-shadow: 0 0 0 3px color-mix(in srgb, var(--_fg) 14%, transparent), var(--_shm); }
      .ap.offline { color: var(--_bad); border-style: dashed; }
      .ap.radio-off { color: var(--_fg4); }
      .ap span { position: absolute; top: 33px; left: 50%; transform: translateX(-50%); font-size: 10.5px; font-weight: 500; color: var(--_fg2); background: color-mix(in srgb, var(--_bg) 85%, transparent); padding: 0 4px; border-radius: 4px; white-space: nowrap; pointer-events: none; }
      .row { display: flex; gap: 12px; align-items: center; flex-wrap: wrap; justify-content: space-between; }
      .stats { display: flex; gap: 18px; font-size: 12px; color: var(--_fg3); }
      .stats b { display: block; font-family: var(--_mono); font-size: 14px; font-weight: 500; color: var(--_fg); font-variant-numeric: tabular-nums; }
      .det { display: flex; align-items: center; gap: 10px; font-size: 12px; color: var(--_fg2); min-height: 30px; flex-wrap: wrap; }
      .det b { color: var(--_fg); font-weight: 600; }
      .det .mono { font-size: 11.5px; color: var(--_fg3); font-variant-numeric: tabular-nums; }
      .det label { display: flex; align-items: center; gap: 7px; margin-left: auto; }
      @container (max-width: 460px) { .rm { font-size: 9.5px; } .ap span { display: none; } .stats { gap: 12px; } }
      `,
      `<div class="card"><div class="hd"><div><span class="eb">Wireless</span><div class="ti">Coverage plan · Ground floor</div></div><div class="seg" role="group" aria-label="Band">${BAND_ORDER.map((band) => `<button type="button" data-b="${band}" aria-pressed="${band === "5"}">${band} GHz</button>`).join("")}</div></div>
        <div class="stage"><svg class="pl" viewBox="0 0 ${FP_W} ${FP_H}" preserveAspectRatio="none" aria-hidden="true">${FP_DESKS.map(([x, y, w, h]) => `<rect class="dk" x="${x}" y="${y}" width="${w}" height="${h}" rx="3"/>`).join("")}<rect class="o" x="10" y="10" width="580" height="340" rx="2"/>${FP_WALLS.map(([x1, y1, x2, y2]) => `<line class="w" x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"/>`).join("")}</svg>
          <canvas class="fx" aria-hidden="true"></canvas>${FP_ROOMS.map(([name, x, y]) => `<span class="rm" style="left:${(x / FP_W) * 100}%;top:${(y / FP_H) * 100}%">${name}</span>`).join("")}</div>
        <div class="row"><div class="stats"><span><b class="s0"></b>Good coverage</span><span><b class="s1"></b>Clients connected</span><span><b class="s2"></b>Weak or no signal</span></div></div>
        <div class="det" aria-live="polite"></div></div>`,
    );
  }

  protected override init(): void {
    const stage = this.$(".stage");
    const apButtons = this.aps
      .map(
        (ap, index) =>
          `<button class="ap${ap.live ? "" : " offline"}" type="button" data-k="${index}" aria-label="${esc(ap.name)}. Drag or use arrow keys to move." aria-pressed="${index === this.selected}">${icon("ap")}<span>${esc(ap.name)}</span></button>`,
      )
      .join("");
    stage.insertAdjacentHTML("beforeend", apButtons);

    this.$(".seg").addEventListener("click", (event) => {
      const button = event.target instanceof Element ? event.target.closest<HTMLButtonElement>("button") : null;
      if (!button || !isBand(button.dataset.b)) return;
      this.band = button.dataset.b;
      for (const other of this.$$(".seg button")) other.setAttribute("aria-pressed", String(other === button));
      this.update();
    });

    let drag: { index: number; pointerId: number; startX: number; startY: number } | null = null;

    stage.addEventListener("pointerdown", (event) => {
      const button = event.target instanceof Element ? event.target.closest<HTMLButtonElement>(".ap") : null;
      if (!button) return;
      const index = Number(button.dataset.k);
      drag = { index, pointerId: event.pointerId, startX: this.aps[index].x, startY: this.aps[index].y };
      button.setPointerCapture(event.pointerId);
      this.pickAp(index);
    });

    stage.addEventListener("pointermove", (event) => {
      if (!drag || event.pointerId !== drag.pointerId) return;
      const box = stage.getBoundingClientRect();
      const ap = this.aps[drag.index];
      ap.x = clampX(((event.clientX - box.left) / box.width) * FP_W);
      ap.y = clampY(((event.clientY - box.top) / box.height) * FP_H);
      this.place();
      this.update();
    });

    const endDrag = (): void => {
      if (drag) {
        const ap = this.aps[drag.index];
        if (ap.x !== drag.startX || ap.y !== drag.startY) {
          this.emit<FloorplanMoveDetail>("move", { ap: ap.name, x: Math.round(ap.x), y: Math.round(ap.y) });
        }
      }
      drag = null;
    };
    stage.addEventListener("pointerup", endDrag);
    stage.addEventListener("pointercancel", endDrag);

    stage.addEventListener("keydown", (event) => {
      const button = event.target instanceof Element ? event.target.closest<HTMLButtonElement>(".ap") : null;
      if (!button) return;
      const step = ARROW_STEPS[event.key];
      if (!step) return;
      event.preventDefault();
      const index = Number(button.dataset.k);
      const ap = this.aps[index];
      ap.x = clampX(ap.x + step[0]);
      ap.y = clampY(ap.y + step[1]);
      this.pickAp(index);
      this.place();
      this.update();
    });

    this.$(".det").addEventListener("click", (event) => {
      const radioSwitch = event.target instanceof Element ? event.target.closest(".sw") : null;
      if (!radioSwitch) return;
      const ap = this.aps[this.selected];
      ap.on = !ap.on;
      this.$$(".ap")[this.selected].classList.toggle("radio-off", !ap.on);
      this.update();
      this.emit<FloorplanRadioDetail>("radio", { ap: ap.name, on: ap.on });
    });

    this.place();
    this.compute();
    this.paint();

    this.every(1500, () => {
      for (const client of this.clients) client.rate = clamp(walk(client.rate, 4, 0.3), 0.3, 14);
    });
  }

  /** Recompute coverage, repaint the text and draw a frame. */
  private update(): void {
    this.compute();
    this.paint();
    this.kick();
  }

  private pickAp(index: number): void {
    this.selected = index;
    this.$$(".ap").forEach((button, other) => button.setAttribute("aria-pressed", String(other === index)));
    this.paint();
  }

  /** Position the access point buttons on the plan. */
  private place(): void {
    this.$$(".ap").forEach((button, index) => {
      button.style.left = `${(this.aps[index].x / FP_W) * 100}%`;
      button.style.top = `${(this.aps[index].y / FP_H) * 100}%`;
    });
  }

  /** Indices of the access points that are online with their radio on. */
  private radiating(): number[] {
    return this.aps.map((ap, index) => (ap.live && ap.on ? index : -1)).filter((index) => index >= 0);
  }

  /** Join each client to the strongest access point in range and measure the share of good coverage. */
  private compute(): void {
    const range = BANDS[this.band].range;
    const active = this.radiating();
    for (const client of this.clients) {
      let best = -1;
      let bestQuality = 0;
      for (const index of active) {
        const ap = this.aps[index];
        const quality = 1 - Math.hypot(client.x - ap.x, client.y - ap.y) / range;
        if (quality > bestQuality) {
          bestQuality = quality;
          best = index;
        }
      }
      if (best !== client.ap) client.stream.ps = [];
      client.ap = best;
      client.quality = bestQuality;
    }
    // sample the plan on a 12-unit grid; good coverage is within 72 % of the range
    let good = 0;
    let samples = 0;
    for (let y = 15; y < FP_H - 10; y += 12) {
      for (let x = 15; x < FP_W - 10; x += 12) {
        samples++;
        const covered = active.some((index) => Math.hypot(x - this.aps[index].x, y - this.aps[index].y) < range * 0.72);
        if (covered) good++;
      }
    }
    this.coverage = good / samples;
  }

  private connected(client: Client): boolean {
    return client.ap >= 0 && client.quality > MIN_QUALITY;
  }

  private paint(): void {
    const connected = this.clients.filter((client) => this.connected(client)).length;
    const weak = this.clients.length - connected;
    this.$(".s0").textContent = `${Math.round(this.coverage * 100)}%`;
    this.$(".s1").textContent = `${connected} / ${this.clients.length}`;
    this.$(".s2").textContent = String(weak);
    const ap = this.aps[this.selected];
    const own = this.clients.filter((client) => client.ap === this.selected).length;
    const detail = this.$(".det");
    // the detail line is rebuilt, so keep focus on the radio switch when it had it
    const hadFocus = detail.contains(this.root.activeElement);
    const state = ap.live
      ? `<span class="mono">${BANDS[this.band].channel} · ${own} clients</span><label><button class="sw" type="button" role="switch" aria-checked="${ap.on}" aria-label="Radio for ${esc(ap.name)}"></button>Radio</label>`
      : '<span class="pill" style="--c:var(--_bad)">Offline</span><span class="mono">last seen 2h ago · drag another AP to cover the lab</span>';
    detail.innerHTML = `<b>${esc(ap.name)}</b>${state}`;
    if (hadFocus) this.root.querySelector<HTMLButtonElement>(".det .sw")?.focus({ preventScroll: true });
  }

  protected override frame(_t: number, dt: number): boolean {
    const canvas = this.$<FxCanvas>("canvas.fx");
    const g = canvas._g;
    if (!g) return false;
    const width = canvas._w ?? 0;
    const height = canvas._h ?? 0;
    const palette = this.P;
    const sx = width / FP_W;
    const sy = height / FP_H;
    const range = BANDS[this.band].range;
    g.clearRect(0, 0, width, height);

    g.save();
    g.beginPath();
    g.rect(10 * sx, 10 * sy, 580 * sx, 340 * sy);
    g.clip();
    // coverage: Electric radial wash, stays at or below 16 % alpha
    for (const index of this.radiating()) {
      const ap = this.aps[index];
      const x = ap.x * sx;
      const y = ap.y * sy;
      const radius = range * sx;
      const wash = g.createRadialGradient(x, y, 0, x, y, radius);
      wash.addColorStop(0, rgba(palette.e4, palette.dark ? 0.16 : 0.13));
      wash.addColorStop(0.45, rgba(palette.e4, palette.dark ? 0.1 : 0.08));
      wash.addColorStop(0.72, rgba(palette.e4, 0.045));
      wash.addColorStop(1, rgba(palette.e4, 0));
      g.fillStyle = wash;
      g.beginPath();
      g.arc(x, y, radius, 0, TAU);
      g.fill();
      g.save();
      g.setLineDash([2, 4]);
      g.strokeStyle = rgba(palette.e4, index === this.selected ? 0.4 : 0.18);
      g.lineWidth = 1;
      g.beginPath();
      g.arc(x, y, radius * 0.72, 0, TAU);
      g.stroke();
      g.restore();
    }
    g.restore();

    // clients and their traffic
    for (const client of this.clients) {
      const x = client.x * sx;
      const y = client.y * sy;
      const ok = this.connected(client);
      if (ok) {
        const ap = this.aps[client.ap];
        const path = samplePath([[ap.x * sx, ap.y * sy], [x, y]], 2);
        if (client.ap === this.selected) {
          g.save();
          g.strokeStyle = rgba(palette.bd2, 0.8);
          g.lineWidth = 1;
          g.beginPath();
          g.moveTo(path.pts[0][0], path.pts[0][1]);
          g.lineTo(x, y);
          g.stroke();
          g.restore();
        }
        client.stream.step(dt, path, client.rate * (0.4 + client.quality), client.rate * 0.25, 44, 0.55);
        client.stream.draw(g, palette, path, this.dpr, 0.9, 0);
      } else {
        client.stream.ps = [];
      }
      g.save();
      g.fillStyle = rgba(ok ? palette.fg2 : palette.bg);
      g.strokeStyle = rgba(ok ? palette.bg : palette.warn);
      g.lineWidth = ok ? 1.5 : 1.6;
      g.beginPath();
      g.arc(x, y, 3.6, 0, TAU);
      g.fill();
      g.stroke();
      g.restore();
    }
    return !reduced();
  }
}

define("ln-floorplan", LnFloorplan);

declare global {
  interface HTMLElementTagNameMap {
    "ln-floorplan": LnFloorplan;
  }
}

export { LnFloorplan };
