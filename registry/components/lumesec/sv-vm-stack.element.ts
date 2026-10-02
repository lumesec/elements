/**
 * <sv-vm-stack> · Hypervisors
 * LumeSec Elements · Service Map · https://elements.lumesec.ai/components/service-map/vm-stack
 *
 * A framework-free custom element. Importing this module registers the tag.
 * The React wrapper is ./sv-vm-stack.tsx.
 *
 * Demo data: The two hypervisors, their VMs and capacities are hard-coded and migration is simulated; nothing
 * can be set. It cannot show your own data yet; use it as a template and replace the invented data before it
 * shows anything real.
 */
import {
  Base,
  Stream,
  clamp,
  define,
  hostOf,
  icon,
  reduced,
  rel,
  samplePath,
  strokePath,
  type ControlPoints,
  type FxCanvas,
} from "@/lib/lumesec/service";

/** A demo hypervisor. */
export type SvVmStackHypervisor = "hv-01" | "hv-02";

/** Detail of `change`: a live migration finished. `sv-shell` queues it. */
export interface SvVmStackChangeDetail {
  action: "migrate";
  /** Host id of the migrated VM, for example `app-01`. */
  vm: string;
  /** Hypervisor the VM now runs on. */
  to: SvVmStackHypervisor;
}

/** Events fired by `<sv-vm-stack>`. */
export interface SvVmStackEventMap {
  /** A migration finished. `vm` is the VM's host id, `to` the target hypervisor (`hv-01` or `hv-02`). */
  change: CustomEvent<SvVmStackChangeDetail>;
}

/** A hypervisor and its capacity. */
interface Hypervisor {
  id: SvVmStackHypervisor;
  /** Physical cores. */
  cpu: number;
  /** Memory in GB. */
  mem: number;
}

/** A VM (or container host) and what it allocates. */
interface VmSpec {
  /** Host id in `INFRA`. */
  id: string;
  /** vCPUs. */
  cpu: number;
  /** Memory in GB. */
  mem: number;
}

/** A live migration in progress. */
interface Migration {
  /** Host id of the VM. */
  vm: string;
  /** Hypervisor the VM leaves. */
  from: string;
  to: SvVmStackHypervisor;
  /** Progress 0..1. */
  p: number;
  /** Start time (`performance.now()`). */
  t0: number;
}

const HV: readonly Hypervisor[] = [
  { id: "hv-01", cpu: 64, mem: 512 },
  { id: "hv-02", cpu: 64, mem: 384 },
];

const VMS: readonly VmSpec[] = [
  { id: "edge-01", cpu: 4, mem: 8 },
  { id: "app-01", cpu: 8, mem: 32 },
  { id: "mon-01", cpu: 4, mem: 16 },
  { id: "app-02", cpu: 8, mem: 32 },
  { id: "auth-01", cpu: 2, mem: 4 },
  { id: "cache-01", cpu: 4, mem: 16 },
];

/** Where a VM placed on `hv` migrates to. */
const otherHypervisor = (hv: string): SvVmStackHypervisor => (hv === "hv-01" ? "hv-02" : "hv-01");

const STYLE = `
      :host { container-type: inline-size; }
      .card { padding: 14px; display: grid; gap: 12px; }
      .hd { justify-content: space-between; flex-wrap: wrap; }
      .lane { position: relative; display: grid; grid-template-columns: minmax(0, 1fr) 54px minmax(0, 1fr); align-items: stretch; }
      .lane canvas.fx { position: absolute; inset: 0; width: 100%; height: 100%; }
      .hv { position: relative; border: 1px solid var(--_bd); border-radius: 11px; background: var(--_bg); padding: 10px; display: grid; gap: 8px; align-content: start; }
      .hv h4 { margin: 0; display: flex; align-items: center; gap: 7px; font-size: 12.5px; } .hv h4 .ic { width: 15px; height: 15px; }
      .cap { display: grid; gap: 4px; font-size: 11px; color: var(--_muted); }
      .cap .l { display: flex; justify-content: space-between; font-variant-numeric: tabular-nums; } .cap .l b { font-family: var(--_mono); font-weight: 400; color: var(--_fg2); }
      .stk { display: flex; gap: 2px; height: 8px; border-radius: 3px; background: var(--_raised); overflow: hidden; }
      .stk i { height: 100%; background: var(--_fg2); opacity: .55; transition: width .4s; } .stk i.on { opacity: 1; background: var(--_fg); }
      .vms { display: grid; gap: 4px; }
      .vm { display: flex; align-items: center; gap: 8px; height: 30px; padding: 0 8px; border: 1px solid var(--_bd); border-radius: 8px; background: var(--_bg); font-size: 12px; text-align: left; width: 100%; }
      .vm:hover { border-color: var(--_bd2); } .vm[aria-pressed="true"] { border-color: var(--_fg); }
      .vm .mono { margin-left: auto; font-size: 10.5px; color: var(--_muted); }
      .vm.moving { border-style: dashed; }
      .ft { display: flex; gap: 10px; align-items: center; flex-wrap: wrap; font-size: 12px; color: var(--_muted); } .ft .btn { margin-left: auto; }
      .ft .btn[aria-disabled="true"] { opacity: .5; cursor: default; } .ft .btn[aria-disabled="true"]:active { transform: none; }
      @container (max-width: 470px) { .lane { grid-template-columns: 1fr; grid-template-rows: auto 46px auto; } }
      `;

