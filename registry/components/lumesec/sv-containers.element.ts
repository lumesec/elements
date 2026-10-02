/**
 * <sv-containers> · Containers
 * LumeSec Elements · Service Map · https://elements.lumesec.ai/components/service-map/containers
 *
 * A framework-free custom element. Importing this module registers the tag.
 * The React wrapper is ./sv-containers.tsx.
 *
 * Demo data: The four containers, their images and port mappings are hard-coded and CPU use is simulated;
 * nothing can be set. It cannot show your own data yet; use it as a template and replace the invented data
 * before it shows anything real.
 */
import { Base, clamp, define, esc, icon, statusColor, walk } from "@/lib/lumesec/service";

/**
 * Detail of `change`: a container was started or stopped, or a port mapping was added (`port` is the host port).
 * `sv-shell` queues these.
 */
export type SvContainersChangeDetail =
  | { action: "start-container" | "stop-container"; container: string }
  | { action: "map-port"; container: string; port: number };

/** Events fired by `<sv-containers>`. */
export interface SvContainersEventMap {
  /** A container was switched on or off, or a port mapping was added. */
  change: CustomEvent<SvContainersChangeDetail>;
}

/** A port mapping: host port to container port. */
type PortMapping = [host: number, container: number];

interface Container {
  name: string;
  image: string;
  mappings: PortMapping[];
  running: boolean;
  /** CPU use in percent. */
  cpu: number;
}

const CONTAINERS: readonly Container[] = [
  { name: "redis", image: "redis:7.4-alpine", mappings: [[6379, 6379]], running: true, cpu: 7 },
  { name: "redis-sentinel", image: "redis:7.4-alpine", mappings: [[26379, 26379]], running: true, cpu: 1 },
  { name: "redis-exporter", image: "oliver006/redis_exporter:1.62", mappings: [[9121, 9121]], running: true, cpu: 1 },
  { name: "redis-insight", image: "redis/redisinsight:2.56", mappings: [[8001, 5540]], running: false, cpu: 0 },
];

const cpuText = (c: Container): string => (c.running ? `${c.cpu.toFixed(1)}%` : "—");

const isPort = (n: number): boolean => n >= 1 && n <= 65535;

function containerRow(c: Container, k: number): string {
  const ports = c.mappings
    .map(([hostPort, containerPort]) => `<span class="port">${hostPort}→${containerPort}/tcp</span>`)
    .join("");
  const dot = `<i class="dot" style="--c:${statusColor(c.running ? "ok" : "off")}"></i>`;
  const action = c.running ? "Stop" : "Start";
  return (
    `<div class="row${c.running ? "" : " off"}" role="listitem">${dot}` +
    `<span class="nm"><b>${esc(c.name)}</b><small>${esc(c.image)}</small></span>` +
    `<span class="maps">${ports}</span><span class="cpu">${cpuText(c)}</span>` +
    `<button class="sw" type="button" role="switch" aria-checked="${c.running}" data-k="${k}" ` +
    `aria-label="${action} ${esc(c.name)}"></button></div>`
  );
}

const STYLE = `
      :host { container-type: inline-size; }
      .card { padding: 14px 0 0; display: grid; gap: 10px; }
      .hd { padding: 0 14px; justify-content: space-between; flex-wrap: wrap; }
      .row { display: grid; grid-template-columns: 8px minmax(0, 1fr) auto 44px 30px; gap: 10px; align-items: center; padding: 8px 14px; border-top: 1px solid var(--_bd); font-size: 12.5px; }
      .nm { min-width: 0; } .nm b { display: block; font-weight: 600; } .nm small { display: block; font-family: var(--_mono); font-size: 10.5px; color: var(--_muted); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .maps { display: flex; gap: 4px; flex-wrap: wrap; justify-content: flex-end; }
      .cpu { font-family: var(--_mono); font-size: 11px; color: var(--_muted); text-align: right; font-variant-numeric: tabular-nums; }
      .row.off { color: var(--_muted); } .row.off b { font-weight: 500; }
      form { display: grid; grid-template-columns: minmax(0, 1.3fr) 1fr 1fr auto; gap: 8px; align-items: end; padding: 10px 14px 12px; border-top: 1px solid var(--_bd); background: var(--_raised); border-radius: 0 0 12px 12px; }
      form .err { grid-column: 1 / -1; min-height: 0; }
      @container (max-width: 470px) { .row { grid-template-columns: 8px minmax(0, 1fr) 30px; } .row .maps { grid-column: 2 / 3; justify-content: flex-start; } .row .cpu { display: none; } form { grid-template-columns: 1fr 1fr; } }
      `;

const TEMPLATE = `<div class="card"><div class="hd"><div><span class="eb">cache-01 · Container host</span><div class="ti">Containers and port mappings</div></div><span class="sub tn cnt"></span></div>
        <div class="lst" role="list"></div>
        <form novalidate><label class="fld">Container<select name="c"></select></label><label class="fld">Host port<input class="mono" name="hp" inputmode="numeric" placeholder="8002"></label><label class="fld">Container port<input class="mono" name="cp" inputmode="numeric" placeholder="8080"></label><button class="btn" type="submit">${icon("plus")}Map</button><div class="err" aria-live="assertive"></div></form></div>`;

