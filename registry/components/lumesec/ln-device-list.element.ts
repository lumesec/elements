/**
 * <ln-device-list> · Device list
 * LumeSec Elements · Network · https://elements.lumesec.ai/components/network/device-list
 *
 * A framework-free custom element. Importing this module registers the tag.
 * The React wrapper is ./ln-device-list.tsx.
 *
 * Demo data: The devices come from the shared demo network and their throughput is simulated; nothing can be
 * set. It cannot show your own data yet; use it as a template and replace the invented data before it shows
 * anything real.
 */
import {
  LnBase,
  NET,
  Series,
  define,
  esc,
  fmtDur,
  fmtRate,
  icon,
  rand,
  sparkPath,
  statusColor,
  statusLabel,
  type NetDevice,
} from "@/lib/lumesec/network";

/** Events fired by `<ln-device-list>`. */
export interface LnDeviceListEventMap {
  /** A row was clicked or Enter was pressed on a focused row. `device` is the device id. */
  select: CustomEvent<{ device: string }>;
}

const STATUS_FILTERS = ["all", "ok", "off"] as const;

/** The status filter: all devices, online only or offline only. */
type StatusFilter = (typeof STATUS_FILTERS)[number];

const SORT_KEYS = ["name", "status", "ip", "uptime", "rate"] as const;

/** The column the table is sorted by. */
type SortKey = (typeof SORT_KEYS)[number];

/** One table row: a demo device with its throughput and a sparkline history. */
interface DeviceRow extends NetDevice {
  /** Typical throughput in Mb/s; 0 for an offline device. */
  rate: number;
  /** Recent load as a share of `rate`, oldest first. */
  history: Series;
}

/** Typical throughput in Mb/s per device, in the order of the demo network without its uplinks. */
const DEMO_RATES = [420, 380, 370, 230, 200, 1160, 370, 53, 142, 0, 20];

const isOneOf = <T extends string>(values: readonly T[], value: string | undefined): value is T =>
  values.some((candidate) => candidate === value);

/** Numbers compare numerically, everything else as text with numeric runs ("10.0.0.11" after "10.0.0.2"). */
function compareRows(a: DeviceRow, b: DeviceRow, key: SortKey): number {
  const left = a[key];
  const right = b[key];
  if (typeof left === "number") return left - Number(right);
  return String(left).localeCompare(String(right), "en", { numeric: true });
}

const focusRow = (row: Element | null): void => {
  if (row instanceof HTMLElement) row.focus();
};

/** Sortable, searchable table of every device at the demo site, with a status filter and a live throughput sparkline on each row. */
class LnDeviceList extends LnBase {
  /** Lower-case search text. */
  private query = "";
  private statusFilter: StatusFilter = "all";
  private sortKey: SortKey = "name";
  /** 1 for ascending, -1 for descending. */
  private direction = 1;
  private rows: DeviceRow[] = [];

  constructor() {
    super(`
      :host { container-type: inline-size; }
      .card { overflow: hidden; }
      .tb { display: flex; gap: 8px; align-items: center; padding: 12px; border-bottom: 1px solid var(--_bd); flex-wrap: wrap; }
      .q { flex: 1; min-width: 160px; display: flex; align-items: center; gap: 8px; height: 32px; padding: 0 10px; border: 1px solid var(--_bd); border-radius: 8px; background: var(--_bg); color: var(--_fg3); }
      .q:focus-within { border-color: var(--_bd2); }
      .q svg { width: 14px; height: 14px; }
      .q input { flex: 1; min-width: 0; border: 0; background: none; outline: none; font-size: 13px; color: var(--_fg); }
      .tw { overflow-x: auto; }
      table { width: 100%; border-collapse: collapse; font-size: 12.5px; }
      th { text-align: left; font-weight: 500; font-size: 11px; color: var(--_fg3); padding: 8px 12px; border-bottom: 1px solid var(--_bd); white-space: nowrap; }
      th button { border: 0; background: none; padding: 0; font: inherit; color: inherit; display: inline-flex; gap: 4px; align-items: center; }
      th button:hover { color: var(--_fg); }
      th[aria-sort] button::after { content: '↓'; font-size: 10px; }
      th[aria-sort="ascending"] button::after { content: '↑'; }
      td { padding: 9px 12px; border-bottom: 1px solid var(--_bd3); white-space: nowrap; vertical-align: middle; }
      tr:last-child td { border-bottom: 0; }
      tbody tr { cursor: pointer; transition: background-color .12s; }
      tbody tr:hover, tbody tr:focus-visible { background: var(--_sunk); }
      .dv { display: flex; align-items: center; gap: 10px; }
      .dv .ibx { width: 30px; height: 30px; border-radius: 8px; background: var(--_sunk); display: grid; place-items: center; color: var(--_fg2); flex: none; }
      .dv .ibx svg { width: 17px; height: 17px; }
      .dv b { display: block; font-weight: 600; font-size: 12.5px; } .dv small { font-size: 11px; color: var(--_fg3); }
      .m { font-family: var(--_mono); font-size: 11.5px; color: var(--_fg2); font-variant-numeric: tabular-nums; }
      .tp { display: flex; align-items: center; gap: 8px; justify-content: flex-end; }
      .tp svg { width: 64px; height: 18px; }
      .tp path { fill: none; stroke: var(--_e4); stroke-width: 1.3; }
      .empty { padding: 28px; text-align: center; color: var(--_fg3); font-size: 12.5px; }
      @container (max-width: 640px) { .c-mac, .c-up { display: none; } }
      @container (max-width: 470px) { .c-ip, .c-tp svg { display: none; } th, td { padding-inline: 8px; } }
      `, `<div class="card"><div class="tb"><label class="q">${icon("search")}<input type="search" placeholder="Search name, IP or model" aria-label="Search devices"></label><div class="seg" role="group" aria-label="Status"><button type="button" data-f="all" aria-pressed="true">All</button><button type="button" data-f="ok" aria-pressed="false">Online</button><button type="button" data-f="off" aria-pressed="false">Offline</button></div></div>
        <div class="tw"><table><thead><tr><th data-k="name" aria-sort="ascending"><button type="button">Device</button></th><th data-k="status"><button type="button">Status</button></th><th class="c-ip" data-k="ip"><button type="button">IP</button></th><th class="c-mac">MAC</th><th class="c-up" data-k="uptime"><button type="button">Uptime</button></th><th class="c-tp" data-k="rate" style="text-align:right"><button type="button">Throughput</button></th></tr></thead><tbody></tbody></table><div class="empty" hidden>No devices match.</div></div></div>`);
  }

