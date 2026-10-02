/**
 * <sv-map> · Service map
 * LumeSec Elements · Service Map · https://elements.lumesec.ai/components/service-map/map
 *
 * A framework-free custom element. Importing this module registers the tag.
 * The React wrapper is ./sv-map.tsx.
 *
 * Demo data: Hosts, services, links and routes are the demo inventory and the request rates are simulated;
 * only the title (`label`) can be set. It cannot show your own data yet; use it as a template and replace the
 * invented data before it shows anything real.
 */
import {
  Base,
  INFRA,
  SVC_TEMPLATES,
  Stream,
  WELL_KNOWN,
  along,
  clamp,
  define,
  esc,
  exposure,
  exposureColor,
  flowOf,
  fmtRps,
  icon,
  lerp,
  mix,
  nextFree,
  reduced,
  rgba,
  samplePath,
  statusColor,
  statusLabel,
  svcLabel,
  usedPorts,
  walk,
  type ControlPoints,
  type EdgeKind,
  type FxCanvas,
  type Host,
  type HostKind,
  type Palette,
  type PathPoint,
  type Point,
  type RGB,
  type SampledPath,
  type Service,
  type ServiceStatus,
} from "@/lib/lumesec/service";

/** A service (`svc`, a service id such as `api-1`) or a host (`host`, a host id such as `db-01`). */
export type SvMapSelection = { svc: string; host?: never } | { host: string; svc?: never };

/** Detail of `follow`. */
export interface SvMapFollowDetail {
  /** Host plus path of the route, for example `api.lumesec.local/v1/infer`. */
  route: string;
  /** Ids of the upstreams and every service they depend on. */
  services: string[];
}

/** Detail of `change`: a service added or removed, or a dependency drawn. `sv-shell` queues these. */
export type SvMapChangeDetail =
  | { action: "add-service"; host: string; service: string; port: number }
  | { action: "remove-service"; service: string; host: string }
  | { action: "add-dependency"; from: string; to: string; port: number };

/** Detail of `move`: the new world position of a host card in pixels. */
export interface SvMapMoveDetail {
  host: string;
  x: number;
  y: number;
}

/** Events fired by `<sv-map>`. */
export interface SvMapEventMap {
  /** A service row or host card was selected by click, Enter or Space, or from the inspector. */
  select: CustomEvent<SvMapSelection>;
  /** A route was chosen in the Follow menu (or with `follow()`). */
  follow: CustomEvent<SvMapFollowDetail>;
  /** The plan changed. */
  change: CustomEvent<SvMapChangeDetail>;
  /** A host card was dragged with the pointer. Keyboard moves do not fire it. */
  move: CustomEvent<SvMapMoveDetail>;
}

/** A service on the map; services added in the inspector stay `planned` until `applyPlanned()`. */
interface MapService extends Service {
  status: ServiceStatus;
}

/** A host card: the host data, its card element and its position in world pixels. */
interface MapHost extends Host {
  el: HTMLDivElement;
  tx: number;
  ty: number;
}

/** A link between two services, with its live rate, traffic particles and rate chip. */
interface MapEdge {
  /** Consumer service id. */
  a: string;
  /** Provider service id. */
  b: string;
  port: number;
  kind: EdgeKind;
  /** Base rate in req/s the live rate walks around. */
  base: number;
  /** Current rate in req/s. */
  cur: number;
  stream: Stream;
  chip: HTMLSpanElement;
  /** Path in world pixels; null while an end has no row. */
  path: SampledPath | null;
}

/** Pan and zoom: world point `(x, y)` is drawn at `(x * s + ox, y * s + oy)`. */
interface View {
  s: number;
  ox: number;
  oy: number;
}

/** Where links attach to a service row, in world pixels. */
interface Anchor {
  /** Left edge of the row. */
  l: Point;
  /** Right edge of the row. */
  r: Point;
  /** Horizontal centre of the host card. */
  cx: number;
  /** Host id. */
  host: string;
}

/** Dragging the background pans the view. */
interface PanDrag {
  kind: "pan";
  sx: number;
  sy: number;
  ox: number;
  oy: number;
  moved: boolean;
}

/** Dragging a host card moves it; a press without movement selects the row or host. */
interface HostDrag {
  kind: "host";
  host: MapHost;
  /** Service id of the pressed row. */
  row: string | undefined;
  sx: number;
  sy: number;
  x0: number;
  y0: number;
  moved: boolean;
}

type Drag = PanDrag | HostDrag;

/** A dependency being drawn from a service handle (Edit mode); `x`, `y` is the pointer in stage pixels. */
interface LinkDraft {
  from: string;
  x: number;
  y: number;
}

/** Follow menu: route id and label; the empty id clears the highlight. */
const FOLLOW: readonly (readonly [routeId: string, label: string])[] = [
  ["", "Follow a request…"],
  ["r1", "api.lumesec.local /"],
  ["r6", "api.lumesec.local /v1/infer"],
  ["r2", "admin.lumesec.local"],
  ["r3", "id.lumesec.local"],
  ["r4", "grafana.lumesec.local"],
  ["r5", "s3.lumesec.local"],
];

const EDGE_KINDS: readonly EdgeKind[] = ["route", "dep", "scrape"];

const KIND_LABELS: Readonly<Record<HostKind, string>> = {
  physical: "Physical",
  vm: "VM",
  container: "Containers",
  external: "External",
};

/** Arrow keys on a host header move the card one step in this direction. */
const ARROW_STEPS: Readonly<Partial<Record<string, Point>>> = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
};

/** Stage width the open inspector covers in wide layouts. */
const INSPECTOR_SPACE = 312;

/** Zoom factor of one zoom button press or `+` / `-` key. */
const ZOOM_STEP = 1.2;

const hostIcon = (h: Pick<Host, "kind">): string => icon(h.kind === "external" ? "internet" : h.kind);

/** Cubic from `a` to `b`, with the control points pulled `da` and `db` px sideways. */
const cubic = (a: Point, b: Point, da: number, db: number): ControlPoints => [
  a,
  [a[0] + da, a[1]],
  [b[0] + db, b[1]],
  b,
];

const TEMPLATE_OPTIONS = SVC_TEMPLATES.map((q, k) => `<option value="${k}">${esc(q.n)} · ${q.p}</option>`).join("");

/** The add-a-service form of the host inspector, preset to the first template. */
function addServiceForm(h: Host): string {
  const first = SVC_TEMPLATES[0];
  const bindOptions =
    `<option value="${esc(h.ip)}">${esc(h.ip)} · internal</option>` +
    `<option value="127.0.0.1">127.0.0.1 · this host only</option>` +
    `<option value="0.0.0.0">0.0.0.0 · all interfaces</option>`;
  return `<form class="add" novalidate><div class="h3 full" style="margin:0">Add a service</div>
            <label class="fld full">Template<select name="tpl">${TEMPLATE_OPTIONS}</select></label>
            <label class="fld">Name<input name="nm" value="${esc(first.n)}" maxlength="28"></label>
            <label class="fld">Port<input class="mono" name="port" inputmode="numeric" value="${first.p}"></label>
            <label class="fld full">Listen on<select name="bind">${bindOptions}</select></label>
            <div class="err full" aria-live="assertive"></div><button class="btn pri full" type="submit">${icon("plus")}Add to ${esc(h.name)}</button></form>`;
}

