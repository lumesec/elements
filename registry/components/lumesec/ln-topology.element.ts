/**
 * <ln-topology> · Topology editor
 * LumeSec Elements · Network · https://elements.lumesec.ai/components/network/topology
 *
 * A framework-free custom element. Importing this module registers the tag.
 * The React wrapper is ./ln-topology.tsx.
 *
 * Demo data: The devices come from the shared demo network and the link rates are simulated; only `label` and
 * `height` can be set. It cannot show your own data yet; use it as a template and replace the invented data
 * before it shows anything real.
 */
import {
  LnBase,
  NET,
  Series,
  Stream,
  along,
  clamp,
  define,
  esc,
  fmtDur,
  fmtRate,
  icon,
  lerp,
  mix,
  now,
  rand,
  reduced,
  rgba,
  samplePath,
  sparkPath,
  statusColor,
  statusLabel,
  type DeviceStatus,
  type FxCanvas,
  type NetDevice,
  type PathSample,
  type Point,
  type SampledPath,
} from "@/lib/lumesec/network";

/** Device types the Add device menu offers, in menu order. */
const NEW_DEVICE_TYPES = ["switch", "ap", "server", "camera", "storage"] as const;

/** A device type that `addDevice()` can add. */
export type LnTopologyDeviceType = (typeof NEW_DEVICE_TYPES)[number];

/** Menu label and model of each device type that can be added. */
const NEW_DEVICE: Record<LnTopologyDeviceType, [label: string, model: string]> = {
  switch: ["Switch", "SW-8 PoE"],
  ap: ["Access point", "AP-7 · Wi-Fi 7"],
  server: ["Server", "Linux host"],
  camera: ["Camera", "CAM-4K"],
  storage: ["Storage", "NAS-2"],
};

/** Detail of `select`: the selected device, or the ids of both ends of the selected link. */
export type LnTopologySelectDetail = { device: string } | { link: [string, string] };

/** Detail of `change`: a device added or removed, or a link drawn or removed. */
export type LnTopologyChangeDetail =
  | { added: string }
  | { removed: string }
  | { linked: [string, string] }
  | { unlinked: [string, string] };

/** Events fired by `<ln-topology>`. */
export interface LnTopologyEventMap {
  /**
   * A device or a link was selected by pointer, keyboard or the inspector's connection list, or after a device or
   * link was added. Not fired when the selection is cleared.
   */
  select: CustomEvent<LnTopologySelectDetail>;
  /** Restart was pressed in the inspector. The device shows Restarting for about 2.6 s. */
  restart: CustomEvent<{ device: string }>;
  /**
   * The graph changed. Removing a device drops its links without separate `unlinked` events.
   */
  change: CustomEvent<LnTopologyChangeDetail>;
  /** A pointer drag of a device card ended. `x` and `y` are rounded graph coordinates. */
  move: CustomEvent<{ device: string; x: number; y: number }>;
}

/** Device states on the graph: the shared ones plus `adopting` for a device that was just added. */
type TopologyStatus = DeviceStatus | "adopting";

/** A device on the graph. */
interface TopologyDevice extends Omit<NetDevice, "ip" | "status"> {
  ip?: string;
  status: TopologyStatus;
  /** A group of clients drawn as one dashed card; `model` holds the count ("14 clients"). */
  group?: boolean;
}

/** A device card on the graph, in graph coordinates. */
interface TopologyNode extends TopologyDevice {
  /** Current centre. */
  x: number;
  y: number;
  /** Centre the card eases to after Tidy. */
  tx: number;
  ty: number;
  card: HTMLDivElement;
  /** Card size, matching the stylesheet. */
  w: number;
  h: number;
}

/** How a link is drawn: solid, dashed for wireless, dotted for VPN, long dashes for the backup uplink. */
type LinkKind = "wired" | "wireless" | "vpn" | "standby";

/** Download and upload rate in Mb/s. */
type Rates = [down: number, up: number];

/** A link between two devices. Download flows from `from` to `to`. */
interface TopologyLink {
  /** Upstream device id. */
  from: string;
  /** Downstream device id. */
  to: string;
  kind: LinkKind;
  /** Capacity in Mb/s. */
  capacity: number;
  /** Rates the live values drift around. */
  baseRates: Rates;
  rates: Rates;
  /** Ports or radio, shown as Path in the inspector. */
  port: string;
  stream: Stream;
  /** The last 60 download samples. */
  downHistory: Series;
  /** The last 60 upload samples. */
  upHistory: Series;
  /** The rate chip at the middle of the link. */
  chip: HTMLSpanElement;
  /** The drawn curve in graph coordinates, once laid out. */
  path?: SampledPath;
}

/** The selected device (by id) or link. */
type Selection = { node: string } | { link: TopologyLink };

/** Pan and zoom: stage pixels = graph coordinates × scale + offset. */
interface View {
  scale: number;
  offsetX: number;
  offsetY: number;
}

/** A pointer drag in progress: a device card, or the background to pan. Positions are stage pixels. */
type Drag =
  | { kind: "node"; node: TopologyNode; startX: number; startY: number; nodeX: number; nodeY: number; moved: boolean }
  | { kind: "pan"; startX: number; startY: number; offsetX: number; offsetY: number; moved: boolean };

/** A link being drawn from a card's handle to the pointer (stage pixels). */
interface Connect {
  from: TopologyNode;
  x: number;
  y: number;
}

/** A two-pointer pinch: the distance and scale when it began. */
interface Pinch {
  distance: number;
  scale: number;
}

/** Where a device sits on the graph. */
interface NodeSpec {
  id: string;
  x: number;
  y: number;
  /** Devices that are not in the shared demo network carry their own record. */
  device?: Omit<TopologyDevice, "id">;
}

/** A link of the demo site. `down` and `up` are its typical rates in Mb/s. */
interface LinkSpec {
  from: string;
  to: string;
  kind: LinkKind;
  capacity: number;
  down: number;
  up: number;
  port: string;
}

const TOPO_NODES: readonly NodeSpec[] = [
  { id: "wan1", x: 590, y: 40 },
  { id: "wan2", x: 790, y: 40 },
  { id: "gw", x: 690, y: 150 },
  {
    id: "fra",
    x: 990,
    y: 150,
    device: { type: "site", name: "Frankfurt DC", model: "Site-to-site VPN", ip: "10.8.0.1", status: "ok" },
  },
  { id: "core", x: 690, y: 270 },
  {
    id: "ws",
    x: 400,
    y: 270,
    device: { type: "desktop", name: "Workstations", model: "14 clients", status: "ok", group: true },
  },
  { id: "cam", x: 980, y: 270 },
  { id: "srv", x: 250, y: 395 },
  { id: "ap1", x: 630, y: 395 },
  { id: "ap2", x: 820, y: 395 },
  { id: "ap3", x: 1010, y: 395 },
  { id: "aiop1", x: -120, y: 525 },
  { id: "aiop2", x: 65, y: 525 },
  { id: "gpu", x: 250, y: 525 },
  { id: "nas", x: 435, y: 525 },
  {
    id: "wifi1",
    x: 630,
    y: 525,
    device: { type: "phone", name: "Wi-Fi clients", model: "9 clients", status: "ok", group: true },
  },
  {
    id: "wifi2",
    x: 820,
    y: 525,
    device: { type: "laptop", name: "Wi-Fi clients", model: "14 clients", status: "ok", group: true },
  },
];

