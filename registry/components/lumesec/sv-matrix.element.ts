/**
 * <sv-matrix> · Consumer × provider
 * LumeSec Elements · Service Map · https://elements.lumesec.ai/components/service-map/matrix
 *
 * A framework-free custom element. Importing this module registers the tag.
 * The React wrapper is ./sv-matrix.tsx.
 *
 * Demo data: Consumers, providers and request rates are the demo inventory with simulated live rates; nothing
 * can be set. It cannot show your own data yet; use it as a template and replace the invented data before it
 * shows anything real.
 */
import {
  Base,
  INFRA,
  clamp,
  define,
  esc,
  fmtRps,
  hostOf,
  svcOf,
  walk,
  type Service,
} from "@/lib/lumesec/service";

/** Detail of `select`: consumer and provider service ids. */
export interface SvMatrixSelectDetail {
  from: string;
  to: string;
}

/** Events fired by `<sv-matrix>`. */
export interface SvMatrixEventMap {
  /** A non-empty cell was chosen, with the consumer and provider service ids. */
  select: CustomEvent<SvMatrixSelectDetail>;
}

/** Row services. */
const CONSUMERS: readonly string[] = ["proxy", "api-1", "api-2", "worker", "admin", "pgb", "idp", "grafana"];

/** Column services. */
const PROVIDERS: readonly string[] = ["api-1", "api-2", "pgb", "pg", "redis", "idp", "ldap", "infer", "s3", "prom"];

/** The two AIOP API instances; their names get the instance number. */
const TWINS: readonly string[] = ["api-1", "api-2"];

/** Arrow keys move the focus one cell: `[rows, columns]`. */
const ARROW_STEPS: Readonly<Partial<Record<string, readonly [rows: number, cols: number]>>> = {
  ArrowLeft: [0, -1],
  ArrowRight: [0, 1],
  ArrowUp: [-1, 0],
  ArrowDown: [1, 0],
};

/** Key of a connection in the rate map and the cell `data-k`. */
const edgeKey = (from: string, to: string): string => `${from}>${to}`;

/** Base rate of the first demo edge with this key; `fallback` if there is none. */
const baseRate = (key: string, fallback: number): number =>
  INFRA.edges.find(([from, to]) => edgeKey(from, to) === key)?.[4] ?? fallback;

/** Service name; the two AIOP API instances get their number. Unknown ids show as they are. */
const serviceName = (id: string): string => {
  const name = svcOf(id)?.name ?? id;
  return TWINS.includes(id) ? `${name} ${id.slice(-1)}` : name;
};

const hostName = (s: Service): string => hostOf(s.host)?.name ?? "";

/** Rate for a cell: `1.4k` from 1000 up, whole numbers below. */
const shortRate = (v: number): string => (v >= 1000 ? `${(v / 1000).toFixed(1)}k` : String(Math.round(v)));

const STYLE = `
      :host { container-type: inline-size; }
      .card { padding: 14px; display: grid; gap: 10px; }
      .wrap { overflow-x: auto; }
      table { border-collapse: separate; border-spacing: 3px; font-size: 11.5px; }
      th { font-weight: 500; color: var(--_muted); white-space: nowrap; }
      thead th { height: 74px; vertical-align: bottom; padding: 0; } thead th span { display: inline-block; transform: rotate(-50deg); transform-origin: 0 100%; width: 22px; white-space: nowrap; translate: 12px -4px; font-size: 11px; }
      tbody th { text-align: right; padding-right: 6px; font-size: 11.5px; }
      td { padding: 0; } td button { width: 34px; height: 26px; border-radius: 5px; border: 1px solid transparent; background: var(--_raised); font-family: var(--_mono); font-size: 9.5px; color: var(--_fg); padding: 0; font-variant-numeric: tabular-nums; }
      td button.e { background: none; border: 1px dashed var(--_bd); color: transparent; cursor: default; }
      td button.on { border-color: var(--_fg); }
      .det { font-size: 12.5px; min-height: 1.5em; color: var(--_muted); } .det b { color: var(--_fg); font-weight: 600; }
      `;

const TEMPLATE = `<div class="card"><div><span class="eb">Dependencies</span><div class="ti">Consumer × provider</div></div><div class="wrap"><table role="grid" aria-label="Requests per second from consumer rows to provider columns"></table></div><div class="det" aria-live="polite">Select a cell for the connection.</div></div>`;

/** Consumer-by-provider grid of the direct demo connections, shaded by live request rate. */
class SvMatrix extends Base {
  /** Key of the chosen cell. */
  private current: string | null = null;
  /** Live rate in req/s per connection key; monitoring scrapes are left out. */
  private rates = new Map<string, number>();