const STYLE = `
      :host { container-type: inline-size; }
      .wrap { border: 1px solid var(--_bd); border-radius: 14px; background: var(--_bg); overflow: hidden; }
      :host([fill]) { height: 100%; } :host([fill]) .wrap { height: 100%; display: flex; flex-direction: column; } :host([fill]) .stage { flex: 1; height: auto; min-height: 360px; }
      .tbar { display: flex; align-items: center; gap: 10px 14px; padding: 10px 12px; border-bottom: 1px solid var(--_bd); flex-wrap: wrap; }
      .lt { display: grid; gap: 2px; min-width: 0; }
      .tot { display: flex; gap: 12px; font-family: var(--_mono); font-size: 11.5px; color: var(--_fg2); font-variant-numeric: tabular-nums; flex-wrap: wrap; }
      .tot b { font-weight: 500; color: var(--_fg); }
      .tools { margin-left: auto; display: flex; gap: 6px; align-items: center; flex-wrap: wrap; }
      .tools select { height: 30px; border-radius: 8px; border: 1px solid var(--_bd); background: var(--_bg); color: var(--_fg); font-size: 12.5px; padding: 0 8px; max-width: 220px; }
      .zoom { display: inline-flex; align-items: center; border: 1px solid var(--_bd); border-radius: 8px; overflow: hidden; }
      .zoom button { border: 0; background: var(--_bg); width: 30px; height: 28px; display: grid; place-items: center; color: var(--_fg2); }
      .zoom button:hover { background: var(--_raised); color: var(--_fg); }
      .zoom button svg { width: 14px; height: 14px; }
      .zoom span { min-width: 44px; text-align: center; font-family: var(--_mono); font-size: 11px; color: var(--_muted); border-inline: 1px solid var(--_bd); line-height: 28px; }
      .stage { position: relative; height: var(--h, 600px); overflow: hidden; touch-action: none; cursor: grab; outline: none;
        background-color: var(--_page); background-image: radial-gradient(circle, color-mix(in srgb, var(--_fg) 9%, transparent) 1px, transparent 1.2px); background-size: 22px 22px; }
      .stage.panning { cursor: grabbing; }
      canvas.fx { position: absolute; inset: 0; width: 100%; height: 100%; }
      .world { position: absolute; left: 0; top: 0; transform-origin: 0 0; will-change: transform; }
      .hc { position: absolute; width: 228px; border-radius: 12px; border: 1px solid var(--_bd); background: var(--_bg); box-shadow: var(--_sh); user-select: none; -webkit-user-select: none; cursor: grab; transition: border-color .15s, box-shadow .15s, opacity .2s; }
      .hc.sel { border-color: var(--_fg); box-shadow: 0 0 0 1px var(--_fg), var(--_shm); }
      .hc.ext { border-style: dashed; background: var(--_page); box-shadow: none; width: 170px; }
      .hc.dim { opacity: .45; }
      .hh { display: flex; align-items: center; gap: 9px; height: 44px; padding: 0 10px; border-bottom: 1px solid var(--_bd); border-radius: 12px 12px 0 0; }
      .hh .ibx { width: 28px; height: 28px; }
      .hh .tx { min-width: 0; display: grid; line-height: 1.2; flex: 1; }
      .hh b { font-size: 12.5px; font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
      .hh span.m { font-family: var(--_mono); font-size: 10.5px; color: var(--_muted); white-space: nowrap; font-variant-numeric: tabular-nums; }
      .hh .k { font-size: 10px; font-weight: 500; color: var(--_muted); border: 1px solid var(--_bd); border-radius: 5px; padding: 1px 5px; white-space: nowrap; }
      .rows { padding: 4px 0; }
      .r { position: relative; display: flex; align-items: center; gap: 7px; height: 28px; padding: 0 10px; font-size: 12px; cursor: pointer; transition: background-color .15s, opacity .2s; }
      .r:hover { background: color-mix(in srgb, var(--_raised) 70%, transparent); }
      .r.sel { background: var(--_raised); box-shadow: inset 2px 0 0 var(--_fg); }
      .r.rel { background: color-mix(in srgb, var(--_raised) 55%, transparent); }
      .r.dim { opacity: .4; }
      .r .dot { width: 6px; height: 6px; }
      .r .ic { width: 14px; height: 14px; }
      .r .nm { flex: 1; min-width: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
      .r .port { height: 18px; font-size: 10.5px; padding: 0 5px; }
      .r.new { animation: pop .5s var(--_ease); }
      @keyframes pop { from { opacity: 0; transform: translateX(-6px); } }
      .hnd { position: absolute; right: -6px; top: 50%; width: 11px; height: 11px; margin-top: -5.5px; border-radius: 50%; border: 2px solid var(--_fg); background: var(--_bg); display: none; cursor: crosshair; }
      .edit .r:not(.noport) .hnd { display: block; }
      .edit .r.drop { box-shadow: inset 0 0 0 2px var(--_accent); }
      .lk { position: absolute; transform: translate(-50%, -50%); padding: 2px 6px; border-radius: 6px; background: var(--_bg); border: 1px solid var(--_bd); font-family: var(--_mono); font-size: 10.5px; color: var(--_fg2); white-space: nowrap; font-variant-numeric: tabular-nums; pointer-events: none; }
      .legend { position: absolute; left: 12px; bottom: 12px; display: flex; gap: 12px; align-items: center; padding: 6px 10px; border-radius: 9px; background: var(--_bg); border: 1px solid var(--_bd); font-size: 11px; color: var(--_muted); flex-wrap: wrap; max-width: calc(100% - 24px); }
      .legend span { display: inline-flex; align-items: center; gap: 6px; white-space: nowrap; }
      .legend svg { width: 22px; height: 6px; }
      .legend .px { width: 4px; height: 4px; background: var(--_accent); }
      .legend .px.u { background: color-mix(in srgb, var(--_accent) 55%, var(--_info)); }
      .insp { position: absolute; top: 12px; right: 12px; bottom: 12px; width: min(300px, calc(100% - 24px)); background: var(--_bg); border: 1px solid var(--_bd); border-radius: 12px; box-shadow: var(--_shm); display: flex; flex-direction: column; overflow: hidden; z-index: 10; cursor: default; animation: slide .25s var(--_ease); }
      @keyframes slide { from { transform: translateX(16px); opacity: 0; } }
      .ih { display: flex; align-items: center; gap: 10px; padding: 12px 12px 10px; border-bottom: 1px solid var(--_bd); }
      .ih .tx { min-width: 0; flex: 1; } .ih b { display: block; font-size: 14px; font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
      .ih .x { width: 28px; height: 28px; border: 0; background: none; border-radius: 7px; color: var(--_muted); display: grid; place-items: center; }
      .ih .x:hover { background: var(--_raised); color: var(--_fg); } .ih .x svg { width: 14px; height: 14px; }
      .ib2 { flex: 1; overflow: auto; padding: 12px; display: grid; gap: 14px; align-content: start; }
      .h3 { font-size: 11px; font-weight: 500; color: var(--_muted); margin-bottom: 6px; }
      .rt { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
      .rt div { border: 1px solid var(--_bd); border-radius: 9px; padding: 7px 10px; }
      .rt small { display: block; font-size: 11px; color: var(--_muted); } .rt b { font-family: var(--_mono); font-size: 14px; font-weight: 500; font-variant-numeric: tabular-nums; }
      table { width: 100%; border-collapse: collapse; font-size: 12px; }
      td { padding: 5px 0; border-top: 1px solid var(--_bd); vertical-align: middle; } td:last-child { text-align: right; }
      .lst { display: grid; gap: 2px; }
      .lst button { display: flex; align-items: center; gap: 8px; border: 0; background: none; padding: 5px 4px; border-radius: 7px; text-align: left; font-size: 12px; min-width: 0; }
      .lst button:hover { background: var(--_raised); }
      .lst .nm { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .lst .v { margin-left: auto; font-family: var(--_mono); font-size: 11px; color: var(--_muted); font-variant-numeric: tabular-nums; white-space: nowrap; }
      .meter { display: grid; gap: 7px; font-size: 12px; }
      .meter label { display: grid; grid-template-columns: 54px 1fr 36px; gap: 8px; align-items: center; color: var(--_muted); }
      .meter span { text-align: right; font-family: var(--_mono); font-size: 11px; color: var(--_fg2); }
      .add { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; border: 1px solid var(--_bd); border-radius: 10px; padding: 10px; }
      .add .full { grid-column: 1 / -1; }
      .acts { display: flex; gap: 6px; flex-wrap: wrap; padding: 10px 12px; border-top: 1px solid var(--_bd); }
      .routes { display: flex; gap: 4px; flex-wrap: wrap; } .routes .port { background: none; }
      @container (max-width: 640px) { .legend { display: none; } .tot { display: none; } .tools select { max-width: 160px; } }
      `;