const TOPO_LINKS: readonly LinkSpec[] = [
  { from: "wan1", to: "gw", kind: "wired", capacity: 1000, down: 420, up: 64, port: "ISP → WAN 1" },
  { from: "wan2", to: "gw", kind: "standby", capacity: 300, down: 0, up: 0, port: "LTE → WAN 2" },
  { from: "gw", to: "fra", kind: "vpn", capacity: 1000, down: 35, up: 48, port: "IPsec · AES-256" },
  { from: "gw", to: "core", kind: "wired", capacity: 10000, down: 380, up: 70, port: "Port 9 (SFP+) → Port 25" },
  { from: "core", to: "srv", kind: "wired", capacity: 10000, down: 210, up: 160, port: "Port 26 → Port 1" },
  { from: "core", to: "ap1", kind: "wired", capacity: 2500, down: 45, up: 8, port: "Port 3 (PoE+)" },
  { from: "core", to: "ap2", kind: "wired", capacity: 2500, down: 120, up: 22, port: "Port 4 (PoE+)" },
  { from: "core", to: "ap3", kind: "wired", capacity: 2500, down: 0, up: 0, port: "Port 5 (PoE+)" },
  { from: "core", to: "cam", kind: "wired", capacity: 1000, down: 2, up: 18, port: "Port 7 (PoE)" },
  { from: "core", to: "ws", kind: "wired", capacity: 1000, down: 160, up: 30, port: "Ports 10–23" },
  { from: "srv", to: "aiop1", kind: "wired", capacity: 10000, down: 140, up: 90, port: "Port 2" },
  { from: "srv", to: "aiop2", kind: "wired", capacity: 10000, down: 120, up: 80, port: "Port 3" },
  { from: "srv", to: "gpu", kind: "wired", capacity: 10000, down: 620, up: 540, port: "Port 5–6 (LAG)" },
  { from: "srv", to: "nas", kind: "wired", capacity: 10000, down: 60, up: 310, port: "Port 8" },
  { from: "ap1", to: "wifi1", kind: "wireless", capacity: 2880, down: 40, up: 7, port: "6 GHz · 160 MHz" },
  { from: "ap2", to: "wifi2", kind: "wireless", capacity: 2880, down: 110, up: 20, port: "5 GHz · 80 MHz" },
];

/** Inspector subtitle per link kind. */
const LINK_KIND_LABELS: Record<LinkKind, string> = {
  wired: "Wired link",
  wireless: "Wireless uplink",
  vpn: "Site-to-site VPN",
  standby: "Backup uplink",
};

/** Arrow keys move a focused card by 10 px (40 px with Shift) in these directions. */
const ARROW_MOVES: Partial<Record<string, Point>> = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
};

/** Samples in a link's rate history. */
const HISTORY_LENGTH = 60;

/** Width the inspector covers on a wide stage, so fit and centre keep devices clear of it. */
const INSPECTOR_SPACE = 300;

const elementOf = (target: EventTarget | null): Element | null => (target instanceof Element ? target : null);

const selectedNodeId = (selection: Selection | null): string | undefined =>
  selection && "node" in selection ? selection.node : undefined;

const selectedLink = (selection: Selection | null): TopologyLink | undefined =>
  selection && "link" in selection ? selection.link : undefined;

const isDeleteKey = (key: string): boolean => key === "Delete" || key === "Backspace";

/**
 * Editable site topology graph: traffic pixels on each link follow its measured rate, and devices or links open an
 * inspector when selected.
 */
class LnTopology extends LnBase {
  private readonly stage = this.$(".stage");
  private readonly world = this.$(".world");
  private readonly inspector = this.$(".insp");
  private readonly canvas = this.$<FxCanvas>("canvas.fx");
  private readonly view: View = { scale: 1, offsetX: 0, offsetY: 0 };
  /** View the camera eases to; null when it is still. */
  private goal: View | null = null;
  private readonly nodes = new Map<string, TopologyNode>();
  private links: TopologyLink[] = [];
  private selection: Selection | null = null;
  /** The link under the pointer. */
  private hovered: TopologyLink | null = null;
  /** Traffic pixels are drawn. */
  private traffic = true;
  private editing = false;
  private drag: Drag | null = null;
  private connecting: Connect | null = null;
  /** Active pointers on the stage, in stage pixels. */
  private readonly pointers = new Map<number, Point>();
  private pinch: Pinch | null = null;
  /** Link paths need sampling again after the graph changed. */
  private dirty = true;
  /** The user zoomed or panned, so a resize no longer refits the view. */
  private userView = false;
  /** Stage width the view was last fitted to. */
  private fittedWidth = 0;
  /** Cards are easing to their Tidy positions. */
  private tweening = false;

