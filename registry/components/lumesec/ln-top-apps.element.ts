/**
 * <ln-top-apps> · Top applications
 * LumeSec Elements · Network · https://elements.lumesec.ai/components/network/top-apps
 *
 * A framework-free custom element. Importing this module registers the tag.
 * The React wrapper is ./ln-top-apps.tsx.
 *
 * Demo data: The applications, their sources and the changing rates are invented and simulated; nothing can be
 * set. It cannot show your own data yet; use it as a template and replace the invented data before it shows
 * anything real.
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
  walk,
  type FxCanvas,
  type IconName,
} from "@/lib/lumesec/network";

/** Detail of the `select` event. */
export interface TopAppSelectDetail {
  /** Application name. */
  app: string;
}

/** Events fired by `<ln-top-apps>`. */
export interface LnTopAppsEventMap {
  /** Fires when a row is clicked. `app` is the application name. */
  select: CustomEvent<TopAppSelectDetail>;
}

/** Which traffic the ranking counts: both directions, downstream or upstream. */
type Direction = "both" | "d" | "u";

interface App {
  name: string;
  category: string;
  iconName: IconName;
  /** Downstream rate in Mb/s. */
  down: number;
  /** Upstream rate in Mb/s. */
  up: number;
  /** Top sources as [host, share of the traffic]. */
  sources: readonly (readonly [host: string, share: number])[];
}

interface LiveApp extends App {
  stream: Stream;
}

const APPS: readonly App[] = [
  {
    name: "AIOP inference",
    category: "Platform Core",
    iconName: "vm",
    down: 310,
    up: 48,
    sources: [
      ["AIOP Node 01", 0.52],
      ["AIOP Node 02", 0.41],
      ["GPU Server", 0.07],
    ],
  },
  {
    name: "Evidence backup",
    category: "Storage",
    iconName: "storage",
    down: 12,
    up: 186,
    sources: [
      ["Evidence Store", 0.94],
      ["AIOP Node 01", 0.04],
      ["AIOP Node 02", 0.02],
    ],
  },
  {
    name: "Software updates",
    category: "System",
    iconName: "down",
    down: 88,
    up: 1.2,
    sources: [
      ["GPU Server", 0.46],
      ["mk-laptop", 0.21],
      ["js-desk", 0.12],
    ],
  },
  {
    name: "Video calls",
    category: "Collaboration",
    iconName: "tv",
    down: 64,
    up: 38,
    sources: [
      ["Meeting room", 0.48],
      ["th-laptop", 0.22],
      ["sv-laptop", 0.17],
    ],
  },
  {
    name: "Microsoft 365",
    category: "Productivity",
    iconName: "globe",
    down: 41,
    up: 9,
    sources: [
      ["mk-laptop", 0.18],
      ["ab-desk", 0.15],
      ["lr-laptop", 0.14],
    ],
  },
  {
    name: "Web browsing",
    category: "General",
    iconName: "internet",
    down: 22,
    up: 3,
    sources: [
      ["pw-phone", 0.2],
      ["en-laptop", 0.16],
      ["ck-tablet", 0.11],
    ],
  },
  {
    name: "Git and registries",
    category: "Development",
    iconName: "link",
    down: 14,
    up: 6,
    sources: [
      ["js-desk", 0.44],
      ["rh-laptop", 0.31],
      ["GPU Server", 0.12],
    ],
  },
  {
    name: "DNS",
    category: "Infrastructure",
    iconName: "search",
    down: 0.4,
    up: 0.3,
    sources: [
      ["Edge Gateway", 0.71],
      ["Core Switch", 0.1],
      ["ap-lobby", 0.06],
    ],
  },
];

const ROW_H = 46;

/** The direction for a `data-m` value; unknown values count both directions. */
const toDirection = (value: string | undefined): Direction => (value === "d" || value === "u" ? value : "both");

/** Applications ranked by traffic and re-sorted as rates change, with traffic pixels on each bar. */
class LnTopApps extends LnBase {
  private readonly apps: LiveApp[] = APPS.map((app) => ({ ...app, stream: new Stream() }));
  private mode: Direction = "both";
  /** Index of the selected application. */
  private selected = 0;

