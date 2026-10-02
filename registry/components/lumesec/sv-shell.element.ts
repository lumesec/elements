/**
 * <sv-shell> · Application shell
 * LumeSec Elements · Service Map · https://elements.lumesec.ai/components/service-map/shell
 *
 * A framework-free custom element. Importing this module registers the tag.
 * The React wrapper is ./sv-shell.tsx.
 *
 * Demo data: The navigation counts, the site name and the agent-sync clock are fixed demo values; the
 * pending-changes queue lists the real `change` events of its children. It cannot show your own data yet; use
 * it as a template and replace the invented data before it shows anything real.
 */
import {
  Base,
  define,
  esc,
  icon,
  isoTime,
  pixelBurst,
  reduced,
  rollText,
  svcOf,
  type IconName,
} from "@/lib/lumesec/service";

/** A navigation item of the shell. */
export type SvShellView =
  | "overview"
  | "map"
  | "hosts"
  | "services"
  | "ports"
  | "proxy"
  | "certs"
  | "changes"
  | "settings";

/** An environment of the switch in the sidebar. */
export type SvShellEnvironment = "Production" | "Staging";

/**
 * A planned change, as a descendant reports it in the detail of a bubbling `change` event. `action` names the
 * change (`add-service`, `migrate`, `renew-cert`, ...); the other fields depend on the action.
 */
export interface SvShellChange {
  action: string;
  service?: string;
  host?: string;
  port?: number;
  from?: string;
  to?: string;
  cert?: string;
  vm?: string;
  bind?: string;
  container?: string;
  [field: string]: unknown;
}

/** Events fired by `<sv-shell>`. */
export interface SvShellEventMap {
  /** A navigation item was clicked. The shell marks it current; swapping the content is up to you. */
  navigate: CustomEvent<{ view: SvShellView }>;
  /** An environment button was clicked. */
  environment: CustomEvent<{ env: SvShellEnvironment }>;
  /** Enter was pressed in the search field. */
  search: CustomEvent<{ query: string }>;
  /** Apply finished, with the number of changes applied. */
  apply: CustomEvent<{ count: number }>;
}

/** A queued change with the time it was reported. */
interface PendingChange extends SvShellChange {
  at: string;
}

/** An element inside the shell that turns its planned changes into running ones (`sv-map`). */
interface PlanHolder extends Element {
  applyPlanned(): void;
}

interface NavItem {
  view: SvShellView;
  label: string;
  icon: IconName;
  /** Demo count shown on the right; empty for none. */
  count: string;
}

const NAV: readonly NavItem[] = [
  { view: "overview", label: "Overview", icon: "home", count: "" },
  { view: "map", label: "Service map", icon: "map", count: "" },
  { view: "hosts", label: "Hosts", icon: "physical", count: "9" },
  { view: "services", label: "Services", icon: "layers", count: "19" },
  { view: "ports", label: "Ports", icon: "port", count: "22" },
  { view: "proxy", label: "Reverse proxy", icon: "proxy", count: "6" },
  { view: "certs", label: "Certificates", icon: "cert", count: "5" },
  { view: "changes", label: "Changes", icon: "refresh", count: "" },
  { view: "settings", label: "Settings", icon: "gear", count: "" },
];

/** Group headings, by the index of the first item of the group. */
const NAV_GROUPS: Readonly<Partial<Record<number, string>>> = { 2: "Inventory", 5: "Traffic", 7: "Operate" };

const ENVIRONMENTS: readonly SvShellEnvironment[] = ["Production", "Staging"];

const isChange = (detail: unknown): detail is SvShellChange =>
  typeof detail === "object" && detail !== null && "action" in detail && typeof detail.action === "string" && !!detail.action;

const hasApplyPlanned = (el: Element): el is PlanHolder =>
  "applyPlanned" in el && typeof el.applyPlanned === "function";

/** Service name for an id; unknown ids are shown as they are. */
const serviceName = (id: unknown): string => svcOf(String(id))?.name || String(id);