const FOLLOW_OPTIONS = FOLLOW.map(([value, label]) => `<option value="${value}">${label}</option>`).join("");

const LEGEND =
  `<div class="legend" aria-hidden="true">` +
  `<span><svg viewBox="0 0 22 6"><path d="M0 3h22" stroke="currentColor" stroke-width="2.2"/></svg>Proxy route</span>` +
  `<span><svg viewBox="0 0 22 6"><path d="M0 3h22" stroke="currentColor" stroke-width="1.3"/></svg>Consumes</span>` +
  `<span><svg viewBox="0 0 22 6"><path d="M0 3h22" stroke="currentColor" stroke-width="1.3" stroke-dasharray="1.5 3.5" stroke-linecap="round"/></svg>Monitoring</span>` +
  `<span><i class="px"></i>Request</span><span><i class="px u"></i>Response</span></div>`;

const TEMPLATE = `<div class="wrap">
        <div class="tbar"><div class="lt"><span class="eb">Service map</span><b class="ti"></b></div><div class="tot" aria-live="off"></div>
          <div class="tools">
            <select aria-label="Follow a request through the reverse proxy">${FOLLOW_OPTIONS}</select>
            <button class="btn" type="button" data-l="route" aria-pressed="true">Routes</button>
            <button class="btn" type="button" data-l="dep" aria-pressed="true">Dependencies</button>
            <button class="btn" type="button" data-l="scrape" aria-pressed="false">Monitoring</button>
            <button class="btn" type="button" data-a="edit" aria-pressed="false">Edit</button>
            <div class="zoom"><button type="button" data-a="out" aria-label="Zoom out">${icon("minus")}</button><span class="zl">100%</span><button type="button" data-a="in" aria-label="Zoom in">${icon("plus")}</button><button type="button" data-a="fit" aria-label="Fit to view">${icon("fit")}</button></div>
          </div></div>
        <div class="stage" tabindex="0" role="application" aria-label="Service map. Tab to a host or service, Enter to inspect, arrow keys on a host header move it.">
          <canvas class="fx" aria-hidden="true"></canvas><div class="world"></div>
          ${LEGEND}
          <aside class="insp" hidden></aside><span class="sr" aria-live="polite"></span>
        </div></div>`;

/**
 * Pan-and-zoom map of the demo hosts and their services, linked by proxy routes and dependencies that carry
 * live request traffic. Select a service or host to inspect it; add services and dependencies as planned changes.
 */
class SvMap extends Base {
  /** Current pan and zoom. */
  private readonly view: View = { s: 1, ox: 0, oy: 0 };
  /** View the camera eases toward (Fit, centring on a host), or null. */
  private goal: View | null = null;
  private sel: SvMapSelection | null = null;
  /** Edges of the followed route, or null. */
  private trace: Set<MapEdge> | null = null;
  /** Which link kinds are shown. */
  private readonly layers: Record<EdgeKind, boolean> = { route: true, dep: true, scrape: false };
  private edit = false;
  private drag: Drag | null = null;
  private conn: LinkDraft | null = null;
  /** Link paths need recomputing (hosts moved, rows changed). */
  private dirty = true;
  private readonly hosts = new Map<string, MapHost>();
  private edges: MapEdge[] = [];
  private svcs: MapService[] = INFRA.svcs.map(
    (s): MapService => ({ ...s, ports: s.ports.map((p) => ({ ...p })), status: "ok" }),
  );
  /** The user panned or zoomed, so resizes no longer refit the view. */
  private userView = false;
  /** Stage size of the last automatic fit. */
  private fittedWidth = 0;
  private fittedHeight = 0;

  constructor() {
    super(STYLE, TEMPLATE);
  }

  /** Title shown in the toolbar. Read once on first connect. */
  get label(): string {
    return this.getAttribute("label") ?? "";
  }
  set label(value: string) {
    this.setAttribute("label", value);
  }

  /**
   * Stage height in pixels (default 600). Without it the stage is 600 px tall in wide containers and sizes
   * itself to the content under 640 px. Read once on first connect.
   */
  get height(): number {
    return this.num("height", 600);
  }
  set height(value: number) {
    this.setAttribute("height", String(value));
  }

  /** The map fills the height of its parent, with a stage of at least 360 px. Use it inside `sv-shell`. */
  get fill(): boolean {
    return this.hasAttribute("fill");
  }
  set fill(value: boolean) {
    this.toggleAttribute("fill", value);
  }

  protected override init(): void {
    this.$(".ti").textContent = this.getAttribute("label") || `Main site · ${INFRA.env}`;
    if (this.hasAttribute("height")) this.$(".stage").style.setProperty("--h", `${this.num("height", 600)}px`);
    INFRA.hosts.forEach((h) => this.addHost(h));
    INFRA.edges.forEach(([a, b, port, kind, rps]) => this.addEdge(a, b, port, kind, rps));
    this.wire();
    this.totals();
    this.every(1000, () => this.updateRates());
  }

  /** Live demo data: walks every link rate, then refreshes the totals, the rate chips and an open service inspector. */
  private updateRates(): void {
    for (const e of this.edges) {
      e.cur = this.svcOf(e.b)?.status === "off" ? 0 : walk(e.cur || e.base, e.base, 0.14);
    }
    this.totals();
    this.chips();
    if (this.sel?.svc) this.inspect(true);
  }

  private svcOf(id: string): MapService | undefined {
    return this.svcs.find((s) => s.id === id);
  }

  private hostOfService(id: string): MapHost | undefined {
    const s = this.svcOf(id);
    return s && this.hosts.get(s.host);
  }

  /* model → DOM */

  private addHost(h: Host): void {
    const el = document.createElement("div");
    el.className = `hc${h.kind === "external" ? " ext" : ""}`;
    el.dataset.h = h.id;
    this.$(".world").append(el);
    const n: MapHost = { ...h, el, tx: h.x, ty: h.y };
    this.hosts.set(h.id, n);
    this.renderHost(n);
    this.place(n);
  }

  /** Renders a host card; the row of service `fresh` animates in. */
  private renderHost(n: MapHost, fresh?: string): void {
    const kindLabel = KIND_LABELS[n.kind];
    const rows = this.svcs.filter((s) => s.host === n.id);
    const kindTag = n.kind === "external" ? "" : `<span class="k">${kindLabel}</span>`;
    const header =
      `<div class="hh" tabindex="0" role="button" aria-label="Host ${esc(n.name)}, ${kindLabel}, ${n.ip}">` +
      `<span class="ibx">${hostIcon(n)}</span><span class="tx"><b>${esc(n.name)}</b><span class="m">${esc(n.ip)}</span></span>${kindTag}</div>`;
    const rowsHtml = rows.map((s) => this.serviceRow(s, n, fresh)).join("");
    n.el.innerHTML = `${header}\n        <div class="rows">${rowsHtml}</div>`;
    this.dirty = true;
    this.kick();
  }

