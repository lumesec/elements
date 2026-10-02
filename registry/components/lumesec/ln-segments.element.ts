/**
 * <ln-segments> · Segmentation
 * LumeSec Elements · Network · https://elements.lumesec.ai/components/network/segments
 *
 * A framework-free custom element. Importing this module registers the tag.
 * The React wrapper is ./ln-segments.tsx.
 *
 * Demo data: The six networks, the default policy and the traffic between them are invented and simulated;
 * nothing can be set. It cannot show your own data yet; use it as a template and replace the invented data
 * before it shows anything real.
 */
import {
  LnBase,
  Stream,
  clamp,
  define,
  esc,
  fmtInt,
  fmtRate,
  icon,
  rand,
  reduced,
  rel,
  rgba,
  samplePath,
  walk,
  type FxCanvas,
} from "@/lib/lumesec/network";

/** Policy for connections that one network opens to another. */
export type SegmentPolicy = "allow" | "limit" | "block";

/** Detail of the `change` event. */
export interface SegmentChangeDetail {
  /** Source network (row). */
  from: string;
  /** Destination network (column). */
  to: string;
  policy: SegmentPolicy;
}

/** Events fired by `<ln-segments>`. */
export interface LnSegmentsEventMap {
  /** Fires when a cell's policy changes. `from` is the source network (row) and `to` the destination (column). */
  change: CustomEvent<SegmentChangeDetail>;
}

/** A matrix cell: a policy, or `self` on the diagonal (a network to itself). */
type CellPolicy = SegmentPolicy | "self";

/** A cell position as row (source) and column (destination). */
type Cell = [row: number, col: number];

interface Segment {
  name: string;
  /** Short name for narrow layouts; defaults to `name`. */
  short?: string;
  vlan: number;
}

const SEGS: readonly Segment[] = [
  { name: "Management", short: "Mgmt", vlan: 1 },
  { name: "Staff", vlan: 10 },
  { name: "AIOP", vlan: 20 },
  { name: "Cameras", vlan: 30 },
  { name: "IoT", vlan: 50 },
  { name: "Guest", vlan: 60 },
];

// row = source, column = destination
const SEG_POL: readonly (readonly CellPolicy[])[] = [
  ["self", "allow", "allow", "allow", "allow", "allow"],
  ["block", "self", "allow", "limit", "block", "block"],
  ["block", "block", "self", "block", "block", "block"],
  ["block", "block", "allow", "self", "block", "block"],
  ["block", "block", "block", "block", "self", "block"],
  ["block", "block", "block", "block", "block", "self"],
];

// demand between segments in Mb/s (what would flow if everything were allowed)
const SEG_RATE: readonly (readonly number[])[] = [
  [0, 1.2, 2.4, 0.8, 0.4, 0.2],
  [0.6, 0, 48, 18, 0.9, 0.3],
  [0.4, 2.1, 0, 0.6, 0.2, 0.1],
  [0.2, 0.3, 36, 0, 0.1, 0.1],
  [0.5, 0.4, 0.3, 0.2, 0, 0.2],
  [0.3, 0.8, 0.4, 0.2, 0.3, 0],
];

const POL_LABEL: Record<SegmentPolicy, string> = { allow: "Allow", limit: "Limit", block: "Block" };

const POL_NEXT: Record<SegmentPolicy, SegmentPolicy> = { allow: "limit", limit: "block", block: "allow" };

/** Row and column steps per arrow key. */
const ARROW_STEPS: Partial<Record<string, Cell>> = {
  ArrowLeft: [0, -1],
  ArrowRight: [0, 1],
  ArrowUp: [-1, 0],
  ArrowDown: [1, 0],
};

const LAST = SEGS.length - 1;

const shortName = (segment: Segment): string => segment.short || segment.name;

/**
 * Inter-VLAN policy matrix: select a cell to see its traffic, select it again to cycle Allow, Limit and Block;
 * blocked traffic stops at the gate.
 */