  constructor() {
    super(`
      :host { display: block; }
      .wrap { border: 1px solid var(--_bd); border-radius: 14px; background: var(--_bg); overflow: hidden; box-shadow: var(--_sh); }
      .tbar { display: flex; align-items: center; gap: 12px; padding: 10px 12px; border-bottom: 1px solid var(--_bd); flex-wrap: wrap; }
      .lt { display: grid; gap: 2px; min-width: 0; }
      .tot { display: flex; gap: 14px; font-family: var(--_mono); font-size: 12px; color: var(--_fg2); font-variant-numeric: tabular-nums; flex-wrap: wrap; }
      .tot b { font-weight: 500; color: var(--_fg); }
      .tools { margin-left: auto; display: flex; gap: 6px; align-items: center; flex-wrap: wrap; position: relative; }
      .zoom { display: inline-flex; align-items: center; border: 1px solid var(--_bd); border-radius: 8px; overflow: hidden; }
      .zoom button { border: 0; background: var(--_bg); width: 30px; height: 28px; display: grid; place-items: center; color: var(--_fg2); }
      .zoom button:hover { background: var(--_sunk); color: var(--_fg); }
      .zoom button svg { width: 14px; height: 14px; }
      .zoom span { min-width: 44px; text-align: center; font-family: var(--_mono); font-size: 11px; color: var(--_fg3); border-inline: 1px solid var(--_bd); line-height: 28px; }
      .menu { position: absolute; top: calc(100% + 6px); right: 0; z-index: 20; min-width: 190px; background: var(--_bg); border: 1px solid var(--_bd); border-radius: 10px; padding: 4px; box-shadow: var(--_shm); }
      .menu button { display: flex; align-items: center; gap: 9px; width: 100%; border: 0; background: none; padding: 7px 8px; border-radius: 7px; font-size: 12.5px; text-align: left; }
      .menu button:hover, .menu button:focus-visible { background: var(--_sunk); }
      .menu .ic { width: 16px; height: 16px; }
      .stage { position: relative; height: var(--h, 560px); overflow: hidden; touch-action: none; cursor: grab; outline: none;
        background-color: var(--_page); background-image: radial-gradient(circle, color-mix(in srgb, var(--_fg) 9%, transparent) 1px, transparent 1.2px); background-size: 22px 22px; }
      .stage.panning { cursor: grabbing; }
      .stage.hoverlink { cursor: pointer; }
      canvas.fx { position: absolute; inset: 0; width: 100%; height: 100%; }
      .world { position: absolute; left: 0; top: 0; transform-origin: 0 0; will-change: transform; }
      .nd { position: absolute; transform: translate(-50%, -50%); display: flex; align-items: center; gap: 9px; width: 176px; height: 50px; padding: 0 10px 0 8px; border-radius: 11px; border: 1px solid var(--_bd); background: var(--_bg); box-shadow: var(--_sh); cursor: pointer; user-select: none; -webkit-user-select: none; transition: box-shadow .15s, border-color .15s, opacity .2s; }
      .nd:hover { border-color: var(--_bd2); }
      .nd.sel { border-color: var(--_fg); box-shadow: 0 0 0 1px var(--_fg), var(--_shm); }
      .nd.off { opacity: .62; }
      .nd.inet { width: 170px; height: 42px; border-radius: 21px; }
      .nd.grp { width: 160px; height: 42px; border-style: dashed; background: var(--_page); box-shadow: none; }
      .nd.new { animation: pop .5s var(--_ease); }
      @keyframes pop { from { transform: translate(-50%, -50%) scale(.6); opacity: 0; } }
      .nd .ib { width: 32px; height: 32px; border-radius: 8px; background: var(--_sunk); display: grid; place-items: center; flex: none; color: var(--_fg2); }
      .nd.inet .ib, .nd.grp .ib { width: 26px; height: 26px; border-radius: 13px; }
      .nd .ib svg { width: 18px; height: 18px; }
      .nd.inet .ib svg, .nd.grp .ib svg { width: 15px; height: 15px; }
      .nd .tx { display: grid; min-width: 0; line-height: 1.25; }
      .nd .tx b { font-size: 12.5px; font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
      .nd .tx span { font-family: var(--_mono); font-size: 10.5px; color: var(--_fg3); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; font-variant-numeric: tabular-nums; }
      .nd .st { position: absolute; top: 7px; right: 8px; width: 7px; height: 7px; border-radius: 50%; background: var(--c); }
      .nd .hnd { position: absolute; right: -7px; top: 50%; width: 14px; height: 14px; margin-top: -7px; border-radius: 50%; border: 2px solid var(--_fg); background: var(--_bg); display: none; cursor: crosshair; }
      .edit .nd .hnd { display: block; }
      .edit .nd.drop { border-color: var(--_ac); box-shadow: 0 0 0 2px color-mix(in srgb, var(--_ac) 40%, transparent); }
      .lk { position: absolute; transform: translate(-50%, -50%); display: inline-flex; gap: 6px; align-items: center; padding: 2px 6px; border-radius: 6px; background: var(--_bg); border: 1px solid var(--_bd); font-family: var(--_mono); font-size: 10.5px; color: var(--_fg2); white-space: nowrap; font-variant-numeric: tabular-nums; pointer-events: none; transition: opacity .2s; }
      .lk i { font-style: normal; color: var(--_fg4); }
      .lk.sel { border-color: var(--_fg); color: var(--_fg); }
      .nolabels .lk { opacity: 0; }
      .legend { position: absolute; left: 12px; bottom: 12px; display: flex; gap: 12px; align-items: center; padding: 6px 10px; border-radius: 9px; background: var(--_bg); border: 1px solid var(--_bd); font-size: 11px; color: var(--_fg3); flex-wrap: wrap; max-width: calc(100% - 24px); }
      .legend span { display: inline-flex; align-items: center; gap: 6px; white-space: nowrap; }
      .legend svg { width: 22px; height: 6px; }
      .legend .px { width: 4px; height: 4px; background: var(--_e4); box-shadow: 0 0 6px var(--_e3); }
      .legend .px.u { background: color-mix(in srgb, var(--_e4) 60%, var(--_info)); }
      .hint { position: absolute; right: 12px; bottom: 12px; font-size: 11px; color: var(--_fg4); pointer-events: none; }
      .insp { position: absolute; top: 12px; right: 12px; bottom: 12px; width: min(292px, calc(100% - 24px)); background: var(--_bg); border: 1px solid var(--_bd); border-radius: 12px; box-shadow: var(--_shm); display: flex; flex-direction: column; overflow: hidden; z-index: 10; animation: slide .25s var(--_ease); cursor: default; }
      @keyframes slide { from { transform: translateX(16px); opacity: 0; } }
      .ih { display: flex; align-items: center; gap: 10px; padding: 12px 12px 10px; border-bottom: 1px solid var(--_bd); }
      .ih .ib { width: 36px; height: 36px; border-radius: 9px; background: var(--_sunk); display: grid; place-items: center; color: var(--_fg2); flex: none; }
      .ih .ib svg { width: 20px; height: 20px; }
      .ih .tx { min-width: 0; flex: 1; }
      .ih .tx b { display: block; font-size: 14px; font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
      .ih .x { width: 28px; height: 28px; border: 0; background: none; border-radius: 7px; color: var(--_fg3); display: grid; place-items: center; }
      .ih .x:hover { background: var(--_sunk); color: var(--_fg); }
      .ih .x svg { width: 14px; height: 14px; }
      .ib2 { flex: 1; overflow: auto; padding: 12px; display: grid; gap: 14px; align-content: start; }
      .kv { display: grid; grid-template-columns: auto 1fr; gap: 6px 12px; font-size: 12px; }
      .kv dt { color: var(--_fg3); }
      .kv dd { margin: 0; text-align: right; font-family: var(--_mono); font-size: 11.5px; font-variant-numeric: tabular-nums; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .rt { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
      .rt div { border: 1px solid var(--_bd); border-radius: 9px; padding: 8px 10px; }
      .rt small { display: block; font-size: 11px; color: var(--_fg3); }
      .rt b { font-family: var(--_mono); font-size: 15px; font-weight: 500; font-variant-numeric: tabular-nums; }
      .spk { width: 100%; height: 54px; display: block; }
      .spk .d { fill: none; stroke: var(--_e4); stroke-width: 1.5; }
      .spk .u { fill: none; stroke: var(--_fg3); stroke-width: 1.2; stroke-dasharray: 3 3; }
      .spk .a { fill: color-mix(in srgb, var(--_e4) 14%, transparent); }
      .meter { display: grid; gap: 8px; font-size: 12px; }
      .meter label { display: grid; grid-template-columns: 52px 1fr 36px; gap: 8px; align-items: center; color: var(--_fg3); }
      .meter span { text-align: right; font-family: var(--_mono); font-size: 11px; color: var(--_fg2); }
      .cons { display: grid; gap: 2px; }
      .cons button { display: flex; align-items: center; gap: 8px; border: 0; background: none; padding: 6px 4px; border-radius: 7px; text-align: left; font-size: 12px; }
      .cons button:hover { background: var(--_sunk); }
      .cons .ic { width: 15px; height: 15px; }
      .cons span:last-child { margin-left: auto; font-family: var(--_mono); font-size: 11px; color: var(--_fg3); font-variant-numeric: tabular-nums; }
      .acts { display: flex; gap: 6px; flex-wrap: wrap; padding: 10px 12px; border-top: 1px solid var(--_bd); }
      .acts .btn.dng { color: var(--_bad); }
      .h3 { font-size: 11px; font-weight: 500; color: var(--_fg3); margin-bottom: 6px; }
      @media (max-width: 560px) { .hint { display: none; } .tot { font-size: 11px; gap: 10px; } }
      `, `<div class="wrap">
        <div class="tbar"><div class="lt"><span class="eb">Topology</span><b class="ti"></b></div><div class="tot" aria-live="off"></div>
          <div class="tools">
            <button class="btn" type="button" data-a="edit" aria-pressed="false">Edit</button>
            <button class="btn" type="button" data-a="add" hidden aria-haspopup="menu">${icon("plus")}Add device</button>
            <div class="menu" role="menu" hidden>${NEW_DEVICE_TYPES.map((type) => `<button type="button" role="menuitem" data-t="${type}"><span class="ic">${icon(type)}</span>${NEW_DEVICE[type][0]}</button>`).join("")}</div>
            <button class="btn" type="button" data-a="traffic" aria-pressed="true">Traffic</button>
            <button class="btn" type="button" data-a="labels" aria-pressed="true">Rates</button>
            <button class="btn" type="button" data-a="tidy" title="Arrange as a tree">${icon("layout")}Tidy</button>
            <div class="zoom"><button type="button" data-a="out" aria-label="Zoom out">${icon("minus")}</button><span class="zl">100%</span><button type="button" data-a="in" aria-label="Zoom in">${icon("plus")}</button><button type="button" data-a="fit" aria-label="Fit to view">${icon("fit")}</button></div>
          </div></div>
        <div class="stage" tabindex="0" role="application" aria-label="Network topology. Tab to a device, Enter to inspect, arrow keys to move it.">
          <canvas class="fx" aria-hidden="true"></canvas><div class="world"></div>
          <div class="legend" aria-hidden="true"><span><svg viewBox="0 0 22 6"><path d="M0 3h22" stroke="currentColor" stroke-width="1.5"/></svg>Wired</span><span><svg viewBox="0 0 22 6"><path d="M0 3h22" stroke="currentColor" stroke-width="1.5" stroke-dasharray="4 3"/></svg>Wireless</span><span><svg viewBox="0 0 22 6"><path d="M0 3h22" stroke="currentColor" stroke-width="1.5" stroke-dasharray="1.5 3.5" stroke-linecap="round"/></svg>VPN</span><span><i class="px"></i>Download</span><span><i class="px u"></i>Upload</span></div>
          <span class="hint">Drag to pan · Ctrl + scroll to zoom</span>
          <aside class="insp" hidden aria-live="polite"></aside>
          <span class="sr" aria-live="polite"></span>
        </div></div>`);
  }

  /** Title shown in the toolbar. Read once when the element connects; later changes are ignored. */
  get label(): string {
    return this.getAttribute("label") || NET.site;
  }

  set label(value: string) {
    this.setAttribute("label", value);
  }

  /**
   * Stage height in pixels. Read once when the element connects. When it is not set, stages narrower than 640px
   * size their height to fit the graph.
   */
  get height(): number {
    return this.num("height", 560);
  }

  set height(value: number) {
    this.setAttribute("height", String(value));
  }

  protected override init(): void {
    this.$(".ti").textContent = this.label;
    if (this.hasAttribute("height")) this.stage.style.setProperty("--h", `${this.height}px`);
    for (const spec of TOPO_NODES) {
      const device = spec.device ? { ...spec.device, id: spec.id } : NET.devices.find((d) => d.id === spec.id);
      if (device) this.addNode(device, spec.x, spec.y);
    }
    for (const spec of TOPO_LINKS) {
      this.addLink(spec.from, spec.to, spec.kind, spec.capacity, spec.down, spec.up, spec.port);
    }
    this.wire();
    this.every(1000, () => this.updateRates());
    this.updateRates();
    this.totals();
  }

