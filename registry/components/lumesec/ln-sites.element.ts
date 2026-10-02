/**
 * <ln-sites> · Sites
 * LumeSec Elements · Network · https://elements.lumesec.ai/components/network/sites
 *
 * A framework-free custom element. Importing this module registers the tag.
 * The React wrapper is ./ln-sites.tsx.
 *
 * Demo data: The sites, their link state, rates and latency are invented and simulated; nothing can be set. It
 * cannot show your own data yet; use it as a template and replace the invented data before it shows anything
 * real.
 */
import {
  LnBase,
  Stream,
  define,
  esc,
  fmtRate,
  icon,
  reduced,
  rel,
  samplePath,
  statusColor,
  statusLabel,
  strokePath,
  walk,
  type FxCanvas,
  type Point,
} from "@/lib/lumesec/network";

/** Detail of the `open` event. */
export interface SiteOpenDetail {
  /** Site name. */
  site: string;
}

/** Events fired by `<ln-sites>`. */
export interface LnSitesEventMap {
  /** Fires when Open site is pressed for the selected site. Selecting a site does not fire it. */
  open: CustomEvent<SiteOpenDetail>;
}

type SiteStatus = "ok" | "warn" | "offline";

interface Site {
  name: string;
  /** Grid area in the map. */
  area: "a" | "b" | "c" | "d";
  devices: number;
  clients: number;
  /** Tunnel latency in ms. */
  latency: number;
  /** Rate from HQ to the site in Mb/s. */
  down: number;
  /** Rate from the site to HQ in Mb/s. */
  up: number;
  status: SiteStatus;
  subnet: string;
}

interface LiveSite extends Site {
  stream: Stream;
}

const SITES: readonly Site[] = [
  {
    name: "Frankfurt DC",
    area: "a",
    devices: 24,
    clients: 6,
    latency: 12.4,
    down: 86,
    up: 210,
    status: "ok",
    subnet: "10.8.0.0/16",
  },
  {
    name: "Munich Office",
    area: "b",
    devices: 11,
    clients: 42,
    latency: 6.2,
    down: 22,
    up: 9,
    status: "ok",
    subnet: "10.9.0.0/16",
  },
  {
    name: "Zurich Partner",
    area: "c",
    devices: 5,
    clients: 18,
    latency: 9.8,
    down: 0,
    up: 0,
    status: "offline",
    subnet: "10.10.0.0/16",
  },
  {
    name: "Munich Lab",
    area: "d",
    devices: 9,
    clients: 14,
    latency: 48.6,
    down: 6,
    up: 3,
    status: "warn",
    subnet: "10.11.0.0/16",
  },
];

/**
 * Every site around headquarters; each link shows health as solid, dashed or red, and selecting a site shows its
 * rates and state.
 */
class LnSites extends LnBase {
  private readonly sites: LiveSite[] = SITES.map((site) => ({ ...site, stream: new Stream() }));
  /** Index of the selected site. */
  private selected = 0;

  constructor() {
    super(
      `
      :host { container-type: inline-size; }
      .card { padding: 14px; display: grid; gap: 14px; }
      .hd { justify-content: space-between; flex-wrap: wrap; }
      .map { position: relative; display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, .9fr) minmax(0, 1fr); grid-template-areas: "a . b" ". h ." "c . d"; gap: 22px 10px; }
      .map canvas.fx { position: absolute; inset: 0; width: 100%; height: 100%; }
      .st { position: relative; text-align: left; padding: 9px 10px; border: 1px solid var(--_bd); border-radius: 10px; background: var(--_bg); display: grid; gap: 3px; transition: border-color .15s; min-width: 0; }
      .st:hover { border-color: var(--_bd2); }
      .st[aria-pressed="true"] { border-color: var(--_fg); }
      .st .t { display: flex; align-items: center; gap: 6px; font-size: 12.5px; font-weight: 600; white-space: nowrap; min-width: 0; }
      .st .t span:last-child { overflow: hidden; text-overflow: ellipsis; }
      .st small { font-size: 11px; color: var(--_fg3); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; font-variant-numeric: tabular-nums; }
      .st .r { font-family: var(--_mono); font-size: 11px; color: var(--_fg2); font-variant-numeric: tabular-nums; white-space: nowrap; }
      .hq { grid-area: h; position: relative; align-self: center; justify-self: center; display: grid; justify-items: center; gap: 4px; padding: 10px 12px; border: 1px solid var(--_bd2); border-radius: 12px; background: var(--_bg); box-shadow: var(--_shm); }
      .hq .ibx { width: 32px; height: 32px; border-radius: 9px; background: var(--_sunk); display: grid; place-items: center; } .hq .ibx svg { width: 18px; height: 18px; }
      .hq b { font-size: 12.5px; font-weight: 600; white-space: nowrap; } .hq small { font-size: 10.5px; color: var(--_fg3); white-space: nowrap; }
      .det { display: flex; align-items: center; gap: 12px; flex-wrap: wrap; font-size: 12px; color: var(--_fg3); border-top: 1px solid var(--_bd3); padding-top: 10px; font-variant-numeric: tabular-nums; }
      .det b { color: var(--_fg); font-weight: 600; } .det .mono { font-size: 11.5px; }
      .det .btn { margin-left: auto; }
      @container (max-width: 480px) { .map { grid-template-columns: 1fr 1fr; grid-template-areas: "a b" "h h" "c d"; gap: 18px 10px; } }
      `,
      `<div class="card"><div class="hd"><div><span class="eb">Sites</span><div class="ti">All locations</div></div><span class="sub tot"></span></div>
        <div class="map"><canvas class="fx" aria-hidden="true"></canvas>${SITES.map((site, index) => `<button class="st" type="button" data-k="${index}" style="grid-area:${site.area}" aria-pressed="false"><span class="t"><span class="dot"></span><span>${esc(site.name)}</span></span><small>${site.devices} devices · ${site.clients} clients</small><span class="r"></span></button>`).join("")}
        <div class="hq"><span class="ibx">${icon("site")}</span><b>Main site</b><small>13 devices · 64 clients</small></div></div>
        <div class="det" aria-live="polite"></div></div>`,
    );
  }

