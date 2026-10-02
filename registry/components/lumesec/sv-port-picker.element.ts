/**
 * <sv-port-picker> · Port picker
 * LumeSec Elements · Service Map · https://elements.lumesec.ai/components/service-map/port-picker
 *
 * A framework-free custom element. Importing this module registers the tag.
 * The React wrapper is ./sv-port-picker.tsx.
 *
 * Demo data: The hosts and the ports in use are the demo inventory; only the preselected `host` and the
 * initial `value` can be set. It cannot show your own data yet; use it as a template and replace the invented
 * data before it shows anything real.
 */
import {
  Base,
  INFRA,
  WELL_KNOWN,
  clamp,
  define,
  esc,
  hostOf,
  usedPorts,
  type Service,
} from "@/lib/lumesec/service";

/** Detail of `input`. */
export interface SvPortPickerInputDetail {
  /** Host id. */
  host: string;
  /** Port number; `NaN` when the field is not a number. */
  port: number;
  /** True only for a port in range that is not taken. */
  free: boolean;
}

/** Events fired by `<sv-port-picker>`. */
export interface SvPortPickerEventMap {
  /**
   * Fires on user changes: typing, arrow keys, choosing a host, or clicking a ruler port or suggestion. `port` is
   * `NaN` when the field is not a number; `free` is true only for a port in range that is not taken.
   */
  input: CustomEvent<SvPortPickerInputDetail>;
}

/** ArrowUp and ArrowDown in the port field step to the next or previous port. */
const PORT_STEPS: Readonly<Partial<Record<string, number>>> = { ArrowUp: 1, ArrowDown: -1 };

function attachInternalsOrNull(el: HTMLElement): ElementInternals | null {
  try {
    return el.attachInternals();
  } catch {
    // browsers without ElementInternals: the picker works without form support
    return null;
  }
}

/** One button of the neighbouring-ports ruler; `owner` is the service on port `q`, if any. */
function rulerButton(q: number, current: number, owner: Service | undefined): string {
  const classes = `${owner ? "used" : ""}${q === current ? " cur" : ""}`;
  const state = owner ? `, used by ${esc(owner.name)}` : ", free";
  return `<button type="button" class="${classes}" data-p="${q}" aria-label="Port ${q}${state}"><i></i>${q}</button>`;
}

/** Notes after a free port: the service that usually listens on it, and whether it is privileged or ephemeral. */
function freePortNotes(p: number): string {
  const usual = WELL_KNOWN[p] ? ` · usually ${WELL_KNOWN[p]}` : "";
  let range = "";
  if (p < 1024) range = " · privileged";
  else if (p >= 49152) range = " · ephemeral range";
  return `${usual}${range}`;
}

const STYLE = `
      :host { container-type: inline-size; }
      .card { padding: 14px; display: grid; gap: 10px; }
      .row { display: grid; grid-template-columns: 1fr 120px; gap: 8px; }
      .ruler { display: grid; grid-template-columns: repeat(9, 1fr); gap: 4px; }
      .ruler button { height: 40px; border-radius: 7px; border: 1px solid var(--_bd); background: var(--_bg); display: grid; place-content: center; gap: 2px; padding: 0; font-family: var(--_mono); font-size: 10.5px; color: var(--_muted); font-variant-numeric: tabular-nums; }
      .ruler button i { justify-self: center; width: 6px; height: 6px; background: var(--_faint); opacity: .35; }
      .ruler button.used { color: var(--_fg2); } .ruler button.used i { background: var(--_bad); opacity: 1; }
      .ruler button.cur { border-color: var(--_fg); color: var(--_fg); } .ruler button.cur i { background: var(--_accent); opacity: 1; }
      .ruler button.cur.used i { background: var(--_bad); }
      .st { font-size: 12.5px; min-height: 1.5em; display: flex; gap: 6px; align-items: center; flex-wrap: wrap; } .st b { font-weight: 600; }
      .sug { display: flex; gap: 6px; flex-wrap: wrap; } .sug button { cursor: pointer; }
      @container (max-width: 360px) { .ruler { grid-template-columns: repeat(7, 1fr); } .ruler button:nth-child(1), .ruler button:nth-child(9) { display: none; } }
      `;

const HOST_OPTIONS = INFRA.hosts
  .filter((h) => h.kind !== "external")
  .map((h) => `<option value="${h.id}">${h.name} · ${h.ip}</option>`)
  .join("");

const TEMPLATE = `<div class="card"><div><span class="eb">Ports</span><div class="ti">Pick a port</div></div>
        <div class="row"><label class="fld">Host<select class="h">${HOST_OPTIONS}</select></label><label class="fld">Port<input class="mono p" inputmode="numeric" aria-describedby="st" autocomplete="off"></label></div>
        <div class="ruler" role="group" aria-label="Neighbouring ports"></div><div class="st" id="st" aria-live="polite"></div><div class="sug"></div></div>`;

/**
 * Form-associated port field that knows the host: it shows neighbouring ports, rejects taken ones and suggests the
 * nearest free ports. Submits `<host>:<port>`, for example `app-01:8080`.
 */
class SvPortPicker extends Base {
  /** Takes part in forms through `ElementInternals`. */
  static readonly formAssociated = true;

  /** Form internals; null where `attachInternals` is unsupported or throws. */
  private readonly internals: ElementInternals | null = attachInternalsOrNull(this);

  constructor() {
    super(STYLE, TEMPLATE);
  }

  /** The form the element is associated with. */
  get form(): HTMLFormElement | null {
    return this.internals?.form ?? null;
  }

