/**
 * <ln-rack> · Rack
 * LumeSec Elements · Network · https://elements.lumesec.ai/components/network/rack
 *
 * A framework-free custom element. Importing this module registers the tag.
 * The React wrapper is ./ln-rack.tsx.
 *
 * Demo data: The rack contents come from the shared demo network, and traffic, power and temperature are
 * simulated; nothing can be set. It cannot show your own data yet; use it as a template and replace the
 * invented data before it shows anything real.
 */
import {
  LnBase,
  Stream,
  define,
  dev,
  esc,
  fmtRate,
  icon,
  reduced,
  rel,
  samplePath,
  statusColor,
  walk,
  type FxCanvas,
} from "@/lib/lumesec/network";

/** Detail of the `locate` event. */
export interface RackLocateDetail {
  /** Device id from the demo network (the name for a passive item). */
  device: string;
}

/** Events fired by `<ln-rack>`. */
export interface LnRackEventMap {
  /**
   * Fires when Locate is pressed for the selected device. `device` is the device id from the demo network. The
   * device LED blinks for 4 s.
   */
  locate: CustomEvent<RackLocateDetail>;
}

interface RackSlot {
  /** Lowest rack unit it occupies (1 is the bottom). */
  unit: number;
  /** Height in rack units. */
  height: number;
  /** Power draw in W. */
  watts: number;
  ports: number;
}

/** A device from the demo network. */
interface ActiveItem extends RackSlot {
  device: string;
}

/** Passive equipment such as a patch panel. */
interface PassiveItem extends RackSlot {
  name: string;
  model: string;
}

type RackItem = ActiveItem | PassiveItem;

const RACK_U = 16;

const RACK: readonly RackItem[] = [
  { unit: 16, height: 1, device: "gw", watts: 38, ports: 8 },
  { unit: 15, height: 1, name: "Patch panel", model: "24 × Cat6A", watts: 0, ports: 0 },
  { unit: 14, height: 1, device: "core", watts: 186, ports: 24 },
  { unit: 13, height: 1, device: "srv", watts: 74, ports: 16 },
  { unit: 10, height: 2, device: "aiop1", watts: 410, ports: 4 },
  { unit: 8, height: 2, device: "aiop2", watts: 388, ports: 4 },
  { unit: 5, height: 3, device: "gpu", watts: 1460, ports: 4 },
  { unit: 2, height: 2, device: "nas", watts: 142, ports: 2 },
  { unit: 1, height: 1, name: "UPS", model: "3 kVA · 18 min runtime", watts: 0, ports: 0 },
];

/** Traffic per device id in Mb/s. */
const RACK_RATE: Readonly<Record<string, number>> = {
  gw: 420,
  core: 610,
  srv: 880,
  aiop1: 310,
  aiop2: 270,
  gpu: 190,
  nas: 210,
};

/** Rack power budget in W. */
const POWER_BUDGET = 5000;

const INLET = 22.4;
const EXHAUST = 31.8;

const isActive = (item: RackItem): item is ActiveItem => "device" in item;

/** Name and model of a rack item, from the demo network for devices. */
const describe = (item: RackItem): { name: string; model: string } =>
  isActive(item) ? dev(item.device) : { name: item.name, model: item.model };

/** Units of an item as "U10–11", or "U13" for a single unit. */
const position = (item: RackItem): string =>
  `U${item.unit}${item.height > 1 ? `–${item.unit + item.height - 1}` : ""}`;

/**
 * Rack elevation with each device in its units and its traffic on the faceplate port strip, plus totals for power,
 * space and temperature.
 */
class LnRack extends LnBase {
  /** Index of the selected rack item. */
  private selected = 0;
  /** Live traffic per device id in Mb/s. */
  private readonly rates: Record<string, number> = { ...RACK_RATE };
  private readonly streams = RACK.map(() => new Stream());
  /** Inlet and exhaust temperature in °C. */
  private temperatures: [inlet: number, exhaust: number] = [INLET, EXHAUST];