  protected override init(): void {
    this.$(".map").addEventListener("click", (event) => {
      const button = event.target instanceof Element ? event.target.closest<HTMLButtonElement>(".st") : null;
      if (!button) return;
      this.selected = Number(button.dataset.k);
      this.paint();
    });

    this.$(".det").addEventListener("click", (event) => {
      if (event.target instanceof Element && event.target.closest('[data-a="open"]')) {
        this.emit<SiteOpenDetail>("open", { site: this.sites[this.selected].name });
      }
    });

    this.paint();

    this.every(1100, () => {
      this.sites.forEach((site, index) => {
        if (site.status === "offline") return;
        const base = SITES[index];
        site.down = walk(site.down, base.down, 0.15);
        site.up = walk(site.up, base.up, 0.15);
        site.latency = walk(site.latency, base.latency, 0.05);
      });
      this.paint();
    });
  }

  private paint(): void {
    this.sites.forEach((site, index) => {
      const button = this.$(`.st[data-k="${index}"]`);
      button.setAttribute("aria-pressed", String(index === this.selected));
      this.$(`.st[data-k="${index}"] .dot`).style.setProperty("--c", statusColor(site.status));
      this.$(`.st[data-k="${index}"] .r`).textContent =
        site.status === "offline"
          ? "Unreachable"
          : `${site.latency.toFixed(1)} ms · ${fmtRate(site.down + site.up, true)}`;
      button.setAttribute(
        "aria-label",
        `${site.name}, ${statusLabel(site.status)}, ${site.devices} devices, ${site.clients} clients`,
      );
    });
    const site = this.sites[this.selected];
    const reachable = this.sites.filter((other) => other.status !== "offline").length;
    const detail = this.$(".det");
    // the detail line is rebuilt, so keep focus on Open site when it had it
    const hadFocus = detail.contains(this.root.activeElement);
    this.$(".tot").textContent = `${reachable} of ${this.sites.length} sites reachable`;
    let state: string;
    if (site.status === "offline") {
      state = "<span>last handshake 3h 12m ago</span>";
    } else {
      const warning = site.status === "warn" ? "<span>Latency above 40 ms for 10 min</span>" : "";
      state = `<span class="mono">↓ ${fmtRate(site.down)} · ↑ ${fmtRate(site.up)}</span>${warning}`;
    }
    detail.innerHTML = `<b>${esc(site.name)}</b><span class="pill" style="--c:${statusColor(site.status)}">${statusLabel(site.status)}</span><span class="mono">${site.subnet}</span>${state}<button class="btn" type="button" data-a="open">Open site</button>`;
    if (hadFocus) this.$(".det .btn").focus({ preventScroll: true });
  }

  protected override frame(_t: number, dt: number): boolean {
    const canvas = this.$<FxCanvas>("canvas.fx");
    const g = canvas._g;
    if (!g) return false;
    const palette = this.P;
    const hq = rel(this.$(".hq"), canvas);
    g.clearRect(0, 0, canvas._w ?? 0, canvas._h ?? 0);
    this.sites.forEach((site, index) => {
      const box = rel(this.$(`.st[data-k="${index}"]`), canvas);
      const left = box.cx < hq.cx;
      const top = box.cy < hq.cy;
      // leave the site card vertically, then turn into the side of the HQ card
      const p0: Point = [box.cx, top ? box.y + box.h : box.y];
      const p3: Point = [left ? hq.l : hq.r, hq.cy + (top ? -9 : 9)];
      const path = samplePath([p0, [p0[0], p3[1]], [p0[0], p3[1]], p3], 28);
      const offline = site.status === "offline";
      let dash: number[] = [];
      if (offline) dash = [2, 4];
      else if (site.status === "warn") dash = [6, 3];
      strokePath(g, path, offline ? palette.bad : palette.bd2, 1.5, dash);
      // the path runs from the site to HQ, so the site's upload travels start to end
      site.stream.step(dt, path, offline ? 0 : site.up, offline ? 0 : site.down, 60, 0.9);
      site.stream.draw(g, palette, path, this.dpr, index === this.selected ? 1 : 0.7, 2);
    });
    return !reduced();
  }
}

define("ln-sites", LnSites);

declare global {
  interface HTMLElementTagNameMap {
    "ln-sites": LnSites;
  }
}

export { LnSites };
