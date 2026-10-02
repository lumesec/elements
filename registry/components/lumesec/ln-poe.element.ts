/**
 * <ln-poe> · PoE budget
 * LumeSec Elements · Network · https://elements.lumesec.ai/components/network/poe
 *
 * A framework-free custom element. Importing this module registers the tag.
 * The React wrapper is ./ln-poe.tsx.
 *
 * Demo data: The ports, budget and the varying power draw are invented and simulated; nothing can be set. It
 * cannot show your own data yet; use it as a template and replace the invented data before it shows anything
 * real.
 */
import { LnBase, clamp, define, esc, icon, isoTime, reduced, walk, type IconName } from "@/lib/lumesec/network";

/** Detail of the `cycle` event. */
export interface PoeCycleDetail {
  /** Port number. */
  port: number;
}

/** Detail of the `shed` event. */
export interface PoeShedDetail {
  /** Port numbers that were switched off. */
  ports: number[];
}

/** Events fired by `<ln-poe>`. */
export interface LnPoeEventMap {
  /** Fires when a power-cycled port draws power again, 2.6 s after its button is pressed. */
  cycle: CustomEvent<PoeCycleDetail>;
  /**
   * Fires once when the simulated load pushes demand over the budget. `ports` are the port numbers that were
   * switched off.
   */
  shed: CustomEvent<PoeShedDetail>;
}

type PoePriority = "High" | "Normal" | "Low";

interface PoePort {
  port: number;
  name: string;
  iconName: IconName;
  /** PoE class: PoE, PoE+ or PoE++. */
  poeClass: string;
  /** Draw in W. */
  watts: number;
  priority: PoePriority;
  /** No link: the device draws no power. */
  off?: boolean;
}

interface LivePort extends PoePort {
  /** Powered; false while the port power-cycles. */
  on: boolean;
  /** Nominal draw the live value wanders around. */
  base: number;
}

const POE_PORTS: readonly PoePort[] = [
  { port: 1, name: "AP Lobby", iconName: "ap", poeClass: "PoE++", watts: 24.6, priority: "High" },
  { port: 2, name: "AP Office", iconName: "ap", poeClass: "PoE++", watts: 28.1, priority: "High" },
  { port: 3, name: "AP Lab", iconName: "ap", poeClass: "PoE++", watts: 0, priority: "High", off: true },
  { port: 4, name: "Entry Camera", iconName: "camera", poeClass: "PoE+", watts: 11.8, priority: "High" },
  { port: 9, name: "Desk phone 1", iconName: "phone", poeClass: "PoE", watts: 4.2, priority: "Normal" },
  { port: 10, name: "Desk phone 2", iconName: "phone", poeClass: "PoE", watts: 3.9, priority: "Normal" },
  { port: 17, name: "Door controller", iconName: "lock", poeClass: "PoE+", watts: 9.4, priority: "High" },
  { port: 21, name: "Sensor hub", iconName: "iot", poeClass: "PoE", watts: 5.6, priority: "Low" },
  { port: 22, name: "Display", iconName: "tv", poeClass: "PoE++", watts: 38.4, priority: "Low" },
];

const POE_BUDGET = 150;

/** Extra load in W added by Simulate 60 W load. */
const SIMULATED_LOAD = 60;

/** Priorities switched off, in this order, when demand exceeds the budget. */
const SHED_ORDER: readonly PoePriority[] = ["Low", "Normal"];

/** Current draw of a port: zero without link or while it power-cycles. */
const drawOf = (port: LivePort): number => (port.on && !port.off ? port.watts : 0);

/**
 * PoE draw per port against the switch budget; when demand exceeds it, low-priority ports are shed first so
 * critical devices keep power.
 */
class LnPoe extends LnBase {
  private readonly ports: LivePort[] = POE_PORTS.map((port) => ({ ...port, on: !port.off, base: port.watts }));
  /** Simulated extra load in W. */
  private extra = 0;
  /** True while the shed message for the simulated load is shown. */
  private shedAnnounced = false;