  constructor() {
    const unitLabels = Array.from({ length: RACK_U }, (_, k) => `<span>${RACK_U - k}</span>`).join("");
    super(
      `
      :host { container-type: inline-size; }
      .card { padding: 14px; display: grid; gap: 14px; }
      .hd { justify-content: space-between; flex-wrap: wrap; }
      .body { display: grid; grid-template-columns: minmax(0, 1fr) 190px; gap: 16px; align-items: start; }
      .rk { position: relative; display: grid; grid-template-columns: 24px minmax(0, 1fr) 24px; border: 1px solid var(--_bd2); border-radius: 8px; background: var(--_sunk); padding: 6px 0; }
      .rl { display: grid; grid-template-rows: repeat(${RACK_U}, 26px); }
      .rl span { font-family: var(--_mono); font-size: 9.5px; color: var(--_fg4); display: grid; place-items: center; font-variant-numeric: tabular-nums; }
      .slots { position: relative; display: grid; grid-template-rows: repeat(${RACK_U}, 26px); gap: 0; }
      .slots canvas.fx { position: absolute; inset: 0; width: 100%; height: 100%; z-index: 2; }
      .sl { margin: 1px 0; border-radius: 4px; border: 1px dashed var(--_bd); }
      .dv { position: relative; margin: 1px 0; border-radius: 4px; border: 1px solid var(--_bd2); background: var(--_bg); display: grid; grid-template-columns: 8px minmax(0, 1fr) minmax(36px, 28%); align-items: center; gap: 8px; padding: 0 8px; text-align: left; transition: border-color .15s; }
      .dv:hover { border-color: var(--_fg3); }
      .dv[aria-pressed="true"] { border-color: var(--_fg); }
      .dv .led { width: 6px; height: 6px; border-radius: 50%; background: var(--c, var(--_ok)); }
      .dv.loc .led { animation: blink .5s steps(2) infinite; background: var(--_e4); }
      @keyframes blink { 50% { opacity: .15; } }
      .dv b { font-size: 11.5px; font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
      .dv b small { font-weight: 400; color: var(--_fg3); margin-left: 6px; }
      .dv .pt { height: 8px; border-radius: 2px; background: repeating-linear-gradient(90deg, var(--_sunk) 0 6px, transparent 6px 8px); }
      .dv.pas { background: color-mix(in srgb, var(--_bg) 60%, var(--_sunk)); }
      .side { display: grid; gap: 12px; }
      .det { border: 1px solid var(--_bd); border-radius: 10px; padding: 10px 12px; display: grid; gap: 8px; }
      .det b { font-size: 13px; font-weight: 600; } .det .sub { margin-top: -6px; }
      .det dl { margin: 0; display: grid; grid-template-columns: auto 1fr; gap: 3px 10px; font-size: 12px; }
      .det dt { color: var(--_fg3); } .det dd { margin: 0; text-align: right; font-family: var(--_mono); font-size: 11.5px; font-variant-numeric: tabular-nums; }
      .tot { display: grid; gap: 8px; font-size: 12px; }
      .tot div { display: grid; gap: 4px; } .tot span { display: flex; justify-content: space-between; color: var(--_fg3); } .tot b { font-family: var(--_mono); font-weight: 500; color: var(--_fg); font-size: 11.5px; font-variant-numeric: tabular-nums; }
      @container (max-width: 480px) { .body { grid-template-columns: 1fr; } .dv b small { display: none; } }
      `,
      `<div class="card"><div class="hd"><div><span class="eb">Rack</span><div class="ti">Server room · Rack A1</div></div><span class="sub">${RACK_U}U · front view</span></div>
        <div class="body"><div class="rk"><div class="rl">${unitLabels}</div><div class="slots"><canvas class="fx" aria-hidden="true"></canvas></div><div class="rl">${unitLabels}</div></div>
        <div class="side"><div class="det" aria-live="polite"></div><div class="tot"></div></div></div></div>`,
    );
  }