  protected override init(): void {
    this.rows = NET.devices
      .filter((device) => device.type !== "internet")
      .map((device, k) => ({
        ...device,
        rate: device.status === "offline" ? 0 : DEMO_RATES[k] || 40,
        history: new Series(24, () => rand(0.6, 1)),
      }));

    const input = this.$<HTMLInputElement>("input");
    input.addEventListener("input", () => {
      this.query = input.value.toLowerCase();
      this.paint();
    });

    const filterButtons = this.$$<HTMLButtonElement>(".seg button");
    for (const button of filterButtons) {
      button.addEventListener("click", () => {
        const filter = button.dataset.f;
        if (isOneOf(STATUS_FILTERS, filter)) this.statusFilter = filter;
        for (const other of filterButtons) other.setAttribute("aria-pressed", String(other === button));
        this.paint();
      });
    }

    for (const header of this.$$("th[data-k]")) {
      const key = header.dataset.k;
      if (!isOneOf(SORT_KEYS, key)) continue;
      header.querySelector("button")?.addEventListener("click", () => {
        // a second click on the same column reverses it; rates and uptimes start with the largest
        this.direction = this.sortKey === key ? -this.direction : key === "rate" || key === "uptime" ? -1 : 1;
        this.sortKey = key;
        this.paint();
      });
    }

    this.paint();
    this.every(1500, () => {
      for (const row of this.rows) {
        if (row.status !== "ok") continue;
        row.history.push(rand(0.55, 1));
        if (row.uptime !== undefined) row.uptime += 1.5;
      }
      this.paint(true);
    });
  }

  private passesFilter(row: DeviceRow): boolean {
    if (this.statusFilter === "all") return true;
    return this.statusFilter === "ok" ? row.status === "ok" : row.status === "offline";
  }

  /** Markup of one row's cells. */
  private cells(row: DeviceRow): string {
    const color = statusColor(row.status);
    const uptime = row.status === "ok" && row.uptime !== undefined ? fmtDur(row.uptime) : "—";
    const spark = sparkPath(
      row.history.v.map((share) => share * row.rate),
      64,
      18,
      row.rate * 1.05,
      1.5,
    );
    const throughput = row.rate
      ? `<svg viewBox="0 0 64 18" aria-hidden="true"><path d="${spark}"/></svg>${fmtRate(row.rate * row.history.last)}`
      : "—";
    return (
      `<td><div class="dv"><span class="ibx">${icon(row.type)}</span><div><b>${esc(row.name)}</b><small>${esc(row.model)}</small></div></div></td>` +
      `<td><span class="pill" style="--c:${color}"><i class="dot" style="--c:${color}"></i>${statusLabel(row.status)}</span></td>` +
      `<td class="c-ip m">${row.ip}</td><td class="c-mac m">${row.mac}</td><td class="c-up m">${uptime}</td>` +
      `<td class="c-tp"><div class="tp m">${throughput}</div></td>`
    );
  }

  /** Filter, sort and render the rows. `live` refreshes the cells in place when the visible rows are unchanged. */
  private paint(live = false): void {
    const query = this.query;
    const key = this.sortKey;
    const shown = this.rows
      .filter(
        (row) => this.passesFilter(row) && (!query || `${row.name} ${row.ip} ${row.model}`.toLowerCase().includes(query)),
      )
      .sort((a, b) => compareRows(a, b, key) * this.direction);

    for (const header of this.$$("th[data-k]")) {
      if (header.dataset.k === key) header.setAttribute("aria-sort", this.direction > 0 ? "ascending" : "descending");
      else header.removeAttribute("aria-sort");
    }

    const body = this.$<HTMLTableSectionElement>("tbody");
    if (live && body.rows.length === shown.length) {
      shown.forEach((row, index) => {
        const tr = body.rows[index];
        if (tr.dataset.id === row.id) tr.innerHTML = this.cells(row);
      });
      return;
    }

    body.innerHTML = shown.map((row) => `<tr tabindex="0" data-id="${row.id}">${this.cells(row)}</tr>`).join("");
    this.$(".empty").hidden = shown.length > 0;
    shown.forEach((row, index) => {
      const tr = body.rows[index];
      const select = (): void => this.emit<{ device: string }>("select", { device: row.id });
      tr.addEventListener("click", select);
      tr.addEventListener("keydown", (event) => {
        if (event.key === "Enter") select();
        if (event.key === "ArrowDown") focusRow(tr.nextElementSibling);
        if (event.key === "ArrowUp") focusRow(tr.previousElementSibling);
      });
    });
  }
}

define("ln-device-list", LnDeviceList);

declare global {
  interface HTMLElementTagNameMap {
    "ln-device-list": LnDeviceList;
  }
}

export { LnDeviceList };