  /* ---------- model */

  private addNode(device: TopologyDevice, x: number, y: number, fresh = false): TopologyNode {
    const card = document.createElement("div");
    const variant = device.type === "internet" ? "inet" : device.group ? "grp" : "";
    card.className = `nd ${variant}${device.status === "offline" ? " off" : ""}${fresh ? " new" : ""}`;
    card.dataset.id = device.id;
    card.tabIndex = 0;
    card.setAttribute("role", "button");
    // groups, uplinks and sites show their description; devices their address
    const subtitle =
      device.group || device.type === "internet" || device.type === "site"
        ? device.model
        : device.status === "offline"
          ? "Offline"
          : device.ip;
    const dot = device.group ? "" : `<i class="st" style="--c:${statusColor(device.status)}"></i>`;
    card.innerHTML = `<span class="ib">${icon(device.type)}</span><span class="tx"><b>${esc(device.name)}</b><span>${esc(subtitle)}</span></span>${dot}<span class="hnd" title="Drag to connect"></span>`;
    card.setAttribute("aria-label", `${device.name}, ${statusLabel(device.status)}${device.ip ? `, ${device.ip}` : ""}`);
    this.world.append(card);
    const node: TopologyNode = {
      ...device,
      x,
      y,
      tx: x,
      ty: y,
      card,
      w: variant === "inet" ? 170 : variant === "grp" ? 160 : 176,
      h: variant ? 42 : 50,
    };
    this.nodes.set(device.id, node);
    this.place(node);
    this.dirty = true;
    return node;
  }

  private addLink(
    from: string,
    to: string,
    kind: LinkKind,
    capacity: number,
    down: number,
    up: number,
    port: string,
  ): TopologyLink {
    const chip = document.createElement("span");
    chip.className = "lk";
    this.world.append(chip);
    const link: TopologyLink = {
      from,
      to,
      kind,
      capacity,
      baseRates: [down, up],
      rates: [down, up],
      port,
      stream: new Stream(),
      downHistory: new Series(HISTORY_LENGTH, () => down * rand(0.8, 1.2)),
      upHistory: new Series(HISTORY_LENGTH, () => up * rand(0.8, 1.2)),
      chip,
    };
    const offline = this.nodes.get(from)?.status === "offline" || this.nodes.get(to)?.status === "offline";
    if (offline || kind === "standby") link.rates = [0, 0];
    this.links.push(link);
    this.dirty = true;
    return link;
  }

  private place(node: TopologyNode): void {
    node.card.style.left = `${node.x}px`;
    node.card.style.top = `${node.y}px`;
  }

  private deviceName(id: string): string {
    return this.nodes.get(id)?.name ?? id;
  }

  /** One live sample per second for every link, then the totals and an open inspector. */
  private updateRates(): void {
    for (const link of this.links) {
      const fromStatus = this.nodes.get(link.from)?.status;
      const toStatus = this.nodes.get(link.to)?.status;
      // nothing flows while the upstream end is down or busy, or the downstream end is offline or adopting
      const fromDown = fromStatus !== undefined && fromStatus !== "ok" && fromStatus !== "standby";
      const dead = link.kind === "standby" || fromDown || toStatus === "offline" || toStatus === "adopting";
      const next = (k: 0 | 1): number => {
        if (dead) return 0;
        // the GPU server bursts to almost twice its load for about 5 s of every 18 s
        const base = link.baseRates[k] * (link.to === "gpu" && Math.sin(now() * 0.35) > 0.6 ? 1.9 : 1);
        const drift = link.rates[k] * Math.exp(rand(-0.18, 0.18)) * 0.75 + base * 0.25;
        const noise = base > 0 ? rand(-1, 1) * base * 0.05 : 0;
        return clamp(drift + noise, 0, link.capacity * 0.98);
      };
      link.rates = [next(0), next(1)];
      link.downHistory.push(link.rates[0]);
      link.upHistory.push(link.rates[1]);
      const idle = link.rates[0] + link.rates[1] < 0.05;
      link.chip.hidden = idle;
      if (!idle) {
        link.chip.innerHTML = `<i>↓</i>${fmtRate(link.rates[0], true)} <i>↑</i>${fmtRate(link.rates[1], true)}`;
      }
    }
    this.totals();
    if (this.selection) this.inspect(this.selection, true);
  }

  private totals(): void {
    const uplinks = this.links.filter((link) => this.nodes.get(link.from)?.type === "internet");
    const down = uplinks.reduce((sum, link) => sum + link.rates[0], 0);
    const up = uplinks.reduce((sum, link) => sum + link.rates[1], 0);
    const nodes = [...this.nodes.values()];
    const devices = nodes.filter((node) => !node.group && node.type !== "internet" && node.type !== "site");
    const online = devices.filter((node) => node.status === "ok").length;
    const clients = nodes.filter((node) => node.group).reduce((sum, node) => sum + parseInt(node.model, 10), 0);
    this.$(".tot").innerHTML =
      `<span>WAN <b>↓ ${fmtRate(down)}</b> <b>↑ ${fmtRate(up)}</b></span>` +
      `<span><b>${online}/${devices.length}</b> devices online</span><span><b>${clients}</b> clients</span>`;
  }

  /* ---------- view */

  /** Graph coordinates to stage pixels. */
  private toStage(x: number, y: number): Point {
    const view = this.view;
    return [x * view.scale + view.offsetX, y * view.scale + view.offsetY];
  }

  /** Stage pixels to graph coordinates. */
  private toGraph(x: number, y: number): Point {
    const view = this.view;
    return [(x - view.offsetX) / view.scale, (y - view.offsetY) / view.scale];
  }

  private applyView(): void {
    const { scale, offsetX, offsetY } = this.view;
    this.world.style.transform = `translate(${offsetX}px, ${offsetY}px) scale(${scale})`;
    this.$(".zl").textContent = `${Math.round(scale * 100)}%`;
  }

  /** Zoom by `factor` (30% to 220%) and keep the graph point under the stage point (`sx`, `sy`) in place. */
  private zoomAt(factor: number, sx: number, sy: number): void {
    const view = this.view;
    const scale = clamp(view.scale * factor, 0.3, 2.2);
    const [wx, wy] = this.toGraph(sx, sy);
    view.scale = scale;
    view.offsetX = sx - wx * scale;
    view.offsetY = sy - wy * scale;
    this.goal = null;
    this.userView = true;
    this.applyView();
    this.kick();
  }

