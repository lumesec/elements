/**
 * <sv-catalog> · Service catalog
 * LumeSec Elements · Service Map · https://elements.lumesec.ai/components/service-map/catalog
 *
 * A framework-free custom element. Importing this module registers the tag.
 * The React wrapper is ./sv-catalog.tsx.
 *
 * Demo data: The services, versions, hosts and ports are the demo inventory; nothing can be set. It cannot
 * show your own data yet; use it as a template and replace the invented data before it shows anything real.
 */
import { Base, INFRA, define, esc, hostOf, icon, type Service, type ServiceType } from "@/lib/lumesec/service";

/** Detail of `select`. */
export interface SvCatalogSelectDetail {
  /** Display name, for example `AIOP API`, because one entry can cover several instances. */
  service: string;
}

/** Events fired by `<sv-catalog>`. */
export interface SvCatalogEventMap {
  /** A service was clicked. `service` is the display name, because one entry can cover several instances. */
  select: CustomEvent<SvCatalogSelectDetail>;
}

/** A catalog entry: the demo instances that share a name and type. */
interface CatalogEntry {
  name: string;
  type: ServiceType;
  /** Version of the first instance. */
  ver: string | undefined;
  instances: Service[];
}

interface CatalogGroup {
  label: string;
  types: readonly ServiceType[];
}

const GROUPS: readonly CatalogGroup[] = [
  { label: "Edge", types: ["proxy"] },
  { label: "Applications", types: ["api", "web", "worker", "infer"] },
  { label: "Data", types: ["db", "pool", "cache", "store"] },
  { label: "Identity", types: ["auth"] },
  { label: "Monitoring", types: ["metrics", "logs", "exporter"] },
];

/** Every demo service except the Internet clients. */
const realServices = (): Service[] => INFRA.svcs.filter((s) => s.host !== "inet");

/** Merges the demo instances with the same name and type into one entry, in demo-data order. */
function catalogEntries(): CatalogEntry[] {
  const byKey = new Map<string, CatalogEntry>();
  for (const s of realServices()) {
    const key = `${s.name}|${s.type}`;
    let entry = byKey.get(key);
    if (!entry) {
      entry = { name: s.name, type: s.type, ver: s.ver, instances: [] };
      byKey.set(key, entry);
    }
    entry.instances.push(s);
  }
  return [...byKey.values()];
}

const STYLE = `
      .card { padding: 14px 0 6px; display: grid; gap: 10px; }
      .hd { padding: 0 14px; justify-content: space-between; }
      .q { margin: 0 14px; display: flex; align-items: center; gap: 6px; height: 30px; padding: 0 9px; border: 1px solid var(--_bd); border-radius: 8px; }
      .q svg { width: 14px; height: 14px; color: var(--_muted); flex: none; } .q input { border: 0; background: none; outline: none; flex: 1; min-width: 0; font-size: 12.5px; }
      details { border-top: 1px solid var(--_bd); } summary { list-style: none; cursor: pointer; display: flex; align-items: center; gap: 8px; padding: 8px 14px; font-size: 12px; font-weight: 600; }
      summary::-webkit-details-marker { display: none; } summary .ic { width: 14px; height: 14px; transition: transform .2s; transform: rotate(-90deg); } details[open] summary .ic { transform: none; }
      summary .n { margin-left: auto; font-family: var(--_mono); font-size: 11px; color: var(--_muted); font-weight: 400; }
      .it { display: grid; grid-template-columns: 16px minmax(0, 1fr) auto; gap: 9px; align-items: center; width: 100%; text-align: left; border: 0; background: none; padding: 7px 14px 7px 22px; font-size: 12.5px; }
      .it:hover { background: color-mix(in srgb, var(--_raised) 70%, transparent); } .it[aria-pressed="true"] { background: var(--_raised); }
      .it .nm { min-width: 0; } .it .nm small { display: block; color: var(--_muted); font-size: 11.5px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
      .it .pp { display: flex; gap: 3px; }
      .none { padding: 12px 14px; font-size: 12.5px; color: var(--_muted); }
      `;

const TEMPLATE = `<div class="card"><div class="hd"><div><span class="eb">Services</span><div class="ti">Catalog</div></div><span class="sub cnt tn"></span></div><label class="q">${icon("search")}<input type="search" placeholder="Service, host or port" aria-label="Search services"></label><div class="lst"></div></div>`;

/** Searchable catalog of the demo services grouped by role, with the hosts each one runs on and its ports. */
class SvCatalog extends Base {
  /** Lower-case search text; empty shows everything. */
  private query = "";
  /** Name of the selected entry. */
  private selected: string | null = null;
  /** Entries built on first connect. */
  private items: CatalogEntry[] = [];

  constructor() {
    super(STYLE, TEMPLATE);
  }

  protected override init(): void {
    this.items = catalogEntries();
    const input = this.$<HTMLInputElement>("input");
    input.addEventListener("input", () => {
      this.query = input.value.trim().toLowerCase();
      this.paint();
    });
    this.$(".lst").addEventListener("click", (e) => {
      const button = e.target instanceof Element ? e.target.closest<HTMLElement>(".it") : null;
      if (!button) return;
      const name = button.dataset.n ?? "";
      this.selected = name;
      this.$$(".it").forEach((x) => x.setAttribute("aria-pressed", String(x === button)));
      this.emit<SvCatalogSelectDetail>("select", { service: name });
    });
    this.paint();
  }

  /** Search matches part of the name or of a host id, or a port prefix. */
  private matchesQuery(entry: CatalogEntry): boolean {
    const q = this.query;
    if (!q || entry.name.toLowerCase().includes(q)) return true;
    return entry.instances.some((s) => s.host.includes(q) || s.ports.some((p) => String(p.p).startsWith(q)));
  }

  private paint(): void {
    let total = 0;
    const groups = GROUPS.map((group) => {
      const entries = this.items.filter((it) => group.types.includes(it.type) && this.matchesQuery(it));
      total += entries.length;
      if (!entries.length) return "";
      const summary = `<summary><span class="ic">${icon("chev")}</span>${group.label}<span class="n">${entries.length}</span></summary>`;
      return `<details open>${summary}${entries.map((it) => this.entry(it)).join("")}</details>`;
    }).join("");
    this.$(".lst").innerHTML = groups || '<div class="none">No service matches.</div>';
    this.$(".cnt").textContent = `${total} services · ${realServices().length} instances`;
  }

  private entry(it: CatalogEntry): string {
    const hosts = it.instances.map((s) => hostOf(s.host)?.name ?? "").join(", ");
    // at most two distinct ports per entry
    const ports = [...new Set(it.instances.flatMap((s) => s.ports.map((p) => p.p)))]
      .slice(0, 2)
      .map((p) => `<span class="port">${p}</span>`)
      .join("");
    return (
      `<button class="it" type="button" data-n="${esc(it.name)}" aria-pressed="${this.selected === it.name}">` +
      `<span class="ic">${icon(it.type)}</span>` +
      `<span class="nm">${esc(it.name)}<small>${hosts} · ${esc(it.ver || "")}</small></span>` +
      `<span class="pp">${ports}</span></button>`
    );
  }
}

define("sv-catalog", SvCatalog);

declare global {
  interface HTMLElementTagNameMap {
    "sv-catalog": SvCatalog;
  }
}

export { SvCatalog };
