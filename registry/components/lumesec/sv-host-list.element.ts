/**
 * <sv-host-list> · Host list
 * LumeSec Elements · Service Map · https://elements.lumesec.ai/components/service-map/host-list
 *
 * A framework-free custom element. Importing this module registers the tag.
 * The React wrapper is ./sv-host-list.tsx.
 *
 * Demo data: Hosts, addresses and ports are the demo inventory and CPU is simulated; nothing can be set. It
 * cannot show your own data yet; use it as a template and replace the invented data before it shows anything
 * real.
 */
import { Base, INFRA, clamp, define, esc, hostOf, icon, walk, type Host, type HostKind } from "@/lib/lumesec/service";

/** Events fired by `<sv-host-list>`. */
export interface SvHostListEventMap {
  /** Fires when a row is chosen by click, Enter or Space, with the host id. */
  select: CustomEvent<{ host: string }>;
}

/** Kinds in the table; the Internet node is left out. */
type ListedKind = Exclude<HostKind, "external">;

/** The kind filter: one kind, or all. */
type KindFilter = "all" | ListedKind;

/** Column the table is sorted by: Host ascending or CPU descending. */
type SortKey = "name" | "cpu";

/** A table row: the host with its live CPU and its occupied ports in ascending order. */
interface HostRow extends Host {
  kind: ListedKind;
  cpu: number;
  ports: number[];
}

interface KindFilterOption {
  kind: KindFilter;
  label: string;
}

const KIND_FILTERS: readonly KindFilterOption[] = [
  { kind: "all", label: "All" },
  { kind: "physical", label: "Physical" },
  { kind: "vm", label: "VM" },
  { kind: "container", label: "Containers" },
];

const KIND_LABELS: Readonly<Record<ListedKind, string>> = {
  physical: "Physical",
  vm: "VM",
  container: "Containers",
};

/** Ports shown per row before a +N chip. */
const SHOWN_PORTS = 3;

const isListed = (h: Host): h is Host & { kind: ListedKind } => h.kind !== "external";

/** Occupied ports of a host in ascending order. */
const portsOn = (hostId: string): number[] =>
  INFRA.svcs
    .filter((s) => s.host === hostId)
    .flatMap((s) => s.ports.map((p) => p.p))
    .sort((a, b) => a - b);

/** Focuses a neighbouring row, if there is one. */
function focusRow(row: Element | null): void {
  if (row instanceof HTMLElement) row.focus();
}

const STYLE = `
      :host { container-type: inline-size; }
      .card { padding: 14px 0 6px; display: grid; gap: 10px; }
      .hd { padding: 0 14px; justify-content: space-between; flex-wrap: wrap; }
      .tools { display: flex; gap: 8px; flex-wrap: wrap; padding: 0 14px; }
      .q { display: flex; align-items: center; gap: 6px; height: 30px; padding: 0 9px; border: 1px solid var(--_bd); border-radius: 8px; flex: 1; min-width: 160px; }
      .q svg { width: 14px; height: 14px; color: var(--_muted); flex: none; } .q input { border: 0; background: none; outline: none; flex: 1; min-width: 0; font-size: 12.5px; }
      .tbl { overflow-x: auto; }
      table { width: 100%; border-collapse: collapse; font-size: 12.5px; min-width: 560px; }
      th { text-align: left; font-weight: 500; font-size: 11px; color: var(--_muted); padding: 6px 8px; border-bottom: 1px solid var(--_bd); white-space: nowrap; }
      th button { border: 0; background: none; padding: 0; font: inherit; color: inherit; }
      th[aria-sort] button { color: var(--_fg); }
      td { padding: 8px; border-bottom: 1px solid var(--_bd); white-space: nowrap; }
      th:first-child, td:first-child { padding-left: 14px; } th:last-child, td:last-child { padding-right: 14px; }
      tr.r { cursor: pointer; } tr.r:hover td { background: color-mix(in srgb, var(--_raised) 60%, transparent); }
      tr.r[aria-selected="true"] td { background: var(--_raised); }
      .nm { display: flex; align-items: center; gap: 8px; } .nm .ic { width: 15px; height: 15px; }
      .ports { display: flex; gap: 3px; } .cpu { display: grid; grid-template-columns: 60px 30px; gap: 6px; align-items: center; } .cpu span { font-family: var(--_mono); font-size: 11px; text-align: right; }
      .empty { padding: 18px 14px; color: var(--_muted); font-size: 12.5px; }
      `;

const KIND_BUTTONS = KIND_FILTERS.map(
  ({ kind, label }) => `<button type="button" data-k="${kind}" aria-pressed="${kind === "all"}">${label}</button>`,
).join("");

const TEMPLATE = `<div class="card"><div class="hd"><div><span class="eb">Inventory</span><div class="ti">Hosts</div></div><span class="sub cnt tn"></span></div>
        <div class="tools"><label class="q">${icon("search")}<input type="search" placeholder="Name, address or port" aria-label="Filter hosts"></label><div class="seg" role="group" aria-label="Kind">${KIND_BUTTONS}</div></div>
        <div class="tbl"><table><thead><tr><th aria-sort="ascending"><button type="button" data-s="name">Host</button></th><th>Kind</th><th>Address</th><th>Ports</th><th><button type="button" data-s="cpu">CPU</button></th></tr></thead><tbody></tbody></table><div class="empty" hidden>No host matches.</div></div></div>`;

