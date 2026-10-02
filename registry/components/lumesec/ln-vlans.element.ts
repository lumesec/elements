/**
 * <ln-vlans> · VLANs and DHCP
 * LumeSec Elements · Network · https://elements.lumesec.ai/components/network/vlans
 *
 * A framework-free custom element. Importing this module registers the tag.
 * The React wrapper is ./ln-vlans.tsx.
 *
 * Demo data: The six networks and their changing lease counts are invented; nothing can be set. It cannot show
 * your own data yet; use it as a template and replace the invented data before it shows anything real.
 */
import { LnBase, clamp, define, esc, fmtInt, icon, rand } from "@/lib/lumesec/network";

/** A network (VLAN) as reported by the `change` event. */
export interface VlanNetwork {
  /** Name. */
  n: string;
  /** VLAN ID. */
  v: number;
  /** Subnet in CIDR form, e.g. `10.0.10.0/24`. */
  net: string;
  /** DHCP server on. */
  dhcp: boolean;
  /** First host number of the DHCP range. */
  lo: number;
  /** Last host number of the DHCP range. */
  hi: number;
  /** Active leases. */
  used: number;
  /** Client isolation. */
  iso: boolean;
}

/** Detail of the `change` event: a network was created or saved, or a VLAN was deleted. */
export type VlanChangeDetail =
  | { action: "create" | "update"; network: VlanNetwork }
  | { action: "delete"; vlan: number };

/** Events fired by `<ln-vlans>`. */
export interface LnVlansEventMap {
  /**
   * Fires when a network is created, saved or deleted. In `network`, `n` is the name, `v` the VLAN ID, `net` the
   * subnet, `lo` and `hi` the DHCP range, `used` the active leases and `iso` client isolation.
   */
  change: CustomEvent<VlanChangeDetail>;
}

/** A row of the table; a draft is a new network that has not been created yet. */
interface VlanRow extends VlanNetwork {
  draft?: boolean;
}

const VLAN_DATA: readonly VlanNetwork[] = [
  { n: "Management", v: 1, net: "10.0.0.0/24", dhcp: true, lo: 100, hi: 199, used: 14, iso: false },
  { n: "Staff", v: 10, net: "10.0.10.0/24", dhcp: true, lo: 20, hi: 250, used: 142, iso: false },
  { n: "AIOP", v: 20, net: "10.0.20.0/24", dhcp: false, lo: 20, hi: 250, used: 0, iso: false },
  { n: "Cameras", v: 30, net: "10.0.30.0/24", dhcp: true, lo: 40, hi: 99, used: 6, iso: true },
  { n: "IoT", v: 50, net: "10.0.50.0/24", dhcp: true, lo: 20, hi: 120, used: 37, iso: true },
  { n: "Guest", v: 60, net: "10.0.60.0/22", dhcp: true, lo: 10, hi: 1000, used: 212, iso: true },
];

/** Usable host addresses in a subnet: 2^(32 - prefix) - 2; 254 when there is no prefix. */
const cidrHosts = (net: string): number => {
  const match = /\/(\d+)$/.exec(net);
  return match ? Math.pow(2, 32 - Number(match[1])) - 2 : 254;
};

/** True for an IPv4 subnet in CIDR form with a prefix from /16 to /30. */
const validCidr = (value: string): boolean => {
  const match = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})\/(\d{1,2})$/.exec(value.trim());
  if (!match) return false;
  const prefix = Number(match[5]);
  return match.slice(1, 5).every((octet) => Number(octet) <= 255) && prefix >= 16 && prefix <= 30;
};

/** Number of addresses in a DHCP range. */
const capacity = (network: VlanNetwork): number => network.hi - network.lo + 1;

/** Field names of the editor inputs. */
type FieldName = "n" | "v" | "net" | "lo" | "hi";

/**
 * Networks with VLAN ID, subnet, DHCP range and lease usage; each row opens an inline editor that validates IDs,
 * subnets and ranges.
 */
class LnVlans extends LnBase {
  private readonly networks: VlanRow[] = VLAN_DATA.map((network) => ({ ...network }));
  /** Index of the row whose editor is open; -1 when none is. */
  private openIndex = -1;

