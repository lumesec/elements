/**
 * <sv-port-map> · Port space
 * LumeSec Elements · Service Map · https://elements.lumesec.ai/components/service-map/port-map
 *
 * A framework-free custom element. Importing this module registers the tag.
 * The React wrapper is ./sv-port-map.tsx.
 *
 * Demo data: The hosts and their occupied ports are the demo inventory (plus SSH on 22); nothing can be set.
 * It cannot show your own data yet; use it as a template and replace the invented data before it shows
 * anything real.
 */
import {
  Base,
  WELL_KNOWN,
  clamp,
  define,
  esc,
  mix,
  reduced,
  rgba,
  usedPorts,
  type FxCanvas,
  type RGB,
} from "@/lib/lumesec/service";

/** What occupies a port: the service record that listens on it, or `{ name: "SSH" }` for port 22. */
export interface SvPortMapOccupant {
  name: string;
}

/** Hosts of the host switch; the first one is selected at start. */
const HOSTS: readonly string[] = ["app-01", "db-01", "mon-01", "edge-01"];

/** Hosts that also run SSH on port 22, which the inventory does not list. */
const SSH_HOSTS: readonly string[] = ["app-01", "edge-01", "db-01", "mon-01"];

/** The grid: 16 rows of 64 cells. */
const COLUMNS = 64;
const ROWS = 16;
const LAST_CELL = COLUMNS * ROWS - 1;

/** Ports per cell. */
const PORTS_PER_CELL = 64;

/** System ports 0–1023 fill the first 16 cells. */
const SYSTEM_CELLS = 16;

/** First cell of the ephemeral range (port 49152), the start of the last four rows. */
const EPHEMERAL_CELL = 768;

/** Seconds a checked cell stays highlighted. */
const FLASH_SECONDS = 0.8;

/** Arrow keys move the cursor one cell, or one row. */
const CURSOR_STEPS: Readonly<Partial<Record<string, number>>> = {
  ArrowLeft: -1,
  ArrowRight: 1,
  ArrowUp: -COLUMNS,
  ArrowDown: COLUMNS,
};

/** Cell of a port (64 ports per cell). */
const cellOf = (port: number): number => port >> 6;

/** Resting opacity of a cell: the ephemeral range is faintest, system ports stand out a little. */
function restingAlpha(k: number): number {
  if (k >= EPHEMERAL_CELL) return 0.06;
  if (k < SYSTEM_CELLS) return 0.2;
  return 0.11;
}

/** Result line of the free-port check. */
function checkResult(p: number, hostId: string, occupant: SvPortMapOccupant | undefined): string {
  if (occupant) return `<b>${p}</b> is used by ${esc(occupant.name)} on ${hostId}`;
  const usual = WELL_KNOWN[p] ? ` · usually ${WELL_KNOWN[p]}` : "";
  const ephemeral = p >= 49152 ? " · ephemeral range, avoid for services" : "";
  return `<b>${p}</b> is free on ${hostId}${usual}${ephemeral}`;
}

const STYLE = `
      :host { container-type: inline-size; }
      .card { padding: 14px; display: grid; gap: 12px; }
      .hd { justify-content: space-between; flex-wrap: wrap; }
      .wrapc { position: relative; outline: none; border-radius: 8px; }
      .wrapc:focus-visible { box-shadow: 0 0 0 3px color-mix(in srgb, var(--_accent) 28%, transparent); }
      canvas.fx { width: 100%; height: 132px; cursor: crosshair; pointer-events: auto; }
      .zones { display: flex; gap: 14px; flex-wrap: wrap; font-size: 11px; color: var(--_muted); }
      .zones span { display: inline-flex; align-items: center; gap: 6px; } .zones i { width: 7px; height: 7px; background: var(--_fg); opacity: .2; } .zones i.o { background: var(--_accent); opacity: 1; } .zones i.e { opacity: .07; }
      .det { display: grid; grid-template-columns: auto 1fr; gap: 10px; align-items: center; font-size: 12.5px; min-height: 30px; }
      .det .mono { font-size: 12px; } .det .lst { display: flex; gap: 6px; flex-wrap: wrap; }
      .chk { display: flex; gap: 8px; align-items: center; }
      .chk input { width: 96px; height: 30px; border-radius: 7px; border: 1px solid var(--_bd); background: var(--_bg); color: var(--_fg); padding: 0 8px; font-family: var(--_mono); font-size: 12px; }
      .res { font-size: 12.5px; } .res b { font-weight: 600; }
      `;

const HOST_BUTTONS = HOSTS.map(
  (h, k) => `<button type="button" data-h="${h}" aria-pressed="${k === 0}">${h}</button>`,
).join("");

const TEMPLATE = `<div class="card"><div class="hd"><div><span class="eb">Ports</span><div class="ti">Port space</div></div><div class="seg" role="group" aria-label="Host">${HOST_BUTTONS}</div></div>
        <div class="wrapc" tabindex="0" role="application" aria-label="Port space, 1024 cells of 64 ports. Arrow keys move."><canvas class="fx"></canvas></div>
        <div class="zones" aria-hidden="true"><span><i class="o"></i>Occupied</span><span><i></i>System 0–1023 · first row start</span><span><i class="e"></i>Ephemeral 49152+ · last four rows</span><span>1 cell = 64 ports</span></div>
        <div class="det" aria-live="polite"></div>
        <div class="chk"><label class="sub" for="q">Is a port free?</label><input id="q" inputmode="numeric" placeholder="8080" aria-label="Port to check"><span class="res" aria-live="polite"></span></div></div>`;