/**
 * Containers on the demo container host with images, port mappings and start/stop switches. New host ports are
 * checked for clashes.
 */
class SvContainers extends Base {
  /** The element's own copy of the demo containers. */
  private readonly containers: Container[] = CONTAINERS.map((c) => ({
    ...c,
    mappings: c.mappings.map(([hostPort, containerPort]): PortMapping => [hostPort, containerPort]),
  }));

  constructor() {
    super(STYLE, TEMPLATE);
  }

  /** Host ports in use: port → container name. */
  private hostPorts(): Map<number, string> {
    const used = new Map<number, string>();
    this.containers.forEach((c) => c.mappings.forEach(([hostPort]) => used.set(hostPort, c.name)));
    return used;
  }

  protected override init(): void {
    this.$(".lst").addEventListener("click", (e) => {
      const toggle = e.target instanceof Element ? e.target.closest<HTMLButtonElement>(".sw") : null;
      if (!toggle) return;
      const c = this.containers[Number(toggle.dataset.k)];
      c.running = !c.running;
      c.cpu = c.running ? 2 : 0;
      this.keepFocus(() => this.paint());
      this.emit<SvContainersChangeDetail>("change", {
        action: c.running ? "start-container" : "stop-container",
        container: c.name,
      });
    });
    this.wireForm();
    this.paint();
    this.every(1500, () => this.updateCpu());
  }

  /** Port-mapping form: the host port must be free on this host, both ports 1–65535. */
  private wireForm(): void {
    const form = this.$<HTMLFormElement>("form");
    const containerSelect = this.$<HTMLSelectElement>('select[name="c"]');
    const hostPortInput = this.$<HTMLInputElement>('input[name="hp"]');
    const containerPortInput = this.$<HTMLInputElement>('input[name="cp"]');
    const err = this.$(".err");
    form.addEventListener("submit", (e) => {
      e.preventDefault();
      const hostPort = parseInt(hostPortInput.value, 10);
      const containerPort = parseInt(containerPortInput.value, 10);
      const c = this.containers[Number(containerSelect.value)];
      const used = this.hostPorts();
      const bad = (field: HTMLInputElement, message: string): void => {
        field.setAttribute("aria-invalid", "true");
        field.focus();
        err.innerHTML = message;
      };
      hostPortInput.removeAttribute("aria-invalid");
      containerPortInput.removeAttribute("aria-invalid");
      if (!isPort(hostPort)) {
        bad(hostPortInput, "Host port must be 1–65535.");
        return;
      }
      const owner = used.get(hostPort);
      if (owner !== undefined) {
        let free = hostPort;
        while (used.has(free)) free++;
        bad(
          hostPortInput,
          `Host port ${hostPort} is taken by ${esc(owner)}.<button type="button" data-p="${free}">Use ${free}</button>`,
        );
        return;
      }
      if (!isPort(containerPort)) {
        bad(containerPortInput, "Container port must be 1–65535.");
        return;
      }
      c.mappings.push([hostPort, containerPort]);
      err.textContent = "";
      form.reset();
      this.paint();
      this.emit<SvContainersChangeDetail>("change", { action: "map-port", container: c.name, port: hostPort });
    });
    // the error offers the next free host port
    err.addEventListener("click", (e) => {
      const button = e.target instanceof Element ? e.target.closest<HTMLElement>("[data-p]") : null;
      if (!button) return;
      hostPortInput.value = button.dataset.p ?? "";
      hostPortInput.removeAttribute("aria-invalid");
      err.textContent = "";
      // the button is gone with the error: focus the field it filled in
      hostPortInput.focus();
    });
  }

  /** Live demo data: the CPU of running containers walks around its demo value. */
  private updateCpu(): void {
    for (const c of this.containers) {
      if (!c.running) continue;
      const base = CONTAINERS.find((q) => q.name === c.name)?.cpu || 1;
      c.cpu = clamp(walk(c.cpu || 1, base, 0.2), 0, 100);
    }
    this.$$(".cpu").forEach((el, k) => {
      el.textContent = cpuText(this.containers[k]);
    });
  }

  private paint(): void {
    this.$(".lst").innerHTML = this.containers.map((c, k) => containerRow(c, k)).join("");
    // keep the chosen container across the rebuild of the options
    const select = this.$<HTMLSelectElement>("form select");
    const value = select.value;
    select.innerHTML = this.containers.map((c, k) => `<option value="${k}">${esc(c.name)}</option>`).join("");
    if (value) select.value = value;
    const running = this.containers.filter((c) => c.running).length;
    this.$(".cnt").textContent = `${running} of ${this.containers.length} running`;
  }
}

define("sv-containers", SvContainers);

declare global {
  interface HTMLElementTagNameMap {
    "sv-containers": SvContainers;
  }
}

export { SvContainers };
