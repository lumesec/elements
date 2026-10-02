/**
 * <ln-port-panel> · Switch ports
 * LumeSec Elements · Network · https://elements.lumesec.ai/components/network/port-panel
 *
 * A framework-free custom element. Importing this module registers the tag.
 * The React wrapper is ./ln-port-panel.tsx.
 *
 * Demo data: The switch, its connected devices, speeds, PoE draw and activity LEDs are invented; nothing can
 * be set. It cannot show your own data yet; use it as a template and replace the invented data before it shows
 * anything real.
 */
import { LnBase, clamp, define, esc, fmtRate, icon } from "@/lib/lumesec/network";

/** Events fired by `<ln-port-panel>`. */
export interface LnPortPanelEventMap {
  /** Disable or Enable was pressed for the selected port. `enabled` is the new state. */
  port: CustomEvent<{ port: number; enabled: boolean }>;
  /** Power-cycle was pressed. PoE power is off for 1.8 s. */
  powercycle: CustomEvent<{ port: number }>;
}

/** The device on a switch port. */
interface PortDevice {
  name: string;
  /** Negotiated link speed in Mb/s. */
  speed: number;
  /** Typical download rate in Mb/s. */
  down: number;
  /** Typical upload rate in Mb/s. */
  up: number;
  /** PoE draw in watts; 0 when the port does not power the device. */
  poe: number;
  /** The link starts down. */
  linkDown?: boolean;
}

/** Connected ports of the demo Core Switch; ports 1 to 24 are copper, 25 and 26 SFP+ cages. */
const PORTS = new Map<number, PortDevice>([
  [1, { name: "Reception PC", speed: 1000, down: 8, up: 1.2, poe: 0 }],
  [2, { name: "Desk 2.04", speed: 1000, down: 22, up: 4, poe: 0 }],
  [3, { name: "AP Lobby", speed: 2500, down: 45, up: 8, poe: 9.4 }],
  [4, { name: "AP Office", speed: 2500, down: 120, up: 22, poe: 11.2 }],
  [5, { name: "AP Lab", speed: 2500, down: 0, up: 0, poe: 0, linkDown: true }],
  [7, { name: "Entry Camera", speed: 1000, down: 2, up: 18, poe: 5.1 }],
  [8, { name: "Desk 2.07", speed: 100, down: 3, up: 0.6, poe: 0 }],
  [10, { name: "Build agent 01", speed: 1000, down: 140, up: 30, poe: 0 }],
  [11, { name: "Build agent 02", speed: 1000, down: 90, up: 24, poe: 0 }],
  [14, { name: "Build agent 03", speed: 1000, down: 160, up: 41, poe: 0 }],
  [16, { name: "Desk 3.01", speed: 1000, down: 12, up: 2, poe: 0 }],
  [19, { name: "Phone · Desk 1", speed: 100, down: 0.1, up: 0.1, poe: 3.4 }],
  [20, { name: "Phone · Desk 2", speed: 100, down: 0.1, up: 0.1, poe: 3.3 }],
  [21, { name: "Office Printer", speed: 1000, down: 0.1, up: 0.05, poe: 0 }],
  [25, { name: "Edge Gateway", speed: 10000, down: 70, up: 380, poe: 0 }],
  [26, { name: "Server Switch", speed: 10000, down: 210, up: 160, poe: 0 }],
]);

/** Arrow keys move along the face: ports are numbered down the columns, two per column. */
const ARROW_STEPS: Partial<Record<string, number>> = { ArrowRight: 2, ArrowLeft: -2, ArrowDown: 1, ArrowUp: -1 };

/**
 * Front panel of a 24-port PoE switch with two SFP+ cages and blinking activity LEDs; select a port for its
 * device, speed and PoE draw.
 */
class LnPortPanel extends LnBase {
  /** Ports whose link is down or disabled. */
  private readonly downPorts = new Set([...PORTS].filter(([, device]) => device.linkDown).map(([port]) => port));
  /** The port whose details are shown. */
  private selected = 0;
  /** Ports whose PoE power is off during a power cycle. */
  private readonly poeOff = new Set<number>();