  /**
   * Scales and centres the view so every device fits. Animates unless `anim` is false or reduced motion is on.
   * Same as the Fit to view button.
   */
  fit(anim = true): void {
    const stage = this.stage;
    const width = stage.clientWidth;
    if (!width) return;
    let x0 = 1e9;
    let y0 = 1e9;
    let x1 = -1e9;
    let y1 = -1e9;
    for (const node of this.nodes.values()) {
      x0 = Math.min(x0, node.tx - node.w / 2);
      x1 = Math.max(x1, node.tx + node.w / 2);
      y0 = Math.min(y0, node.ty - node.h / 2);
      y1 = Math.max(y1, node.ty + node.h / 2);
    }
    const pad = 36;
    const inspectorSpace = this.selection && width > 700 ? INSPECTOR_SPACE : 0;
    let goal: View;
    if (width < 640) {
      // narrow screens: keep labels legible, centre on the core and let the graph be panned
      const scale = 0.62;
      const centre = this.nodes.get("core") || this.nodes.get("gw");
      const cx = centre ? centre.tx : (x0 + x1) / 2;
      if (!this.hasAttribute("height")) this.setStageHeight(`${Math.round((y1 - y0) * scale + pad * 2 + 40)}px`);
      goal = { scale, offsetX: width / 2 - cx * scale, offsetY: pad - y0 * scale };
    } else {
      if (!this.hasAttribute("height") && stage.style.getPropertyValue("--h")) {
        // the narrow height goes first; the fit runs again once the stage has its regular height
        this.setStageHeight("", () => this.fit(anim));
        return;
      }
      const height = stage.clientHeight;
      const scale = clamp(
        Math.min((width - inspectorSpace - pad * 2) / (x1 - x0), (height - pad * 2 - 30) / (y1 - y0)),
        0.45,
        1.25,
      );
      goal = {
        scale,
        offsetX: (width - inspectorSpace) / 2 - ((x0 + x1) / 2) * scale,
        offsetY: (height - 30) / 2 - ((y0 + y1) / 2) * scale,
      };
    }
    if (anim && !reduced()) {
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
    const stage = this.stage;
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
    const width = this.stage.clientWidth;
    if (width && width !== this.fittedWidth && !this.userView) {
      this.fittedWidth = width;
      this.fit(false);
    }
    this.dirty = true;
  }

  /** Arranges the devices as a tree from the uplinks down, then fits the view. Same as the Tidy button. */
  tidy(): void {
    // each device hangs below the first link that reaches it; the backup uplink is not part of the tree
    const children = new Map<string, string[]>();
    const parent = new Map<string, string>();
    for (const link of this.links) {
      if (link.kind === "standby" || parent.has(link.to)) continue;
      parent.set(link.to, link.from);
      const siblings = children.get(link.from) ?? [];
      siblings.push(link.to);
      children.set(link.from, siblings);
    }
    const isBackupUplink = (id: string): boolean =>
      this.nodes.get(id)?.type === "internet" && this.links.some((link) => link.kind === "standby" && link.from === id);
    const roots = [...this.nodes.keys()].filter((id) => !parent.has(id) && !isBackupUplink(id));
    const columnWidth = 192;
    const rowHeight = 122;
    const targetX = (id: string): number => this.nodes.get(id)?.tx ?? 0;
    let slot = 0;
    // leaves take the next free column; a parent sits centred over its first and last child
    const arrange = (id: string, depth: number): void => {
      const node = this.nodes.get(id);
      if (!node) return;
      const kids = children.get(id) ?? [];
      if (!kids.length) {
        node.tx = slot++ * columnWidth;
      } else {
        kids.forEach((kid) => arrange(kid, depth + 1));
        node.tx = (targetX(kids[0]) + targetX(kids[kids.length - 1])) / 2;
      }
      node.ty = depth * rowHeight;
    };
    roots.forEach((root) => arrange(root, 0));
    // the backup uplink sits one column right of the gateway, on the row above it
    const standby = this.links.find((link) => link.kind === "standby");
    if (standby) {
      const backup = this.nodes.get(standby.from);
      const gateway = this.nodes.get(standby.to);
      if (backup && gateway) {
        backup.tx = gateway.tx + columnWidth;
        backup.ty = gateway.ty - rowHeight;
      }
    }
    this.tweening = true;
    this.fit();
    this.kick();
  }

  /* ---------- selection & inspector */

  private select(selection: Selection | null): void {
    this.selection = selection;
    const nodeId = selectedNodeId(selection);
    const link = selectedLink(selection);
    for (const node of this.nodes.values()) node.card.classList.toggle("sel", nodeId === node.id);
    for (const other of this.links) other.chip.classList.toggle("sel", link === other);
    this.inspector.hidden = !selection;
    if (selection) {
      this.inspect(selection);
      const name =
        "node" in selection
          ? this.deviceName(selection.node)
          : `${this.deviceName(selection.link.from)} to ${this.deviceName(selection.link.to)}`;
      this.$(".sr").textContent = `Selected ${name}`;
      const detail: LnTopologySelectDetail =
        "node" in selection ? { device: selection.node } : { link: [selection.link.from, selection.link.to] };
      this.emit<LnTopologySelectDetail>("select", detail);
    }
    this.kick();
  }

  /** Render the inspector for a selection. `live` only refreshes the rates when it already shows that selection. */
  private inspect(selection: Selection, live = false): void {
    if ("link" in selection) {
      this.inspectLink(selection.link, live);
      return;
    }
    const node = this.nodes.get(selection.node);
    if (node) this.inspectNode(node, live);
    else this.select(null);
  }

  private inspectNode(node: TopologyNode, live: boolean): void {
    const inspector = this.inspector;
    const links = this.links.filter((link) => link.from === node.id || link.to === node.id);
    // seen from the device: what arrives on its uplinks is download, what it sends down its own links is upload
    const inbound = (link: TopologyLink): boolean => link.to === node.id;
    const rates = links.reduce<Rates>(
      (sum, link) => [
        sum[0] + (inbound(link) ? link.rates[0] : link.rates[1]),
        sum[1] + (inbound(link) ? link.rates[1] : link.rates[0]),
      ],
      [0, 0],
    );
    const downHistory = Array.from({ length: HISTORY_LENGTH }, (_, k) =>
      links.reduce((sum, link) => sum + (inbound(link) ? link.downHistory.v[k] : link.upHistory.v[k]), 0),
    );
    const upHistory = Array.from({ length: HISTORY_LENGTH }, (_, k) =>
      links.reduce((sum, link) => sum + (inbound(link) ? link.upHistory.v[k] : link.downHistory.v[k]), 0),
    );
    if (live && inspector.dataset.k === node.id) {
      this.fillRates(rates, downHistory, upHistory);
      return;
    }
    inspector.dataset.k = node.id;

    const details: Array<[label: string, value: string | null | undefined]> = [
      ["Model", node.model],
      ["IP address", node.ip],
      ["MAC", node.mac],
      ["Firmware", node.fw],
      ["Uptime", node.uptime ? fmtDur(node.uptime) : null],
    ];
    const rows = details.filter((entry): entry is [string, string] => Boolean(entry[1]));
    const connections = links.flatMap((link) => {
      const other = this.nodes.get(link.from === node.id ? link.to : link.from);
      return other ? [{ link, other }] : [];
    });
    const color = statusColor(node.status);
    const meters =
      node.cpu != null && node.status === "ok"
        ? `<div class="meter"><label>CPU<div class="bar"><i style="width:${node.cpu}%;--c:var(--_fg2)"></i></div><span>${node.cpu}%</span></label><label>Memory<div class="bar"><i style="width:${node.mem}%;--c:var(--_fg2)"></i></div><span>${node.mem}%</span></label></div>`
        : "";
    const connectionList = connections
      .map(
        ({ link, other }) =>
          `<button type="button" data-o="${other.id}"><span class="ic">${icon(other.type)}</span><span>${esc(other.name)}</span><span>${fmtRate(link.rates[0] + link.rates[1], true)}</span></button>`,
      )
      .join("");
    const canRestart = !(node.group || node.type === "internet" || node.type === "site");
    const restart = canRestart ? '<button class="btn" type="button" data-x="restart">Restart</button>' : "";
    const remove =
      this.editing && node.type !== "internet"
        ? `<button class="btn dng" type="button" data-x="remove">${icon("trash")}Remove</button>`
        : "";
    inspector.innerHTML = `<div class="ih"><span class="ib">${icon(node.type)}</span><span class="tx"><b>${esc(node.name)}</b><span class="pill" style="--c:${color}"><i class="dot" style="--c:${color}"></i>${statusLabel(node.status)}</span></span><button class="x" type="button" aria-label="Close">${icon("close")}</button></div>
          <div class="ib2"><div class="rt"><div><small>Download</small><b class="rd"></b></div><div><small>Upload</small><b class="ru"></b></div></div>
          <svg class="spk" viewBox="0 0 260 54" preserveAspectRatio="none" aria-hidden="true"><path class="a"/><path class="d"/><path class="u"/></svg>
          <dl class="kv">${rows.map(([label, value]) => `<dt>${label}</dt><dd>${esc(value)}</dd>`).join("")}</dl>
          ${meters}
          <div><div class="h3">Connections · ${connections.length}</div><div class="cons">${connectionList}</div></div></div>
          <div class="acts"><button class="btn" type="button" data-x="locate">Locate</button>${restart}${remove}</div>`;
    this.fillRates(rates, downHistory, upHistory);

    this.$$(".insp .cons button").forEach((button, index) => {
      const other = connections[index].other;
      button.addEventListener("click", () => {
        this.select({ node: other.id });
        this.center(other);
      });
    });
    this.$('.insp [data-x="locate"]').addEventListener("click", () => {
      this.center(node);
      node.card.animate(
        [{ boxShadow: "0 0 0 0 color-mix(in srgb, var(--_fg) 60%, transparent)" }, { boxShadow: "0 0 0 14px transparent" }],
        { duration: 700, iterations: 2 },
      );
    });
    inspector.querySelector('[data-x="restart"]')?.addEventListener("click", () => this.restart(node));
    inspector.querySelector('[data-x="remove"]')?.addEventListener("click", () => this.removeNode(node));
    this.wireClose();
  }

  private inspectLink(link: TopologyLink, live: boolean): void {
    const inspector = this.inspector;
    const key = `${link.from}>${link.to}`;
    if (live && inspector.dataset.k === key) {
      this.fillRates(link.rates, link.downHistory.v, link.upHistory.v, link);
      return;
    }
    inspector.dataset.k = key;
    const from = esc(this.deviceName(link.from));
    const to = esc(this.deviceName(link.to));
    const glyph = link.kind === "wireless" ? "ap" : link.kind === "vpn" ? "vpn" : "link";
    const actions = this.editing
      ? `<button class="btn dng" type="button" data-x="unlink">${icon("trash")}Remove link</button>`
      : '<span class="sub">Turn on Edit to change links.</span>';
    inspector.innerHTML = `<div class="ih"><span class="ib">${icon(glyph)}</span><span class="tx"><b>${from} → ${to}</b><span class="sub">${LINK_KIND_LABELS[link.kind]}</span></span><button class="x" type="button" aria-label="Close">${icon("close")}</button></div>
          <div class="ib2"><div class="rt"><div><small>Down · to ${to}</small><b class="rd"></b></div><div><small>Up · to ${from}</small><b class="ru"></b></div></div>
          <svg class="spk" viewBox="0 0 260 54" preserveAspectRatio="none" aria-hidden="true"><path class="a"/><path class="d"/><path class="u"/></svg>
          <dl class="kv"><dt>Capacity</dt><dd>${fmtRate(link.capacity)}</dd><dt>Utilisation</dt><dd class="ut"></dd><dt>Path</dt><dd>${esc(link.port)}</dd></dl></div>
          <div class="acts">${actions}</div>`;
    this.fillRates(link.rates, link.downHistory.v, link.upHistory.v, link);
    inspector.querySelector('[data-x="unlink"]')?.addEventListener("click", () => this.removeLink(link));
    this.wireClose();
  }

  private wireClose(): void {
    this.$(".insp .x").addEventListener("click", () => {
      this.select(null);
      this.stage.focus();
    });
  }

  /** Rates, sparkline and, for a link, utilisation (the busier direction as a share of capacity). */
  private fillRates(rates: Rates, downHistory: number[], upHistory: number[], link?: TopologyLink): void {
    this.$(".insp .rd").textContent = fmtRate(rates[0]);
    this.$(".insp .ru").textContent = fmtRate(rates[1]);
    const max = Math.max(...downHistory, ...upHistory, 1) * 1.15;
    const downPath = sparkPath(downHistory, 260, 54, max, 2);
    this.$<SVGPathElement>(".insp .spk .d").setAttribute("d", downPath);
    this.$<SVGPathElement>(".insp .spk .a").setAttribute("d", `${downPath} L260,54 L0,54 Z`);
    this.$<SVGPathElement>(".insp .spk .u").setAttribute("d", sparkPath(upHistory, 260, 54, max, 2));
    if (link) {
      this.$(".insp .ut").textContent = `${((Math.max(rates[0], rates[1]) / link.capacity) * 100).toFixed(1)}%`;
    }
  }

  /** Ease the view to a device, zooming in to at least 80%. */
  private center(node: TopologyNode): void {
    const stage = this.stage;
    const width = stage.clientWidth - (stage.clientWidth > 700 ? INSPECTOR_SPACE : 0);
    const height = stage.clientHeight;
    const scale = Math.max(this.view.scale, 0.8);
    this.goal = { scale, offsetX: width / 2 - node.x * scale, offsetY: height / 2 - node.y * scale };
    this.kick();
  }

  private restart(node: TopologyNode): void {
    const previous = node.status;
    node.status = "updating";
    this.refreshNode(node);
    this.updateRates();
    setTimeout(() => {
      node.status = previous === "offline" ? "ok" : previous;
      node.uptime = 60;
      this.refreshNode(node);
      this.updateRates();
    }, 2600);
    this.emit<{ device: string }>("restart", { device: node.id });
  }

  /** Show a node's new status on its card, and in the inspector when it is selected. */
  private refreshNode(node: TopologyNode): void {
    const card = node.card;
    card.classList.toggle("off", node.status === "offline");
    card.querySelector<HTMLElement>(".st")?.style.setProperty("--c", statusColor(node.status));
    const subtitle = card.querySelector(".tx span");
    if (subtitle && !node.group && node.type !== "internet" && node.type !== "site") {
      subtitle.textContent =
        node.status === "offline"
          ? "Offline"
          : node.status === "updating"
            ? "Restarting…"
            : node.status === "adopting"
              ? "Adopting…"
              : (node.ip ?? "");
    }
    card.setAttribute("aria-label", `${node.name}, ${statusLabel(node.status)}`);
    const selection = this.selection;
    if (selection && selectedNodeId(selection) === node.id) {
      this.inspector.dataset.k = "";
      this.inspect(selection);
    }
  }

  private removeNode(node: TopologyNode): void {
    for (const link of this.links.filter((other) => other.from === node.id || other.to === node.id)) {
      this.removeLink(link, true);
    }
    node.card.remove();
    this.nodes.delete(node.id);
    this.select(null);
    this.totals();
    this.dirty = true;
    this.emit<LnTopologyChangeDetail>("change", { removed: node.id });
  }

  /** Remove a link; `quiet` skips clearing the selection and the `change` event (used when removing a device). */
  private removeLink(link: TopologyLink, quiet = false): void {
    link.chip.remove();
    this.links = this.links.filter((other) => other !== link);
    if (!quiet) {
      this.select(null);
      this.emit<LnTopologyChangeDetail>("change", { unlinked: [link.from, link.to] });
    }
    this.dirty = true;
    this.totals();
    this.kick();
  }

  /**
   * Adds a device near the centre of the view, selects it and fires `change` with `added`. The device shows
   * Adopting for 2.4 s. Works with edit mode off.
   */
  addDevice(type: LnTopologyDeviceType): void {
    const [label, model] = NEW_DEVICE[type];
    const count = [...this.nodes.values()].filter((node) => node.type === type).length + 1;
    const id = `${type}-${Date.now().toString(36)}`;
    const stage = this.stage;
    const [x, y] = this.toGraph(stage.clientWidth / 2 + rand(-40, 40), stage.clientHeight / 2 + rand(-30, 30));
    // access points go to the Wi-Fi subnet, cameras to the camera subnet, the rest to the server subnet
    const subnet = type === "ap" ? 10 : type === "camera" ? 30 : 20;
    const node = this.addNode(
      {
        id,
        type,
        name: `${label} ${count}`,
        model,
        ip: `10.0.${subnet}.${100 + count}`,
        status: "adopting",
        fw: "—",
        uptime: 0,
        cpu: 4,
        mem: 12,
      },
      x,
      y,
      true,
    );
    this.refreshNode(node);
    setTimeout(() => {
      node.status = "ok";
      node.uptime = 30;
      this.refreshNode(node);
      this.totals();
    }, 2400);
    this.select({ node: id });
    this.totals();
    this.emit<LnTopologyChangeDetail>("change", { added: id });
  }

  /* ---------- events */

  private wire(): void {
    const stage = this.stage;
    for (const button of this.$$<HTMLButtonElement>(".tools [data-a]")) {
      button.addEventListener("click", () => {
        this.runTool(button);
        this.kick();
      });
    }
    const menu = this.$(".menu");
    const menuItems = this.$$<HTMLButtonElement>(".menu button");
    menuItems.forEach((item, index) => {
      item.addEventListener("click", () => {
        menu.hidden = true;
        this.addDevice(NEW_DEVICE_TYPES[index]);
      });
    });
    menu.addEventListener("keydown", (event) => {
      const index = menuItems.findIndex((item) => item === this.root.activeElement);
      if (event.key === "ArrowDown") {
        event.preventDefault();
        menuItems[(index + 1) % menuItems.length].focus();
      }
      if (event.key === "ArrowUp") {
        event.preventDefault();
        menuItems[(index - 1 + menuItems.length) % menuItems.length].focus();
      }
      if (event.key === "Escape") {
        menu.hidden = true;
        this.$('[data-a="add"]').focus();
      }
    });
    stage.addEventListener("pointerdown", (event) => this.onPointerDown(event));
    stage.addEventListener("pointermove", (event) => this.onPointerMove(event));
    stage.addEventListener("pointerup", (event) => this.onPointerUp(event));
    stage.addEventListener("pointercancel", (event) => this.onPointerUp(event));
    stage.addEventListener("pointerleave", () => {
      if (!this.hovered) return;
      this.hovered = null;
      stage.classList.remove("hoverlink");
      this.kick();
    });
    stage.addEventListener(
      "wheel",
      (event) => {
        // plain wheel scrolls the page; Ctrl or ⌘ with the wheel zooms
        if (!event.ctrlKey && !event.metaKey) return;
        event.preventDefault();
        const [sx, sy] = this.stagePoint(event);
        this.zoomAt(Math.exp(-event.deltaY * 0.0022), sx, sy);
      },
      { passive: false },
    );
    stage.addEventListener("keydown", (event) => this.onKeyDown(event));
    // close the menu on any press outside the element
    document.addEventListener("pointerdown", (event) => {
      if (!event.composedPath().includes(this)) menu.hidden = true;
    });
  }

  /** A toolbar button: Edit, Add device, Traffic, Rates, Tidy and the zoom controls. */
  private runTool(button: HTMLButtonElement): void {
    const stage = this.stage;
    const action = button.dataset.a;
    if (action === "edit") {
      this.editing = !this.editing;
      button.setAttribute("aria-pressed", String(this.editing));
      stage.classList.toggle("edit", this.editing);
      this.$('[data-a="add"]').hidden = !this.editing;
      this.$(".menu").hidden = true;
      // the inspector offers Remove only in edit mode
      if (this.selection) {
        this.inspector.dataset.k = "";
        this.inspect(this.selection);
      }
    }
    if (action === "add") {
      const menu = this.$(".menu");
      menu.hidden = !menu.hidden;
      if (!menu.hidden) this.$(".menu button").focus();
    }
    if (action === "traffic") {
      this.traffic = !this.traffic;
      button.setAttribute("aria-pressed", String(this.traffic));
    }
    if (action === "labels") {
      const on = button.getAttribute("aria-pressed") !== "true";
      button.setAttribute("aria-pressed", String(on));
      stage.classList.toggle("nolabels", !on);
    }
    if (action === "tidy") this.tidy();
    if (action === "fit") this.fit();
    if (action === "in" || action === "out") {
      this.zoomAt(action === "in" ? 1.2 : 1 / 1.2, stage.clientWidth / 2, stage.clientHeight / 2);
    }
  }

  /** Pointer position in stage pixels. */
  private stagePoint(event: MouseEvent): Point {
    const box = this.stage.getBoundingClientRect();
    return [event.clientX - box.left, event.clientY - box.top];
  }

  /** The device card under the pointer. */
  private cardAt(event: MouseEvent): HTMLElement | null {
    // not every browser implements elementFromPoint on shadow roots
    return this.root.elementFromPoint?.(event.clientX, event.clientY)?.closest<HTMLElement>(".nd") ?? null;
  }

  private nodeOfCard(card: HTMLElement | null): TopologyNode | undefined {
    const id = card?.dataset.id;
    return id === undefined ? undefined : this.nodes.get(id);
  }

  private onPointerDown(event: PointerEvent): void {
    const target = elementOf(event.target);
    if (target?.closest(".insp, .legend")) return;
    const [sx, sy] = this.stagePoint(event);
    this.pointers.set(event.pointerId, [sx, sy]);
    try {
      this.stage.setPointerCapture(event.pointerId);
    } catch {
      // capture throws for a pointer that is no longer active; the gesture works without it
    }
    if (this.pointers.size === 2) {
      const [p, q] = [...this.pointers.values()];
      this.pinch = { distance: Math.hypot(p[0] - q[0], p[1] - q[1]), scale: this.view.scale };
      this.drag = null;
      return;
    }
    const node = this.nodeOfCard(target?.closest<HTMLElement>(".nd") ?? null);
    if (node && this.editing && target?.closest(".hnd")) {
      this.connecting = { from: node, x: sx, y: sy };
      this.kick();
      return;
    }
    if (node) {
      this.drag = { kind: "node", node, startX: sx, startY: sy, nodeX: node.x, nodeY: node.y, moved: false };
      return;
    }
    const link = this.hitLink(sx, sy);
    if (link) {
      this.select({ link });
      return;
    }
    this.drag = {
      kind: "pan",
      startX: sx,
      startY: sy,
      offsetX: this.view.offsetX,
      offsetY: this.view.offsetY,
      moved: false,
    };
    this.goal = null;
  }

  private onPointerMove(event: PointerEvent): void {
    const [sx, sy] = this.stagePoint(event);
    if (this.pointers.has(event.pointerId)) this.pointers.set(event.pointerId, [sx, sy]);
    const pinch = this.pinch;
    if (pinch && this.pointers.size === 2) {
      const [p, q] = [...this.pointers.values()];
      const distance = Math.hypot(p[0] - q[0], p[1] - q[1]);
      this.zoomAt((pinch.scale * distance) / pinch.distance / this.view.scale, (p[0] + q[0]) / 2, (p[1] + q[1]) / 2);
      return;
    }
    const connect = this.connecting;
    if (connect) {
      connect.x = sx;
      connect.y = sy;
      const over = this.cardAt(event);
      for (const card of this.$$(".nd")) {
        card.classList.toggle("drop", card === over && card.dataset.id !== connect.from.id);
      }
      this.kick();
      return;
    }
    const drag = this.drag;
    if (drag) {
      // a press that moves less than 3 px is a click
      if (Math.hypot(sx - drag.startX, sy - drag.startY) > 3) drag.moved = true;
      if (drag.kind === "pan") {
        this.userView = true;
        this.view.offsetX = drag.offsetX + sx - drag.startX;
        this.view.offsetY = drag.offsetY + sy - drag.startY;
        this.applyView();
        this.stage.classList.add("panning");
      } else if (drag.moved) {
        const node = drag.node;
        node.tx = drag.nodeX + (sx - drag.startX) / this.view.scale;
        node.ty = drag.nodeY + (sy - drag.startY) / this.view.scale;
        node.x = node.tx;
        node.y = node.ty;
        this.place(node);
        this.dirty = true;
      }
      this.kick();
      return;
    }
    const link = elementOf(event.target)?.closest(".nd") ? null : this.hitLink(sx, sy);
    if (link !== this.hovered) {
      this.hovered = link;
      this.stage.classList.toggle("hoverlink", !!link);
      this.kick();
    }
  }

  private onPointerUp(event: PointerEvent): void {
    this.pointers.delete(event.pointerId);
    if (this.pointers.size < 2) this.pinch = null;
    const connect = this.connecting;
    if (connect) {
      const over = this.cardAt(event);
      for (const card of this.$$(".nd")) card.classList.remove("drop");
      const fromId = connect.from.id;
      const toId = over?.dataset.id;
      if (
        toId !== undefined &&
        toId !== fromId &&
        !this.links.some(
          (link) => (link.from === fromId && link.to === toId) || (link.to === fromId && link.from === toId),
        )
      ) {
        const link = this.addLink(fromId, toId, "wired", 1000, rand(8, 60), rand(2, 20), "New link");
        this.select({ link });
        this.emit<LnTopologyChangeDetail>("change", { linked: [link.from, link.to] });
      }
      this.connecting = null;
      this.kick();
      return;
    }
    const drag = this.drag;
    this.drag = null;
    this.stage.classList.remove("panning");
    if (drag && !drag.moved) {
      // a click: select the card, or clear the selection on the background
      if (drag.kind === "node") this.select({ node: drag.node.id });
      else this.select(null);
    } else if (drag?.kind === "node") {
      const { node } = drag;
      this.emit<{ device: string; x: number; y: number }>("move", {
        device: node.id,
        x: Math.round(node.x),
        y: Math.round(node.y),
      });
    }
  }

  private onKeyDown(event: KeyboardEvent): void {
    const origin = event.composedPath()[0];
    const card = origin instanceof Element ? origin.closest<HTMLElement>(".nd") : null;
    const stage = this.stage;
    if (event.key === "Escape") {
      this.select(null);
      this.$(".menu").hidden = true;
      return;
    }
    if (!card) {
      // the stage itself has focus: zoom and fit, or remove the selected link
      if (event.key === "+" || event.key === "=") this.zoomAt(1.2, stage.clientWidth / 2, stage.clientHeight / 2);
      else if (event.key === "-") this.zoomAt(1 / 1.2, stage.clientWidth / 2, stage.clientHeight / 2);
      else if (event.key === "0") this.fit();
      else if (isDeleteKey(event.key) && this.editing) {
        const link = selectedLink(this.selection);
        if (link) {
          event.preventDefault();
          this.removeLink(link);
        }
      }
      return;
    }
    const node = this.nodeOfCard(card);
    if (!node) return;
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      this.select({ node: node.id });
      return;
    }
    if (isDeleteKey(event.key) && this.editing && node.type !== "internet") {
      event.preventDefault();
      this.removeNode(node);
      return;
    }
    const direction = ARROW_MOVES[event.key];
    if (!direction) return;
    event.preventDefault();
    const distance = event.shiftKey ? 40 : 10;
    node.tx = node.x + direction[0] * distance;
    node.ty = node.y + direction[1] * distance;
    node.x = node.tx;
    node.y = node.ty;
    this.place(node);
    this.dirty = true;
    this.kick();
  }

