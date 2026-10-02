/**
 * <sv-port-scan> · Listening ports scan
 * LumeSec Elements · Service Map · https://elements.lumesec.ai/components/service-map/port-scan
 *
 * A framework-free custom element. Importing this module registers the tag.
 * The React wrapper is ./sv-port-scan.tsx.
 *
 * Demo data: The scan results are invented (inventory ports plus hard-coded unexpected and missing ports);
 * nothing can be set. It cannot show your own data yet; use it as a template and replace the invented data
 * before it shows anything real.
 */
import {
  Base,
  define,
  esc,
  icon,
  mix,
  reduced,
  rgba,
  usedPorts,
  type FxCanvas,
  type Palette,
  type RGB,
} from "@/lib/lumesec/service";

/** Detail of `scan`: the scanned host id and its unexpected port numbers. */
export interface SvPortScanDetail {
  host: string;
  unexpected: number[];
}

/** Detail of `change`: Register or Close was pressed for an unexpected port. `sv-shell` queues these. */
export interface SvPortScanChangeDetail {
  action: "register-port" | "close-port";
  host: string;
  port: number;
}

/** Events fired by `<sv-port-scan>`. */
export interface SvPortScanEventMap {
  /** Fires when a scan finishes, with the host id and the unexpected port numbers. */
  scan: CustomEvent<SvPortScanDetail>;
  /** Fires when Register or Close is pressed for an unexpected port. */
  change: CustomEvent<SvPortScanChangeDetail>;
}

/** How a listening port compares with the inventory. */
type ScanMatch = "ok" | "missing" | "unexpected";

/** What was done with an unexpected port: registered, or a close planned. */
type ScanResolution = "reg" | "close";

/** A port the scan reports. */
interface ScanFinding {
  port: number;
  /** Service or process name. */
  name: string;
  match: ScanMatch;
}

/** A result row; `done` is set once an unexpected port was registered or its close planned. */
interface ScanRow extends ScanFinding {
  done?: ScanResolution;
}

/** Hosts of the host menu; the first one is selected at start. */
const SCAN_HOSTS: readonly string[] = ["app-01", "db-01", "edge-01", "mon-01"];

/** Demo results: ports the hosts listen on that the inventory does not know. */
const SCAN_EXTRA: Readonly<Partial<Record<string, readonly ScanFinding[]>>> = {
  "app-01": [
    { port: 5005, name: "java (debug agent)", match: "unexpected" },
    { port: 8081, name: "unknown", match: "unexpected" },
  ],
  "db-01": [{ port: 9187, name: "postgres_exporter", match: "unexpected" }],
  "edge-01": [{ port: 8080, name: "nginx (status page)", match: "unexpected" }],
  "mon-01": [],
};

/** Demo results: inventory ports nothing listens on. */
const SCAN_MISSING: Readonly<Partial<Record<string, readonly number[]>>> = { "mon-01": [3100] };

const MATCH_COLORS: Readonly<Record<ScanMatch, string>> = {
  ok: "var(--_ok)",
  missing: "var(--_warn)",
  unexpected: "var(--_bad)",
};

const MATCH_LABELS: Readonly<Record<ScanMatch, string>> = {
  ok: "Matches",
  missing: "Not listening",
  unexpected: "Unexpected",
};

const RESOLUTION_LABELS: Readonly<Record<ScanResolution, string>> = {
  reg: "Registered",
  close: "Close planned",
};

/** Sweep colour of a cell that holds a result. */
function matchPixel(palette: Palette, match: ScanMatch): RGB {
  if (match === "unexpected") return palette.bad;
  if (match === "missing") return palette.warn;
  return palette.accent;
}

/** One result row; `k` is the row's index in the scan, which the Register and Close buttons carry. */
function resultRow(r: ScanRow, k: number): string {
  const label = r.done ? RESOLUTION_LABELS[r.done] : MATCH_LABELS[r.match];
  const actions =
    r.match === "unexpected" && !r.done
      ? `<button class="btn" type="button" data-x="reg" data-k="${k}">Register</button>` +
        `<button class="btn dng" type="button" data-x="close" data-k="${k}">Close</button>`
      : "";
  const head = `<span class="port">${r.port}</span><span class="nm">${esc(r.name)}</span>`;
  return `<div class="r${r.done ? " gone" : ""}" role="listitem">${head}
        <span class="pill" style="--c:${MATCH_COLORS[r.match]}">${label}</span>
        <span class="acts">${actions}</span></div>`;
}