  constructor() {
    super(`
      :host { container-type: inline-size; }
      .card { padding: 14px; display: grid; gap: 14px; }
      .hd { justify-content: space-between; flex-wrap: wrap; }
      .lg { display: flex; gap: 12px; font-size: 11px; color: var(--_fg3); flex-wrap: wrap; }
      .lg span { display: inline-flex; align-items: center; gap: 5px; }
      .lg i { width: 8px; height: 8px; border-radius: 2px; background: var(--c); }
      .lg .pz { display: inline-grid; width: 11px; height: 11px; } .lg .pz svg { width: 11px; height: 11px; }
      .face { overflow-x: auto; padding: 12px; border-radius: 10px; background: var(--_sunk); border: 1px solid var(--_bd3); }
      .grid { display: grid; grid-template-columns: repeat(12, minmax(26px, 1fr)) 8px minmax(34px, 1.25fr); grid-template-rows: auto auto; gap: 6px; min-width: max-content; grid-auto-flow: column; }
      .grid .gap { grid-row: span 2; }
      .p { position: relative; width: 100%; min-width: 26px; height: 30px; border: 1px solid var(--_bd2); border-radius: 5px; background: var(--_bg); padding: 0; display: grid; place-items: center; font-family: var(--_mono); font-size: 9.5px; color: var(--_fg3); transition: border-color .15s, transform .1s; }
      .p::before { content: ''; position: absolute; left: 8px; right: 8px; bottom: 4px; height: 7px; border: 1px solid var(--_bd2); border-top: 0; border-radius: 0 0 2px 2px; }
      .p.sfp { min-width: 34px; }
      .p.sfp::before { left: 6px; right: 6px; height: 5px; }
      .p .led { position: absolute; top: 3px; left: 4px; width: 5px; height: 3px; border-radius: 1px; background: var(--c, transparent); }
      .p .act { position: absolute; top: 3px; right: 4px; width: 5px; height: 3px; border-radius: 1px; background: var(--_e4); opacity: 0; box-shadow: 0 0 4px var(--_e3); }
      .p .act.on { opacity: 1; }
      .p .poe { position: absolute; bottom: -1px; right: -1px; width: 9px; height: 9px; color: var(--_warn); }
      .p.dn { border-style: dashed; }
      .p:hover { border-color: var(--_fg3); }
      .p[aria-pressed="true"] { border-color: var(--_fg); box-shadow: 0 0 0 1px var(--_fg); }
      .lb { font-family: var(--_mono); font-size: 9.5px; color: var(--_fg4); text-align: center; }
      .info { display: grid; grid-template-columns: 1fr auto; gap: 4px 12px; align-items: center; padding: 10px 12px; border: 1px solid var(--_bd); border-radius: 10px; min-height: 62px; }
      .info b { font-size: 13px; font-weight: 600; }
      .info .sub { grid-column: 1; }
      .info .acts { grid-row: 1 / span 2; grid-column: 2; display: flex; gap: 6px; }
      .info .num { font-size: 11.5px; color: var(--_fg2); }
      /* narrow: the buttons move under the port details */
      @container (max-width: 460px) { .info { grid-template-columns: minmax(0, 1fr); } .info .acts { grid-row: auto; grid-column: 1; } }
      `, `<div class="card"><div class="hd"><div><span class="eb">Core Switch · SW-24 PoE</span><div class="ti tn"></div></div><div class="lg"><span><i style="--c:var(--_ok)"></i>1 Gb/s+</span><span><i style="--c:var(--_warn)"></i>100 Mb/s</span><span><i style="--c:var(--_e4)"></i>Activity</span><span><b class="pz">${icon("bolt")}</b>PoE</span></div></div>
        <div class="face"><div class="grid" role="group" aria-label="Switch ports"></div></div><div class="info" aria-live="polite"></div></div>`);
  }

  protected override init(): void {
    let html = "";
    // the grid flows down the columns: 1 above 2, 3 above 4, ...
    for (let column = 0; column < 12; column++) {
      for (let row = 0; row < 2; row++) html += this.portButton(column * 2 + row + 1);
    }
    html += '<span class="gap"></span>' + this.portButton(25, true) + this.portButton(26, true);
    this.$(".grid").innerHTML = html;
    for (const button of this.$$(".p")) this.wirePort(button);
    this.pick(3);
    this.showCounts();
    this.every(160, () => this.blink());
  }

  private wirePort(button: HTMLElement): void {
    button.addEventListener("click", () => this.pick(Number(button.dataset.n)));
    button.addEventListener("keydown", (event) => this.navigate(event, button));
  }

  /** Flicker the activity LEDs; busier ports blink more often. */
  private blink(): void {
    for (const button of this.$$(".p")) {
      const port = Number(button.dataset.n);
      const device = PORTS.get(port);
      const led = button.querySelector(".act");
      if (!device || this.downPorts.has(port)) {
        led?.classList.remove("on");
        continue;
      }
      const chance = clamp(0.12 + Math.log10(device.down + device.up + 1) * 0.28, 0, 0.95);
      led?.classList.toggle("on", Math.random() < chance);
    }
  }

  private navigate(event: KeyboardEvent, button: HTMLElement): void {
    const step = ARROW_STEPS[event.key];
    if (!step) return;
    event.preventDefault();
    const target = clamp(Number(button.dataset.n) + step, 1, 26);
    this.$(`.p[data-n="${target}"]`).focus();
    this.pick(target);
  }