class LnSegments extends LnBase {
  private readonly policies: CellPolicy[][] = SEG_POL.map((row) => row.slice());
  private rates: number[][] = SEG_RATE.map((row) => row.slice());
  private selected: Cell = [1, 2];
  private readonly stream = new Stream();
  /** Opacity of the red flash around the gate when blocked traffic arrives. */
  private dropFlash = 0;
  /** Blocked connection attempts per minute for the selected cell. */
  private attempts = 0;

  constructor() {
    super(
      `
      :host { container-type: inline-size; }
      .card { padding: 14px; display: grid; gap: 14px; }
      .hd { justify-content: space-between; flex-wrap: wrap; align-items: flex-end; }
      .mx { display: grid; grid-template-columns: 96px repeat(6, minmax(0, 1fr)); gap: 4px; }
      .ch2 { font-size: 11.5px; font-weight: 600; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .ch2 small { display: block; font-family: var(--_mono); font-size: 10px; font-weight: 400; color: var(--_fg3); font-variant-numeric: tabular-nums; }
      .col { text-align: center; padding-bottom: 2px; }
      .rw .st { display: none; }
      .rw { display: flex; flex-direction: column; justify-content: center; }
      .c { height: 34px; border-radius: 7px; border: 1px solid transparent; font-size: 11.5px; font-weight: 500; display: flex; align-items: center; justify-content: center; gap: 5px; min-width: 0; padding: 0 4px; transition: background-color .15s, border-color .15s, color .15s; }
      .c::before { content: ''; width: 6px; height: 6px; border-radius: 50%; background: currentColor; flex: none; }
      .c.allow { background: color-mix(in srgb, var(--_ok) 11%, transparent); color: var(--_ok); }
      .c.limit { background: color-mix(in srgb, var(--_warn) 12%, transparent); color: var(--_warn); }
      .c.block { background: color-mix(in srgb, var(--_fg) 5%, transparent); color: var(--_fg3); }
      .c.self { background: none; border: 1px dashed var(--_bd); color: var(--_fg4); cursor: default; }
      .c.self::before { display: none; }
      .c:not(.self):hover { border-color: var(--_bd2); }
      .c.on { border-color: var(--_fg); }
      .lane { position: relative; height: 54px; display: grid; grid-template-columns: auto 1fr auto 1fr auto; align-items: center; }
      .lane canvas.fx { position: absolute; inset: 0; width: 100%; height: 100%; }
      .chip { position: relative; font-size: 12px; font-weight: 600; padding: 6px 10px; border: 1px solid var(--_bd); border-radius: 8px; background: var(--_bg); white-space: nowrap; }
      .chip small { font-family: var(--_mono); font-weight: 400; color: var(--_fg3); margin-left: 4px; }
      .gate { position: relative; width: 34px; height: 34px; border-radius: 9px; border: 1px solid var(--_bd); background: var(--_bg); display: grid; place-items: center; color: var(--_fg2); }
      .gate svg { width: 18px; height: 18px; }
      .info { font-size: 12px; color: var(--_fg3); min-height: 1.4em; font-variant-numeric: tabular-nums; }
      .info b { color: var(--_fg); font-weight: 600; }
      @container (max-width: 470px) {
        .mx { grid-template-columns: 64px repeat(6, minmax(0, 1fr)); gap: 3px; }
        .c { font-size: 0; gap: 0; } .c::before { width: 8px; height: 8px; }
        .ch2 { font-size: 10.5px; } .ch2.col small { display: none; } .rw .lf { display: none; } .rw .st { display: inline; }
        .chip small { display: none; }
      }
      `,
      `<div class="card"><div class="hd"><div><span class="eb">Segmentation</span><div class="ti">Inter-VLAN policy</div></div><span class="sub">Row opens connections to column</span></div>
        <div class="mx" role="grid" aria-label="Inter-VLAN policy. Arrow keys move, Enter changes the policy."></div>
        <div class="lane"><canvas class="fx" aria-hidden="true"></canvas><span class="chip a"></span><span></span><span class="gate" title="Policy gate">${icon("firewall")}</span><span></span><span class="chip b"></span></div>
        <div class="info" aria-live="polite"></div></div>`,
    );
  }

