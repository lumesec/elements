/**
 * <ln-qos> · Traffic shaping
 * LumeSec Elements · Network · https://elements.lumesec.ai/components/network/qos
 *
 * A framework-free custom element. Importing this module registers the tag.
 * The React wrapper is ./ln-qos.tsx.
 *
 * Demo data: The traffic classes and their demand are invented and simulated; nothing can be set. It cannot
 * show your own data yet; use it as a template and replace the invented data before it shows anything real.
 */
import {
  LnBase,
  Stream,
  define,
  esc,
  fmtRate,
  reduced,
  rgba,
  samplePath,
  walk,
  type FxCanvas,
} from "@/lib/lumesec/network";

/** Detail of the `change` event. */
export interface QosChangeDetail {
  /** Class name. */
  class: string;
  /** New ceiling in Mb/s. */
  ceiling: number;
}

/** Events fired by `<ln-qos>`. */
export interface LnQosEventMap {
  /** Fires when a ceiling slider is released. `ceiling` is in Mb/s. */
  change: CustomEvent<QosChangeDetail>;
}

/** Priority tier: 0 High, 1 Medium, 2 Low. */
type Tier = 0 | 1 | 2;

interface QosClass {
  name: string;
  description: string;
  tier: Tier;
  /** Guaranteed minimum in Mb/s. */
  min: number;
  /** Ceiling in Mb/s. */
  max: number;
  /** Demand in Mb/s. */
  demand: number;
}

interface LiveClass extends QosClass {
  stream: Stream;
}

const QOS: readonly QosClass[] = [
  { name: "Real-time", description: "Video calls, voice", tier: 0, min: 50, max: 200, demand: 120 },
  { name: "AIOP inference", description: "Model endpoints", tier: 0, min: 200, max: 600, demand: 380 },
  { name: "Business", description: "SaaS, web, Git", tier: 1, min: 100, max: 1000, demand: 260 },
  { name: "Bulk", description: "Backups, updates", tier: 2, min: 0, max: 300, demand: 420 },
  { name: "Guest", description: "Guest Wi-Fi", tier: 2, min: 0, max: 50, demand: 90 },
];

const PRI = ["High", "Medium", "Low"];

const TIERS: readonly Tier[] = [0, 1, 2];

/** Pill colour per tier. */
const TIER_COLORS = ["var(--_fg2)", "var(--_fg3)", "var(--_fg4)"];

/** Swatch per class, from the strongest to the faintest shade of the foreground. */
const SHADES = [
  "var(--_fg)",
  "color-mix(in srgb, var(--_fg) 70%, transparent)",
  "color-mix(in srgb, var(--_fg) 48%, transparent)",
  "color-mix(in srgb, var(--_fg) 30%, transparent)",
  "color-mix(in srgb, var(--_fg) 18%, transparent)",
];

const WAN_CAP = 1000;

const sum = (values: readonly number[]): number => values.reduce((total, value) => total + value, 0);

/** What a class would take: its demand, capped by its ceiling. */
const wanted = (qosClass: QosClass): number => Math.min(qosClass.demand, qosClass.max);

/** Strict-priority allocation with guaranteed minimums and per-class ceilings. */
function allocate(classes: readonly QosClass[], capacity: number): number[] {
  const out = classes.map((qosClass) => Math.min(qosClass.min, qosClass.demand, qosClass.max));
  let left = capacity - sum(out);
  for (const tier of TIERS) {
    let ids = classes.map((_, index) => index).filter((index) => classes[index].tier === tier);
    // share the spare capacity in proportion to what each class still wants; a few rounds settle it
    for (let guard = 0; guard < 6 && left > 0.01 && ids.length; guard++) {
      const want = ids.map((index) => wanted(classes[index]) - out[index]);
      const totalWant = sum(want);
      if (totalWant <= 0.01) break;
      const give = Math.min(left, totalWant);
      ids.forEach((index, j) => {
        out[index] += give * (want[j] / totalWant);
      });
      left -= give;
      ids = ids.filter((index) => wanted(classes[index]) - out[index] > 0.01);
    }
  }
  return out;
}

/**
 * Strict-priority traffic shaping with guaranteed minimums and per-class ceilings; each lane shows what a class
 * actually receives.
 */
class LnQos extends LnBase {
  private readonly classes: LiveClass[] = QOS.map((qosClass) => ({ ...qosClass, stream: new Stream() }));
  /** Allocation per class in Mb/s. */
  private allocation: number[] = allocate(this.classes, WAN_CAP);

