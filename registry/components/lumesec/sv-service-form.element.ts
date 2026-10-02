/**
 * <sv-service-form> · Deploy a service
 * LumeSec Elements · Service Map · https://elements.lumesec.ai/components/service-map/service-form
 *
 * A framework-free custom element. Importing this module registers the tag.
 * The React wrapper is ./sv-service-form.tsx.
 *
 * Demo data: The hosts, ports in use, dependencies and existing routes it checks against are the demo
 * inventory; nothing can be set. It cannot show your own data yet; use it as a template and replace the
 * invented data before it shows anything real.
 */
import {
  Base,
  INFRA,
  SVC_TEMPLATES,
  define,
  esc,
  hostOf,
  icon,
  nextFree,
  pixelBurst,
  svcOf,
  usedPorts,
} from "@/lib/lumesec/service";

/** A demo service the new one can consume. */
export type SvServiceFormDependency = "pgb" | "redis" | "idp" | "s3" | "infer";

/** Detail of `change`: a deployment passed validation and is planned. `sv-shell` queues it. */
export interface SvServiceFormChangeDetail {
  action: "add-service";
  /** Service name. */
  service: string;
  /** Host id. */
  host: string;
  port: number;
  /** Ids of the services the new one consumes. */
  consumes: SvServiceFormDependency[];
  /** Reverse-proxy domain; null unless exposure is on. */
  domain: string | null;
}

/** Events fired by `<sv-service-form>`. */
export interface SvServiceFormEventMap {
  /**
   * The plan passed validation. `service` is the name, `host` a host id, `consumes` a list of service ids;
   * `domain` is null unless reverse-proxy exposure is on. The listen address is not included.
   */
  change: CustomEvent<SvServiceFormChangeDetail>;
}

/** The named controls of the form. */
interface FormControls {
  name: HTMLInputElement;
  host: HTMLSelectElement;
  port: HTMLInputElement;
  domain: HTMLInputElement;
}

const DEP_CHOICES: readonly SvServiceFormDependency[] = ["pgb", "redis", "idp", "s3", "infer"];

/** The templates of the radio group. */
const TEMPLATES = SVC_TEMPLATES.slice(0, 8);

/** Arrow keys in the template group select the previous or next template. */
const TEMPLATE_STEPS: Readonly<Partial<Record<string, number>>> = { ArrowRight: 1, ArrowLeft: -1 };

/** A domain such as `reports.lumesec.local`. */
const DOMAIN_PATTERN = /^[a-z0-9-]+(\.[a-z0-9-]+)+$/;

/** Service name for an id; unknown ids are shown as they are. */
const serviceName = (id: string): string => svcOf(id)?.name ?? id;

/** Host name for an id; unknown ids are shown as they are. */
const hostName = (id: string): string => hostOf(id)?.name ?? id;

const STYLE = `
      :host { container-type: inline-size; }
      form { position: relative; padding: 14px; display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
      .full { grid-column: 1 / -1; }
      .tpl { display: grid; grid-template-columns: repeat(4, 1fr); gap: 6px; }
      .tpl button { display: grid; justify-items: start; gap: 4px; padding: 8px; border: 1px solid var(--_bd); border-radius: 9px; background: var(--_bg); text-align: left; font-size: 12px; min-width: 0; }
      .tpl button .ic { width: 15px; height: 15px; } .tpl button small { font-family: var(--_mono); font-size: 10.5px; color: var(--_muted); }
      .tpl button[aria-checked="true"] { border-color: var(--_fg); box-shadow: inset 0 0 0 1px var(--_fg); }
      .deps { display: flex; gap: 6px; flex-wrap: wrap; }
      .deps button { display: inline-flex; align-items: center; gap: 6px; height: 28px; padding: 0 10px; border-radius: 14px; border: 1px solid var(--_bd); background: var(--_bg); font-size: 12px; }
      .deps button .ic { width: 13px; height: 13px; } .deps button[aria-pressed="true"] { background: var(--_fg); color: var(--_bg); border-color: var(--_fg); } .deps button[aria-pressed="true"] .ic { color: var(--_bg); }
      .tg { display: flex; align-items: center; gap: 10px; font-size: 12.5px; }
      .ok { display: flex; gap: 8px; font-size: 12.5px; padding: 9px 10px; border-radius: 9px; background: color-mix(in srgb, var(--_ok) 10%, transparent); } .ok .ic { color: var(--_ok); }
      .acts { display: flex; justify-content: flex-end; gap: 8px; }
      @container (max-width: 460px) { form { grid-template-columns: 1fr; } .tpl { grid-template-columns: 1fr 1fr; } }
      `;