  /** Mirrors the `name` attribute: the field name used when the form is submitted. */
  get name(): string | null {
    return this.getAttribute("name");
  }

  /**
   * Host id that preselects the host menu, for example `db-01`. An id that is not in the menu falls back to
   * `app-01`. Read once on first connect.
   */
  get host(): string {
    return this.getAttribute("host") ?? "";
  }
  set host(value: string) {
    this.setAttribute("host", value);
  }

  /**
   * Port text in the field. Setting it re-validates and updates the form value without firing `input`. The `value`
   * attribute only sets the initial port (default `8080`) on first connect.
   */
  get value(): string {
    return this.$<HTMLInputElement>(".p").value;
  }
  set value(value: string) {
    this.$<HTMLInputElement>(".p").value = value;
    this.check();
  }

  protected override init(): void {
    const hostSelect = this.$<HTMLSelectElement>(".h");
    const portInput = this.$<HTMLInputElement>(".p");
    hostSelect.value = this.getAttribute("host") || "app-01";
    if (hostSelect.selectedIndex < 0) hostSelect.value = "app-01";
    portInput.value = this.getAttribute("value") || "8080";
    hostSelect.addEventListener("change", () => this.check(true));
    portInput.addEventListener("input", (e) => {
      // the element fires its own `input` event with host, port and free; keep the field's native one inside
      e.stopPropagation();
      this.check(true);
    });
    portInput.addEventListener("keydown", (e) => {
      const d = PORT_STEPS[e.key];
      if (d) {
        e.preventDefault();
        portInput.value = String(clamp((parseInt(this.value, 10) || 0) + d, 1, 65535));
        this.check(true);
      }
    });
    this.$(".ruler").addEventListener("click", (e) => {
      const button = e.target instanceof Element ? e.target.closest<HTMLButtonElement>("button") : null;
      if (button) {
        portInput.value = button.dataset.p ?? "";
        // the ruler is rebuilt around the chosen port; focus returns to that port's button
        this.keepFocus(() => this.check(true));
      }
    });
    this.$(".sug").addEventListener("click", (e) => {
      const button = e.target instanceof Element ? e.target.closest<HTMLButtonElement>("button") : null;
      if (button) {
        portInput.value = button.dataset.p ?? "";
        this.check(true);
        portInput.focus();
      }
    });
    this.check();
  }

  /**
   * Validates the port on the selected host: redraws the ruler, the status line and the suggestions, then sets the
   * validity and the form value. `fireInput` also fires `input` (user changes only).
   */
  private check(fireInput = false): void {
    const hostId = this.$<HTMLSelectElement>(".h").value;
    const hostName = hostOf(hostId)?.name || hostId;
    const p = parseInt(this.value, 10);
    const used = usedPorts(hostId);
    const status = this.$(".st");
    const input = this.$<HTMLInputElement>(".p");
    const inRange = p >= 1 && p <= 65535;
    // nine ports centred on the value
    const base = inRange ? clamp(p - 4, 1, 65527) : 1;
    this.$(".ruler").innerHTML = Array.from({ length: 9 }, (_, k) => base + k)
      .map((q) => rulerButton(q, p, used.get(q)))
      .join("");
    const suggestions: number[] = [];
    const owner = used.get(p);
    if (!inRange) {
      status.innerHTML = "<b>Enter a port between 1 and 65535.</b>";
      input.setAttribute("aria-invalid", "true");
      this.setValidity({ rangeOverflow: true }, "Port out of range", input);
    } else if (owner) {
      const usedBy = `<b>${p}</b> is used by ${esc(owner.name)} on ${esc(hostName)}.`;
      status.innerHTML = `<span class="pill" style="--c:var(--_bad)">Taken</span><span>${usedBy}</span>`;
      input.setAttribute("aria-invalid", "true");
      this.setValidity({ customError: true }, `Port ${p} is in use`, input);
      // up to three free ports above the taken one
      let q = p;
      while (suggestions.length < 3 && q < 65535) {
        q++;
        if (!used.has(q)) suggestions.push(q);
      }
    } else {
      input.removeAttribute("aria-invalid");
      this.setValidity({});
      const summary = `<b>${p}</b> on ${esc(hostName)}${freePortNotes(p)}`;
      status.innerHTML = `<span class="pill" style="--c:var(--_ok)">Free</span><span>${summary}</span>`;
    }
    const nearby = suggestions.map((q) => `<button class="port" type="button" data-p="${q}">${q}</button>`).join("");
    this.$(".sug").innerHTML = suggestions.length ? `<span class="sub">Free nearby:</span>${nearby}` : "";
    this.setFormValue(inRange ? `${hostId}:${p}` : "");
    if (fireInput) {
      this.emit<SvPortPickerInputDetail>("input", { host: hostId, port: p, free: inRange && !used.has(p) });
    }
  }

  /** Sets the value submitted with the form. */
  private setFormValue(value: string): void {
    try {
      this.internals?.setFormValue(value);
    } catch {
      // the picker keeps working without form support
    }
  }

  /** Sets the validity state; `{}` marks the element valid. `anchor` is where the browser shows the message. */
  private setValidity(flags: ValidityStateFlags, message?: string, anchor?: HTMLElement): void {
    try {
      this.internals?.setValidity(flags, message, anchor);
    } catch {
      // throws for an invalid state without a message or an anchor outside the shadow tree; the picker keeps
      // working without form validation
    }
  }
}

define("sv-port-picker", SvPortPicker);

declare global {
  interface HTMLElementTagNameMap {
    "sv-port-picker": SvPortPicker;
  }
}

export { SvPortPicker };
