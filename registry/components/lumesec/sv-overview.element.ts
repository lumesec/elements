/**
 * <sv-overview> · Overview
 * LumeSec Elements · Service Map · https://elements.lumesec.ai/components/service-map/overview
 *
 * A framework-free custom element. Importing this module registers the tag.
 * The React wrapper is ./sv-overview.tsx.
 *
 * Demo data: The request rate is simulated and the tile figures are fixed demo values (Hosts counts the demo
 * hosts); nothing can be set. It cannot show your own data yet; use it as a template and replace the invented
 * data before it shows anything real.
 */
import {
  Base,
  Field,
  INFRA,
  bayer,
  clamp,
  define,
  lerp,
  rand,
  reduced,
  walk,
  type FxCanvas,
  type Palette,
} from "@/lib/lumesec/service";

/** A summary tile under the chart. */
interface Tile {
  label: string;
  value: number;
  note: string;
  /** The note is a warning. */
  warn?: boolean;
}

const OV_HOSTS = INFRA.hosts.filter((h) => h.kind !== "external");
const OV_PHYS = OV_HOSTS.filter((h) => h.kind === "physical").length;

/** Fixed demo figures, except Hosts, which counts the demo hosts. No-break spaces keep each count with its word. */
const TILES: readonly Tile[] = [
  { label: "Hosts", value: OV_HOSTS.length, note: `${OV_PHYS}\u00a0physical · ${OV_HOSTS.length - OV_PHYS}\u00a0virtual` },
  { label: "Services", value: 19, note: "all running" },
  { label: "Open ports", value: 22, note: "2 public" },
  { label: "Routes", value: 6, note: "1 shadowed" },
  { label: "Certificates", value: 5, note: "2 expire soon", warn: true },
];

/** Top of the chart scale in req/s. */
const CHART_MAX = 2800;

/** Share of the stage width the headline takes; the chart fills the rest. Narrow stages split it evenly. */
const HEADLINE_SHARE = 0.42;
const HEADLINE_SHARE_NARROW = 0.5;
/** Below this stage width (CSS px) the narrow split applies. */
const NARROW_STAGE = 400;

/** Headline text for a rate: "1.82k" from 1000 req/s, whole numbers below. */
const headlineText = (rps: number): string => (rps >= 1000 ? `${(rps / 1000).toFixed(2)}k` : String(Math.round(rps)));

const STYLE = `
      :host { container-type: inline-size; }
      .card { padding: 14px; display: grid; gap: 12px; }
      .hd { justify-content: space-between; flex-wrap: wrap; }
      .stage { position: relative; height: 128px; }
      .stage canvas.fx { position: absolute; inset: 0; width: 100%; height: 100%; }
      .hl { position: absolute; left: 0; top: 50%; transform: translateY(-50%); display: grid; gap: 8px; max-width: calc(${HEADLINE_SHARE * 100}% - 8px); }
      .hl b { font-family: var(--_mono); font-size: clamp(32px, 9cqi, 52px); font-weight: 600; letter-spacing: -.02em; line-height: 1; font-variant-numeric: tabular-nums; white-space: nowrap; }
      .hl small { font-size: 12px; color: var(--_muted); white-space: nowrap; }
      /* the stage is the host minus the card padding and border (30px) */
      @container (max-width: ${NARROW_STAGE + 30}px) { .hl { max-width: calc(${HEADLINE_SHARE_NARROW * 100}% - 8px); } }
      .tiles { display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: 8px; }
      .t { border: 1px solid var(--_bd); border-radius: 10px; padding: 8px 10px; display: grid; gap: 2px; min-width: 0; }
      .t small { font-size: 11px; color: var(--_muted); white-space: nowrap; } .t b { font-family: var(--_mono); font-size: 18px; font-weight: 500; font-variant-numeric: tabular-nums; } .t span { font-size: 11px; color: var(--_muted); text-wrap: pretty; }
      .t.w span { color: var(--_warn); }
      @container (max-width: 520px) { .tiles { grid-template-columns: repeat(2, minmax(0, 1fr)); } .tiles .t:last-child { grid-column: 1 / -1; } }
      `;