const STYLE = `
      :host { container-type: inline-size; }
      .card { padding: 14px; display: grid; gap: 12px; }
      .hd { justify-content: space-between; flex-wrap: wrap; } .tools { display: flex; gap: 8px; align-items: center; }
      .tools select { height: 30px; border-radius: 8px; border: 1px solid var(--_bd); background: var(--_bg); color: var(--_fg); padding: 0 8px; font-size: 12.5px; }
      canvas.fx { width: 100%; height: 22px; }
      .lst { display: grid; }
      .r { display: grid; grid-template-columns: 62px minmax(0, 1fr) auto auto; gap: 10px; align-items: center; padding: 7px 0; border-top: 1px solid var(--_bd); font-size: 12.5px; }
      .r .nm { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .r .acts { display: flex; gap: 4px; } .r .acts .btn { height: 26px; padding: 0 8px; font-size: 11.5px; }
      .r.gone { opacity: .4; }
      .sum { font-size: 12px; color: var(--_muted); } .sum b { color: var(--_fg); font-weight: 600; }
      .tools .btn[aria-disabled="true"] { opacity: .5; cursor: default; } .tools .btn[aria-disabled="true"]:active { transform: none; }
      @container (max-width: 440px) { .r { grid-template-columns: 54px minmax(0, 1fr) auto; } .r .acts { grid-column: 2 / -1; } }
      `;

const HOST_OPTIONS = SCAN_HOSTS.map((h) => `<option>${h}</option>`).join("");

const TEMPLATE = `<div class="card"><div class="hd"><div><span class="eb">Ports</span><div class="ti">Listening ports scan</div></div><div class="tools"><select aria-label="Host">${HOST_OPTIONS}</select><button class="btn pri" type="button">${icon("search")}Scan</button></div></div>
        <canvas class="fx" aria-hidden="true"></canvas><div class="sum" aria-live="polite">Compares the ports in the inventory with what the host is actually listening on.</div><div class="lst" role="list" tabindex="-1"></div></div>`;

/**
 * Scans a demo host and compares its listening ports with the inventory; unexpected ports can be registered or
 * closed.
 */
class SvPortScan extends Base {
  /** Start of the running or last scan in seconds; -1 before the first scan. */
  private scanStart = -1;
  /** Ports the sweep has passed so far. */
  private found: number[] = [];
  /** Results of the last scan in port order; null before a scan and after choosing another host. */
  private rows: ScanRow[] | null = null;
  /** A scan is running; Scan is `aria-disabled` (not `disabled`, so it keeps the focus) and ignores presses. */
  private scanning = false;

  constructor() {
    super(STYLE, TEMPLATE);
  }

  protected override init(): void {
    this.$(".btn").addEventListener("click", () => this.run());
    this.$("select").addEventListener("change", () => {
      this.rows = null;
      this.paint();
    });
    this.$(".lst").addEventListener("click", (e) => {
      const button = e.target instanceof Element ? e.target.closest<HTMLElement>("[data-x]") : null;
      if (!button) return;
      const row = this.rows?.[Number(button.dataset.k)];
      if (!row) return;
      const resolution: ScanResolution = button.dataset.x === "reg" ? "reg" : "close";
      const k = Number(button.dataset.k);
      const hadFocus = this.root.activeElement === button;
      row.done = resolution;
      this.paint();
      if (hadFocus) this.focusAfterResolve(k);
      this.emit<SvPortScanChangeDetail>("change", {
        action: resolution === "reg" ? "register-port" : "close-port",
        host: this.$<HTMLSelectElement>("select").value,
        port: row.port,
      });
    });
  }

  /** The resolved row lost its buttons: focus the next Register, else the previous one, else the list. */
  private focusAfterResolve(k: number): void {
    const open = this.$$<HTMLButtonElement>('[data-x="reg"]');
    const next = open.find((b) => Number(b.dataset.k) > k) ?? open.at(-1);
    (next ?? this.$<HTMLElement>(".lst")).focus();
  }