  protected override init(): void {
    const matrix = this.$(".mx");
    const columnHeaders = SEGS.map(
      (segment) =>
        `<span class="ch2 col" role="columnheader" title="${esc(segment.name)}">${esc(shortName(segment))}<small>VLAN ${segment.vlan}</small></span>`,
    ).join("");
    const rows = SEGS.map((segment, row) => {
      const header = `<span class="ch2 rw" role="rowheader"><span class="lf">${esc(segment.name)}</span><span class="st">${esc(shortName(segment))}</span><small>VLAN ${segment.vlan}</small></span>`;
      const cells = SEGS.map(
        (_, col) =>
          `<button class="c" type="button" role="gridcell" data-i="${row}" data-j="${col}" tabindex="-1"></button>`,
      ).join("");
      return header + cells;
    }).join("");
    matrix.innerHTML = `<span></span>${columnHeaders}${rows}`;

    matrix.addEventListener("click", (event) => {
      const cell = event.target instanceof Element ? event.target.closest<HTMLButtonElement>(".c") : null;
      if (!cell) return;
      const row = Number(cell.dataset.i);
      const col = Number(cell.dataset.j);
      if (row === col) return;
      if (this.selected[0] === row && this.selected[1] === col) this.cycle();
      else this.pick(row, col);
    });

    matrix.addEventListener("keydown", (event) => {
      const step = ARROW_STEPS[event.key];
      if (step) {
        event.preventDefault();
        let [row, col] = this.selected;
        row = clamp(row + step[0], 0, LAST);
        col = clamp(col + step[1], 0, LAST);
        // skip the diagonal; at the edge of the matrix stay on the current cell
        if (row === col) {
          const nextRow = clamp(row + step[0], 0, LAST);
          const nextCol = clamp(col + step[1], 0, LAST);
          if (nextRow !== nextCol) {
            row = nextRow;
            col = nextCol;
          } else {
            [row, col] = this.selected;
          }
        }
        this.pick(row, col, true);
      } else if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        this.cycle();
      }
    });

    this.paint();