  private serviceRow(s: MapService, n: MapHost, fresh: string | undefined): string {
    const portList = s.ports.length ? `, port ${s.ports.map((p) => p.p).join(" and ")}` : "";
    const classes = `r${s.ports.length ? "" : " noport"}${fresh === s.id ? " new" : ""}`;
    const ports = s.ports.map((p) => `<span class="port">:${p.p}</span>`).join("");
    return (
      `<div class="${classes}" data-s="${s.id}" tabindex="0" role="button" aria-label="${esc(s.name)} on ${esc(n.name)}${portList}, ${statusLabel(s.status)}">` +
      `<i class="dot" style="--c:${statusColor(s.status)}"></i><span class="ic">${icon(s.type)}</span><span class="nm">${esc(s.name)}</span>${ports}` +
      `<span class="hnd" title="Drag to a service this one consumes"></span></div>`
    );
  }

  private addEdge(a: string, b: string, port: number, kind: EdgeKind, rps: number): void {
    const chip = document.createElement("span");
    chip.className = "lk";
    chip.hidden = true;
    this.$(".world").append(chip);
    this.edges.push({ a, b, port, kind, base: rps, cur: rps, stream: new Stream(), chip, path: null });
    this.dirty = true;
  }

  private place(n: MapHost): void {
    n.el.style.left = `${n.x}px`;
    n.el.style.top = `${n.y}px`;
  }

  private totals(): void {
    const real = this.svcs.filter((s) => s.host !== "inet");
    const ports = real.reduce((sum, s) => sum + s.ports.length, 0);
    const ingress = this.edges.find((e) => e.a === "clients");
    this.$(".tot").innerHTML =
      `<span><b>${this.hosts.size - 1}</b> hosts</span><span><b>${real.length}</b> services</span>` +
      `<span><b>${ports}</b> ports</span><span><b>${INFRA.routes.length}</b> routes</span>` +
      `<span>in <b>${fmtRps(ingress ? ingress.cur : 0)}</b></span>`;
  }

  /* geometry */

  private anchor(sid: string): Anchor | null {
    const h = this.hostOfService(sid);
    const row = h?.el.querySelector<HTMLElement>(`.r[data-s="${sid}"]`);
    if (!h || !row) return null;
    const w = h.el.offsetWidth;
    const y = h.y + row.offsetTop + row.offsetHeight / 2;
    return { l: [h.x, y], r: [h.x + w, y], cx: h.x + w / 2, host: h.id };
  }

  private pathFor(e: MapEdge): SampledPath | null {
    const A = this.anchor(e.a);
    const B = this.anchor(e.b);
    if (!A || !B) return null;
    let points: ControlPoints;
    if (A.host === B.host) {
      // same host: loop out of the right edge and back in
      points = cubic(A.r, B.r, 34, 34);
    } else if (B.cx > A.cx + 30) {
      const m = (B.l[0] - A.r[0]) * 0.5;
      points = cubic(A.r, B.l, m, -m);
    } else if (B.cx < A.cx - 30) {
      const m = (A.l[0] - B.r[0]) * 0.5;
      points = cubic(A.l, B.r, -m, m);
    } else {
      // same column: bulge out to the right, wider for rows further apart
      const m = 46 + Math.abs(B.r[1] - A.r[1]) * 0.12;
      points = cubic(A.r, B.r, m, m);
    }
    return samplePath(points, 32);
  }

  private paths(): void {
    for (const e of this.edges) e.path = this.pathFor(e);
    this.chips();
  }

  /** Rate chips sit on the middle of the links related to the selection or the followed route. */
  private chips(): void {
    const focus = !!this.sel || !!this.trace;
    for (const e of this.edges) {
      const path = e.path;
      const show = !!path && this.visible(e) && this.related(e) && focus;
      e.chip.hidden = !show;
      if (!path || !show) continue;
      const m = along(path, path.len * 0.5);
      e.chip.style.left = `${m[0]}px`;
      e.chip.style.top = `${m[1]}px`;
      e.chip.textContent = `:${e.port} · ${fmtRps(e.cur)}`;
    }
  }

  private visible(e: MapEdge): boolean {
    return this.layers[e.kind];
  }

  private related(e: MapEdge): boolean {
    if (this.trace) return this.trace.has(e);
    const sel = this.sel;
    if (sel?.svc) return e.a === sel.svc || e.b === sel.svc;
    if (sel?.host) {
      const ids = this.svcs.filter((s) => s.host === sel.host).map((s) => s.id);
      return ids.includes(e.a) || ids.includes(e.b);
    }
    return true;
  }

  /* view */

  /** Stage point to world point. */
  private s2w(x: number, y: number): Point {
    const v = this.view;
    return [(x - v.ox) / v.s, (y - v.oy) / v.s];
  }

  private applyView(): void {
    const v = this.view;
    this.$(".world").style.transform = `translate(${v.ox}px, ${v.oy}px) scale(${v.s})`;
    this.$(".zl").textContent = `${Math.round(v.s * 100)}%`;
  }

  /** Zooms by `f` around the stage point `(sx, sy)`, between 35 % and 200 %. */
  private zoomAt(f: number, sx: number, sy: number): void {
    const v = this.view;
    const ns = clamp(v.s * f, 0.35, 2);
    const [wx, wy] = this.s2w(sx, sy);
    v.s = ns;
    v.ox = sx - wx * ns;
    v.oy = sy - wy * ns;
    this.goal = null;
    this.userView = true;
    this.applyView();
    this.kick();
  }

  /** Zooms around the centre of the stage. */
  private zoomCentre(f: number): void {
    const stage = this.$(".stage");
    this.zoomAt(f, stage.clientWidth / 2, stage.clientHeight / 2);
  }

  /** World bounds of all host cards: `[x0, y0, x1, y1]`, with room on the right for same-host loops. */
  private bounds(): [x0: number, y0: number, x1: number, y1: number] {
    let x0 = 1e9;
    let y0 = 1e9;
    let x1 = -1e9;
    let y1 = -1e9;
    for (const n of this.hosts.values()) {
      x0 = Math.min(x0, n.tx);
      y0 = Math.min(y0, n.ty);
      x1 = Math.max(x1, n.tx + n.el.offsetWidth);
      y1 = Math.max(y1, n.ty + n.el.offsetHeight);
    }
    return [x0, y0, x1 + 50, y1];
  }

