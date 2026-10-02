/**
 * <sv-host-form> · Register a host
 * LumeSec Elements · Service Map · https://elements.lumesec.ai/components/service-map/host-form
 *
 * A framework-free custom element. Importing this module registers the tag.
 * The React wrapper is ./sv-host-form.tsx.
 *
 * Demo data: The networks, hypervisors and the names and addresses it checks against are the demo inventory;
 * nothing can be set. It cannot show your own data yet; use it as a template and replace the invented data
 * before it shows anything real.
 */
import { Base, INFRA, define, esc, icon, pixelBurst } from "@/lib/lumesec/service";

/** Kind of a registered host. */
export type SvHostFormKind = "physical" | "vm" | "container";

/** Detail of `change`: a host passed validation. `sv-shell` queues these. */
export interface SvHostFormChangeDetail {
  action: "add-host";
  /** Host name. */
  host: string;
  /** IPv4 address. */
  ip: string;
  kind: SvHostFormKind;
}

/** Events fired by `<sv-host-form>`. */
export interface SvHostFormEventMap {
  /**
   * Fires when a host passes validation. The element does not store the host elsewhere; handle the event to persist
   * it.
   */
  change: CustomEvent<SvHostFormChangeDetail>;
}

/** Form fields the element reads or marks invalid. */
type FieldName = "name" | "ip" | "net" | "on";

/** A failed check: the field to mark and the message to show. */
interface FieldError {
  field: FieldName;
  message: string;
}

interface KindOption {
  kind: SvHostFormKind;
  label: string;
}

const KIND_OPTIONS: readonly KindOption[] = [
  { kind: "physical", label: "Physical" },
  { kind: "vm", label: "VM" },
  { kind: "container", label: "Containers" },
];

/** A /24 network of the demo site. */
interface Network {
  cidr: string;
  label: string;
}

const NETS: readonly Network[] = [
  { cidr: "10.0.10.0/24", label: "Edge" },
  { cidr: "10.0.20.0/24", label: "Servers" },
  { cidr: "10.0.30.0/24", label: "Data" },
  { cidr: "10.0.40.0/24", label: "Monitoring" },
];

/** 2–30 lowercase letters, digits or dashes, starting with a letter or digit. */
const NAME_PATTERN = /^[a-z0-9][a-z0-9-]{1,29}$/;

/** Kind part of the success message; a VM names the hypervisor it runs on. */
function kindSummary(kind: SvHostFormKind, runsOn: string): string {
  if (kind === "physical") return "Physical";
  if (kind === "vm") return `VM on ${esc(runsOn)}`;
  return "Container host";
}

const STYLE = `
      :host { container-type: inline-size; }
      form { position: relative; padding: 14px; display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
      .full { grid-column: 1 / -1; }
      .seg { display: flex; } .seg button { flex: 1; }
      .hint { font-size: 11px; color: var(--_muted); }
      .ok { display: flex; gap: 8px; align-items: center; font-size: 12.5px; padding: 8px 10px; border-radius: 9px; background: color-mix(in srgb, var(--_ok) 10%, transparent); }
      .ok .ic { color: var(--_ok); }
      .acts { display: flex; gap: 8px; justify-content: flex-end; }
      @container (max-width: 420px) { form { grid-template-columns: 1fr; } }
      `;

const KIND_BUTTONS = KIND_OPTIONS.map(
  ({ kind, label }) =>
    `<button type="button" role="radio" data-k="${kind}" aria-checked="${kind === "vm"}" aria-pressed="${kind === "vm"}">${label}</button>`,
).join("");

const NET_OPTIONS = NETS.map(
  ({ cidr, label }) => `<option value="${cidr}"${cidr.includes(".20.") ? " selected" : ""}>${label} · ${cidr}</option>`,
).join("");

const TEMPLATE = `<form class="card" novalidate><div class="full"><span class="eb">Inventory</span><div class="ti">Register a host</div></div>
        <label class="fld">Host name<input name="name" placeholder="app-03" autocomplete="off" spellcheck="false"><span class="hint">Lowercase letters, digits and dashes</span></label>
        <div class="fld">Kind<div class="seg" role="radiogroup" aria-label="Kind">${KIND_BUTTONS}</div></div>
        <label class="fld">Network<select name="net">${NET_OPTIONS}</select></label>
        <label class="fld">IP address<input class="mono" name="ip" placeholder="10.0.20.23" inputmode="decimal" spellcheck="false"></label>
        <label class="fld vmonly">Runs on<select name="on"><option>hv-01</option><option>hv-02</option></select></label>
        <div class="fld" style="grid-template-columns:1fr 1fr;display:grid;gap:8px"><label class="fld">vCPU<input class="mono" name="cpu" type="number" min="1" max="128" value="4"></label><label class="fld">Memory GB<input class="mono" name="mem" type="number" min="1" max="1024" value="16"></label></div>
        <div class="err full" aria-live="assertive"></div><div class="ok full" hidden role="status"></div>
        <div class="acts full"><button class="btn" type="reset">Clear</button><button class="btn pri" type="submit">${icon("plus")}Register host</button></div><div class="fxl"></div></form>`;

