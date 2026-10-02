/**
 * <sv-placement> · Placement
 * LumeSec Elements · Service Map · https://elements.lumesec.ai/components/service-map/placement
 *
 * A framework-free custom element. Importing this module registers the tag.
 * The React wrapper is ./sv-placement.tsx.
 *
 * Demo data: The services, hosts, ports and CPU estimates come from the demo inventory; nothing can be set. It
 * cannot show your own data yet; use it as a template and replace the invented data before it shows anything
 * real.
 */
import { Base, INFRA, define, esc, icon, type ServiceType } from "@/lib/lumesec/service";

/** Detail of `change`: a service moved to another host. `sv-shell` queues these. */
export interface SvPlacementChangeDetail {
  action: "move-service";
  /** Display name of the service. */
  service: string;
  /** Host id the service leaves. */
  from: string;
  /** Host id the service moves to. */
  to: string;
  /** Port the service uses on the new host. */
  port: number;
}

/** Events fired by `<sv-placement>`. */
export interface SvPlacementEventMap {
  /**
   * Fires when a service moves. `service` is the display name, `from` and `to` are host ids, `port` is the port it
   * uses on the new host.
   */
  change: CustomEvent<SvPlacementChangeDetail>;
}

/** A service that can be moved, with the port it uses and its estimated CPU share in percent. */
interface PlacedService {
  id: string;
  name: string;
  type: ServiceType;
  /** Host id. */
  host: string;
  port: number;
  cpu: number;
}

/** What already uses a port on the target host: another service, or the node exporter. */
interface PortOwner {
  name: string;
}

/** A chip being pressed or dragged; `x`, `y` is where the press started. */
interface ChipDrag {
  item: PlacedService;
  el: HTMLElement;
  x: number;
  y: number;
  moved: boolean;
  /** Copy of the chip that follows the pointer once the drag has moved. */
  ghost: HTMLElement | null;
}

/** Hosts the services can move between, left to right. */
const PLACE_HOSTS: readonly string[] = ["app-01", "app-02", "gpu-01"];

/** Base CPU load per host in percent, before the services on it. */
const BASE_CPU: Readonly<Record<string, number>> = { "app-01": 22, "app-02": 20, "gpu-01": 18 };

/** Estimated CPU share per service type in percent; other types take 5. */
const CPU_BY_TYPE: Readonly<Partial<Record<ServiceType, number>>> = { api: 14, web: 4, worker: 9, infer: 38 };

/** ArrowLeft and ArrowRight move a picked-up service to the neighbouring host. */
const CHIP_STEPS: Readonly<Partial<Record<string, number>>> = { ArrowLeft: -1, ArrowRight: 1 };

/** Bar colour for a CPU estimate: amber above 70 %, red above 85 %. */
function loadColor(cpu: number): string {
  if (cpu > 85) return "var(--_bad)";
  if (cpu > 70) return "var(--_warn)";
  return "var(--_fg2)";
}

const STYLE = `
      :host { container-type: inline-size; }
      .card { padding: 14px; display: grid; gap: 12px; }
      .hd { justify-content: space-between; flex-wrap: wrap; }
      .cols { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; }
      .col { border: 1px dashed var(--_bd2); border-radius: 10px; padding: 8px; display: grid; gap: 6px; align-content: start; min-height: 190px; background: var(--_page); transition: border-color .15s, background-color .15s; }
      .col.over { border-color: var(--_fg); border-style: solid; background: var(--_raised); } .col.deny { border-color: var(--_bad); }
      .col h4 { margin: 0; font-size: 12px; display: flex; justify-content: space-between; gap: 6px; } .col h4 span { font-family: var(--_mono); font-weight: 400; color: var(--_muted); font-size: 10.5px; }
      .chip { display: flex; align-items: center; gap: 6px; padding: 6px 8px; border: 1px solid var(--_bd); border-radius: 8px; background: var(--_bg); font-size: 12px; cursor: grab; touch-action: none; user-select: none; -webkit-user-select: none; min-width: 0; }
      .chip .ic { width: 13px; height: 13px; } .chip .nm { flex: 1; min-width: 0; display: grid; line-height: 1.25; } .chip .nm b { font-weight: 500; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; } .chip .nm small { font-family: var(--_mono); font-size: 10.5px; color: var(--_muted); }
      .chip[aria-grabbed="true"] { border-color: var(--_fg); box-shadow: var(--_shm); }
      .chip.ghost { position: fixed; pointer-events: none; z-index: 50; opacity: .92; width: 160px; }
      .chip.moved { animation: pop .5s var(--_ease); } @keyframes pop { from { transform: scale(.9); opacity: 0; } }
      .msg { font-size: 12px; color: var(--_muted); min-height: 1.4em; } .msg b { color: var(--_fg); } .msg button { font: inherit; border: 0; background: none; color: var(--_fg); text-decoration: underline; padding: 0; }
      @container (max-width: 470px) { .cols { grid-template-columns: 1fr; } .col { min-height: 0; } }
      `;