  /* ---------- geometry */

  /** Bezier control points from A to B: leaving bottom/top edges for vertical links, side edges otherwise. */
  private anchors(a: TopologyNode, b: TopologyNode): [Point, Point, Point, Point] {
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    if (Math.abs(dy) > 40) {
      const side = Math.sign(dy) || 1;
      const start: Point = [a.x, a.y + (side * a.h) / 2];
      const end: Point = [b.x, b.y - (side * b.h) / 2];
      const bend = (end[1] - start[1]) * 0.55;
      return [start, [start[0], start[1] + bend], [end[0], end[1] - bend], end];
    }
    const side = Math.sign(dx) || 1;
    const start: Point = [a.x + (side * a.w) / 2, a.y];
    const end: Point = [b.x - (side * b.w) / 2, b.y];
    const bend = (end[0] - start[0]) * 0.5;
    return [start, [start[0] + bend, start[1]], [end[0] - bend, end[1]], end];
  }

  /** Sample every link's curve and move its rate chip onto it. */
  private paths(): void {
    for (const link of this.links) {
      const from = this.nodes.get(link.from);
      const to = this.nodes.get(link.to);
      if (!from || !to) continue;
      const path = samplePath(this.anchors(from, to), 36);
      link.path = path;
      const mid = along(path, path.len * (Math.abs(to.y - from.y) > 20 ? 0.62 : 0.5));
      link.chip.style.left = `${mid[0]}px`;
      link.chip.style.top = `${mid[1]}px`;
    }
  }