/**
 * Form that registers a host after checking the name is unique and the IPv4 address sits in the chosen network and
 * is not in use.
 */
class SvHostForm extends Base {
  /** Kind chosen in the Kind switch. */
  private kind: SvHostFormKind = "vm";
  /** Host names in use: the demo inventory plus hosts registered here. */
  private readonly taken = new Set(INFRA.hosts.map((h) => h.name));
  /** Addresses in use, each with the name of its host. */
  private readonly ips = new Map(INFRA.hosts.map((h): [string, string] => [h.ip, h.name]));

  constructor() {
    super(STYLE, TEMPLATE);
  }

  protected override init(): void {
    const form = this.$<HTMLFormElement>("form");
    this.$(".seg").addEventListener("click", (e) => {
      const button = e.target instanceof Element ? e.target.closest<HTMLButtonElement>("button") : null;
      if (!button) return;
      const option = KIND_OPTIONS.find((o) => o.kind === button.dataset.k);
      if (option) this.kind = option.kind;
      this.$$(".seg button").forEach((x) => {
        x.setAttribute("aria-checked", String(x === button));
        x.setAttribute("aria-pressed", String(x === button));
      });
      this.$(".vmonly").hidden = this.kind === "physical";
    });
    form.addEventListener("input", () => {
      this.$(".err").textContent = "";
      this.$$("input").forEach((input) => input.removeAttribute("aria-invalid"));
    });
    form.addEventListener("reset", () => {
      this.$(".ok").hidden = true;
      this.$(".err").textContent = "";
    });
    form.addEventListener("submit", (e) => {
      e.preventDefault();
      this.register();
    });
  }

  private field(name: FieldName): HTMLInputElement | HTMLSelectElement {
    return this.$<HTMLInputElement | HTMLSelectElement>(`form [name="${name}"]`);
  }

  /** Trimmed value of a form field. */
  private fieldValue(name: FieldName): string {
    return this.field(name).value.trim();
  }

  /** The first failed check of a name, address and network, or null when the host can be registered. */
  private validate(name: string, ip: string, net: string): FieldError | null {
    const octets = ip.split(".").map(Number);
    if (!NAME_PATTERN.test(name)) return { field: "name", message: "Use 2–30 lowercase letters, digits or dashes." };
    if (this.taken.has(name)) return { field: "name", message: `${name} already exists.` };
    if (octets.length !== 4 || octets.some((x) => !(x >= 0 && x <= 255) || Number.isNaN(x))) {
      return { field: "ip", message: "Enter an IPv4 address such as 10.0.20.23." };
    }
    const prefix = `${net.split(".").slice(0, 3).join(".")}.`;
    if (!ip.startsWith(prefix)) return { field: "ip", message: `${ip} is outside ${net}.` };
    const last = octets[3];
    if (last === 0 || last === 255 || last === 1) {
      return { field: "ip", message: `.${last} is reserved in this network.` };
    }
    if (this.ips.has(ip)) return { field: "ip", message: `${ip} is already used by ${this.ips.get(ip)}.` };
    return null;
  }

  /** Validates the form; on success records the host, shows the summary, bursts and fires `change`. */
  private register(): void {
    const name = this.fieldValue("name");
    const ip = this.fieldValue("ip");
    const error = this.validate(name, ip, this.fieldValue("net"));
    if (error) {
      const field = this.field(error.field);
      field.setAttribute("aria-invalid", "true");
      field.focus();
      this.$(".err").textContent = error.message;
      return;
    }
    this.taken.add(name);
    this.ips.set(ip, name);
    const ok = this.$(".ok");
    ok.hidden = false;
    ok.innerHTML =
      `<span class="ic">${icon("check")}</span><span><b>${esc(name)}</b> registered · ${esc(ip)} · ` +
      `${kindSummary(this.kind, this.fieldValue("on"))}. The agent will report its ports once installed.</span>`;
    pixelBurst(this, this.$(".fxl"), this.$(".pri"), { count: 36 });
    this.emit<SvHostFormChangeDetail>("change", { action: "add-host", host: name, ip, kind: this.kind });
  }
}

define("sv-host-form", SvHostForm);

declare global {
  interface HTMLElementTagNameMap {
    "sv-host-form": SvHostForm;
  }
}

export { SvHostForm };