/**
 * All 65,536 ports of a demo host as 1,024 cells of 64, with occupied cells lit and a field that checks whether a
 * port is free.
 */
class SvPortMap extends Base {
  /** Host id from the host switch. */
  private hostId = "app-01";
  /** Cell under the cursor, 0 to 1023; it starts on the cell of port 8080. */
  private cursor = 126;
  /** Start time in seconds of the highlight of each checked cell. */
  private readonly flashes = new Map<number, number>();

  constructor() {
    super(STYLE, TEMPLATE);
  }

  /** Occupied ports of the selected host, each mapped to the service record that uses it. Includes SSH on port 22. */
  get used(): Map<number, SvPortMapOccupant> {
    const used = new Map<number, SvPortMapOccupant>(usedPorts(this.hostId));
    if (SSH_HOSTS.includes(this.hostId)) used.set(22, { name: "SSH" });
    return used;
  }

  protected override init(): void {
    this.$(".seg").addEventListener("click", (e) => {
      const button = e.target instanceof Element ? e.target.closest<HTMLButtonElement>("button") : null;
      if (!button) return;
      this.hostId = button.dataset.h ?? "";
      this.$$(".seg button").forEach((x) => x.setAttribute("aria-pressed", String(x === button)));
      this.paint();
      this.kick();
    });
    const wrap = this.$(".wrapc");
    const canvas = this.$<FxCanvas>("canvas");
    const cellAt = (e: MouseEvent): number => {
      const r = canvas.getBoundingClientRect();
      const cw = r.width / COLUMNS;
      const ch = r.height / ROWS;
      const row = clamp(Math.floor((e.clientY - r.top) / ch), 0, ROWS - 1);
      const column = clamp(Math.floor((e.clientX - r.left) / cw), 0, COLUMNS - 1);
      return row * COLUMNS + column;
    };
    canvas.addEventListener("pointermove", (e) => {
      const k = cellAt(e);
      if (k !== this.cursor) {
        this.cursor = k;
        this.paint();
        this.kick();
      }
    });
    canvas.addEventListener("click", (e) => {
      this.cursor = cellAt(e);
      this.paint();
      this.kick();
      wrap.focus();
    });
    wrap.addEventListener("keydown", (e) => {
      const d = CURSOR_STEPS[e.key];
      if (d) {
        e.preventDefault();
        this.cursor = clamp(this.cursor + d, 0, LAST_CELL);
        this.paint();
        this.kick();
      }
    });
    const field = this.$<HTMLInputElement>(".chk input");
    field.addEventListener("input", () => this.checkPort(field.value));
    this.paint();
  }

  /** Free-port check: moves the cursor to the port's cell, highlights it and reports who uses the port. */
  private checkPort(text: string): void {
    const p = parseInt(text, 10);
    const result = this.$(".res");
    if (!(p >= 0 && p <= 65535)) {
      result.textContent = "";
      return;
    }
    const occupant = this.used.get(p);
    this.cursor = cellOf(p);
    this.flashes.set(this.cursor, performance.now() / 1000);
    this.paint();
    this.kick();
    result.innerHTML = checkResult(p, this.hostId, occupant);
  }

  /** Lists the port range and the occupants of the cell under the cursor. */
  private paint(): void {
    const lo = this.cursor * PORTS_PER_CELL;
    const hi = lo + PORTS_PER_CELL - 1;
    const inCell = [...this.used].filter(([p]) => p >= lo && p <= hi);
    const occupants = inCell.length
      ? inCell.map(([p, s]) => `<span class="port">${p}</span><span>${esc(s.name)}</span>`).join("")
      : `<span class="sub">free</span>`;
    this.$(".det").innerHTML = `<span class="mono">${lo}–${hi}</span><span class="lst">${occupants}</span>`;
  }

  protected override frame(t: number): boolean {
    const canvas = this.$<FxCanvas>("canvas.fx");
    const g = canvas._g;
    if (!g) return false;
    const palette = this.P;
    const width = canvas._w ?? 0;
    const height = canvas._h ?? 0;
    const cw = width / COLUMNS;
    const ch = height / ROWS;
    const s = Math.max(2, Math.min(cw, ch) * 0.52);
    const occupied = new Set([...this.used.keys()].map(cellOf));
    g.clearRect(0, 0, width, height);
    let live = false;
    for (let k = 0; k <= LAST_CELL; k++) {
      const x = (k % COLUMNS) * cw + (cw - s) / 2;
      const y = Math.floor(k / COLUMNS) * ch + (ch - s) / 2;
      let c: RGB = palette.fg;
      let a = restingAlpha(k);
      if (occupied.has(k)) {
        c = palette.accent;
        a = 1;
      }
      const flashedAt = this.flashes.get(k);
      if (flashedAt !== undefined) {
        const u = t - flashedAt;
        if (u < FLASH_SECONDS) {
          a = Math.max(a, 1 - u);
          c = mix(c, palette.shine, 1 - u / FLASH_SECONDS);
          live = true;
        } else {
          this.flashes.delete(k);
        }
      }
      g.globalAlpha = a;
      g.fillStyle = rgba(c);
      g.fillRect(Math.round(x), Math.round(y), s, s);
      if (k === this.cursor) {
        g.globalAlpha = 1;
        g.strokeStyle = rgba(palette.fg);
        g.lineWidth = 1.2;
        g.strokeRect(Math.round(x) - 2, Math.round(y) - 2, s + 4, s + 4);
      }
    }
    g.globalAlpha = 1;
    return live && !reduced();
  }
}

define("sv-port-map", SvPortMap);

declare global {
  interface HTMLElementTagNameMap {
    "sv-port-map": SvPortMap;
  }
}

export { SvPortMap };