const COLUMNS_HTML = PLACE_HOSTS.map(
  (h) => `<div class="col" data-h="${h}"><h4>${h}<span class="cap"></span></h4><div class="bar"><i></i></div></div>`,
).join("");

const TEMPLATE = `<div class="card"><div class="hd"><div><span class="eb">Services</span><div class="ti">Placement</div></div><span class="sub">Drag a service, or select it and press ← →</span></div>
        <div class="cols">${COLUMNS_HTML}</div><div class="msg" aria-live="polite"></div></div>`;

/**
 * Move demo services between three hosts by drag or keyboard and watch the CPU estimates. A port clash asks for
 * another port first.
 */
class SvPlacement extends Base {
  /** The movable services (exporters stay where they are); moves change `host` and `port` in place. */
  private readonly items: PlacedService[] = INFRA.svcs
    .filter((s) => PLACE_HOSTS.includes(s.host) && s.type !== "exporter")
    .map((s) => ({
      id: s.id,
      name: s.name,
      type: s.type,
      host: s.host,
      port: s.ports[0]?.p,
      cpu: CPU_BY_TYPE[s.type] || 5,
    }));
  /** Id of the service picked up with a click, Enter or Space; null for none. */
  private grab: string | null = null;
  private drag: ChipDrag | null = null;

  constructor() {
    super(STYLE, TEMPLATE);
  }