  /** Fits all hosts into view; eases there unless `animate` is false or motion is reduced. */
  fit(animate = true): void {
    const stage = this.$(".stage");
    const W = stage.clientWidth;
    if (!W) return;
    const [x0, y0, x1, y1] = this.bounds();
    const pad = 30;
    const inspector = this.sel && W > 760 ? INSPECTOR_SPACE : 0;
    let goal: View;
    if (W < 640) {
      // narrow: a fixed 60 % scale, and the stage grows to the content unless its height is given
      const s = 0.6;
      if (!this.hasAttribute("height") && !this.hasAttribute("fill")) {
        this.setStageHeight(`${Math.round((y1 - y0) * s + pad * 2 + 10)}px`);
      }
      // only a `fill` stage centres the content, and its height is never set here
      const H = stage.clientHeight;
      const contentHeight = (y1 - y0) * s;
      const centred = this.hasAttribute("fill") && H > contentHeight + pad * 2;
      goal = { s, ox: W / 2 - 640 * s, oy: centred ? (H - contentHeight) / 2 - y0 * s : pad - y0 * s };
    } else {
      if (!this.hasAttribute("height") && stage.style.getPropertyValue("--h")) {
        // the narrow height goes first; the fit runs again once the stage has its regular height
        this.setStageHeight("", () => this.fit(animate));
        return;
      }
      const H = stage.clientHeight;
      // 34 px at the bottom stay free for the legend
      const s = clamp(Math.min((W - inspector - pad * 2) / (x1 - x0), (H - pad * 2 - 34) / (y1 - y0)), 0.4, 1.15);
      goal = { s, ox: (W - inspector) / 2 - ((x0 + x1) / 2) * s, oy: (H - 34) / 2 - ((y0 + y1) / 2) * s };
    }
    if (animate && !reduced()) {
      this.goal = goal;
    } else {
      Object.assign(this.view, goal);
      this.applyView();
    }
    this.kick();
  }

  /**
   * Sets the stage height of the narrow layout, or clears it with `""`, then runs `then`. The change waits for the
   * next frame: made inside the ResizeObserver callback, a taller or shorter host would notify the observer again
   * in the same frame, which browsers report as a "ResizeObserver loop" error.
   */
  private setStageHeight(value: string, then?: () => void): void {
    const stage = this.$(".stage");
    if (stage.style.getPropertyValue("--h") === value) {
      then?.();
      return;
    }
    requestAnimationFrame(() => {
      if (value) stage.style.setProperty("--h", value);
      else stage.style.removeProperty("--h");
      then?.();
    });
  }

  protected override layout(): void {
    const stage = this.$(".stage");
    const W = stage.clientWidth;
    const H = stage.clientHeight;
    if (W && (W !== this.fittedWidth || H !== this.fittedHeight) && !this.userView) {
      this.fittedWidth = W;
      this.fittedHeight = H;
      this.fit(false);
    }
    this.dirty = true;
  }

  /** Eases the view so a host card sits in the middle of the free stage area. */
  private centre(n: MapHost): void {
    const stage = this.$(".stage");
    const W = stage.clientWidth - (stage.clientWidth > 760 ? INSPECTOR_SPACE : 0);
    const s = Math.max(this.view.s, 0.8);
    // 114 × 60 is about the middle of a 228 px wide card
    this.goal = { s, ox: W / 2 - (n.x + 114) * s, oy: stage.clientHeight / 2 - (n.y + 60) * s };
    this.kick();
  }

  /* selection */

  /**
   * Selects a service or host and opens the inspector, as a click does, and fires `select`. `null` clears the
   * selection.
   */
  select(target: SvMapSelection | null): void {
    const inspector = this.$(".insp");
    const focusInInspector = inspector.contains(this.root.activeElement);
    this.sel = target;
    if (target) {
      this.trace = null;
      this.$<HTMLSelectElement>(".tools select").value = "";
    }
    const svc = target?.svc;
    const relatedSvcs = new Set<string>();
    if (svc) {
      for (const e of this.edges) {
        if (e.a === svc) relatedSvcs.add(e.b);
        if (e.b === svc) relatedSvcs.add(e.a);
      }
    }
    for (const row of this.$$(".r")) {
      const id = row.dataset.s ?? "";
      row.classList.toggle("sel", svc === id);
      row.classList.toggle("rel", relatedSvcs.has(id));
      row.classList.toggle("dim", !!svc && svc !== id && !relatedSvcs.has(id));
    }
    this.$$(".hc").forEach((card) => card.classList.toggle("sel", !!target?.host && target.host === card.dataset.h));
    inspector.hidden = !target;
    inspector.dataset.k = "";
    if (target && this.$(".stage").clientWidth >= 640) this.keepClearOfInspector(target);
    if (target) {
      this.inspect();
      const selected = target.svc ? this.svcOf(target.svc) : undefined;
      this.$(".sr").textContent = target.svc
        ? `Selected ${svcLabel(selected || { name: "", host: "" })}`
        : `Selected host ${target.host}`;
      this.emit<SvMapSelection>("select", target);
    }
    // the inspector was closed or rebuilt under the focus: keep the focus in the map
    if (focusInInspector) {
      if (inspector.hidden) this.$(".stage").focus();
      else if (!inspector.contains(this.root.activeElement)) this.$(".insp .x").focus();
    }
    this.chips();
    this.kick();
  }

  /** Centres the selected host when the inspector would cover its card or the card is off the left edge. */
  private keepClearOfInspector(target: SvMapSelection): void {
    const hostId = target.svc ? this.svcOf(target.svc)?.host : target.host;
    const h = hostId === undefined ? undefined : this.hosts.get(hostId);
    if (!h) return;
    const W = this.$(".stage").clientWidth;
    const right = (h.x + h.el.offsetWidth) * this.view.s + this.view.ox;
    const left = h.x * this.view.s + this.view.ox;
    if (right > W - 320 || left < 0) this.centre(h);
  }

  /**
   * Highlights the path of a demo route (`r1` to `r6`) and fires `follow`. An empty string clears the
   * highlight. Does not update the Follow menu.
   */
  follow(routeId: string): void {
    const route = INFRA.routes.find((q) => q.id === routeId);
    this.trace = null;
    if (route) {
      this.sel = null;
      this.$(".insp").hidden = true;
      this.$$(".hc").forEach((card) => card.classList.remove("sel"));
      const set = new Set(this.edges.filter((e) => e.a === "clients" && e.b === "proxy"));
      for (const to of route.to) {
        this.edges.filter((e) => e.a === "proxy" && e.b === to).forEach((e) => set.add(e));
      }
      // walk the direct dependencies of the upstreams, breadth first
      const todo = [...route.to];
      const seen = new Set<string>();
      while (todo.length) {
        const s = todo.shift();
        if (s === undefined || seen.has(s)) continue;
        seen.add(s);
        for (const e of this.edges) {
          if (e.a !== s || e.kind !== "dep") continue;
          set.add(e);
          todo.push(e.b);
        }
      }
      this.trace = set;
      const on = new Set(["clients", "proxy", ...seen]);
      for (const row of this.$$(".r")) {
        const id = row.dataset.s ?? "";
        row.classList.remove("sel");
        row.classList.toggle("rel", on.has(id));
        row.classList.toggle("dim", !on.has(id));
      }
      const upstreams = route.to
        .map((id) => {
          const s = this.svcOf(id);
          return s ? svcLabel(s) : id;
        })
        .join(" and ");
      this.$(".sr").textContent =
        `Request to ${route.host}${route.path} goes through the reverse proxy to ${upstreams}, ` +
        `then ${seen.size - route.to.length} downstream services.`;
      this.emit<SvMapFollowDetail>("follow", { route: route.host + route.path, services: [...seen] });
    } else {
      this.$$(".r").forEach((row) => row.classList.remove("rel", "dim"));
    }
    this.chips();
    this.kick();
  }

  /** Summed request rates into and out of a service. */
  private rates(sid: string): [inbound: number, outbound: number] {
    let inbound = 0;
    let outbound = 0;
    for (const e of this.edges) {
      if (e.b === sid) inbound += e.cur;
      if (e.a === sid) outbound += e.cur;
    }
    return [inbound, outbound];
  }

  /** Renders the inspector for the selection; `live` only refreshes the rates of an open service inspector. */
  private inspect(live = false): void {
    const target = this.sel;
    if (!target) return;
    if (target.svc) this.inspectService(target.svc, live);
    else if (target.host) this.inspectHost(target.host);
  }

