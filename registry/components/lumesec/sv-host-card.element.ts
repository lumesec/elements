/**
 * <sv-host-card> · Host card
 * LumeSec Elements · Service Map · https://elements.lumesec.ai/components/service-map/host-card
 *
 * A framework-free custom element. Importing this module registers the tag.
 * The React wrapper is ./sv-host-card.tsx.
 *
 * Demo data: The host, its services, CPU, memory and request rates come from the demo inventory and are
 * simulated; only `host` (a demo host id) chooses which demo host is shown. It cannot show your own data yet;
 * use it as a template and replace the invented data before it shows anything real.
 */
import {
  Base,
  INFRA,
  clamp,
  define,
  esc,
  fmtRps,
  hostOf,
  icon,
  reduced,
  statusColor,
  walk,
  type Host,
  type HostKind,
  type Service,
} from "@/lib/lumesec/service";

/** Events fired by `<sv-host-card>`. */
export interface SvHostCardEventMap {
  /** Fires when a restart finishes, with the host id. */
  restart: CustomEvent<{ host: string }>;
}

/** Host shown when the `host` attribute names no demo host. */
const DEFAULT_HOST = "db-01";

const KIND_LABELS: Readonly<Partial<Record<HostKind, string>>> = {
  physical: "Physical",
  vm: "Virtual machine",
  container: "Container host",
};

/** A copy of the demo host with this id (db-01 for unknown ids), so the simulated load drifts locally. */
function hostCopy(id: string): Host {
  // db-01 is always in the demo inventory; the first host only stands in for the type
  const record = hostOf(id) ?? hostOf(DEFAULT_HOST) ?? INFRA.hosts[0];
  return { ...record };
}

/** Summed base request rate of the demo edges into a service. */
function inboundRps(serviceId: string): number {
  let sum = 0;
  for (const [, to, , , rps] of INFRA.edges) {
    if (to === serviceId) sum += rps;
  }
  return sum;
}

/** Rate cell of a service row; services without traffic show idle. */
const rateText = (rps: number): string => (rps > 0.5 ? fmtRps(rps) : "idle");

/** Replaces the text after the icon of a button. */
function setButtonLabel(button: HTMLElement, text: string): void {
  const label = button.lastChild;
  if (label) label.textContent = text;
}

function serviceRow(s: Service, k: number): string {
  const ports = s.ports.map((p) => `<span class="port">:${p.p}</span>`).join("");
  return (
    `<div class="row" role="listitem"><i class="dot" style="--c:${statusColor("ok")}"></i><span class="ic">${icon(s.type)}</span>` +
    `<span class="nm">${esc(s.name)} <span class="sub">${esc(s.ver || "")}</span></span><span class="ports">${ports}</span>` +
    `<span class="v" data-k="${k}"></span></div>`
  );
}

const STYLE = `
      .card { padding: 14px; display: grid; gap: 12px; }
      .hd .tx { min-width: 0; flex: 1; } .hd b { display: block; font-size: 14px; font-weight: 600; } .hd .mono { font-size: 11.5px; color: var(--_muted); }
      .os { font-size: 12px; color: var(--_muted); }
      .meter { display: grid; gap: 7px; font-size: 12px; }
      .meter label { display: grid; grid-template-columns: 58px 1fr 38px; gap: 8px; align-items: center; color: var(--_muted); }
      .meter span { text-align: right; font-family: var(--_mono); font-size: 11px; color: var(--_fg2); }
      .lst { display: grid; border-top: 1px solid var(--_bd); }
      .row { display: grid; grid-template-columns: 8px 16px minmax(0, 1fr) auto 76px; gap: 8px; align-items: center; height: 36px; border-bottom: 1px solid var(--_bd); font-size: 12.5px; }
      .row .nm { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .row .ports { display: flex; gap: 4px; }
      .row .v { text-align: right; font-family: var(--_mono); font-size: 11px; color: var(--_muted); font-variant-numeric: tabular-nums; white-space: nowrap; }
      .ft { display: flex; align-items: center; gap: 8px; font-size: 12px; color: var(--_muted); flex-wrap: wrap; }
      .ft .btn { margin-left: auto; } .ft .btn[aria-disabled="true"] { opacity: .5; cursor: default; } .ft .btn[aria-disabled="true"]:active { transform: none; }
      `;

const TEMPLATE = `<div class="card"><div class="hd"><span class="ibx"></span><span class="tx"><b class="nm"></b><span class="mono ip"></span></span><span class="pill kind"></span></div>
        <div class="os"></div><div class="meter"><label>CPU<div class="bar"><i class="c"></i></div><span class="cv"></span></label><label>Memory<div class="bar"><i class="m"></i></div><span class="mv"></span></label></div>
        <div class="lst" role="list"></div><div class="ft"><span class="sum"></span><button class="btn" type="button">${icon("refresh")}Restart host</button></div><span class="sr" aria-live="polite"></span></div>`;