  protected override init(): void {
    const columns = this.$(".cols");
    columns.addEventListener("pointerdown", (e) => {
      const chip = e.target instanceof Element ? e.target.closest<HTMLElement>(".chip") : null;
      if (!chip) return;
      e.preventDefault();
      chip.setPointerCapture(e.pointerId);
      const item = this.itemOf(chip.dataset.s);
      if (item) this.drag = { item, el: chip, x: e.clientX, y: e.clientY, moved: false, ghost: null };
    });
    columns.addEventListener("pointermove", (e) => {
      const d = this.drag;
      if (!d) return;
      if (!d.moved && Math.hypot(e.clientX - d.x, e.clientY - d.y) < 4) return;
      if (!d.moved) {
        d.moved = true;
        d.ghost = this.createGhost(d.el);
        d.el.style.opacity = ".35";
      }
      if (d.ghost) {
        d.ghost.style.left = `${e.clientX - 80}px`;
        d.ghost.style.top = `${e.clientY - 16}px`;
      }
      const col = this.colAt(e.clientX, e.clientY);
      const target = col?.dataset.h ?? "";
      const elsewhere = target !== d.item.host;
      const blocked = !!col && elsewhere && this.conflict(d.item, target) !== null;
      for (const c of this.$$(".col")) {
        c.classList.toggle("over", c === col && elsewhere);
        c.classList.toggle("deny", c === col && blocked);
      }
    });
    const up = (e: PointerEvent): void => {
      const d = this.drag;
      if (!d) return;
      this.drag = null;
      d.ghost?.remove();
      d.el.style.opacity = "";
      this.$$(".col").forEach((c) => c.classList.remove("over", "deny"));
      if (!d.moved) {
        // a press without movement picks the service up or puts it down
        this.grab = this.grab === d.item.id ? null : d.item.id;
        this.paint();
        this.focusChip(d.item.id);
        return;
      }
      const to = this.colAt(e.clientX, e.clientY)?.dataset.h;
      if (to) this.move(d.item, to);
    };
    columns.addEventListener("pointerup", up);
    columns.addEventListener("pointercancel", up);
    columns.addEventListener("keydown", (e) => {
      const chip = e.target instanceof Element ? e.target.closest<HTMLElement>(".chip") : null;
      if (!chip) return;
      const item = this.itemOf(chip.dataset.s);
      if (!item) return;
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        this.grab = this.grab === item.id ? null : item.id;
        this.paint();
        this.focusChip(item.id);
      }
      const d = CHIP_STEPS[e.key];
      if (d && this.grab === item.id) {
        e.preventDefault();
        const k = PLACE_HOSTS.indexOf(item.host) + d;
        if (k >= 0 && k < PLACE_HOSTS.length) {
          this.move(item, PLACE_HOSTS[k]);
          this.focusChip(item.id);
        }
      }
    });
    this.$(".msg").addEventListener("click", (e) => {
      // "Move it as :N" in a clash message moves the service under the suggested port
      const button = e.target instanceof Element ? e.target.closest<HTMLElement>("[data-alt]") : null;
      if (!button) return;
      const item = this.itemOf(button.dataset.s);
      const to = button.dataset.h;
      if (!item || !to) return;
      item.port = Number(button.dataset.alt);
      this.move(item, to, true);
      // the button is replaced by the confirmation: focus the moved service
      this.focusChip(item.id);
    });
    this.paint();
  }

  private itemOf(id: string | undefined): PlacedService | undefined {
    return this.items.find((x) => x.id === id);
  }

  private focusChip(id: string): void {
    this.root.querySelector<HTMLElement>(`.chip[data-s="${id}"]`)?.focus();
  }

  /** A copy of the chip that follows the pointer while it is dragged. */
  private createGhost(chip: HTMLElement): HTMLElement | null {
    const ghost = chip.cloneNode(true);
    if (!(ghost instanceof HTMLElement)) return null;
    ghost.classList.add("ghost");
    this.root.append(ghost);
    return ghost;
  }

  /** The host column under a viewport point, if any. */
  private colAt(x: number, y: number): HTMLElement | undefined {
    return this.$$(".col").find((c) => {
      const r = c.getBoundingClientRect();
      return x >= r.left && x <= r.right && y >= r.top && y <= r.bottom;
    });
  }

  /** What already uses the service's port on host `h`: another service, the node exporter (9100), or null. */
  private conflict(item: PlacedService, h: string): PortOwner | null {
    const clash = this.items.find((x) => x.host === h && x.id !== item.id && x.port === item.port);
    if (clash) return clash;
    const exporter =
      h !== item.host &&
      INFRA.svcs.some((s) => s.host === h && s.type === "exporter" && s.ports[0].p === item.port);
    return exporter ? { name: "Node exporter" } : null;
  }

  /**
   * Moves a service to host `h` and fires `change`. A port clash offers the next free port instead, unless the move
   * is `forced` (the service then already took that port).
   */
  private move(item: PlacedService, h: string, forced = false): void {
    if (h === item.host) return;
    const owner = this.conflict(item, h);
    const msg = this.$(".msg");
    if (owner && !forced) {
      let alt = item.port + 1;
      while (this.items.some((x) => x.host === h && x.port === alt)) alt++;
      msg.innerHTML =
        `<b>${esc(h)}</b> already uses :${item.port} for ${esc(owner.name)}. ` +
        `<button type="button" data-alt="${alt}" data-s="${item.id}" data-h="${h}">Move it as :${alt}</button>`;
      return;
    }
    const from = item.host;
    item.host = h;
    this.paint(item.id);
    msg.innerHTML = `<b>${esc(item.name)}</b> moves from ${from} to ${h} on :${item.port}. Planned.`;
    this.emit<SvPlacementChangeDetail>("change", {
      action: "move-service",
      service: item.name,
      from,
      to: h,
      port: item.port,
    });
  }

  /** Redraws the CPU estimate and the chips of every host; the chip of service `moved` pops in. */
  private paint(moved?: string): void {
    for (const h of PLACE_HOSTS) {
      const col = this.$(`.col[data-h="${h}"]`);
      const placed = this.items.filter((x) => x.host === h);
      const cpu = BASE_CPU[h] + placed.reduce((sum, x) => sum + x.cpu, 0);
      this.$(`.col[data-h="${h}"] .cap`).textContent = `CPU ${cpu}%`;
      const bar = this.$(`.col[data-h="${h}"] .bar i`);
      bar.style.width = `${Math.min(100, cpu)}%`;
      bar.style.setProperty("--c", loadColor(cpu));
      col.querySelectorAll(".chip").forEach((c) => c.remove());
      col.insertAdjacentHTML("beforeend", placed.map((x) => this.chipHtml(x, h, moved)).join(""));
    }
  }

  private chipHtml(x: PlacedService, h: string, moved: string | undefined): string {
    const classes = `chip${moved === x.id ? " moved" : ""}`;
    const label = `${esc(x.name)} on ${h}, port ${x.port}`;
    return (
      `<div class="${classes}" tabindex="0" role="button" data-s="${x.id}" aria-grabbed="${this.grab === x.id}" aria-label="${label}">` +
      `<span class="ic">${icon(x.type)}</span><span class="nm"><b>${esc(x.name)}</b><small>:${x.port}</small></span></div>`
    );
  }
}

define("sv-placement", SvPlacement);

declare global {
  interface HTMLElementTagNameMap {
    "sv-placement": SvPlacement;
  }
}

export { SvPlacement };