  constructor() {
    super(
      `
      :host { container-type: inline-size; }
      .card { padding: 14px; display: grid; gap: 12px; }
      .hd { justify-content: space-between; flex-wrap: wrap; align-items: flex-end; }
      .tot { font-family: var(--_mono); font-size: 22px; font-weight: 500; letter-spacing: -.02em; font-variant-numeric: tabular-nums; }
      .rows { position: relative; }
      .rows canvas.fx { position: absolute; inset: 0; width: 100%; height: 100%; z-index: 1; }
      .r { position: absolute; left: 0; right: 0; top: 0; height: ${ROW_H}px; display: grid; grid-template-columns: 30px minmax(0, 150px) minmax(0, 1fr) 70px 40px; gap: 10px; align-items: center; padding: 0 6px; border-radius: 9px; border: 0; background: none; text-align: left; transition: transform .6s var(--_ease), background-color .15s; }
      .r:hover { background: color-mix(in srgb, var(--_sunk) 70%, transparent); }
      .r[aria-pressed="true"] { background: var(--_sunk); }
      .ibx { width: 30px; height: 30px; border-radius: 8px; background: var(--_sunk); display: grid; place-items: center; color: var(--_fg2); }
      .r[aria-pressed="true"] .ibx { background: var(--_bg); }
      .ibx svg { width: 16px; height: 16px; }
      .nm { min-width: 0; } .nm b { display: block; font-size: 12.5px; font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; } .nm small { font-size: 11px; color: var(--_fg3); }
      .trk { position: relative; height: 10px; border-radius: 3px; }
      .trk::before { content: ''; position: absolute; left: 0; right: 0; top: 4.5px; height: 1px; background: var(--_bd); }
      .trk i { position: absolute; left: 0; top: 0; bottom: 0; border-radius: 3px; background: color-mix(in srgb, var(--_fg2) 14%, transparent); transition: width .8s var(--_ease); }
      .v { font-family: var(--_mono); font-size: 12px; text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; }
      .pc { font-family: var(--_mono); font-size: 11px; color: var(--_fg3); text-align: right; font-variant-numeric: tabular-nums; }
      .det { border-top: 1px solid var(--_bd3); padding-top: 10px; display: grid; gap: 6px; font-size: 12px; }
      .det .w { display: grid; grid-template-columns: minmax(0, 1fr) 90px 60px; gap: 10px; align-items: center; color: var(--_fg2); }
      .det .w span:last-child { font-family: var(--_mono); font-size: 11.5px; text-align: right; font-variant-numeric: tabular-nums; }
      @container (max-width: 460px) { .r { grid-template-columns: 30px minmax(0, 1fr) 64px 0; } .r .trk, .r .pc { display: none; } .r { gap: 8px; } }
      `,
      `<div class="card"><div class="hd"><div><span class="eb">Traffic</span><div class="ti">Top applications</div></div><div class="seg" role="group" aria-label="Direction"><button type="button" data-m="both" aria-pressed="true">Total</button><button type="button" data-m="d" aria-pressed="false">Down</button><button type="button" data-m="u" aria-pressed="false">Up</button></div></div>
        <div><div class="tot"></div><div class="sub">across ${APPS.length} applications · last 10 s</div></div>
        <div class="rows" role="list"><canvas class="fx" aria-hidden="true"></canvas></div><div class="det" aria-live="polite"></div></div>`,
    );
  }

  /** The rate the ranking counts for an application in the current mode. */
  private rateOf(app: App): number {
    if (this.mode === "d") return app.down;
    if (this.mode === "u") return app.up;
    return app.down + app.up;
  }