const TEMPLATE_BUTTONS = TEMPLATES.map(
  (t, k) =>
    `<button type="button" role="radio" data-k="${k}" aria-checked="${k === 0}">` +
    `<span class="ic">${icon(t.type)}</span>${esc(t.n)}<small>:${t.p}</small></button>`,
).join("");

const HOST_OPTIONS = INFRA.hosts
  .filter((h) => h.kind !== "external")
  .map((h) => `<option value="${h.id}">${h.name} · ${h.ip}</option>`)
  .join("");

const DEP_BUTTONS = DEP_CHOICES.map(
  (d) =>
    `<button type="button" data-d="${d}" aria-pressed="false">` +
    `<span class="ic">${icon(svcOf(d)?.type ?? "api")}</span>${esc(serviceName(d))}</button>`,
).join("");

const TEMPLATE = `<form class="card" novalidate><div class="full"><span class="eb">Services</span><div class="ti">Deploy a service</div></div>
        <div class="full fld">Template<div class="tpl" role="radiogroup" aria-label="Template">${TEMPLATE_BUTTONS}</div></div>
        <label class="fld">Name<input name="nm" maxlength="28"></label>
        <label class="fld">Host<select name="host">${HOST_OPTIONS}</select></label>
        <label class="fld">Port<input class="mono" name="port" inputmode="numeric"></label>
        <label class="fld">Listen on<select name="bind"><option value="int">Host address · internal</option><option value="loc">127.0.0.1 · local only</option><option value="pub">0.0.0.0 · all interfaces</option></select></label>
        <div class="full fld">Consumes<div class="deps" role="group" aria-label="Services this one consumes">${DEP_BUTTONS}</div></div>
        <div class="full tg"><button class="sw" type="button" role="switch" aria-checked="false" aria-label="Expose through the reverse proxy"></button>Expose through the reverse proxy</div>
        <label class="fld full dom" hidden>Domain<input class="mono" name="dom" placeholder="reports.lumesec.local" spellcheck="false"></label>
        <div class="err full" aria-live="assertive"></div><div class="ok full" hidden role="status"></div>
        <div class="acts full"><button class="btn pri" type="submit">${icon("play")}Plan deployment</button></div><div class="fxl"></div></form>`;

/**
 * Form that plans a service deployment from a template: host, free port, listen address, dependencies and an
 * optional proxy domain.
 */
class SvServiceForm extends Base {
  /** Index of the selected template. */
  private templateIndex = 0;
  /** Services the new one consumes. */
  private readonly deps = new Set<SvServiceFormDependency>();
  /** Expose through the reverse proxy. */
  private exposed = false;

  constructor() {
    super(STYLE, TEMPLATE);
  }

  protected override init(): void {
    const { host, port } = this.controls();
    const templates = this.$(".tpl");
    templates.addEventListener("click", (e) => {
      const button = e.target instanceof Element ? e.target.closest<HTMLButtonElement>("button") : null;
      if (button) this.setTemplate(Number(button.dataset.k));
    });
    templates.addEventListener("keydown", (e) => {
      const step = TEMPLATE_STEPS[e.key];
      if (!step) return;
      e.preventDefault();
      const k = (this.templateIndex + step + TEMPLATES.length) % TEMPLATES.length;
      this.setTemplate(k);
      this.$(`.tpl [data-k="${k}"]`).focus();
    });
    this.$(".deps").addEventListener("click", (e) => {
      const button = e.target instanceof Element ? e.target.closest<HTMLButtonElement>("button") : null;
      const dep = DEP_CHOICES.find((d) => d === button?.dataset.d);
      if (!button || !dep) return;
      if (this.deps.has(dep)) this.deps.delete(dep);
      else this.deps.add(dep);
      button.setAttribute("aria-pressed", String(this.deps.has(dep)));
    });
    const exposeSwitch = this.$(".sw");
    exposeSwitch.addEventListener("click", () => {
      this.exposed = !this.exposed;
      exposeSwitch.setAttribute("aria-checked", String(this.exposed));
      this.$(".dom").hidden = !this.exposed;
    });
    host.addEventListener("change", () => this.check());
    port.addEventListener("input", () => this.check());
    this.$(".err").addEventListener("click", (e) => {
      const button = e.target instanceof Element ? e.target.closest<HTMLElement>("[data-p]") : null;
      if (!button) return;
      port.value = button.dataset.p ?? "";
      this.check();
      // the button is gone with the error: focus the field it filled in
      port.focus();
    });
    this.$<HTMLFormElement>("form").addEventListener("submit", (e) => {
      e.preventDefault();
      this.submit();
    });
    this.setTemplate(0);
  }