  /** The link closest to a stage point, within 7 screen pixels. */
  private hitLink(sx: number, sy: number): TopologyLink | null {
    const [wx, wy] = this.toGraph(sx, sy);
    let best: TopologyLink | null = null;
    let bestDistance = 7 / this.view.scale;
    for (const link of this.links) {
      if (!link.path) continue;
      for (const point of link.path.pts) {
        const distance = Math.hypot(point[0] - wx, point[1] - wy);
        if (distance < bestDistance) {
          bestDistance = distance;
          best = link;
        }
      }
    }
    return best;
  }

  /* ---------- render */

  private easeView(goal: View, dt: number): void {
    const view = this.view;
    const k = Math.min(1, dt * 9);
    view.scale = lerp(view.scale, goal.scale, k);
    view.offsetX = lerp(view.offsetX, goal.offsetX, k);
    view.offsetY = lerp(view.offsetY, goal.offsetY, k);
    this.applyView();
    const arrived =
      Math.abs(view.scale - goal.scale) < 0.001 &&
      Math.abs(view.offsetX - goal.offsetX) < 0.3 &&
      Math.abs(view.offsetY - goal.offsetY) < 0.3;
    if (arrived) {
      Object.assign(view, goal);
      this.goal = null;
    }
  }

  private tweenNodes(dt: number): void {
    let moving = false;
    for (const node of this.nodes.values()) {
      const k = Math.min(1, reduced() ? 1 : dt * 8);
      node.x = lerp(node.x, node.tx, k);
      node.y = lerp(node.y, node.ty, k);
      if (Math.abs(node.x - node.tx) > 0.3 || Math.abs(node.y - node.ty) > 0.3) {
        moving = true;
      } else {
        node.x = node.tx;
        node.y = node.ty;
      }
      this.place(node);
    }
    this.dirty = true;
    if (!moving) this.tweening = false;
  }