  protected override init(): void {
    const rows = this.$(".rows");
    rows.style.height = `${this.apps.length * ROW_H}px`;
    const html = this.apps
      .map(
        (app, index) =>
          `<button class="r" type="button" role="listitem" data-k="${index}" aria-pressed="${!index}"><span class="ibx">${icon(app.iconName)}</span><span class="nm"><b>${esc(app.name)}</b><small>${esc(app.category)}</small></span><span class="trk"><i></i></span><span class="v"></span><span class="pc"></span></button>`,
      )
      .join("");
    rows.insertAdjacentHTML("beforeend", html);

    rows.addEventListener("click", (event) => {
      const row = event.target instanceof Element ? event.target.closest<HTMLButtonElement>(".r") : null;
      if (!row) return;
      this.selected = Number(row.dataset.k);
      this.paint();
      this.emit<TopAppSelectDetail>("select", { app: this.apps[this.selected].name });
    });

    this.$(".seg").addEventListener("click", (event) => {
      const button = event.target instanceof Element ? event.target.closest<HTMLButtonElement>("button") : null;
      if (!button) return;
      this.mode = toDirection(button.dataset.m);
      for (const other of this.$$(".seg button")) other.setAttribute("aria-pressed", String(other === button));
      this.paint();
    });

    this.paint();

    this.every(1400, () => {
      this.apps.forEach((app, index) => {
        app.down = walk(app.down, APPS[index].down, 0.25);
        app.up = walk(app.up, APPS[index].up, 0.25);
      });
      this.paint();
    });
  }

  private paint(): void {
    const order = this.apps
      .map((_, index) => index)
      .sort((x, y) => this.rateOf(this.apps[y]) - this.rateOf(this.apps[x]));
    const max = Math.max(...this.apps.map((app) => this.rateOf(app)));
    const total = this.apps.reduce((sum, app) => sum + this.rateOf(app), 0);
    // rows keep their DOM order and move to their rank with a transform
    order.forEach((index, rank) => {
      const app = this.apps[index];
      const row = this.$(`.r[data-k="${index}"]`);
      const rate = this.rateOf(app);
      const share = rate / total;
      row.style.transform = `translateY(${rank * ROW_H}px)`;
      row.setAttribute("aria-pressed", String(index === this.selected));
      this.$(`.r[data-k="${index}"] .trk i`).style.width = `${Math.max(1.5, (rate / max) * 100)}%`;
      this.$(`.r[data-k="${index}"] .v`).textContent = fmtRate(rate);
      this.$(`.r[data-k="${index}"] .pc`).textContent = `${(share * 100).toFixed(share < 0.01 ? 1 : 0)}%`;
      row.setAttribute("aria-label", `${app.name}: ${fmtRate(rate)}`);
    });
    this.$(".tot").textContent = fmtRate(total);
    const app = this.apps[this.selected];
    const rate = this.rateOf(app);
    const sources = app.sources
      .map(
        ([host, share]) =>
          `<div class="w"><span>${esc(host)}</span><span class="bar"><i style="width:${share * 100}%"></i></span><span>${fmtRate(rate * share)}</span></div>`,
      )
      .join("");
    this.$(".det").innerHTML = `<span class="eb">${esc(app.name)} · top sources</span>${sources}`;
  }

  protected override frame(_t: number, dt: number): boolean {
    const canvas = this.$<FxCanvas>("canvas.fx");
    const g = canvas._g;
    if (!g) return false;
    const palette = this.P;
    g.clearRect(0, 0, canvas._w ?? 0, canvas._h ?? 0);
    this.apps.forEach((app, index) => {
      const track = this.$(`.r[data-k="${index}"] .trk i`);
      // the bars are hidden in narrow layouts
      if (!track.offsetParent) return;
      const box = rel(track, canvas);
      if (box.w < 6) {
        app.stream.ps = [];
        return;
      }
      const y = box.cy;
      const path = samplePath([[box.l + 2, y], [box.r - 2, y]], 2);
      const down = this.mode === "u" ? 0 : app.down;
      const up = this.mode === "d" ? 0 : app.up;
      app.stream.step(dt, path, down, up, 46, 0.7);
      app.stream.draw(g, palette, path, this.dpr, 0.95, 1.8);
    });
    return !reduced();
  }
}

define("ln-top-apps", LnTopApps);

declare global {
  interface HTMLElementTagNameMap {
    "ln-top-apps": LnTopApps;
  }
}

export { LnTopApps };