/** One line of the pending-changes popover. */
function describe(c: SvShellChange): string {
  switch (c.action) {
    case "add-service":
      return `Add ${c.service} on ${c.host ? `${c.host}:` : ":"}${c.port}`;
    case "remove-service":
      return `Remove ${c.service}`;
    case "add-dependency":
      return `${serviceName(c.from)} consumes ${serviceName(c.to)} :${c.port}`;
    case "add-route":
      return `Route ${c.host}`;
    case "move-port":
      return `Move ${c.service} to :${c.port}`;
    case "move-service":
      return `Move ${c.service} to ${c.to}`;
    case "add-host":
      return `Register ${c.host}`;
    case "migrate":
      return `Migrate ${c.vm} to ${c.to}`;
    case "bind":
      return `${c.service} listens on ${c.bind}`;
    case "renew-cert":
      return `Renew ${c.cert}`;
    case "map-port":
      return `Map :${c.port} to ${c.container}`;
    case "open-port":
      return `Open ${c.host}:${c.port}`;
    case "close-port":
      return `Close ${c.host}:${c.port}`;
    case "register-port":
      return `Register ${c.host}:${c.port}`;
    default:
      return c.action.replace(/-/g, " ");
  }
}

const STYLE = `
      :host { container-type: inline-size; }
      .app { position: relative; display: grid; grid-template-columns: 224px minmax(0, 1fr); height: var(--h, 780px); border: 1px solid var(--_bd); border-radius: 16px; overflow: hidden; background: var(--_page); }
      .side { display: flex; flex-direction: column; gap: 14px; padding: 14px 12px; border-right: 1px solid var(--_bd); background: var(--_bg); min-height: 0; z-index: 30; }
      .brand { min-height: 26px; display: flex; align-items: center; padding: 0 4px; }
      ::slotted([slot="brand"]) { height: 22px; width: auto; color: var(--_fg); }
      .env { display: grid; gap: 6px; } .env .seg { display: flex; } .env .seg button { flex: 1; }
      nav { display: grid; gap: 1px; overflow: auto; min-height: 0; }
      nav button { display: flex; align-items: center; gap: 10px; height: 34px; padding: 0 9px; border: 0; border-radius: 8px; background: none; color: var(--_fg2); font-size: 13px; text-align: left; }
      nav button:hover { background: var(--_raised); color: var(--_fg); }
      nav button[aria-current="page"] { background: var(--_raised); color: var(--_fg); font-weight: 600; }
      nav button .ic { width: 16px; height: 16px; color: inherit; }
      nav button .n { margin-left: auto; font-family: var(--_mono); font-size: 11px; color: var(--_muted); font-variant-numeric: tabular-nums; }
      .grp { font-size: 10.5px; font-family: var(--_mono); letter-spacing: .14em; text-transform: uppercase; color: var(--_muted); padding: 10px 9px 4px; }
      .dot.live { box-shadow: 0 0 0 0 color-mix(in srgb, var(--_ok) 55%, transparent); animation: ping 2s infinite; } @keyframes ping { 70%, 100% { box-shadow: 0 0 0 6px transparent; } }
      .foot { margin-top: auto; display: flex; align-items: center; gap: 8px; font-size: 11.5px; color: var(--_muted); padding: 8px 6px 0; border-top: 1px solid var(--_bd); }
      .mainc { display: grid; grid-template-rows: auto auto minmax(0, 1fr); min-width: 0; min-height: 0; }
      .top { position: relative; display: flex; align-items: center; gap: 12px; height: 56px; padding: 0 16px; border-bottom: 1px solid var(--_bd); background: var(--_bg); }
      .menu { display: none; width: 32px; height: 32px; border: 1px solid var(--_bd); border-radius: 8px; background: var(--_bg); place-items: center; padding: 0; }
      .menu svg { width: 16px; height: 16px; }
      .crumb { display: flex; align-items: center; gap: 6px; font-size: 13px; color: var(--_muted); min-width: 0; white-space: nowrap; }
      .crumb b { color: var(--_fg); font-weight: 600; overflow: hidden; text-overflow: ellipsis; }
      .search { margin-left: auto; display: flex; align-items: center; gap: 7px; height: 32px; width: min(280px, 32vw); padding: 0 10px; border: 1px solid var(--_bd); border-radius: 8px; background: var(--_page); color: var(--_muted); }
      .search svg { width: 14px; height: 14px; flex: none; } .search input { border: 0; background: none; outline: none; min-width: 0; flex: 1; font-size: 12.5px; color: var(--_fg); }
      .search kbd { font-family: var(--_mono); font-size: 10.5px; border: 1px solid var(--_bd); border-radius: 4px; padding: 0 4px; }
      .chg { position: relative; display: flex; align-items: center; gap: 8px; }
      .count { display: inline-grid; place-items: center; min-width: 20px; height: 20px; padding: 0 6px; border-radius: 10px; background: var(--_raised); font-family: var(--_mono); font-size: 11px; font-variant-numeric: tabular-nums; }
      .chg[data-n="0"] .count { color: var(--_muted); }
      .chg .btn[aria-disabled="true"] { opacity: .5; cursor: default; } .chg .btn[aria-disabled="true"]:active { transform: none; }
      .pop { position: absolute; top: calc(100% + 8px); right: 0; width: 320px; max-width: calc(100vw - 40px); background: var(--_bg); border: 1px solid var(--_bd); border-radius: 12px; box-shadow: var(--_shm); padding: 10px; z-index: 40; display: grid; gap: 8px; }
      .pop ol { margin: 0; padding: 0; list-style: none; display: grid; gap: 4px; max-height: 220px; overflow: auto; }
      .pop li { display: flex; gap: 8px; align-items: baseline; font-size: 12px; padding: 6px 4px; border-top: 1px solid var(--_bd); }
      .pop li .mono { color: var(--_muted); font-size: 11px; margin-left: auto; white-space: nowrap; }
      .prog { position: absolute; left: 0; right: 0; bottom: -1px; height: 2px; background: transparent; }
      .prog i { position: absolute; inset: 0 auto 0 0; width: 0; background: var(--_accent); }
      .sub2 { display: flex; align-items: center; gap: 10px; padding: 10px 16px; font-size: 12px; color: var(--_muted); border-bottom: 1px solid var(--_bd); background: var(--_bg); }
      .content { overflow: auto; padding: 16px; min-height: 0; display: grid; } ::slotted([slot="main"]) { min-height: 0; }
      .scrim { display: none; }
      @container (max-width: 760px) {
        .app { grid-template-columns: minmax(0, 1fr); }
        .side { position: absolute; inset: 0 auto 0 0; width: 248px; transform: translateX(-102%); transition: transform .25s var(--_ease); box-shadow: var(--_shm); }
        .app.open .side { transform: none; } .app.open .scrim { display: block; position: absolute; inset: 0; background: rgba(0,0,0,.25); z-index: 20; }
        .menu { display: grid; } .search { display: none; } .content { padding: 10px; } .chg .lab { display: none; } .sub2 { display: none; } .crumb > span { display: none; }
        /* without the sub bar the content takes the second row, so that row is the one that grows */
        .mainc { grid-template-rows: auto minmax(0, 1fr); }
      }
      `;