  /** Markup of one port: link LED (green 1 Gb/s+, amber slower), activity LED, PoE bolt and number. */
  private portButton(port: number, sfp = false): string {
    const device = PORTS.get(port);
    const up = device !== undefined && !this.downPorts.has(port);
    const ledColor = !up ? "" : device.speed >= 1000 ? "var(--_ok)" : "var(--_warn)";
    const label = device ? `, ${device.name}, ${up ? fmtRate(device.speed) : "link down"}` : ", empty";
    const bolt =
      device && device.poe && up && !this.poeOff.has(port)
        ? `<svg class="poe" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M13 2L4 14h7l-1 8 9-12h-7z"/></svg>`
        : "";
    return `<button type="button" class="p${sfp ? " sfp" : ""}${device && !up ? " dn" : ""}" data-n="${port}" aria-pressed="false" aria-label="Port ${port}${label}" style="--c:${ledColor}"><i class="led"></i><i class="act"></i>${bolt}<span style="position:relative;top:-5px">${port}</span></button>`;
  }

  private showCounts(): void {
    const up = [...PORTS.keys()].filter((port) => !this.downPorts.has(port)).length;
    const watts = [...PORTS].reduce(
      (sum, [port, device]) => sum + (this.downPorts.has(port) || this.poeOff.has(port) ? 0 : device.poe),
      0,
    );
    this.$(".ti").textContent = `${up} of 26 ports up · PoE ${watts.toFixed(1)} of 400 W`;
  }

  /** Select a port and show its device with Disable/Enable and, for PoE devices, Power-cycle. */
  private pick(port: number): void {
    this.selected = port;
    for (const button of this.$$(".p")) button.setAttribute("aria-pressed", String(Number(button.dataset.n) === port));
    const device = PORTS.get(port);
    const info = this.$(".info");
    if (!device) {
      info.innerHTML = `<b>Port ${port}</b><span class="sub">Nothing connected</span>`;
      return;
    }
    const up = !this.downPorts.has(port);
    const poe = device.poe ? ` · PoE ${this.poeOff.has(port) ? "off" : `${device.poe} W`}` : "";
    // no-break spaces keep each value with its unit when the line wraps
    const summary = up
      ? `${fmtRate(device.speed)} full duplex · ↓ ${fmtRate(device.down)} ↑ ${fmtRate(device.up)}${poe}`.replace(
          / (?=(?:[kMG]b\/s|W)\b)/g,
          "\u00a0",
        )
      : "Link down · last seen 2026-09-30 17:42";
    const cycle = device.poe ? `<button class="btn" type="button" data-a="cycle">Power-cycle</button>` : "";
    info.innerHTML = `<b>Port ${port} · ${esc(device.name)}</b><span class="sub num">${summary}</span>
        <span class="acts">${cycle}<button class="btn" type="button" data-a="toggle">${up ? "Disable" : "Enable"}</button></span>`;

    this.$('.info [data-a="toggle"]').addEventListener("click", () => {
      if (this.downPorts.has(port)) this.downPorts.delete(port);
      else this.downPorts.add(port);
      this.rebuild(port);
      this.emit<{ port: number; enabled: boolean }>("port", { port, enabled: !this.downPorts.has(port) });
    });
    info.querySelector('[data-a="cycle"]')?.addEventListener("click", () => {
      this.poeOff.add(port);
      this.rebuild(port);
      setTimeout(() => {
        this.poeOff.delete(port);
        // power returns after the user may have moved on: only keep focus, never take it
        this.rebuild(port, true);
      }, 1800);
      this.emit<{ port: number }>("powercycle", { port });
    });
  }

  /**
   * Re-render a port after its state changed and select it. The new button gets focus, or with `onlyIfFocused`
   * only when the old one had it.
   */
  private rebuild(port: number, onlyIfFocused = false): void {
    const previous = this.$(`.p[data-n="${port}"]`);
    const holder = document.createElement("div");
    holder.innerHTML = this.portButton(port, port > 24);
    const button = holder.querySelector<HTMLButtonElement>(".p");
    if (!button) return;
    const hadFocus = this.root.activeElement === previous;
    previous.replaceWith(button);
    this.wirePort(button);
    if (!onlyIfFocused || hadFocus) button.focus();
    // a late rebuild (power returning) refreshes the details only if the user is still on this port
    if (!onlyIfFocused || this.selected === port) this.pick(port);
    this.showCounts();
  }
}

define("ln-port-panel", LnPortPanel);

declare global {
  interface HTMLElementTagNameMap {
    "ln-port-panel": LnPortPanel;
  }
}

export { LnPortPanel };