/**
 * Sortable table of the demo hosts with kind, address, occupied ports and live CPU, filtered by kind or by name,
 * address or port.
 */
class SvHostList extends Base {
  private kind: KindFilter = "all";
  /** Lower-case search text. */
  private query = "";
  private sortKey: SortKey = "name";
  /** Id of the selected host; null for none. */
  private selected: string | null = null;
  /** Every listed host. Set in `init()`. */
  private rows: HostRow[] = [];

  constructor() {
    super(STYLE, TEMPLATE);
  }

  protected override init(): void {
    this.rows = INFRA.hosts.filter(isListed).map((h) => ({ ...h, cpu: h.cpu ?? 0, ports: portsOn(h.id) }));
    const search = this.$<HTMLInputElement>(".q input");
    search.addEventListener("input", () => {
      this.query = search.value.trim().toLowerCase();
      this.paint();
    });
    this.$(".seg").addEventListener("click", (e) => {
      const button = e.target instanceof Element ? e.target.closest<HTMLButtonElement>("button") : null;
      if (!button) return;
      const filter = KIND_FILTERS.find((f) => f.kind === button.dataset.k);
      if (filter) this.kind = filter.kind;
      this.$$(".seg button").forEach((x) => x.setAttribute("aria-pressed", String(x === button)));
      this.paint();
    });
    for (const button of this.$$<HTMLButtonElement>("th button")) {
      button.addEventListener("click", () => {
        this.sortKey = button.dataset.s === "cpu" ? "cpu" : "name";
        this.$$("th").forEach((th) => th.removeAttribute("aria-sort"));
        button.parentElement?.setAttribute("aria-sort", this.sortKey === "cpu" ? "descending" : "ascending");
        this.paint();
      });
    }
    const pick = (row: HTMLElement): void => {
      const host = row.dataset.h ?? "";
      this.selected = host;
      this.keepFocus(() => this.paint());
      this.emit<{ host: string }>("select", { host });
    };
    const tbody = this.$("tbody");
    tbody.addEventListener("click", (e) => {
      const row = e.target instanceof Element ? e.target.closest<HTMLElement>("tr.r") : null;
      if (row) pick(row);
    });
    tbody.addEventListener("keydown", (e) => {
      const row = e.target instanceof Element ? e.target.closest<HTMLElement>("tr.r") : null;
      if (!row) return;
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        pick(row);
      }
      if (e.key === "ArrowDown") focusRow(row.nextElementSibling);
      if (e.key === "ArrowUp") focusRow(row.previousElementSibling);
    });
    this.paint();
    this.every(1500, () => this.drift());
  }

  /** Live demo data: CPU drifts around the inventory value; only the CPU cells are updated. */
  private drift(): void {
    for (const row of this.rows) {
      row.cpu = clamp(walk(row.cpu, hostOf(row.id)?.cpu ?? 0, 0.08), 1, 99);
    }
    for (const tr of this.$$("tr.r")) {
      const row = this.rows.find((x) => x.id === tr.dataset.h);
      if (!row) continue;
      const bar = tr.querySelector<HTMLElement>(".cpu i");
      const value = tr.querySelector(".cpu > span:last-child");
      if (bar) bar.style.width = `${row.cpu}%`;
      if (value) value.textContent = `${Math.round(row.cpu)}%`;
    }
  }

  /** True when a row passes the kind filter and the search: names and addresses by substring, ports by prefix. */
  private passesFilter(r: HostRow): boolean {
    if (this.kind !== "all" && r.kind !== this.kind) return false;
    const q = this.query;
    return !q || r.name.includes(q) || r.ip.includes(q) || r.ports.some((p) => String(p).startsWith(q));
  }

  private compare(a: HostRow, b: HostRow): number {
    return this.sortKey === "cpu" ? b.cpu - a.cpu : a.name.localeCompare(b.name);
  }

  private paint(): void {
    const visible = this.rows.filter((r) => this.passesFilter(r)).sort((a, b) => this.compare(a, b));
    this.$("tbody").innerHTML = visible.map((r) => this.rowHtml(r)).join("");
    this.$(".empty").hidden = visible.length > 0;
    this.$(".cnt").textContent = `${visible.length} of ${this.rows.length}`;
  }

  private rowHtml(r: HostRow): string {
    const name = `<span class="nm"><span class="ic">${icon(r.kind)}</span><b>${esc(r.name)}</b></span>`;
    const shown = r.ports
      .slice(0, SHOWN_PORTS)
      .map((p) => `<span class="port">${p}</span>`)
      .join("");
    const more = r.ports.length > SHOWN_PORTS ? `<span class="port">+${r.ports.length - SHOWN_PORTS}</span>` : "";
    const bar = `<span class="bar"><i style="width:${r.cpu}%"></i></span>`;
    const cpu = `<span class="cpu">${bar}<span>${Math.round(r.cpu)}%</span></span>`;
    const cells = `<td>${name}</td><td>${KIND_LABELS[r.kind]}</td><td class="mono">${r.ip}</td>`;
    return `<tr class="r" tabindex="0" data-h="${r.id}" aria-selected="${this.selected === r.id}">${cells}
        <td><span class="ports">${shown}${more}</span></td><td>${cpu}</td></tr>`;
  }
}

define("sv-host-list", SvHostList);

declare global {
  interface HTMLElementTagNameMap {
    "sv-host-list": SvHostList;
  }
}

export { SvHostList };