  constructor() {
    super(
      `
      :host { container-type: inline-size; }
      .card { padding: 14px; display: grid; gap: 12px; }
      .hd { justify-content: space-between; flex-wrap: wrap; }
      .cap { display: grid; gap: 6px; }
      .stack { display: flex; height: 10px; border-radius: 4px; overflow: hidden; background: var(--_sunk); gap: 2px; }
      .stack i { height: 100%; transition: width .5s var(--_ease); }
      .cap small { display: flex; justify-content: space-between; font-size: 11px; color: var(--_fg3); font-variant-numeric: tabular-nums; }
      .rows { position: relative; display: grid; }
      .q { display: grid; grid-template-columns: 10px minmax(0, 1.6fr) minmax(60px, 1fr) 130px 100px; gap: 10px; align-items: center; padding: 9px 0; border-top: 1px solid var(--_bd3); }
      .sw2 { width: 10px; height: 10px; border-radius: 3px; }
      .q b { font-size: 12.5px; font-weight: 600; display: flex; gap: 6px; align-items: center; white-space: nowrap; } .q small { display: block; font-size: 11px; color: var(--_fg3); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; } .q > span:nth-child(2) { min-width: 0; }
      canvas.ln { width: 100%; height: 14px; min-width: 0; }
      .lim { display: grid; gap: 2px; }
      .lim input { width: 100%; accent-color: var(--_fg); margin: 0; }
      .lim span { font-family: var(--_mono); font-size: 10.5px; color: var(--_fg3); font-variant-numeric: tabular-nums; }
      .v { text-align: right; font-family: var(--_mono); font-size: 12px; font-variant-numeric: tabular-nums; white-space: nowrap; }
      .v small { display: block; font-size: 10.5px; }
      .v .sh { color: var(--_warn); }
      @container (max-width: 480px) { .q { grid-template-columns: 10px minmax(0, 1fr) 104px; } .q canvas.ln { display: none; } .q .v { order: 1; } .q .lim { order: 2; grid-column: 2 / -1; } }
      `,
      `<div class="card"><div class="hd"><div><span class="eb">Traffic shaping</span><div class="ti">Quality of service · WAN 1</div></div><span class="sub">Strict priority with guaranteed minimums</span></div>
        <div class="cap"><div class="stack" aria-hidden="true"></div><small><span class="used"></span><span>1 Gb/s</span></small></div>
        <div class="rows"></div><div class="sr" aria-live="polite"></div></div>`,
    );
  }

  protected override init(): void {
    this.$(".stack").innerHTML = this.classes.map((_, index) => `<i style="background:${SHADES[index]}"></i>`).join("");
    const rows = this.$(".rows");
    const html = this.classes
      .map(
        (qosClass, index) => `<div class="q" data-k="${index}"><span class="sw2" style="background:${SHADES[index]}"></span><span><b>${esc(qosClass.name)} <span class="pill" style="--c:${TIER_COLORS[qosClass.tier]}">${PRI[qosClass.tier]}</span></b><small>${esc(qosClass.description)} · min ${qosClass.min} Mb/s</small></span><canvas class="fx ln" aria-hidden="true"></canvas>
        <label class="lim"><input type="range" min="10" max="1000" step="10" value="${qosClass.max}" aria-label="Ceiling for ${esc(qosClass.name)}"><span>ceiling ${fmtRate(qosClass.max)}</span></label><span class="v"></span></div>`,
      )
      .join("");
    rows.insertAdjacentHTML("beforeend", html);

    rows.addEventListener("input", (event) => {
      const index = this.rowOf(event.target);
      if (index < 0 || !(event.target instanceof HTMLInputElement)) return;
      const qosClass = this.classes[index];
      qosClass.max = Number(event.target.value);
      this.$(`.q[data-k="${index}"] .lim span`).textContent = `ceiling ${fmtRate(qosClass.max)}`;
      this.recalc();
    });

    rows.addEventListener("change", (event) => {
      const index = this.rowOf(event.target);
      if (index < 0) return;
      const qosClass = this.classes[index];
      this.$(".sr").textContent = `${qosClass.name} ceiling set to ${fmtRate(qosClass.max)}`;
      this.emit<QosChangeDetail>("change", { class: qosClass.name, ceiling: qosClass.max });
    });

    // the lane canvases were added after the first sizing
    this.sizeCanvases();
    this.recalc();

    this.every(1300, () => {
      this.classes.forEach((qosClass, index) => {
        qosClass.demand = walk(qosClass.demand, QOS[index].demand, 0.18);
      });
      this.recalc();
    });
  }

  /** Index of the class row containing an event target; -1 outside a row. */
  private rowOf(target: EventTarget | null): number {
    const row = target instanceof Element ? target.closest<HTMLElement>(".q") : null;
    return row ? Number(row.dataset.k) : -1;
  }

  private recalc(): void {
    this.allocation = allocate(this.classes, WAN_CAP);
    const used = sum(this.allocation);
    this.$$(".stack i").forEach((segment, index) => {
      segment.style.width = `${(this.allocation[index] / WAN_CAP) * 100}%`;
    });
    const demand = sum(this.classes.map((qosClass) => qosClass.demand));
    this.$(".used").textContent = `${fmtRate(used)} allocated · demand ${fmtRate(demand)}`;
    this.classes.forEach((qosClass, index) => {
      const allocated = this.allocation[index];
      const shaped = allocated < qosClass.demand - 1;
      const note = shaped ? `wants ${fmtRate(qosClass.demand)}` : "demand met";
      this.$(`.q[data-k="${index}"] .v`).innerHTML =
        `${fmtRate(allocated)}<small class="${shaped ? "sh" : ""}">${note}</small>`;
    });
  }

  protected override frame(_t: number, dt: number): boolean {
    const palette = this.P;
    this.$$<FxCanvas>("canvas.ln").forEach((canvas, index) => {
      const g = canvas._g;
      // the lanes are hidden in narrow layouts
      if (!g || !canvas.offsetParent) return;
      const width = canvas._w ?? 0;
      const height = canvas._h ?? 0;
      g.clearRect(0, 0, width, height);
      const y = height / 2;
      const path = samplePath([[2, y], [width - 2, y]], 2);
      const stream = this.classes[index].stream;
      g.save();
      g.strokeStyle = rgba(palette.bd2);
      g.lineWidth = 1;
      g.beginPath();
      g.moveTo(0, y);
      g.lineTo(width, y);
      g.stroke();
      g.restore();
      stream.step(dt, path, this.allocation[index], 0, 52, 0.85);
      stream.draw(g, palette, path, this.dpr, 1, 0);
    });
    return !reduced();
  }
}

define("ln-qos", LnQos);

declare global {
  interface HTMLElementTagNameMap {
    "ln-qos": LnQos;
  }
}

export { LnQos };