  private inspectService(id: string, live: boolean): void {
    const inspector = this.$(".insp");
    const s = this.svcOf(id);
    if (!s) {
      this.select(null);
      return;
    }
    const h = this.hosts.get(s.host);
    const [ri, ro] = this.rates(s.id);
    if (live && inspector.dataset.k === s.id) {
      this.$(".insp .ri").textContent = fmtRps(ri);
      this.$(".insp .ro").textContent = fmtRps(ro);
      return;
    }
    inspector.dataset.k = s.id;
    const consumes = this.edges.filter((e) => e.a === s.id);
    const consumedBy = this.edges.filter((e) => e.b === s.id);
    const routes = INFRA.routes.filter((r) => r.to.includes(s.id));
    const listItem = (e: MapEdge, otherId: string): string => {
      const o = this.svcOf(otherId);
      if (!o) return "";
      const rate = e.kind === "scrape" ? "scrape" : fmtRps(e.cur);
      return (
        `<button type="button" data-s="${o.id}"><span class="ic">${icon(o.type)}</span>` +
        `<span class="nm">${esc(o.name)} <span class="sub">· ${esc(this.hosts.get(o.host)?.name || "")}</span></span>` +
        `<span class="v">:${e.port} · ${rate}</span></button>`
      );
    };
    const portRows = s.ports
      .map(
        (p) =>
          `<tr><td><span class="port">${p.p}/tcp</span></td><td class="mono sub">${esc(p.bind)}${p.tls ? " · TLS" : ""}</td>` +
          `<td><span class="pill" style="--c:${exposureColor(p.bind)}">${exposure(p.bind)}</span></td></tr>`,
      )
      .join("");
    const routeTags = routes
      .map((r) => `<span class="port">${esc(r.host + (r.path === "/" ? "" : r.path))}</span>`)
      .join("");
    const listSection = (heading: string, edges: MapEdge[], otherEnd: (e: MapEdge) => string): string => {
      if (!edges.length) return "";
      const items = edges.map((e) => listItem(e, otherEnd(e))).join("");
      return `<div><div class="h3">${heading} · ${edges.length}</div><div class="lst">${items}</div></div>`;
    };
    const sections = [
      s.ports.length ? `<div><div class="h3">Listening ports</div><table>${portRows}</table></div>` : "",
      routes.length
        ? `<div><div class="h3">Reached through the reverse proxy</div><div class="routes">${routeTags}</div></div>`
        : "",
      listSection("Consumes", consumes, (e) => e.b),
      listSection("Consumed by", consumedBy, (e) => e.a),
    ];
    const removable = this.edit && s.host !== "inet";
    const status = `<i class="dot" style="--c:${statusColor(s.status)}"></i>${statusLabel(s.status)}`;
    inspector.innerHTML =
      `<div class="ih"><span class="ibx">${icon(s.type)}</span><span class="tx"><b>${esc(s.name)}</b>` +
      `<span class="sub mono">${esc(h?.name || "")} · ${esc(h?.ip || "")}${s.ver ? ` · ${esc(s.ver)}` : ""}</span></span>` +
      `<button class="x" type="button" aria-label="Close">${icon("close")}</button></div>` +
      `<div class="ib2"><div class="rt"><div><small>Requests in</small><b class="ri">${fmtRps(ri)}</b></div>` +
      `<div><small>Requests out</small><b class="ro">${fmtRps(ro)}</b></div></div>${sections.join("")}</div>` +
      `<div class="acts"><span class="pill" style="--c:${statusColor(s.status)}">${status}</span>` +
      `<button class="btn" type="button" data-x="host" style="margin-left:auto">Show host</button>` +
      `${removable ? `<button class="btn dng" type="button" data-x="rm">${icon("trash")}Remove</button>` : ""}</div>`;
    for (const button of this.$$<HTMLButtonElement>(".insp .lst button")) {
      button.addEventListener("click", () => {
        const otherId = button.dataset.s ?? "";
        this.select({ svc: otherId });
        const otherHost = this.hostOfService(otherId);
        if (otherHost) this.centre(otherHost);
      });
    }
    this.$('.insp [data-x="host"]').addEventListener("click", () => {
      this.select({ host: s.host });
      if (h) this.centre(h);
    });
    this.root.querySelector('.insp [data-x="rm"]')?.addEventListener("click", () => this.removeSvc(s.id));
    this.wireClose();
  }

  private inspectHost(id: string): void {
    const inspector = this.$(".insp");
    const h = this.hosts.get(id);
    if (!h) {
      this.select(null);
      return;
    }
    inspector.dataset.k = h.id;
    const services = this.svcs.filter((s) => s.host === h.id);
    const ports = services.flatMap((s) => s.ports.map((p) => ({ ...p, s })));
    const meters =
      h.cpu !== undefined
        ? `<div class="meter"><label>CPU<div class="bar"><i style="width:${h.cpu}%"></i></div><span>${h.cpu}%</span></label>` +
          `<label>Memory<div class="bar"><i style="width:${h.mem ?? 0}%"></i></div><span>${h.mem ?? 0}%</span></label></div>`
        : "";
    const portRows = ports
      .sort((a, b) => a.p - b.p)
      .map(
        (p) =>
          `<tr><td><span class="port">${p.p}</span></td><td>${esc(p.s.name)}</td>` +
          `<td><span class="pill" style="--c:${exposureColor(p.bind)}">${exposure(p.bind)}</span></td></tr>`,
      )
      .join("");
    const portTable = ports.length
      ? `<div><div class="h3">Occupied ports · ${ports.length}</div><table>${portRows}</table></div>`
      : "";
    const addForm = h.kind === "external" ? "" : addServiceForm(h);
    inspector.innerHTML =
      `<div class="ih"><span class="ibx">${hostIcon(h)}</span>` +
      `<span class="tx"><b>${esc(h.name)}</b><span class="sub mono">${esc(h.ip)}</span></span>` +
      `<button class="x" type="button" aria-label="Close">${icon("close")}</button></div>` +
      `<div class="ib2"><div class="sub">${esc(h.os || "")}${h.on ? ` · runs on ${esc(h.on)}` : ""}</div>` +
      `${meters}${portTable}${addForm}</div>` +
      `<div class="acts"><button class="btn" type="button" data-x="loc">Locate</button></div>`;
    this.$('.insp [data-x="loc"]').addEventListener("click", () => {
      this.centre(h);
      h.el.animate?.(
        [{ boxShadow: "0 0 0 0 color-mix(in srgb, var(--_fg) 60%, transparent)" }, { boxShadow: "0 0 0 14px transparent" }],
        { duration: 700, iterations: 2 },
      );
    });
    const form = this.root.querySelector<HTMLFormElement>(".insp form");
    if (form) this.wireAdd(form, h);
    this.wireClose();
  }

  private wireClose(): void {
    this.$(".insp .x").addEventListener("click", () => {
      this.select(null);
      this.$(".stage").focus();
    });
  }