  constructor() {
    super(
      `
      :host { container-type: inline-size; }
      .card { padding: 14px 0 6px; display: grid; gap: 10px; }
      .hd { justify-content: space-between; padding: 0 14px; }
      .th, .r { display: grid; grid-template-columns: minmax(0, 1.2fr) 52px minmax(0, 1.2fr) minmax(0, 1.3fr) 78px 16px; gap: 12px; align-items: center; padding: 0 14px; }
      .th { font-size: 11px; color: var(--_fg3); padding-bottom: 6px; border-bottom: 1px solid var(--_bd); }
      .r { width: 100%; text-align: left; background: none; border: 0; border-bottom: 1px solid var(--_bd3); height: 46px; transition: background-color .15s; }
      .r:hover { background: color-mix(in srgb, var(--_sunk) 70%, transparent); }
      .r[aria-expanded="true"] { background: var(--_sunk); border-bottom-color: transparent; }
      .r b { font-weight: 600; font-size: 12.5px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
      .mono { font-size: 11.5px; color: var(--_fg2); font-variant-numeric: tabular-nums; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
      .ls { display: grid; gap: 4px; min-width: 0; }
      .ls small { overflow: hidden; text-overflow: ellipsis; font-family: var(--_mono); font-size: 10.5px; color: var(--_fg3); font-variant-numeric: tabular-nums; white-space: nowrap; }
      .chev { width: 14px; height: 14px; color: var(--_fg3); transition: transform .2s var(--_ease); }
      .r[aria-expanded="true"] .chev { transform: rotate(180deg); }
      .ed { background: var(--_sunk); border-bottom: 1px solid var(--_bd3); padding: 4px 14px 14px; display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 10px 12px; }
      label.f { display: grid; gap: 4px; font-size: 11px; color: var(--_fg3); min-width: 0; }
      label.f input { color: var(--_fg); height: 30px; border-radius: 7px; border: 1px solid var(--_bd); background: var(--_bg); padding: 0 8px; font-size: 12.5px; min-width: 0; width: 100%; }
      label.f input.mono { font-family: var(--_mono); font-size: 12px; color: var(--_fg); }
      label.f input:focus-visible { border-color: var(--_bd2); }
      label.f input[aria-invalid="true"] { border-color: var(--_bad); }
      label.f input:disabled { opacity: .5; }
      .tg { display: flex; align-items: center; gap: 8px; font-size: 12px; color: var(--_fg2); }
      .rg { display: grid; grid-template-columns: 1fr auto 1fr; gap: 6px; align-items: end; }
      .rg span { font-size: 12px; color: var(--_fg3); padding-bottom: 7px; }
      .act { grid-column: 1 / -1; display: flex; gap: 8px; align-items: center; }
      .act .err { flex: 1; font-size: 12px; color: var(--_bad); }
      .ft { display: flex; justify-content: space-between; align-items: center; padding: 4px 14px 8px; font-size: 12px; color: var(--_fg3); font-variant-numeric: tabular-nums; }
      @container (max-width: 500px) {
        .th, .r { grid-template-columns: minmax(0, 1fr) 40px minmax(0, 1fr) 16px; }
        .th .x, .r .x { display: none; }
        .ed { grid-template-columns: 1fr 1fr; }
      }
      `,
      `<div class="card"><div class="hd"><div><span class="eb">Networks</span><div class="ti">VLANs and DHCP</div></div><button class="btn" type="button" data-a="add">${icon("plus")}Create network</button></div>
        <div class="th"><span>Name</span><span>VLAN</span><span>Subnet</span><span class="x">DHCP leases</span><span class="x">Isolation</span><span></span></div>
        <div class="list"></div><div class="ft"><span class="cnt"></span><span class="sr" aria-live="polite"></span></div></div>`,
    );
  }

  /** The row whose editor is open, if any. */
  private get openRow(): VlanRow | undefined {
    return this.networks[this.openIndex];
  }