  constructor() {
    super(
      `
      :host { container-type: inline-size; }
      .card { padding: 14px 14px 8px; display: grid; gap: 12px; }
      .hd { justify-content: space-between; flex-wrap: wrap; }
      .bud { display: grid; gap: 6px; }
      .bud .big { display: flex; align-items: baseline; gap: 6px; font-family: var(--_mono); font-variant-numeric: tabular-nums; }
      .bud .big b { font-size: 22px; font-weight: 500; letter-spacing: -.02em; } .bud .big span { font-size: 12px; color: var(--_fg3); }
      .stk { position: relative; display: flex; gap: 2px; height: 12px; border-radius: 4px; background: var(--_sunk); overflow: hidden; }
      .stk i { height: 100%; background: var(--_fg2); transition: width .5s var(--_ease), background-color .3s; }
      .stk i:nth-child(even) { background: color-mix(in srgb, var(--_fg2) 70%, transparent); }
      .stk i.ex { background: var(--_warn); }
      .stk.over { box-shadow: 0 0 0 1.5px var(--_bad); }
      .bud small { display: flex; justify-content: space-between; font-size: 11px; color: var(--_fg3); font-variant-numeric: tabular-nums; }
      .tb { display: grid; }
      .r { display: grid; grid-template-columns: 50px 20px minmax(0, 1fr) 50px 64px 62px 28px; gap: 10px; align-items: center; padding: 6px 0; border-top: 1px solid var(--_bd3); font-size: 12px; }
      .r .pn { white-space: nowrap; font-family: var(--_mono); font-size: 11px; color: var(--_fg3); font-variant-numeric: tabular-nums; }
      .r .ic { width: 16px; height: 16px; }
      .r .nm { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; font-weight: 500; }
      .r .cl { font-family: var(--_mono); font-size: 10.5px; color: var(--_fg3); }
      .r .w { font-family: var(--_mono); font-size: 11.5px; text-align: right; font-variant-numeric: tabular-nums; }
      .r.shed .nm, .r.shed .w { color: var(--_fg4); text-decoration: line-through; }
      .r .pc { width: 26px; height: 26px; padding: 0; border-radius: 7px; border: 1px solid transparent; background: none; color: var(--_fg3); display: grid; place-items: center; }
      .r .pc:hover { border-color: var(--_bd); color: var(--_fg); } .r .pc svg { width: 14px; height: 14px; }
      .r .pc.spin svg { animation: sp 1s linear infinite; } @keyframes sp { to { transform: rotate(360deg); } }
      .ev { font-size: 12px; color: var(--_fg3); min-height: 1.4em; padding: 4px 0 6px; } .ev b { color: var(--_fg); font-weight: 600; }
      @container (max-width: 470px) { .r { grid-template-columns: 46px 20px minmax(0, 1fr) 56px 28px; } .r .cl, .r .pr { display: none; } }
      `,
      `<div class="card"><div class="hd"><div><span class="eb">Power over Ethernet</span><div class="ti">Core Switch · PoE budget</div></div><button class="btn" type="button" data-a="sim" aria-pressed="false">${icon("plus")}Simulate 60 W load</button></div>
        <div class="bud"><div class="big"><b class="u"></b><span>of ${POE_BUDGET} W</span></div><div class="stk" aria-hidden="true"></div><small><span class="hd2"></span><span>Shedding order: Low, then Normal</span></small></div>
        <div class="tb" role="table" aria-label="Powered ports"></div><div class="ev" aria-live="polite"></div></div>`,
    );
  }