    this.every(1000, () => {
      this.rates = this.rates.map((rowRates, row) =>
        rowRates.map((rate, col) => (row === col ? 0 : walk(rate, SEG_RATE[row][col], 0.12))),
      );
      const [row, col] = this.selected;
      this.attempts = Math.round(this.rates[row][col] * 60 + rand(0, 6));
      this.paintInfo();
    });
  }

  private pick(row: number, col: number, focus = false): void {
    this.selected = [row, col];
    this.stream.ps = [];
    this.paint();
    if (focus) this.$<HTMLButtonElement>(`.c[data-i="${row}"][data-j="${col}"]`).focus();
  }

  private cycle(): void {
    const [row, col] = this.selected;
    const policy = this.policies[row][col];
    if (policy === "self") return;
    const next = POL_NEXT[policy];
    this.policies[row][col] = next;
    // keep only the downstream particles
    this.stream.ps = this.stream.ps.filter((particle) => particle.k === 0);
    this.paint();
    this.emit<SegmentChangeDetail>("change", { from: SEGS[row].name, to: SEGS[col].name, policy: next });
  }

  private paint(): void {
    const [selectedRow, selectedCol] = this.selected;
    for (const cell of this.$$<HTMLButtonElement>(".c")) {
      const row = Number(cell.dataset.i);
      const col = Number(cell.dataset.j);
      const policy = this.policies[row][col];
      const on = row === selectedRow && col === selectedCol;
      cell.className = `c ${policy}${on ? " on" : ""}`;
      cell.textContent = policy === "self" ? "—" : POL_LABEL[policy];
      cell.tabIndex = on ? 0 : -1;
      const label =
        policy === "self"
          ? `${SEGS[row].name} to itself`
          : `${SEGS[row].name} to ${SEGS[col].name}: ${POL_LABEL[policy]}`;
      cell.setAttribute("aria-label", label);
      cell.setAttribute("aria-selected", String(on));
    }
    const source = SEGS[selectedRow];
    const destination = SEGS[selectedCol];
    this.$(".chip.a").innerHTML = `${esc(source.name)}<small>VLAN ${source.vlan}</small>`;
    this.$(".chip.b").innerHTML = `${esc(destination.name)}<small>VLAN ${destination.vlan}</small>`;
    this.attempts = Math.round(this.rates[selectedRow][selectedCol] * 60);
    this.paintInfo();
    this.kick();
  }

  private paintInfo(): void {
    const [row, col] = this.selected;
    const policy = this.policies[row][col];
    const rate = this.rates[row][col];
    const prefix = `<b>${esc(SEGS[row].name)} → ${esc(SEGS[col].name)}</b>`;
    let text: string;
    if (policy === "allow") text = `${prefix} · Allowed · ${fmtRate(rate)} now`;
    else if (policy === "limit") text = `${prefix} · Limited to 10 Mb/s · demand ${fmtRate(rate)}`;
    else text = `${prefix} · Blocked · ${fmtInt(this.attempts)} attempts/min dropped`;
    this.$(".info").innerHTML = text;
  }

  protected override frame(_t: number, dt: number): boolean {
    const canvas = this.$<FxCanvas>("canvas.fx");
    const g = canvas._g;
    if (!g) return false;
    const width = canvas._w ?? 0;
    const height = canvas._h ?? 0;
    const palette = this.P;
    const [row, col] = this.selected;
    const policy = this.policies[row][col];
    const rate = this.rates[row][col];
    const a = rel(this.$(".chip.a"), canvas);
    const b = rel(this.$(".chip.b"), canvas);
    const gate = rel(this.$(".gate"), canvas);
    const y = height / 2;
    g.clearRect(0, 0, width, height);
    const full = samplePath([[a.r, y], [b.l, y]], 2);
    const half = samplePath([[a.r, y], [gate.l - 2, y]], 2);

    g.save();
    g.strokeStyle = rgba(palette.bd2);
    g.lineWidth = 1.5;
    g.beginPath();
    g.moveTo(a.r, y);
    g.lineTo(gate.l, y);
    g.stroke();
    if (policy === "block") g.setLineDash([3, 4]);
    g.beginPath();
    g.moveTo(gate.r, y);
    g.lineTo(b.l, y);
    g.stroke();
    g.restore();

    if (policy === "block") {
      // flash the gate when a particle reaches it this frame
      if (this.stream.ps.some((particle) => particle.d >= half.len - particle.v * dt)) this.dropFlash = 1;
      this.stream.step(dt, half, rate, 0, 60);
      this.stream.draw(g, palette, half, this.dpr, 1, 0);
      this.dropFlash = Math.max(0, this.dropFlash - dt * 2.2);
      if (this.dropFlash > 0) {
        g.save();
        g.globalAlpha = this.dropFlash * 0.9;
        g.strokeStyle = rgba(palette.bad);
        g.lineWidth = 1.5;
        g.beginPath();
        g.roundRect(gate.x - 3, gate.y - 3, gate.w + 6, gate.h + 6, 11);
        g.stroke();
        g.restore();
      }
    } else {
      const flow = policy === "limit" ? Math.min(rate, 10) : rate;
      this.stream.step(dt, full, flow, flow * 0.35, 70);
      this.stream.draw(g, palette, full, this.dpr, 1, 2.2);
    }
    return !reduced();
  }
}

define("ln-segments", LnSegments);

declare global {
  interface HTMLElementTagNameMap {
    "ln-segments": LnSegments;
  }
}

export { LnSegments };