/** A hypervisor card; the first one is followed by the empty middle column the migration traffic crosses. */
function hypervisorCard(h: Hypervisor, k: number): string {
  const heading =
    `<h4><span class="ic">${icon("physical")}</span>${h.id}` +
    `<span class="sub mono" style="margin-left:auto">${h.cpu} cores · ${h.mem} GB</span></h4>`;
  const capacity =
    `<div class="cap"><span class="l">vCPU allocated <b class="cc"></b></span><div class="stk sc"></div>` +
    `<span class="l">Memory allocated <b class="mm"></b></span><div class="stk sm"></div></div>`;
  const gap = k === 0 ? "<span></span>" : "";
  return `<div class="hv" data-k="${k}">${heading}${capacity}<div class="vms"></div></div>${gap}`;
}

const TEMPLATE = `<div class="card"><div class="hd"><div><span class="eb">Virtualisation</span><div class="ti">Hypervisors</div></div><span class="sub">Select a VM to migrate it live</span></div>
        <div class="lane"><canvas class="fx" aria-hidden="true"></canvas>${HV.map(hypervisorCard).join("")}</div>
        <div class="ft"><span class="msg" aria-live="polite">Live migration copies memory while the VM keeps running.</span><button class="btn pri" type="button" disabled>Migrate</button></div></div>`;

/**
 * Two hypervisors with their VMs and allocated cores and memory. Live migration shows the memory copy as
 * traffic between the hosts.
 */
class SvVmStack extends Base {
  /** Hypervisor of each VM, by VM host id. */
  private readonly place: Record<string, string> = Object.fromEntries(
    VMS.map((vm) => [vm.id, hostOf(vm.id)?.on || "hv-01"]),
  );
  /** Host id of the selected VM. */
  private sel: string | null = null;
  private mig: Migration | null = null;
  /** Traffic between the hypervisors while memory is copied. */
  private readonly stream = new Stream();

  constructor() {
    super(STYLE, TEMPLATE);
  }

  protected override init(): void {
    this.$(".lane").addEventListener("click", (e) => {
      const button = e.target instanceof Element ? e.target.closest<HTMLButtonElement>(".vm") : null;
      if (!button || this.mig) return;
      const vm = button.dataset.n ?? "";
      this.sel = this.sel === vm ? null : vm;
      this.keepFocus(() => this.paint());
    });
    this.$(".ft .btn").addEventListener("click", () => this.migrate());
    this.paint();
  }

  /**
   * Redraws the cards and the Migrate button. While a migration runs the button is `aria-disabled` rather than
   * `disabled`, so it keeps the focus; `migrate()` ignores presses meanwhile.
   */
  private paint(): void {
    HV.forEach((h, k) => this.paintHypervisor(h, k));
    const button = this.$<HTMLButtonElement>(".ft .btn");
    button.disabled = !this.sel;
    if (this.mig) button.setAttribute("aria-disabled", "true");
    else button.removeAttribute("aria-disabled");
    button.textContent = this.sel ? `Migrate ${this.sel} to ${otherHypervisor(this.place[this.sel])}` : "Migrate";
  }