  private dashFor(link: TopologyLink): number[] {
    if (link.kind === "wireless") return [5, 4];
    if (link.kind === "vpn") return [1.5, 4.5];
    if (link.kind === "standby") return [6, 5];
    return this.nodes.get(link.to)?.status === "offline" ? [2, 4] : [];
  }

  protected override frame(_t: number, dt: number): boolean {
    const palette = this.P;
    const canvas = this.canvas;
    const ctx = canvas._g;
    if (!ctx) return false;
    let busy = this.traffic && !reduced();
    if (this.goal) {
      this.easeView(this.goal, dt);
      busy = true;
    }
    if (this.tweening) {
      this.tweenNodes(dt);
      busy = true;
    }
    if (this.dirty) {
      this.paths();
      this.dirty = false;
    }
    const view = this.view;
    const dpr = this.dpr;
    ctx.clearRect(0, 0, canvas._w ?? 0, canvas._h ?? 0);
    const toStage = (p: PathSample): Point => [p[0] * view.scale + view.offsetX, p[1] * view.scale + view.offsetY];
    const focusNode = selectedNodeId(this.selection);
    const focusLink = selectedLink(this.selection);

    for (const link of this.links) {
      if (!link.path) continue;
      const selected = focusLink === link;
      const highlighted = selected || this.hovered === link;
      const utilisation = Math.max(link.rates[0], link.rates[1]) / link.capacity;
      const idle = link.rates[0] + link.rates[1] < 0.05;
      ctx.save();
      ctx.beginPath();
      link.path.pts.forEach((point, k) => {
        const [x, y] = toStage(point);
        if (k) ctx.lineTo(x, y);
        else ctx.moveTo(x, y);
      });
      ctx.lineWidth = (highlighted ? 2.4 : 1.5) * Math.max(0.8, Math.min(1.2, view.scale));
      ctx.lineCap = "round";
      ctx.setLineDash(this.dashFor(link));
      // busier links take on more of the traffic colour
      const color = highlighted
        ? palette.fg
        : idle
          ? palette.bd2
          : mix(palette.bd2, palette.halo, clamp(utilisation * 4, 0, 0.55));
      ctx.strokeStyle = rgba(color, idle && !selected ? 0.9 : 1);
      ctx.stroke();
      ctx.restore();
    }

    if (this.traffic) {
      for (const link of this.links) {
        if (!link.path) continue;
        if (busy) link.stream.step(dt, link.path, link.rates[0], link.rates[1], 78);
        // with a selection, traffic elsewhere fades back
        const inFocus = focusNode ? link.from === focusNode || link.to === focusNode : focusLink ? focusLink === link : true;
        // particles live in graph coordinates; draw them on a copy of the path scaled to the stage
        const stagePath: SampledPath = {
          pts: link.path.pts.map((point): PathSample => {
            const [x, y] = toStage(point);
            return [x, y, point[2] * view.scale];
          }),
          len: link.path.len * view.scale,
        };
        const particles = link.stream.ps;
        link.stream.ps = particles.map((particle) => ({ ...particle, d: particle.d * view.scale }));
        link.stream.draw(ctx, palette, stagePath, dpr, inFocus ? 1 : 0.28, 2.4);
        link.stream.ps = particles;
      }
    }

    const connect = this.connecting;
    if (connect) {
      const [ax, ay] = this.toStage(connect.from.x + connect.from.w / 2, connect.from.y);
      ctx.save();
      ctx.setLineDash([5, 4]);
      ctx.strokeStyle = rgba(palette.fg);
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(ax, ay);
      ctx.lineTo(connect.x, connect.y);
      ctx.stroke();
      ctx.restore();
    }
    return busy || !!this.connecting || !!this.drag;
  }
}

define("ln-topology", LnTopology);

declare global {
  interface HTMLElementTagNameMap {
    "ln-topology": LnTopology;
  }
}

export { LnTopology };