const NAV_HTML = NAV.map((item, i) => {
  const group = NAV_GROUPS[i];
  const heading = group ? `<div class="grp">${group}</div>` : "";
  const current = item.view === "map" ? ' aria-current="page"' : "";
  const count = item.count ? `<span class="n">${item.count}</span>` : "";
  return `${heading}<button type="button" data-k="${item.view}"${current}><span class="ic">${icon(item.icon)}</span>${item.label}${count}</button>`;
}).join("");

const TEMPLATE = `<div class="app"><aside class="side" aria-label="Main navigation"><div class="brand"><slot name="brand"></slot></div>
        <div class="env"><span class="eb">Environment</span><div class="seg" role="group" aria-label="Environment"><button type="button" aria-pressed="true">Production</button><button type="button" aria-pressed="false">Staging</button></div></div>
        <nav>${NAV_HTML}</nav>
        <div class="foot"><i class="dot live"></i><span>Agents in sync · <span class="mono tn sync">just now</span></span></div></aside>
        <div class="scrim"></div>
        <div class="mainc"><header class="top"><button class="menu" type="button" aria-label="Open navigation">${icon("menu")}</button><div class="crumb"><span>Main site</span><span>/</span><b class="cur">Service map</b></div>
          <label class="search">${icon("search")}<input type="search" placeholder="Search hosts, services, ports" aria-label="Search hosts, services and ports"><kbd>/</kbd></label>
          <div class="chg" data-n="0"><button class="btn" type="button" data-a="review" aria-haspopup="dialog"><span class="lab">Pending changes</span><span class="count rollslot"></span></button><button class="btn pri" type="button" data-a="apply" disabled>Apply</button>
            <div class="pop" role="dialog" aria-label="Pending changes" hidden><ol></ol><div class="sub nochg">Nothing to apply. Add a service or a dependency on the map.</div></div></div>
          <div class="prog" aria-hidden="true"><i></i></div><div class="fxl"></div></header>
          <div class="sub2"><slot name="toolbar">Hosts, services and ports at this site. Changes you make are planned until you apply them.</slot></div>
          <main class="content"><slot name="main"></slot><slot></slot></main></div></div><span class="sr" aria-live="polite"></span>`;

