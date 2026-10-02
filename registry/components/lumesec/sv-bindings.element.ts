/**
 * <sv-bindings> · Listen addresses
 * LumeSec Elements · Service Map · https://elements.lumesec.ai/components/service-map/bindings
 *
 * A framework-free custom element. Importing this module registers the tag.
 * The React wrapper is ./sv-bindings.tsx.
 *
 * Demo data: The eight services, their hosts and listen addresses come from the demo inventory; nothing can be
 * set. It cannot show your own data yet; use it as a template and replace the invented data before it shows
 * anything real.
 */
import {
  Base,
  define,
  esc,
  exposure,
  hostOf,
  icon,
  svcOf,
  type Exposure,
  type Host,
  type Service,
} from "@/lib/lumesec/service";

/** Detail of `change`: a listen address was chosen. `sv-shell` queues it. */
export interface SvBindingsChangeDetail {
  action: "bind";
  /** Display name of the service, for example `Redis`. */
  service: string;
  port: number;
  /** `0.0.0.0`, `127.0.0.1` or the host address. */
  bind: string;
}

/** Events fired by `<sv-bindings>`. */
export interface SvBindingsEventMap {
  /**
   * A listen address was chosen. `service` is the display name, for example `Redis`; `bind` is `0.0.0.0`,
   * `127.0.0.1` or the host address.
   */
  change: CustomEvent<SvBindingsChangeDetail>;
}

/** The first port of a demo service and the address it listens on. */
interface Binding {
  service: Service;
  host: Host;
  port: number;
  bind: string;
}

/** A listen-address button of a row: public, the host address, or localhost. */
interface BindOption {
  key: "pub" | "int" | "loc";
  label: string;
  /** Exposure the button stands for; it is pressed while the address has it. */
  exposure: Exposure;
}

const BIND_OPTIONS: readonly BindOption[] = [
  { key: "pub", label: "Public", exposure: "Public" },
  { key: "int", label: "Internal", exposure: "Internal" },
  { key: "loc", label: "Local", exposure: "Local only" },
];

/** Summary chips, in this order. */
const EXPOSURES: readonly Exposure[] = ["Public", "Internal", "Local only"];

const EXPOSURE_COLORS: Readonly<Record<Exposure, string>> = {
  Public: "var(--_warn)",
  Internal: "var(--_ok)",
  "Local only": "var(--_muted)",
};

const SERVICE_IDS: readonly string[] = ["proxy", "api-1", "admin", "worker", "idp", "pg", "redis", "grafana"];

/** The demo bindings; services or hosts missing from the demo data are skipped. */
function createBindings(): Binding[] {
  return SERVICE_IDS.flatMap((id): Binding[] => {
    const service = svcOf(id);
    const host = service && hostOf(service.host);
    if (!service || !host) return [];
    const first = service.ports[0];
    // Redis starts on all interfaces to show the warning
    return [{ service, host, port: first.p, bind: id === "redis" ? "0.0.0.0" : first.bind }];
  });
}

/** Address for a button: all interfaces, localhost, or the host address. */
const bindFor = (key: string | undefined, hostIp: string): string => {
  if (key === "pub") return "0.0.0.0";
  if (key === "loc") return "127.0.0.1";
  return hostIp;
};

const STYLE = `
      :host { container-type: inline-size; }
      .card { padding: 14px 0 6px; display: grid; gap: 10px; }
      .hd { padding: 0 14px; justify-content: space-between; flex-wrap: wrap; }
      .chips { display: flex; gap: 6px; padding: 0 14px; flex-wrap: wrap; }
      .r { display: grid; grid-template-columns: minmax(0, 1fr) auto; gap: 6px 12px; align-items: center; padding: 9px 14px; border-top: 1px solid var(--_bd); }
      .nm { min-width: 0; display: flex; gap: 8px; align-items: center; font-size: 12.5px; } .nm b { font-weight: 600; white-space: nowrap; } .nm .sub { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
      .w { grid-column: 1 / -1; font-size: 12px; color: var(--_warn); display: flex; gap: 6px; align-items: flex-start; } .w .ic { color: var(--_warn); width: 14px; height: 14px; margin-top: 1px; }
      @container (max-width: 440px) { .r { grid-template-columns: 1fr; } }
      `;

const TEMPLATE = `<div class="card"><div class="hd"><div><span class="eb">Ports</span><div class="ti">Listen addresses</div></div><span class="sub">Public = all interfaces</span></div><div class="chips" aria-live="polite"></div><div class="lst" role="list"></div></div>`;

/**
 * Listen address of eight demo services, switchable between all interfaces, the host address and localhost.
 * Public listeners other than the reverse proxy are flagged.
 */
class SvBindings extends Base {
  /** The rows; their addresses change as buttons are pressed. */
  private readonly items: Binding[] = createBindings();

  constructor() {
    super(STYLE, TEMPLATE);
  }

  protected override init(): void {
    this.$(".lst").addEventListener("click", (e) => {
      const button = e.target instanceof Element ? e.target.closest<HTMLButtonElement>(".seg button") : null;
      if (!button) return;
      const row = button.closest<HTMLElement>(".r");
      const item: Binding | undefined = this.items[Number(row?.dataset.k)];
      if (!item) return;
      item.bind = bindFor(button.dataset.b, item.host.ip);
      this.keepFocus(() => this.paint());
      this.emit<SvBindingsChangeDetail>("change", {
        action: "bind",
        service: item.service.name,
        port: item.port,
        bind: item.bind,
      });
    });
    this.paint();
  }

  private paint(): void {
    const counts: Record<Exposure, number> = { Public: 0, Internal: 0, "Local only": 0 };
    this.items.forEach((it) => counts[exposure(it.bind)]++);
    this.$(".chips").innerHTML = EXPOSURES.map(
      (k) => `<span class="pill" style="--c:${EXPOSURE_COLORS[k]}">${counts[k]} ${k.toLowerCase()}</span>`,
    ).join("");
    this.$(".lst").innerHTML = this.items.map((it, k) => this.row(it, k)).join("");
  }

  private row(item: Binding, k: number): string {
    const current = exposure(item.bind);
    const name = esc(item.service.name);
    const hostName = esc(item.host.name);
    // only the reverse proxy is meant to listen on every interface
    const risky = current === "Public" && item.service.type !== "proxy";
    // data-k makes each button unique, so keepFocus finds the pressed one again after the rebuild
    const buttons = BIND_OPTIONS.map(
      (o) =>
        `<button type="button" data-b="${o.key}" data-k="${k}" aria-pressed="${o.exposure === current}">${o.label}</button>`,
    ).join("");
    const warning = risky
      ? `<div class="w"><span class="ic">${icon("warn")}</span>Reachable on every interface of ${hostName}. ` +
        `Bind to ${item.host.ip} and route through the reverse proxy if it needs outside access.</div>`
      : "";
    return (
      `<div class="r" role="listitem" data-k="${k}">` +
      `<span class="nm"><span class="ic">${icon(item.service.type)}</span><b>${name}</b>` +
      `<span class="port">${item.bind}:${item.port}</span><span class="sub">${hostName}</span></span>` +
      `<div class="seg" role="group" aria-label="Listen address for ${name}">${buttons}</div>${warning}</div>`
    );
  }
}

define("sv-bindings", SvBindings);

declare global {
  interface HTMLElementTagNameMap {
    "sv-bindings": SvBindings;
  }
}

export { SvBindings };