  constructor() {
    super(STYLE, TEMPLATE);
  }

  protected override init(): void {
    const edges = INFRA.edges.filter((e) => e[3] !== "scrape");
    this.rates = new Map(edges.map(([from, to, , , rps]): [string, number] => [edgeKey(from, to), rps]));
    const table = this.$("table");
    table.addEventListener("click", (e) => {
      const button = e.target instanceof Element ? e.target.closest<HTMLElement>("button:not(.e)") : null;
      const key = button?.dataset.k;
      if (key) this.pick(key);
    });
    table.addEventListener("keydown", (e) => {
      const button = e.target instanceof Element ? e.target.closest<HTMLElement>("button") : null;
      if (!button) return;
      const [i, j] = (button.dataset.ij ?? "").split(",").map(Number);
      const step = ARROW_STEPS[e.key];
      if (!step) return;
      e.preventDefault();
      const row = clamp(i + step[0], 0, CONSUMERS.length - 1);
      const col = clamp(j + step[1], 0, PROVIDERS.length - 1);
      this.root.querySelector<HTMLElement>(`button[data-ij="${row},${col}"]`)?.focus();
    });
    this.paint();
    this.every(1500, () => this.updateRates());
  }

  /** Live demo data: walks every rate, then refreshes the cells and the open connection detail. */
  private updateRates(): void {
    this.rates.forEach((value, key) => this.rates.set(key, walk(value, baseRate(key, value), 0.1)));
    for (const button of this.$$("td button:not(.e)")) {
      button.textContent = shortRate(this.rates.get(button.dataset.k ?? "") ?? 0);
    }
    if (this.current) this.pick(this.current, true);
  }

  /** Marks a cell and describes its connection; `quiet` skips the `select` event. */
  private pick(key: string, quiet = false): void {
    this.current = key;
    this.$$("td button").forEach((b) => b.classList.toggle("on", b.dataset.k === key));
    const [from, to] = key.split(">");
    const edge = INFRA.edges.find((x) => x[0] === from && x[1] === to);
    const consumer = svcOf(from);
    const provider = svcOf(to);
    if (edge && consumer && provider) {
      const rate = fmtRps(this.rates.get(key) ?? 0);
      const proxied = edge[3] === "route" ? " · through the reverse proxy" : "";
      this.$(".det").innerHTML =
        `<b>${esc(consumer.name)}</b> on ${hostName(consumer)} → ` +
        `<b>${esc(provider.name)}</b> on ${hostName(provider)}:${edge[2]} · ${rate}${proxied}`;
    }
    if (!quiet) this.emit<SvMatrixSelectDetail>("select", { from, to });
  }

  private paint(): void {
    const max = Math.max(...this.rates.values());
    const head = PROVIDERS.map((p) => `<th scope="col"><span>${esc(serviceName(p))}</span></th>`).join("");
    const body = CONSUMERS.map((c, i) => {
      const cells = PROVIDERS.map((p, j) => this.cell(c, p, i, j, max)).join("");
      return `<tr><th scope="row">${esc(serviceName(c))}</th>${cells}</tr>`;
    }).join("");
    this.$("table").innerHTML = `<thead><tr><th></th>${head}</tr></thead><tbody>${body}</tbody>`;
  }

  /** One cell; connections without traffic are empty, dashed and out of the tab order. */
  private cell(consumer: string, provider: string, i: number, j: number, max: number): string {
    const key = edgeKey(consumer, provider);
    const v = this.rates.get(key);
    if (!v) {
      return `<td><button type="button" data-ij="${i},${j}" class="e" aria-label="none" tabindex="-1"></button></td>`;
    }
    // shading follows the square root of the rate relative to the busiest connection
    const share = v / max;
    const shade = Math.round(12 + Math.sqrt(share) * 48);
    const ink = share > 0.25 ? "var(--_bg)" : "var(--_fg)";
    const names = `${esc(serviceName(consumer))} to ${esc(serviceName(provider))}`;
    const label = `${names}: ${Math.round(v)} requests per second`;
    return (
      `<td><button type="button" data-ij="${i},${j}" data-k="${key}" ` +
      `style="background:color-mix(in srgb, var(--_fg2) ${shade}%, var(--_bg)); color:${ink}" aria-label="${label}">` +
      `${shortRate(v)}</button></td>`
    );
  }
}

define("sv-matrix", SvMatrix);

declare global {
  interface HTMLElementTagNameMap {
    "sv-matrix": SvMatrix;
  }
}

export { SvMatrix };
