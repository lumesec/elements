/**
 * <sv-trace> · Trace
 * LumeSec Elements · Service Map · https://elements.lumesec.ai/components/service-map/trace
 *
 * A framework-free custom element. Importing this module registers the tag.
 * The React wrapper is ./sv-trace.tsx.
 *
 * Demo data: The two traces and their spans are hard-coded; nothing can be set. It cannot show your own data
 * yet; use it as a template and replace the invented data before it shows anything real.
 */
import { Base, clamp, define, esc, hostOf, icon, reduced, svcOf, type Service } from "@/lib/lumesec/service";

/** Detail of `select`. */
export interface SvTraceSelectDetail {
  /** Service id of the clicked span; the same id can occur more than once in a trace. */
  span: string;
}

/** Detail of `replay`. */
export interface SvTraceReplayDetail {
  /** Label of the replayed trace, for example `GET api.lumesec.local/v1/projects`. */
  trace: string;
}

/** Events fired by `<sv-trace>`. */
export interface SvTraceEventMap {
  /** A span row was clicked. */
  select: CustomEvent<SvTraceSelectDetail>;
  /** A replay finished. */
  replay: CustomEvent<SvTraceReplayDetail>;
}

/** The traces of the switch: Projects and Inference. */
type TraceKey = "list" | "infer";

/** Part of the request handled by one service, in ms from the start of the trace. */
interface Span {
  /** Service id. */
  service: string;
  start: number;
  end: number;
  note: string;
}

interface Trace {
  label: string;
  /** Duration in ms. */
  total: number;
  spans: readonly Span[];
}

const TRACES: Readonly<Record<TraceKey, Trace>> = {
  list: {
    label: "GET api.lumesec.local/v1/projects",
    total: 46,
    spans: [
      { service: "proxy", start: 0, end: 46, note: "route to app-02 · least connections" },
      { service: "api-2", start: 3, end: 44, note: "200 OK" },
      { service: "idp", start: 5, end: 12, note: "token introspection" },
      { service: "redis", start: 13, end: 14, note: "cache miss" },
      { service: "pgb", start: 15, end: 37, note: "pool checkout 0.4 ms" },
      { service: "pg", start: 16, end: 36, note: "SELECT … 18 rows" },
      { service: "redis", start: 38, end: 39, note: "cache set" },
    ],
  },
  infer: {
    label: "POST api.lumesec.local/v1/infer",
    total: 1340,
    spans: [
      { service: "proxy", start: 0, end: 1340, note: "route to app-01 · round robin" },
      { service: "api-1", start: 4, end: 1336, note: "200 OK · streamed" },
      { service: "idp", start: 6, end: 14, note: "token introspection" },
      { service: "pgb", start: 16, end: 24, note: "policy lookup" },
      { service: "pg", start: 17, end: 23, note: "SELECT policy" },
      { service: "infer", start: 30, end: 1320, note: "412 tokens out" },
      { service: "pgb", start: 1322, end: 1332, note: "audit write" },
    ],
  },
};

/** Call depth per service, for the indentation; other services are at depth 2. */
const DEPTH: Readonly<Partial<Record<string, number>>> = { proxy: 0, "api-1": 1, "api-2": 1, pg: 3 };

const isTraceKey = (key: string | undefined): key is TraceKey => key === "list" || key === "infer";

/** A duration in ms as `46 ms`, or in seconds (`1.34 s`) from one second on or when `seconds` is set. */
const fmtMs = (ms: number, seconds = ms >= 1000): string => (seconds ? `${(ms / 1000).toFixed(2)} s` : `${ms} ms`);

/** The service of a span; an id missing from the demo data shows as itself. */
const spanService = (id: string): Service => svcOf(id) ?? { id, host: "", name: id, type: "api", ports: [] };

function spanRow(trace: Trace, span: Span, k: number, selected: number): string {
  const s = spanService(span.service);
  const left = (span.start / trace.total) * 100;
  const width = ((span.end - span.start) / trace.total) * 100;
  const depth = DEPTH[span.service] ?? 2;
  const bar = `<span class="sp" style="left:${left}%;width:${width}%"><i style="width:100%"></i></span>`;
  return (
    `<button class="row" type="button" data-k="${k}" aria-pressed="${k === selected}" style="--d:${depth}">` +
    `<span class="nm"><span class="ic">${icon(s.type)}</span><span class="tx">${esc(s.name)}</span></span>` +
    `<span class="track">${bar}</span></button>`
  );
}

const STYLE = `
      :host { container-type: inline-size; }
      .card { padding: 14px; display: grid; gap: 10px; }
      .hd { justify-content: space-between; flex-wrap: wrap; }
      .wf { position: relative; display: grid; gap: 3px; }
      .row { display: grid; grid-template-columns: 128px minmax(0, 1fr); gap: 10px; align-items: center; height: 26px; border: 0; background: none; padding: 0; text-align: left; font-size: 12px; border-radius: 6px; }
      .row:hover { background: color-mix(in srgb, var(--_raised) 70%, transparent); } .row[aria-pressed="true"] { background: var(--_raised); }
      .row .nm { display: flex; align-items: center; gap: 6px; min-width: 0; padding-left: calc(6px + var(--d, 0) * var(--indent, 10px)); white-space: nowrap; overflow: hidden; } .row .ic { width: 13px; height: 13px; }
      .row .tx { min-width: 0; overflow: hidden; text-overflow: ellipsis; }
      .track { position: relative; height: 12px; }
      .sp { position: absolute; top: 0; bottom: 0; border-radius: 3px; background: color-mix(in srgb, var(--_fg2) 26%, transparent); overflow: hidden; min-width: 2px; }
      .sp i { position: absolute; inset: 0 auto 0 0; width: 0; background: var(--_fg2); }
      .row.live .sp i { background: var(--_accent); }
      .axis { display: grid; grid-template-columns: 128px minmax(0, 1fr); gap: 10px; font-family: var(--_mono); font-size: 10.5px; color: var(--_muted); } .axis div { display: flex; justify-content: space-between; }
      .cur { position: absolute; top: 0; bottom: 0; width: 1px; background: var(--_accent); pointer-events: none; display: none; }
      .det { font-size: 12.5px; min-height: 1.5em; color: var(--_muted); } .det b { color: var(--_fg); font-weight: 600; } .det .mono { color: var(--_fg2); }
      @container (max-width: 440px) { .row, .axis { grid-template-columns: 112px minmax(0, 1fr); } .row { --indent: 7px; } }
      `;