/**
 * Card for one demo host with kind, address, live CPU and memory, and each service with its ports and request
 * rate.
 */
class SvHostCard extends Base {
  /** The host shown. Set in `init()`. */
  private machine: Host = hostCopy(DEFAULT_HOST);
  /** Simulated CPU load in percent. */
  private cpu = 0;
  /** Simulated memory use in percent. */
  private mem = 0;
  /** Services on the host, in inventory order. */
  private services: Service[] = [];
  /** Simulated request rate per service in req/s. */
  private rps: number[] = [];
  /** True while a restart runs: meters and rates show a dash. */
  private restarting = false;

  constructor() {
    super(STYLE, TEMPLATE);
  }

  /**
   * Host id from the demo inventory: `edge-01`, `app-01`, `app-02`, `auth-01`, `mon-01`, `db-01`, `cache-01`,
   * `gpu-01` or `store-01`. Unknown ids fall back to `db-01`. Read once on first connect.
   */
  get host(): string {
    return this.getAttribute("host") ?? "";
  }
  set host(value: string) {
    this.setAttribute("host", value);
  }

  protected override init(): void {
    const machine = hostCopy(this.getAttribute("host") || DEFAULT_HOST);
    this.machine = machine;
    this.cpu = machine.cpu ?? 0;
    this.mem = machine.mem ?? 0;
    this.services = INFRA.svcs.filter((s) => s.host === machine.id);
    this.$(".ibx").innerHTML = icon(machine.kind);
    this.$(".nm").textContent = machine.name;
    this.$(".ip").textContent = machine.ip;
    this.$(".os").textContent = `${machine.os}${machine.on ? ` · runs on ${machine.on}` : ""}`;
    this.$(".kind").textContent = KIND_LABELS[machine.kind] || machine.kind;
    this.rps = this.services.map((s) => inboundRps(s.id));
    this.$(".lst").innerHTML = this.services.map(serviceRow).join("");
    const portCount = this.services.reduce((sum, s) => sum + s.ports.length, 0);
    const consumers = new Set(
      INFRA.edges.filter(([, to]) => this.services.some((s) => s.id === to)).map(([from]) => from),
    ).size;
    this.$(".sum").textContent = `${portCount} ports occupied · ${consumers} consumers`;
    this.$(".btn").addEventListener("click", () => this.restart());
    this.paint();
    this.every(1200, () => this.drift());
  }

  /** Live demo data: CPU, memory and the request rates drift around the inventory values. */
  private drift(): void {
    const record = hostOf(this.machine.id);
    this.cpu = clamp(walk(this.cpu, record?.cpu ?? 0, 0.08), 2, 98);
    this.mem = clamp(walk(this.mem, record?.mem ?? 0, 0.02), 2, 98);
    this.rps = this.rps.map((v, k) => walk(v, inboundRps(this.services[k].id), 0.12));
    this.paint();
  }

  private paint(): void {
    const off = this.restarting;
    this.$(".c").style.width = `${off ? 0 : this.cpu}%`;
    this.$(".m").style.width = `${off ? 0 : this.mem}%`;
    this.$(".cv").textContent = off ? "—" : `${Math.round(this.cpu)}%`;
    this.$(".mv").textContent = off ? "—" : `${Math.round(this.mem)}%`;
    this.$$(".v").forEach((el, k) => {
      el.textContent = off ? "—" : rateText(this.rps[k]);
    });
    this.$$(".row .dot").forEach((dot) => dot.style.setProperty("--c", statusColor(off ? "off" : "ok")));
  }

  /**
   * Simulates a restart: meters and rates show a dash for 2.4 s, then the host reports back and `restart` fires.
   * Does nothing while a restart runs. The button is `aria-disabled` meanwhile, not `disabled`, so it keeps the focus.
   */
  restart(): void {
    if (this.restarting) return;
    const button = this.$<HTMLButtonElement>(".btn");
    button.setAttribute("aria-disabled", "true");
    this.restarting = true;
    this.paint();
    this.$(".sr").textContent = `Restarting ${this.machine.name}`;
    setButtonLabel(button, "Restarting…");
    setTimeout(
      () => {
        this.restarting = false;
        this.paint();
        button.removeAttribute("aria-disabled");
        setButtonLabel(button, "Restart host");
        this.$(".sr").textContent = `${this.machine.name} is back. All services running.`;
        this.emit<{ host: string }>("restart", { host: this.machine.id });
      },
      reduced() ? 50 : 2400,
    );
  }
}

define("sv-host-card", SvHostCard);

declare global {
  interface HTMLElementTagNameMap {
    "sv-host-card": SvHostCard;
  }
}

export { SvHostCard };