  protected override init(): void {
    const list = this.$(".list");

    this.$<HTMLButtonElement>('[data-a="add"]').addEventListener("click", () => {
      if (this.networks.some((network) => network.draft)) return;
      let vlan = 70;
      while (this.networks.some((network) => network.v === vlan)) vlan += 10;
      this.networks.push({
        n: "",
        v: vlan,
        net: `10.0.${vlan}.0/24`,
        dhcp: true,
        lo: 20,
        hi: 250,
        used: 0,
        iso: false,
        draft: true,
      });
      this.openIndex = this.networks.length - 1;
      this.paint();
      this.root.querySelector<HTMLInputElement>(".ed input")?.focus();
    });

    list.addEventListener("click", (event) => {
      if (!(event.target instanceof Element)) return;
      const row = event.target.closest<HTMLButtonElement>(".r");
      if (row) {
        const index = Number(row.dataset.k);
        // opening another row discards an unsaved draft
        if (this.openRow?.draft && index !== this.openIndex) this.networks.splice(this.openIndex, 1);
        this.openIndex = this.openIndex === index ? -1 : index;
        this.paint();
        return;
      }
      const control = event.target.closest<HTMLButtonElement>("[data-a]");
      if (!control) return;
      const action = control.dataset.a;
      if (action === "cancel") {
        if (this.openRow?.draft) this.networks.splice(this.openIndex, 1);
        const index = this.openIndex;
        this.openIndex = -1;
        this.paint();
        this.root.querySelector<HTMLButtonElement>(`.r[data-k="${index}"]`)?.focus();
      } else if (action === "save") {
        this.save();
      } else if (action === "del") {
        const network = this.networks[this.openIndex];
        this.networks.splice(this.openIndex, 1);
        this.openIndex = -1;
        this.paint();
        this.$(".sr").textContent = `${network.n} deleted`;
        this.emit<VlanChangeDetail>("change", { action: "delete", vlan: network.v });
      } else if (control.classList.contains("sw")) {
        const on = control.getAttribute("aria-checked") !== "true";
        control.setAttribute("aria-checked", String(on));
        if (action === "dhcp") {
          for (const input of this.$$<HTMLInputElement>(".ed .rg input")) input.disabled = !on;
        }
      }
    });

    list.addEventListener("keydown", (event) => {
      if (event.key === "Escape" && this.openIndex >= 0) this.$<HTMLButtonElement>('[data-a="cancel"]').click();
      if (event.key === "Enter" && event.target instanceof Element && event.target.matches(".ed input")) this.save();
    });

    this.paint();

    this.every(2200, () => {
      this.networks.forEach((network, index) => {
        if (!network.dhcp || network.draft) return;
        const cap = capacity(network);
        network.used = clamp(network.used + Math.round(rand(-1.4, 1.6)), 0, cap);
        if (!this.root.querySelector(`.r[data-k="${index}"]`)) return;
        this.$(`.r[data-k="${index}"] .ls small`).textContent = `${fmtInt(network.used)} / ${fmtInt(cap)}`;
        this.$(`.r[data-k="${index}"] .bar i`).style.width = `${(network.used / cap) * 100}%`;
      });
      this.paintCount();
    });
  }

  /** Validate the open editor and apply it; on an error, mark the field and focus it. */
  private save(): void {
    const network = this.networks[this.openIndex];
    const field = (name: FieldName) => this.$<HTMLInputElement>(`.ed [name="${name}"]`);
    const isChecked = (name: "dhcp" | "iso") =>
      this.$(`.ed [data-a="${name}"]`).getAttribute("aria-checked") === "true";
    const error = this.$(".ed .err");
    const name = field("n").value.trim();
    const vlan = parseInt(field("v").value, 10);
    const net = field("net").value.trim();
    const dhcp = isChecked("dhcp");
    const lo = parseInt(field("lo").value, 10);
    const hi = parseInt(field("hi").value, 10);
    const iso = isChecked("iso");
    for (const input of this.$$(".ed input")) input.removeAttribute("aria-invalid");
    const reject = (fieldName: FieldName, message: string): void => {
      field(fieldName).setAttribute("aria-invalid", "true");
      field(fieldName).focus();
      error.textContent = message;
    };

    if (!name || name.length > 24) return reject("n", "Give the network a name of up to 24 characters.");
    if (!(vlan >= 1 && vlan <= 4094)) return reject("v", "VLAN ID must be between 1 and 4094.");
    if (this.networks.some((other, index) => index !== this.openIndex && other.v === vlan)) {
      return reject("v", `VLAN ${vlan} is already used.`);
    }
    if (!validCidr(net)) return reject("net", "Use a subnet such as 10.0.70.0/24 (prefix /16 to /30).");
    if (dhcp && !(lo >= 2 && hi > lo && hi <= cidrHosts(net))) {
      return reject(hi > lo ? "hi" : "lo", `The DHCP range must sit inside 2–${cidrHosts(net)}.`);
    }

    const created = network.draft;
    Object.assign(network, { n: name, v: vlan, net, dhcp, lo, hi, iso, used: Math.min(network.used, hi - lo + 1) });
    delete network.draft;
    const index = this.openIndex;
    this.openIndex = -1;
    this.paint();
    this.root.querySelector<HTMLButtonElement>(`.r[data-k="${index}"]`)?.focus();
    this.$(".sr").textContent = `${name} saved`;
    this.emit<VlanChangeDetail>("change", { action: created ? "create" : "update", network: { ...network } });
  }