/**
 * Application shell with navigation, environment switch, search and a queue that collects the planned changes
 * the components inside it report with bubbling `change` events.
 */
class SvShell extends Base {
  /** Queued changes, oldest first. Entries are not deduplicated. */
  private pending: PendingChange[] = [];
  /** Start of the demo agent-sync clock. */
  private readonly startedAt = Date.now();
  /** Apply is running; the button is `aria-disabled` meanwhile, not `disabled`, so it keeps the focus. */
  private applying = false;

  constructor() {
    super(STYLE, TEMPLATE);
  }

  /** Shell height in pixels (default 780). Read once on first connect. */
  get height(): number {
    return this.num("height", 780);
  }
  set height(value: number) {
    this.setAttribute("height", String(value));
  }

  protected override init(): void {
    if (this.hasAttribute("height")) this.$(".app").style.setProperty("--h", `${this.num("height", 780)}px`);
    rollText(this.$(".count"), "0", 1, false);
    this.$("nav").addEventListener("click", (e) => this.navigate(e));
    this.$(".env .seg").addEventListener("click", (e) => {
      const button = e.target instanceof Element ? e.target.closest("button") : null;
      if (!button) return;
      const buttons = this.$$<HTMLButtonElement>(".env button");
      buttons.forEach((x) => x.setAttribute("aria-pressed", String(x === button)));
      const env = ENVIRONMENTS[buttons.indexOf(button)];
      if (env) this.emit<{ env: SvShellEnvironment }>("environment", { env });
    });
    this.$(".menu").addEventListener("click", () => this.$(".app").classList.toggle("open"));
    this.$(".scrim").addEventListener("click", () => this.$(".app").classList.remove("open"));
    this.$('[data-a="review"]').addEventListener("click", () => {
      const popover = this.$(".pop");
      popover.hidden = !popover.hidden;
    });
    this.$('[data-a="apply"]').addEventListener("click", () => this.apply());
    // descendants report planned changes with bubbling `change` events
    this.addEventListener("change", (e) => {
      const detail = e instanceof CustomEvent ? e.detail : undefined;
      if (e.target === this || !isChange(detail)) return;
      this.pending.push({ ...detail, at: isoTime() });
      this.paintPending(1);
    });
    const search = this.$<HTMLInputElement>(".search input");
    document.addEventListener("keydown", (e) => {
      if (e.key === "/" && !this.typing(e) && this.onScreen()) {
        e.preventDefault();
        search.focus();
      }
    });
    search.addEventListener("keydown", (e) => {
      if (e.key === "Enter") this.emit<{ query: string }>("search", { query: search.value });
    });
    document.addEventListener("pointerdown", (e) => {
      if (!e.composedPath().includes(this.$(".chg"))) this.$(".pop").hidden = true;
    });
    this.every(5000, () => {
      const s = Math.round((Date.now() - this.startedAt) / 1000) % 30;
      this.$(".sync").textContent = s < 5 ? "just now" : `${s} s ago`;
    });
  }