  /** Add-a-service form: port conflicts and privileged ports are reported as you type. */
  private wireAdd(form: HTMLFormElement, h: MapHost): void {
    const templateSelect = this.$<HTMLSelectElement>('.insp select[name="tpl"]');
    const nameInput = this.$<HTMLInputElement>('.insp input[name="nm"]');
    const portInput = this.$<HTMLInputElement>('.insp input[name="port"]');
    const bindSelect = this.$<HTMLSelectElement>('.insp select[name="bind"]');
    const err = this.$(".insp .err");
    const check = (): boolean => {
      const p = parseInt(portInput.value, 10);
      const used = usedPorts(h.id, this.svcs);
      if (!(p >= 1 && p <= 65535)) {
        portInput.setAttribute("aria-invalid", "true");
        err.textContent = "Use a port between 1 and 65535.";
        return false;
      }
      const owner = used.get(p);
      if (owner) {
        const free = nextFree(h.id, p, this.svcs);
        portInput.setAttribute("aria-invalid", "true");
        err.innerHTML = `Port ${p} is used by ${esc(owner.name)}.<button type="button" data-p="${free}">Use ${free}</button>`;
        return false;
      }
      portInput.removeAttribute("aria-invalid");
      const known = WELL_KNOWN[p];
      err.textContent =
        p < 1024 ? `Port ${p} is privileged${known ? ` (${known})` : ""}; the service needs elevated rights to bind it.` : "";
      return true;
    };
    templateSelect.addEventListener("change", () => {
      const template = SVC_TEMPLATES[+templateSelect.value];
      nameInput.value = template.n;
      portInput.value = String(template.p);
      check();
    });
    portInput.addEventListener("input", check);
    err.addEventListener("click", (e) => {
      const button = e.target instanceof Element ? e.target.closest<HTMLElement>("[data-p]") : null;
      if (!button) return;
      portInput.value = button.dataset.p ?? "";
      check();
      portInput.focus();
    });
    form.addEventListener("submit", (e) => {
      e.preventDefault();
      if (!check()) {
        portInput.focus();
        return;
      }
      const template = SVC_TEMPLATES[+templateSelect.value];
      const id = `svc-${Date.now().toString(36)}`;
      const name = nameInput.value.trim() || template.n;
      const portText = portInput.value;
      const port = parseInt(portText, 10);
      this.svcs.push({
        id,
        host: h.id,
        name,
        type: template.type,
        ver: "new",
        status: "planned",
        ports: [{ p: port, bind: bindSelect.value }],
      });
      this.renderHost(h, id);
      this.totals();
      this.select({ svc: id });
      this.$(".sr").textContent = `${name} added to ${h.name} on port ${portText}. Planned until changes are applied.`;
      this.emit<SvMapChangeDetail>("change", { action: "add-service", host: h.id, service: name, port });
    });
    check();
  }

  /** Marks every planned service as running and redraws the affected hosts. `sv-shell` calls it after Apply. */
  applyPlanned(): void {
    const hostIds = new Set(this.svcs.filter((s) => s.status === "planned").map((s) => s.host));
    for (const s of this.svcs) {
      if (s.status !== "planned") continue;
      s.status = "ok";
      s.ver = "1.0";
    }
    hostIds.forEach((id) => {
      const h = this.hosts.get(id);
      if (h) this.renderHost(h);
    });
    if (this.sel) {
      this.$(".insp").dataset.k = "";
      this.inspect();
    }
    this.kick();
  }

  private removeSvc(id: string): void {
    const s = this.svcOf(id);
    if (!s) return;
    this.svcs = this.svcs.filter((x) => x.id !== id);
    this.edges.filter((e) => e.a === id || e.b === id).forEach((e) => e.chip.remove());
    this.edges = this.edges.filter((e) => e.a !== id && e.b !== id);
    const h = this.hosts.get(s.host);
    if (h) this.renderHost(h);
    this.totals();
    this.select(null);
    this.emit<SvMapChangeDetail>("change", { action: "remove-service", service: s.name, host: s.host });
  }

  /* events */

  private wire(): void {
    this.wireToolbar();
    this.wirePointer();
    this.wireKeyboard();
  }

  private wireToolbar(): void {
    const stage = this.$(".stage");
    const followMenu = this.$<HTMLSelectElement>(".tools select");
    followMenu.addEventListener("change", () => this.follow(followMenu.value));
    for (const kind of EDGE_KINDS) {
      const button = this.$(`.tools [data-l="${kind}"]`);
      button.addEventListener("click", () => {
        this.layers[kind] = !this.layers[kind];
        button.setAttribute("aria-pressed", String(this.layers[kind]));
        this.chips();
        this.kick();
      });
    }
    const editButton = this.$('.tools [data-a="edit"]');
    editButton.addEventListener("click", () => {
      this.edit = !this.edit;
      editButton.setAttribute("aria-pressed", String(this.edit));
      stage.classList.toggle("edit", this.edit);
      if (this.sel) {
        this.$(".insp").dataset.k = "";
        this.inspect();
      }
    });
    this.$('.tools [data-a="fit"]').addEventListener("click", () => {
      this.userView = false;
      this.fit();
    });
    this.$('.tools [data-a="in"]').addEventListener("click", () => this.zoomCentre(ZOOM_STEP));
    this.$('.tools [data-a="out"]').addEventListener("click", () => this.zoomCentre(1 / ZOOM_STEP));
  }

  /** The service row under a viewport point, if any. */
  private rowAt(clientX: number, clientY: number): HTMLElement | null {
    return this.root.elementFromPoint?.(clientX, clientY)?.closest<HTMLElement>(".r") ?? null;
  }

  private wirePointer(): void {
    const stage = this.$(".stage");
    const followMenu = this.$<HTMLSelectElement>(".tools select");
    const local = (e: MouseEvent): Point => {
      const r = stage.getBoundingClientRect();
      return [e.clientX - r.left, e.clientY - r.top];
    };

    stage.addEventListener("pointerdown", (e) => {
      const target = e.target instanceof Element ? e.target : null;
      if (target?.closest(".insp, .legend")) return;
      const [sx, sy] = local(e);
      try {
        stage.setPointerCapture(e.pointerId);
      } catch {
        // the pointer can already be gone; dragging then simply ends at the stage edge
      }
      const handle = target?.closest(".hnd");
      const row = target?.closest<HTMLElement>(".r");
      const card = target?.closest<HTMLElement>(".hc");
      if (handle && row && this.edit) {
        this.conn = { from: row.dataset.s ?? "", x: sx, y: sy };
        this.kick();
        return;
      }
      if (card) {
        const host = this.hosts.get(card.dataset.h ?? "");
        if (host) this.drag = { kind: "host", host, row: row?.dataset.s, sx, sy, x0: host.x, y0: host.y, moved: false };
        return;
      }
      this.drag = { kind: "pan", sx, sy, ox: this.view.ox, oy: this.view.oy, moved: false };
      this.goal = null;
    });

    stage.addEventListener("pointermove", (e) => {
      const [sx, sy] = local(e);
      const link = this.conn;
      if (link) {
        link.x = sx;
        link.y = sy;
        const over = this.rowAt(e.clientX, e.clientY);
        for (const row of this.$$(".r")) {
          row.classList.toggle("drop", row === over && row.dataset.s !== link.from && !row.classList.contains("noport"));
        }
        this.kick();
        return;
      }
      const d = this.drag;
      if (!d) return;
      if (Math.hypot(sx - d.sx, sy - d.sy) > 3) d.moved = true;
      if (d.kind === "pan") {
        if (d.moved) {
          this.userView = true;
          this.view.ox = d.ox + sx - d.sx;
          this.view.oy = d.oy + sy - d.sy;
          this.applyView();
          stage.classList.add("panning");
        }
      } else if (d.moved) {
        const n = d.host;
        n.x = d.x0 + (sx - d.sx) / this.view.s;
        n.y = d.y0 + (sy - d.sy) / this.view.s;
        n.tx = n.x;
        n.ty = n.y;
        this.place(n);
        this.dirty = true;
      }
      this.kick();
    });

    const up = (e: PointerEvent): void => {
      const link = this.conn;
      if (link) {
        const over = this.rowAt(e.clientX, e.clientY);
        this.$$(".r").forEach((row) => row.classList.remove("drop"));
        const to = over ? this.svcOf(over.dataset.s ?? "") : undefined;
        const exists = !!to && this.edges.some((q) => q.a === link.from && q.b === to.id);
        if (to && to.id !== link.from && to.ports.length && !exists) {
          const port = to.ports[0].p;
          this.addEdge(link.from, to.id, port, "dep", 12);
          this.select({ svc: link.from });
          this.emit<SvMapChangeDetail>("change", { action: "add-dependency", from: link.from, to: to.id, port });
        }
        this.conn = null;
        this.kick();
        return;
      }
      const d = this.drag;
      this.drag = null;
      stage.classList.remove("panning");
      if (d && !d.moved) {
        // a press without movement selects
        if (d.kind === "host" && d.row) {
          this.select({ svc: d.row });
        } else if (d.kind === "host") {
          this.select({ host: d.host.id });
        } else {
          this.select(null);
          if (this.trace) this.follow("");
          followMenu.value = "";
        }
      } else if (d?.kind === "host") {
        this.emit<SvMapMoveDetail>("move", { host: d.host.id, x: Math.round(d.host.x), y: Math.round(d.host.y) });
      }
    };
    stage.addEventListener("pointerup", up);
    stage.addEventListener("pointercancel", up);

    stage.addEventListener(
      "wheel",
      (e) => {
        // plain wheel scrolls the page; Ctrl or Cmd + wheel zooms the map
        if (!e.ctrlKey && !e.metaKey) return;
        e.preventDefault();
        const [sx, sy] = local(e);
        this.zoomAt(Math.exp(-e.deltaY * 0.0022), sx, sy);
      },
      { passive: false },
    );
  }