  /** Allocation totals, capacity bars and VM buttons of one hypervisor card. */
  private paintHypervisor(h: Hypervisor, k: number): void {
    const card = `.hv[data-k="${k}"]`;
    const mine = VMS.filter((vm) => this.place[vm.id] === h.id);
    const cores = mine.reduce((sum, vm) => sum + vm.cpu, 0);
    const memory = mine.reduce((sum, vm) => sum + vm.mem, 0);
    this.$(`${card} .cc`).textContent = `${cores} / ${h.cpu}`;
    this.$(`${card} .mm`).textContent = `${memory} / ${h.mem} GB`;
    this.$(`${card} .sc`).innerHTML = mine.map((vm) => this.segment(vm, vm.cpu / h.cpu)).join("");
    this.$(`${card} .sm`).innerHTML = mine.map((vm) => this.segment(vm, vm.mem / h.mem)).join("");
    this.$(`${card} .vms`).innerHTML = mine.map((vm) => this.vmButton(vm)).join("");
  }

  /** One VM's share of a capacity bar; the selected VM stands out. */
  private segment(vm: VmSpec, share: number): string {
    return `<i class="${vm.id === this.sel ? "on" : ""}" style="width:${share * 100}%"></i>`;
  }

  private vmButton(vm: VmSpec): string {
    const moving = this.mig?.vm === vm.id ? " moving" : "";
    const kind = hostOf(vm.id)?.kind === "container" ? "container" : "vm";
    return (
      `<button class="vm${moving}" type="button" data-n="${vm.id}" aria-pressed="${this.sel === vm.id}">` +
      `<span class="ic">${icon(kind)}</span>${vm.id}<span class="mono">${vm.cpu} vCPU · ${vm.mem} GB</span></button>`
    );
  }

  /**
   * Migrates the selected VM to the other hypervisor. The copy takes 2.6 s plus 30 ms per GB of memory (50 ms
   * under reduced motion); capacity is not checked.
   */
  private migrate(): void {
    const id = this.sel;
    if (!id || this.mig) return;
    const vm = VMS.find((v) => v.id === id);
    if (!vm) return;
    const to = otherHypervisor(this.place[id]);
    const migration: Migration = { vm: id, from: this.place[id], to, p: 0, t0: performance.now() };
    this.mig = migration;
    this.keepFocus(() => this.paint());
    this.kick();
    const duration = reduced() ? 50 : 2600 + vm.mem * 30;
    const msg = this.$(".msg");
    const done = (): void => {
      this.place[id] = to;
      this.mig = null;
      msg.textContent = `${id} now runs on ${to}. Downtime 38 ms.`;
      this.keepFocus(() => this.paint());
      this.emit<SvVmStackChangeDetail>("change", { action: "migrate", vm: id, to });
    };
    const step = (): void => {
      const u = clamp((performance.now() - migration.t0) / duration, 0, 1);
      migration.p = u;
      msg.textContent = `Copying memory ${Math.round(u * vm.mem)} of ${vm.mem} GB · ${id} keeps running`;
      if (u < 1) setTimeout(step, 120);
      else done();
    };
    step();
  }

  protected override frame(_t: number, dt: number): boolean {
    const canvas = this.$<FxCanvas>("canvas.fx");
    const g = canvas._g;
    if (!g) return false;
    const palette = this.P;
    const first = rel(this.$('.hv[data-k="0"]'), canvas);
    const second = rel(this.$('.hv[data-k="1"]'), canvas);
    // stacked under 470 px: the link runs from the bottom of one card to the top of the other
    const vertical = second.t > first.b - 4;
    g.clearRect(0, 0, canvas._w ?? 0, canvas._h ?? 0);
    const points: ControlPoints = vertical
      ? [
          [first.cx, first.b],
          [second.cx, second.t],
        ]
      : [
          [first.r, first.cy],
          [second.l, second.cy],
        ];
    const path = samplePath(points, 2);
    strokePath(g, path, palette.bd2, 1.5, this.mig ? [] : [3, 4]);
    if (this.mig) {
      // the memory copy flows from the source hypervisor to the target
      const forward = this.mig.from === "hv-01";
      this.stream.step(dt, path, forward ? 900 : 4, forward ? 4 : 900, 90, 1.6);
    } else {
      this.stream.step(dt, path, 0, 0);
    }
    this.stream.draw(g, palette, path, this.dpr, 1, 2);
    return !!this.mig || this.stream.ps.length > 0;
  }
}

define("sv-vm-stack", SvVmStack);

declare global {
  interface HTMLElementTagNameMap {
    "sv-vm-stack": SvVmStack;
  }
}

export { SvVmStack };