  private navigate(e: Event): void {
    const button = e.target instanceof Element ? e.target.closest<HTMLButtonElement>("button") : null;
    if (!button) return;
    this.$$("nav button").forEach((x) => x.removeAttribute("aria-current"));
    button.setAttribute("aria-current", "page");
    // the label without the demo count
    this.$(".cur").textContent = (button.textContent ?? "").replace(/\d+$/, "").trim();
    this.$(".app").classList.remove("open");
    const item = NAV.find((n) => n.view === button.dataset.k);
    if (item) this.emit<{ view: SvShellView }>("navigate", { view: item.view });
  }

  /** True while the key goes to a text field (the `/` shortcut is then left alone). */
  private typing(e: Event): boolean {
    return e
      .composedPath()
      .some((n) => n instanceof Element && (n.tagName === "INPUT" || n.tagName === "TEXTAREA" || n.tagName === "SELECT"));
  }

  /** True while part of the shell is inside the viewport. */
  private onScreen(): boolean {
    const box = this.getBoundingClientRect();
    return box.top < innerHeight && box.bottom > 0;
  }

  /** Updates the counter (rolling in direction `dir`), the Apply button and the popover list. */
  private paintPending(dir: number): void {
    const n = this.pending.length;
    rollText(this.$(".count"), String(n), dir);
    this.$(".chg").dataset.n = String(n);
    this.$<HTMLButtonElement>('[data-a="apply"]').disabled = !n && !this.applying;
    this.$(".pop ol").innerHTML = this.pending
      .map((c) => `<li><span>${esc(describe(c))}</span><span class="mono">${c.at}</span></li>`)
      .join("");
    this.$(".nochg").hidden = !!n;
  }

  /**
   * Applies the queued changes: runs the progress bar, empties the queue, calls `applyPlanned()` on every
   * descendant that has it and fires `apply`. Does nothing when the queue is empty.
   */
  apply(): void {
    if (!this.pending.length || this.applying) return;
    const button = this.$<HTMLButtonElement>('[data-a="apply"]');
    const bar = this.$(".prog i");
    const n = this.pending.length;
    this.applying = true;
    button.setAttribute("aria-disabled", "true");
    this.$(".pop").hidden = true;
    // restart the bar from 0: drop the transition, reset, force a layout, then animate to full width
    bar.style.transition = "none";
    bar.style.width = "0";
    bar.getBoundingClientRect();
    bar.style.transition = `width ${reduced() ? 0 : 1.4}s cubic-bezier(.3,.7,.2,1)`;
    bar.style.width = "100%";
    button.textContent = "Applying…";
    setTimeout(
      () => {
        pixelBurst(this, this.$(".fxl"), this.$('[data-a="review"]'), { count: 54, speed: [70, 280] });
        this.applying = false;
        button.removeAttribute("aria-disabled");
        // the queue is empty, so Apply becomes disabled: a focus on it moves to the pending-changes button
        const hadFocus = this.root.activeElement === button;
        this.pending = [];
        this.paintPending(-1);
        if (hadFocus) this.$('[data-a="review"]').focus();
        button.textContent = "Apply";
        bar.style.transition = "opacity .6s";
        bar.style.opacity = "0";
        setTimeout(() => {
          bar.style.width = "0";
          bar.style.opacity = "1";
        }, 700);
        this.querySelectorAll("*").forEach((el) => {
          if (hasApplyPlanned(el)) el.applyPlanned();
        });
        this.$(".sr").textContent = `${n} change${n > 1 ? "s" : ""} applied`;
        this.emit<{ count: number }>("apply", { count: n });
      },
      reduced() ? 30 : 1450,
    );
  }
}

define("sv-shell", SvShell);

declare global {
  interface HTMLElementTagNameMap {
    "sv-shell": SvShell;
  }
}

export { SvShell };