  protected override init(): void {
    const table = this.$(".tb");
    table.innerHTML = this.ports
      .map(
        (port, index) =>
          `<div class="r" role="row" data-k="${index}"><span class="pn" role="cell">Port ${port.port}</span><span class="ic" role="cell">${icon(port.iconName)}</span><span class="nm" role="cell">${esc(port.name)}</span><span class="cl" role="cell">${port.poeClass}</span><span class="pr" role="cell"><span class="pill">${port.priority}</span></span><span class="w" role="cell"></span><button class="pc" type="button" aria-label="Power-cycle port ${port.port}" title="Power-cycle">${icon("refresh")}</button></div>`,
      )
      .join("");

    table.addEventListener("click", (event) => {
      const button = event.target instanceof Element ? event.target.closest<HTMLButtonElement>(".pc") : null;
      const row = button?.closest<HTMLElement>(".r");
      if (!button || !row) return;
      const port = this.ports[Number(row.dataset.k)];
      const log = this.$(".ev");
      if (port.off) {
        log.innerHTML = `<b>${esc(port.name)}</b> draws no power · check the cable or the device`;
        return;
      }
      port.on = false;
      button.classList.add("spin");
      this.paint();
      log.innerHTML = `<b>Port ${port.port}</b> power-cycling · ${esc(port.name)} restarts`;
      setTimeout(
        () => {
          port.on = true;
          button.classList.remove("spin");
          this.paint();
          log.innerHTML = `<b>${esc(port.name)}</b> is drawing power again · ${isoTime()}`;
          this.emit<PoeCycleDetail>("cycle", { port: port.port });
        },
        reduced() ? 50 : 2600,
      );
    });

    const simulate = this.$<HTMLButtonElement>('[data-a="sim"]');
    simulate.addEventListener("click", () => {
      this.extra = this.extra ? 0 : SIMULATED_LOAD;
      simulate.setAttribute("aria-pressed", String(!!this.extra));
      this.paint();
    });

    this.paint();

    this.every(1500, () => {
      for (const port of this.ports) {
        if (port.base) port.watts = clamp(walk(port.watts, port.base, 0.05), port.base * 0.85, port.base * 1.15);
      }
      this.paint();
    });
  }

  private paint(): void {
    // shed Low, then Normal ports until the total fits the budget
    const shed = new Set<number>();
    let total = this.ports.reduce((sum, port) => sum + drawOf(port), 0) + this.extra;
    for (const priority of SHED_ORDER) {
      for (const [index, port] of this.ports.entries()) {
        if (total <= POE_BUDGET) break;
        if (port.priority === priority && drawOf(port) > 0) {
          shed.add(index);
          total -= drawOf(port);
        }
      }
    }

    const stack = this.$(".stk");
    const segments = this.ports.map((port, index) => (shed.has(index) ? 0 : drawOf(port)));
    const extraSegment = this.extra
      ? `<i class="ex" style="width:${(this.extra / POE_BUDGET) * 100}%"></i>`
      : "";
    stack.innerHTML =
      segments.map((watts) => `<i style="width:${(watts / POE_BUDGET) * 100}%"></i>`).join("") + extraSegment;
    stack.classList.toggle("over", shed.size > 0);
    this.$(".u").textContent = `${total.toFixed(1)} W`;
    this.$(".hd2").textContent = `${(POE_BUDGET - total).toFixed(1)} W headroom`;

    this.ports.forEach((port, index) => {
      const isShed = shed.has(index);
      let state = "Cycling";
      if (port.off) state = "No link";
      else if (isShed) state = "Shed";
      else if (port.on) state = `${port.watts.toFixed(1)} W`;
      this.$(`.r[data-k="${index}"]`).classList.toggle("shed", isShed);
      this.$(`.r[data-k="${index}"] .w`).textContent = state;
    });

    if (this.extra && shed.size && !this.shedAnnounced) {
      const names = [...shed].map((index) => esc(this.ports[index].name)).join(", ");
      this.$(".ev").innerHTML = `<b>Budget exceeded</b> · ${names} switched off to protect high-priority ports`;
      this.shedAnnounced = true;
      this.emit<PoeShedDetail>("shed", { ports: [...shed].map((index) => this.ports[index].port) });
    }
    if (!this.extra && this.shedAnnounced) {
      this.shedAnnounced = false;
      this.$(".ev").innerHTML = "<b>Load removed</b> · all ports powered";
    }
  }
}

define("ln-poe", LnPoe);

declare global {
  interface HTMLElementTagNameMap {
    "ln-poe": LnPoe;
  }
}

export { LnPoe };