  private wireKeyboard(): void {
    const stage = this.$(".stage");
    stage.addEventListener("keydown", (e) => {
      const origin = e.composedPath()[0];
      const target = origin instanceof Element ? origin : null;
      const row = target?.closest<HTMLElement>(".r");
      const header = target?.closest<HTMLElement>(".hh");
      if (target?.closest("input, textarea, select")) {
        // keys belong to the field; Escape leaves it
        if (e.key === "Escape" && target instanceof HTMLElement) target.blur();
        return;
      }
      if (e.key === "Escape") {
        this.select(null);
        return;
      }
      if (!row && !header) {
        if (e.key === "+" || e.key === "=") this.zoomCentre(ZOOM_STEP);
        if (e.key === "-") this.zoomCentre(1 / ZOOM_STEP);
        if (e.key === "0") this.fit();
        return;
      }
      const hostId = header?.parentElement?.dataset.h ?? "";
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        this.select(row ? { svc: row.dataset.s ?? "" } : { host: hostId });
        return;
      }
      const step = ARROW_STEPS[e.key];
      if (step && header) {
        e.preventDefault();
        const n = this.hosts.get(hostId);
        if (n) {
          const distance = e.shiftKey ? 40 : 10;
          n.x += step[0] * distance;
          n.y += step[1] * distance;
          n.tx = n.x;
          n.ty = n.y;
          this.place(n);
          this.dirty = true;
          this.kick();
        }
      }
      const rowId = row?.dataset.s ?? "";
      if ((e.key === "Delete" || e.key === "Backspace") && row && this.edit && this.svcOf(rowId)?.host !== "inet") {
        e.preventDefault();
        this.removeSvc(rowId);
      }
    });
  }

  /* render */

  protected override frame(_t: number, dt: number): boolean {
    const palette = this.P;
    const canvas = this.$<FxCanvas>("canvas.fx");
    const g = canvas._g;
    if (!g) return false;
    let busy = !reduced();
    if (this.goal) {
      this.easeToGoal(this.goal, dt);
      busy = true;
    }
    if (this.dirty) {
      this.paths();
      this.dirty = false;
    }
    const v = this.view;
    const toScreen = (p: Point | PathPoint): Point => [p[0] * v.s + v.ox, p[1] * v.s + v.oy];
    const focus = !!(this.sel || this.trace);
    g.clearRect(0, 0, canvas._w ?? 0, canvas._h ?? 0);

    for (const e of this.edges) {
      if (!e.path || !this.visible(e)) {
        e.stream.ps = [];
        continue;
      }
      const rel = this.related(e);
      const planned = this.svcOf(e.a)?.status === "planned" || this.svcOf(e.b)?.status === "planned";
      g.save();
      g.beginPath();
      e.path.pts.map(toScreen).forEach((p, k) => (k ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])));
      g.lineWidth = (e.kind === "route" ? 2.2 : 1.3) * clamp(v.s, 0.8, 1.2) * (focus && rel ? 1.15 : 1);
      g.lineCap = "round";
      g.setLineDash(e.kind === "scrape" ? [1.5, 4] : planned ? [5, 4] : []);
      g.strokeStyle = rgba(this.lineColor(palette, e, focus && rel), !focus || rel ? 1 : 0.35);
      g.stroke();
      g.restore();
    }

    for (const e of this.edges) {
      if (!e.path || !this.visible(e) || e.kind === "scrape") continue;
      const rel = this.related(e);
      const mult = this.trace && rel ? 2.2 : 1;
      if (busy) e.stream.step(dt, e.path, flowOf(e.cur), flowOf(e.cur) * 0.8, 74, mult);
      // particles move in world pixels; draw them on the path scaled to the screen
      const screenPath: SampledPath = {
        pts: e.path.pts.map((p): PathPoint => {
          const [x, y] = toScreen(p);
          return [x, y, p[2] * v.s];
        }),
        len: e.path.len * v.s,
      };
      const particles = e.stream.ps;
      e.stream.ps = particles.map((p) => ({ ...p, d: p.d * v.s }));
      e.stream.draw(g, palette, screenPath, this.dpr, !focus || rel ? 1 : 0.18, 2.3);
      e.stream.ps = particles;
    }

    const link = this.conn;
    const from = link && this.anchor(link.from);
    if (link && from) {
      // the dependency being drawn, from the service handle to the pointer
      const a = toScreen(from.r);
      g.save();
      g.setLineDash([5, 4]);
      g.strokeStyle = rgba(palette.fg);
      g.lineWidth = 1.5;
      g.beginPath();
      g.moveTo(a[0], a[1]);
      g.lineTo(link.x, link.y);
      g.stroke();
      g.restore();
    }
    return busy || !!this.conn || !!this.drag;
  }

  /** Line colour: strong for links in focus, tinted for proxy routes, the border colour otherwise. */
  private lineColor(palette: Palette, e: MapEdge, highlighted: boolean): RGB {
    if (highlighted) return mix(palette.bd2, palette.fg, 0.55);
    if (e.kind === "route") return mix(palette.bd2, palette.halo, 0.35);
    return palette.bd2;
  }

  /** Eases the view toward `goal` and snaps to it once close enough. */
  private easeToGoal(goal: View, dt: number): void {
    const v = this.view;
    const k = Math.min(1, dt * 9);
    v.s = lerp(v.s, goal.s, k);
    v.ox = lerp(v.ox, goal.ox, k);
    v.oy = lerp(v.oy, goal.oy, k);
    this.applyView();
    if (Math.abs(v.s - goal.s) < 0.001 && Math.abs(v.ox - goal.ox) < 0.3 && Math.abs(v.oy - goal.oy) < 0.3) {
      Object.assign(v, goal);
      this.goal = null;
    }
  }
}

define("sv-map", SvMap);

declare global {
  interface HTMLElementTagNameMap {
    "sv-map": SvMap;
  }
}

export { SvMap };