  private paint(): void {
    this.$(".list").innerHTML = this.networks
      .map((network, index) => {
        const row = this.rowHtml(network, index);
        return index === this.openIndex ? row + this.editorHtml(network) : row;
      })
      .join("");
    this.paintCount();
  }

  private rowHtml(network: VlanRow, index: number): string {
    const cap = capacity(network);
    const leases = network.dhcp
      ? `<span class="bar"><i style="width:${(network.used / cap) * 100}%"></i></span><small>${fmtInt(network.used)} / ${fmtInt(cap)}</small>`
      : "<small>Static only</small>";
    const isolation = network.iso ? '<span class="pill">Isolated</span>' : '<span class="sub">Shared</span>';
    return `<button class="r" type="button" data-k="${index}" aria-expanded="${index === this.openIndex}"><b>${network.draft ? "New network" : esc(network.n)}</b><span class="mono">${network.v}</span><span class="mono">${esc(network.net)}</span>
          <span class="ls x">${leases}</span>
          <span class="x">${isolation}</span><svg class="chev" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg></button>`;
  }

  private editorHtml(network: VlanRow): string {
    const rangeDisabled = network.dhcp ? "" : "disabled";
    // VLAN 1 (Management) and drafts cannot be deleted
    const deleteButton =
      network.draft || network.v === 1
        ? ""
        : `<button class="btn" type="button" data-a="del">${icon("trash")}Delete</button>`;
    return `<div class="ed" role="group" aria-label="Edit ${network.draft ? "new network" : esc(network.n)}">
          <label class="f">Name<input name="n" value="${esc(network.n)}" maxlength="24" placeholder="e.g. Lab"></label>
          <label class="f">VLAN ID<input class="mono" name="v" type="number" min="1" max="4094" value="${network.v}"></label>
          <label class="f">Subnet<input class="mono" name="net" value="${esc(network.net)}" spellcheck="false"></label>
          <div class="tg"><button class="sw" type="button" role="switch" data-a="dhcp" aria-checked="${network.dhcp}" aria-label="DHCP server"></button>DHCP server</div>
          <div class="rg"><label class="f">Range from<input class="mono" name="lo" type="number" value="${network.lo}" ${rangeDisabled}></label><span>–</span><label class="f">to<input class="mono" name="hi" type="number" value="${network.hi}" ${rangeDisabled}></label></div>
          <div class="tg"><button class="sw" type="button" role="switch" data-a="iso" aria-checked="${network.iso}" aria-label="Client isolation"></button>Isolate clients</div>
          <div class="act"><span class="err" aria-live="assertive"></span>${deleteButton}<button class="btn" type="button" data-a="cancel">Cancel</button><button class="btn pri" type="button" data-a="save">${network.draft ? "Create" : "Save"}</button></div></div>`;
  }

  private paintCount(): void {
    const live = this.networks.filter((network) => !network.draft);
    const leases = live.reduce((sum, network) => sum + (network.dhcp ? network.used : 0), 0);
    this.$(".cnt").textContent = `${live.length} networks · ${fmtInt(leases)} active leases`;
  }
}

define("ln-vlans", LnVlans);

declare global {
  interface HTMLElementTagNameMap {
    "ln-vlans": LnVlans;
  }
}

export { LnVlans };