const TILES_HTML = TILES.map(
  (t) => `<div class="t${t.warn ? " w" : ""}"><small>${t.label}</small><b>${t.value}</b><span>${t.note}</span></div>`,
).join("");

const TEMPLATE = `<div class="card"><div class="hd"><div><span class="eb">Overview</span><div class="ti">Main site · Production</div></div><span class="sub">Requests per second coming in · last 60 s</span></div>
        <div class="stage"><canvas class="fx" aria-hidden="true"></canvas><div class="hl"><b class="v"></b><small>req/s</small></div></div>
        <div class="tiles">${TILES_HTML}</div></div>`;

/**
 * Incoming requests per second as a large headline beside a dotted 60-second chart, over tiles for hosts,
 * services, ports, routes and certificates.
 */
class SvOverview extends Base {
  /** Dot field the chart is lit on. */
  private readonly field = new Field(2.5, 0.66);
  /** Incoming req/s of the last 60 s, oldest first. */
  private readonly rates: number[] = Array.from(
    { length: 60 },
    (_, k) => 1700 + 220 * Math.sin(k / 7) + rand(-60, 60),
  );
  /** The headline value; eases toward the latest rate. */
  private shown = this.latest();

  constructor() {
    super(STYLE, TEMPLATE);
  }

  protected override init(): void {
    this.showHeadline();
    this.every(1000, () => {
      this.rates.shift();
      this.rates.push(clamp(walk(this.latest(), 1820, 0.06), 900, 2600));
      this.kick();
    });
  }

  protected override resized(): void {
    const canvas = this.$<FxCanvas>("canvas.fx");
    if (canvas._w) this.field.resize(canvas._w, canvas._h ?? 0);
  }

  private latest(): number {
    return this.rates.at(-1) ?? 0;
  }

  /** Writes the eased rate into the headline; the text only changes when the rounded figure does. */
  private showHeadline(): void {
    const value = this.$(".v");
    const text = headlineText(this.shown);
    if (value.textContent !== text) value.textContent = text;
  }

  protected override frame(_t: number, dt: number): boolean {
    const still = reduced();
    const latest = this.latest();
    // the headline counts toward each new rate as text
    this.shown = still ? latest : lerp(this.shown, latest, 1 - Math.exp(-dt * 5));
    this.showHeadline();
    const moving = !still && Math.abs(this.shown - latest) > 0.5;
    const canvas = this.$<FxCanvas>("canvas.fx");
    const g = canvas._g;
    const field = this.field;
    if (!g || !field.cols) return moving;
    field.clear();
    // area chart on the right; the headline text sits on the left
    const share = field.cols * field.pitch < NARROW_STAGE ? HEADLINE_SHARE_NARROW : HEADLINE_SHARE;
    this.drawChart(this.P, Math.floor(field.cols * share));
    g.clearRect(0, 0, canvas._w ?? 0, canvas._h ?? 0);
    field.draw(g, this.P.dark, 0.85, 6);
    return moving;
  }

  /** Dithered area chart of the last 60 s from column `x0` to the right edge, with a bright head on the latest rate. */
  private drawChart(palette: Palette, x0: number): void {
    const field = this.field;
    const n = this.rates.length;
    for (let i = x0; i < field.cols; i++) {
      const v = this.rates[Math.min(n - 1, Math.floor(((i - x0) / (field.cols - x0)) * n))];
      const top = field.rows * (1 - v / CHART_MAX);
      for (let j = Math.floor(top); j < field.rows; j++) {
        // the fill thins out toward the bottom; the top edge glows
        const depth = (j - top) / (field.rows - top + 1);
        if (bayer(i, j) < 0.88 - depth * 0.8) {
          field.put(i, j, palette.accent, 0.8 - depth * 0.35, j - top < 1.5 ? 0.5 : 0);
        }
      }
    }
    const headY = Math.round(field.rows * (1 - this.latest() / CHART_MAX));
    for (let k = 0; k < 3; k++) field.put(field.cols - 1 - k, headY, palette.shine, 1, 1);
  }
}

define("sv-overview", SvOverview);

declare global {
  interface HTMLElementTagNameMap {
    "sv-overview": SvOverview;
  }
}

export { SvOverview };