  private controls(): FormControls {
    return {
      name: this.$<HTMLInputElement>('input[name="nm"]'),
      host: this.$<HTMLSelectElement>('select[name="host"]'),
      port: this.$<HTMLInputElement>('input[name="port"]'),
      domain: this.$<HTMLInputElement>('input[name="dom"]'),
    };
  }

  /** Selects template `k`: fills in its name and the next free port from its default on the chosen host. */
  private setTemplate(k: number): void {
    const { name, host, port } = this.controls();
    const template = SVC_TEMPLATES[k];
    this.templateIndex = k;
    for (const button of this.$$(".tpl button")) {
      button.setAttribute("aria-checked", String(Number(button.dataset.k) === k));
    }
    name.value = template.n;
    port.value = String(nextFree(host.value, template.p));
    this.check();
  }

  /** Validates the port on the chosen host. A taken port offers the next free one. */
  private check(): boolean {
    const { host, port } = this.controls();
    // Number, not parseInt: "80abc" is not a port
    const p = Number(port.value.trim());
    const used = usedPorts(host.value);
    const err = this.$(".err");
    if (!(Number.isInteger(p) && p >= 1 && p <= 65535)) {
      port.setAttribute("aria-invalid", "true");
      err.textContent = "Use a port between 1 and 65535.";
      return false;
    }
    const owner = used.get(p);
    if (owner) {
      const free = nextFree(host.value, p);
      port.setAttribute("aria-invalid", "true");
      err.innerHTML =
        `Port ${p} is used by ${esc(owner.name)} on ${esc(hostName(host.value))}.` +
        `<button type="button" data-p="${free}">Use ${free}</button>`;
      return false;
    }
    port.removeAttribute("aria-invalid");
    err.textContent = "";
    return true;
  }

  /** Marks a field invalid, shows the message and moves focus to the field. */
  private reject(field: HTMLInputElement, message: string): void {
    field.setAttribute("aria-invalid", "true");
    this.$(".err").textContent = message;
    field.focus();
  }

  private submit(): void {
    const { name, host, port, domain: domainInput } = this.controls();
    if (!this.check()) {
      port.focus();
      return;
    }
    const domain = domainInput.value.trim().toLowerCase();
    if (!name.value.trim()) {
      this.reject(name, "Give the service a name.");
      return;
    }
    name.removeAttribute("aria-invalid");
    if (this.exposed && !DOMAIN_PATTERN.test(domain)) {
      this.reject(domainInput, "Enter a domain such as reports.lumesec.local.");
      return;
    }
    if (this.exposed && INFRA.routes.some((r) => r.host === domain && r.path === "/")) {
      const route = INFRA.routes.find((r) => r.host === domain);
      const upstreams = (route?.to ?? []).map(serviceName).join(", ");
      this.reject(domainInput, `${domain} already routes to ${upstreams}.`);
      return;
    }
    domainInput.removeAttribute("aria-invalid");
    this.$(".err").textContent = "";
    const hostId = host.value;
    const p = Number(port.value);
    const ok = this.$(".ok");
    ok.hidden = false;
    const consumes = this.deps.size ? ` · consumes ${[...this.deps].map((d) => esc(serviceName(d))).join(", ")}` : "";
    const routed = this.exposed ? ` · routed from ${esc(domain)}` : "";
    ok.innerHTML =
      `<span class="ic">${icon("check")}</span>` +
      `<span><b>${esc(name.value)}</b> planned on ${esc(hostName(hostId))}:${p}${consumes}${routed}.</span>`;
    pixelBurst(this, this.$(".fxl"), this.$(".pri"), { count: 36 });
    this.emit<SvServiceFormChangeDetail>("change", {
      action: "add-service",
      service: name.value,
      host: hostId,
      port: p,
      consumes: [...this.deps],
      domain: this.exposed ? domain : null,
    });
  }
}

define("sv-service-form", SvServiceForm);

declare global {
  interface HTMLElementTagNameMap {
    "sv-service-form": SvServiceForm;
  }
}

export { SvServiceForm };