  /** Scans the host selected in the menu, as the Scan button does. Does nothing while a scan runs. */
  run(): void {
    if (this.scanning) return;
    const host = this.$<HTMLSelectElement>("select").value;
    const missing = SCAN_MISSING[host] ?? [];
    const expected = [...usedPorts(host)].map(
      ([port, s]): ScanFinding => ({ port, name: s.name, match: missing.includes(port) ? "missing" : "ok" }),
    );
    this.rows = [...expected, ...(SCAN_EXTRA[host] ?? [])]
      .sort((a, b) => a.port - b.port)
      .map(({ port, name, match }) => ({ port, name, match }));
    this.found = [];
    this.scanStart = performance.now() / 1000;
    this.scanning = true;
    this.$(".btn").setAttribute("aria-disabled", "true");
    if (this.$(".lst").contains(this.root.activeElement)) this.$(".lst").focus();
    this.$(".lst").innerHTML = "";
    this.$(".sum").textContent = `Scanning ${host}…`;
    this.kick();
  }

  /** Renders the summary and the rows the sweep has passed (all rows when no scan ran). */
  private paint(): void {
    const rows = this.rows ?? [];
    const matching = rows.filter((r) => r.match === "ok").length;
    const unexpected = rows.filter((r) => r.match === "unexpected" && !r.done).length;
    const missing = rows.filter((r) => r.match === "missing").length;
    if (this.rows) {
      this.$(".sum").innerHTML =
        `<b>${matching}</b> match · <b>${unexpected}</b> unexpected · <b>${missing}</b> expected but not listening`;
    }
    this.$(".lst").innerHTML = rows
      .filter((r) => this.found.includes(r.port) || this.scanStart < 0)
      .map((r) => resultRow(r, rows.indexOf(r)))
      .join("");
  }

  protected override frame(t: number): boolean {
    const canvas = this.$<FxCanvas>("canvas.fx");
    const g = canvas._g;
    if (!g) return false;
    const palette = this.P;
    const width = canvas._w ?? 0;
    const n = Math.max(32, Math.floor(width / 5));
    const cw = width / n;
    // sweep progress 0..1; past 1 the scan is over (2 before the first scan)
    const u = this.scanStart > 0 ? (t - this.scanStart) / (reduced() ? 0.05 : 2.2) : 2;
    const rows = this.rows ?? [];
    g.clearRect(0, 0, width, canvas._h ?? 0);
    // log scale: low ports get room
    const cellOf = (p: number): number => Math.min(n - 1, Math.floor((Math.log2(p + 1) / 16) * n));
    const hit = new Map(rows.map((r): [number, ScanRow] => [cellOf(r.port), r]));
    for (let k = 0; k < n; k++) {
      const x = k * cw;
      const front = u * n;
      const past = k < front;
      const near = Math.max(0, 1 - Math.abs(k - front) / 3);
      const r = hit.get(k);
      let c: RGB = palette.fg;
      let a = 0.1;
      if (u < 1 && near > 0) {
        c = mix(palette.accent, palette.shine, near * 0.6);
        a = 0.25 + near * 0.75;
      }
      if (r && past) {
        c = matchPixel(palette, r.match);
        a = 1;
      }
      for (let j = 0; j < 4; j++) {
        g.globalAlpha = a * (j === 0 || j === 3 ? 0.7 : 1);
        g.fillStyle = rgba(c);
        g.fillRect(Math.round(x + 1), 1 + j * 5.2, Math.max(2, cw - 2), 3.4);
      }
    }
    g.globalAlpha = 1;
    if (this.scanStart > 0 && u < 1) {
      const before = this.found.length;
      for (const r of rows) {
        if (cellOf(r.port) < u * n && !this.found.includes(r.port)) this.found.push(r.port);
      }
      // rows appear as the sweep passes them; a focused Register or Close keeps the focus
      if (this.found.length !== before) this.keepFocus(() => this.paint());
      return true;
    }
    if (this.scanStart > 0 && u >= 1 && this.scanning) {
      this.found = rows.map((r) => r.port);
      this.scanning = false;
      this.$(".btn").removeAttribute("aria-disabled");
      this.keepFocus(() => this.paint());
      this.emit<SvPortScanDetail>("scan", {
        host: this.$<HTMLSelectElement>("select").value,
        unexpected: rows.filter((r) => r.match === "unexpected").map((r) => r.port),
      });
    }
    return false;
  }
}

define("sv-port-scan", SvPortScan);

declare global {
  interface HTMLElementTagNameMap {
    "sv-port-scan": SvPortScan;
  }
}

export { SvPortScan };