const TEMPLATE = `<div class="card"><div class="hd"><div><span class="eb">Requests</span><div class="ti">Trace</div></div><div style="display:flex;gap:6px"><div class="seg" role="group" aria-label="Trace"><button type="button" data-t="list" aria-pressed="true">Projects</button><button type="button" data-t="infer" aria-pressed="false">Inference</button></div><button class="btn" type="button" data-a="play">${icon("play")}Replay</button></div></div>
        <div class="sub lab mono"></div><div class="wf" role="list"><span class="cur"></span></div><div class="axis" aria-hidden="true"><span></span><div><span>0</span><span class="mid"></span><span class="end"></span></div></div><div class="det" aria-live="polite"></div></div>`;

/**
 * Waterfall of one request across demo services. Replay sweeps a cursor through time and lights each span while it
 * runs.
 */
class SvTrace extends Base {
  private traceKey: TraceKey = "list";
  /** Index of the selected span. */
  private selected = 1;
  /** Start of the running replay in seconds (frame time), or -1. */
  private replayStart = -1;

  constructor() {
    super(STYLE, TEMPLATE);
  }

  protected override init(): void {
    this.$(".seg").addEventListener("click", (e) => {
      const button = e.target instanceof Element ? e.target.closest<HTMLButtonElement>("button") : null;
      if (!button) return;
      const key = button.dataset.t;
      if (!isTraceKey(key)) return;
      this.traceKey = key;
      this.$$(".seg button").forEach((x) => x.setAttribute("aria-pressed", String(x === button)));
      this.selected = 1;
      this.replayStart = -1;
      this.paint();
    });
    this.$(".wf").addEventListener("click", (e) => {
      const row = e.target instanceof Element ? e.target.closest<HTMLButtonElement>(".row") : null;
      if (!row) return;
      this.selected = Number(row.dataset.k);
      this.paintSelection();
      this.emit<SvTraceSelectDetail>("select", { span: TRACES[this.traceKey].spans[this.selected].service });
    });
    this.$('[data-a="play"]').addEventListener("click", () => {
      this.replayStart = performance.now() / 1000;
      this.kick();
    });
    this.paint();
  }

  private paint(): void {
    const trace = TRACES[this.traceKey];
    this.$(".lab").textContent = `${trace.label} · ${fmtMs(trace.total)} · ${trace.spans.length} spans`;
    this.$$(".row").forEach((row) => row.remove());
    const rows = trace.spans.map((span, k) => spanRow(trace, span, k, this.selected)).join("");
    this.$(".wf").insertAdjacentHTML("beforeend", rows);
    this.$(".mid").textContent = fmtMs(trace.total / 2, trace.total >= 1000);
    this.$(".end").textContent = fmtMs(trace.total);
    this.paintSelection();
  }

  private paintSelection(): void {
    const span = TRACES[this.traceKey].spans[this.selected];
    const s = spanService(span.service);
    const h = hostOf(s.host);
    this.$$(".row").forEach((row) => row.setAttribute("aria-pressed", String(Number(row.dataset.k) === this.selected)));
    this.$(".det").innerHTML =
      `<b>${esc(s.name)}</b> on <span class="mono">${h?.name ?? ""}:${s.ports[0]?.p ?? ""}</span> · ` +
      `${fmtMs(span.end - span.start)} · starts at ${span.start} ms · ${esc(span.note)}`;
  }

  protected override frame(t: number): boolean {
    if (this.replayStart < 0) return false;
    const trace = TRACES[this.traceKey];
    const duration = reduced() ? 0.01 : 2.4;
    const u = clamp((t - this.replayStart) / duration, 0, 1);
    const now = u * trace.total;
    const cursor = this.$(".cur");
    const track = this.root.querySelector<HTMLElement>(".track");
    if (track) {
      const waterfall = this.$(".wf").getBoundingClientRect();
      const r = track.getBoundingClientRect();
      cursor.style.display = u < 1 ? "block" : "none";
      cursor.style.left = `${r.left - waterfall.left + u * r.width}px`;
    }
    for (const row of this.$$(".row")) {
      const span = trace.spans[Number(row.dataset.k)];
      const f = clamp((now - span.start) / Math.max(1, span.end - span.start), 0, 1);
      const bar = row.querySelector<HTMLElement>(".sp i");
      if (bar) bar.style.width = `${f * 100}%`;
      row.classList.toggle("live", u < 1 && now >= span.start && now <= span.end);
    }
    if (u >= 1) {
      this.replayStart = -1;
      this.$$(".row").forEach((row) => row.classList.remove("live"));
      this.emit<SvTraceReplayDetail>("replay", { trace: trace.label });
      return false;
    }
    return true;
  }
}

define("sv-trace", SvTrace);

declare global {
  interface HTMLElementTagNameMap {
    "sv-trace": SvTrace;
  }
}

export { SvTrace };