  protected override init(): void {
    const slots = this.$(".slots");
    const used = new Set<number>();
    for (const item of RACK) {
      for (let k = 0; k < item.height; k++) used.add(item.unit + k);
    }
    let html = RACK.map((item, index) => {
      const { name, model } = describe(item);
      // grid rows count from the top, rack units from the bottom
      const row = RACK_U - (item.unit + item.height - 1) + 1;
      const led = isActive(item) ? statusColor(dev(item.device).status) : "var(--_fg4)";
      return `<button class="dv${isActive(item) ? "" : " pas"}" type="button" data-k="${index}" style="grid-row:${row} / span ${item.height}" aria-pressed="${index === this.selected}"><span class="led" style="--c:${led}"></span><b>${esc(name)}<small>${esc(model)}</small></b><span class="pt"></span></button>`;
    }).join("");
    for (let unit = 1; unit <= RACK_U; unit++) {
      if (!used.has(unit)) html += `<span class="sl" style="grid-row:${RACK_U - unit + 1}" aria-hidden="true"></span>`;
    }
    slots.insertAdjacentHTML("beforeend", html);

    slots.addEventListener("click", (event) => {
      const button = event.target instanceof Element ? event.target.closest<HTMLButtonElement>(".dv") : null;
      if (!button) return;
      this.selected = Number(button.dataset.k);
      for (const other of this.$$(".dv")) other.setAttribute("aria-pressed", String(other === button));
      this.paint();
    });

    this.$(".det").addEventListener("click", (event) => {
      if (!(event.target instanceof Element) || !event.target.closest('[data-a="loc"]')) return;
      const element = this.$(`.dv[data-k="${this.selected}"]`);
      element.classList.add("loc");
      setTimeout(() => element.classList.remove("loc"), 4000);
      const item = RACK[this.selected];
      this.emit<RackLocateDetail>("locate", { device: isActive(item) ? item.device : item.name });
    });

    this.paint();

    this.every(1300, () => {
      for (const id of Object.keys(this.rates)) this.rates[id] = walk(this.rates[id], RACK_RATE[id], 0.15);
      this.temperatures = [walk(this.temperatures[0], INLET, 0.01), walk(this.temperatures[1], EXHAUST, 0.015)];
      this.paint();
    });
  }

  private paint(): void {
    const item = RACK[this.selected];
    const detail = this.$(".det");
    // the detail panel is rebuilt, so keep focus on Locate when it had it
    const hadFocus = detail.contains(this.root.activeElement);
    const { name, model } = describe(item);
    let facts = "<dt>Type</dt><dd>Passive</dd>";
    let locate = "";
    if (isActive(item)) {
      const device = dev(item.device);
      // the reading wobbles a few percent around the nominal draw
      const watts = item.watts ? item.watts * (0.95 + Math.random() * 0.08) : 0;
      facts = `<dt>Address</dt><dd>${device.ip}</dd><dt>Power</dt><dd>${Math.round(watts)} W</dd><dt>Traffic</dt><dd>${fmtRate(this.rates[item.device])}</dd>`;
      locate = `<button class="btn" type="button" data-a="loc">${icon("bolt")}Locate</button>`;
    }
    detail.innerHTML = `<b>${esc(name)}</b><span class="sub">${esc(model)}</span><dl><dt>Position</dt><dd>${position(item)}</dd>${facts}</dl>${locate}`;
    if (hadFocus) this.root.querySelector<HTMLButtonElement>(".det .btn")?.focus({ preventScroll: true });

    const power = RACK.reduce((sum, other) => sum + other.watts, 0);
    const units = RACK.reduce((sum, other) => sum + other.height, 0);
    const [inlet, exhaust] = this.temperatures;
    this.$(".tot").innerHTML =
      `<div><span>Power<b>${(power / 1000).toFixed(2)} / 5.00 kW</b></span><span class="bar"><i style="width:${(power / POWER_BUDGET) * 100}%"></i></span></div>` +
      `<div><span>Space<b>${units} / ${RACK_U} U</b></span><span class="bar"><i style="width:${(units / RACK_U) * 100}%"></i></span></div>` +
      `<div><span>Inlet · exhaust<b>${inlet.toFixed(1)} · ${exhaust.toFixed(1)} °C</b></span></div>`;
  }

  protected override frame(_t: number, dt: number): boolean {
    const canvas = this.$<FxCanvas>("canvas.fx");
    const g = canvas._g;
    if (!g) return false;
    const palette = this.P;
    g.clearRect(0, 0, canvas._w ?? 0, canvas._h ?? 0);
    RACK.forEach((item, index) => {
      if (!isActive(item)) return;
      const strip = rel(this.$(`.dv[data-k="${index}"] .pt`), canvas);
      const y = strip.cy;
      const path = samplePath([[strip.l + 2, y], [strip.r - 2, y]], 2);
      const rate = this.rates[item.device];
      this.streams[index].step(dt, path, rate * 0.6, rate * 0.4, 30, 0.45);
      this.streams[index].draw(g, palette, path, this.dpr, 0.9, 1.6);
    });
    return !reduced();
  }
}

define("ln-rack", LnRack);

declare global {
  interface HTMLElementTagNameMap {
    "ln-rack": LnRack;
  }
}

export { LnRack };
