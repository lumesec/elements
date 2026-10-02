/**
 * <sv-routes> · Routes
 * LumeSec Elements · Service Map · https://elements.lumesec.ai/components/service-map/routes
 *
 * A framework-free custom element. Importing this module registers the tag.
 * The React wrapper is ./sv-routes.tsx.
 *
 * Demo data: The routes and their upstreams are the demo inventory; nothing can be set. It cannot show your
 * own data yet; use it as a template and replace the invented data before it shows anything real.
 */
import { Base, INFRA, clamp, define, esc, hostOf, icon, svcOf, type Route } from "@/lib/lumesec/service";

/** Detail of `reorder`. */
export interface SvRoutesReorderDetail {
  /** Host plus path of the moved route. */
  route: string;
  /** New 1-based position. */
  position: number;
}

/** Detail of `change`: a route was added. `sv-shell` queues these. */
export interface SvRoutesChangeDetail {
  action: "add-route";
  /** Host of the new route, plus its path when that is not `/`. */
  host: string;
}

/** Events fired by `<sv-routes>`. */
export interface SvRoutesEventMap {
  /** A route moved. */
  reorder: CustomEvent<SvRoutesReorderDetail>;
  /** A route was added. */
  change: CustomEvent<SvRoutesChangeDetail>;
}

/** A route of the list; routes added here are `fresh` (planned). */
interface ListedRoute extends Route {
  fresh?: boolean;
}

/** Upstreams offered for a new route. */
const UPSTREAM_CHOICES: readonly string[] = ["api-1", "admin", "idp", "grafana", "s3", "prom"];

/** With Alt, these keys on a drag handle move the route by one position. */
const MOVE_KEYS: Readonly<Partial<Record<string, number>>> = { ArrowUp: -1, ArrowDown: 1 };

/** Two or more dot-separated labels, such as `docs.lumesec.local`. */
const HOST_PATTERN = /^[a-z0-9-]+(\.[a-z0-9-]+)+$/;

/** First port of a demo service; empty for an unknown id. */
const firstPort = (id: string): number | string => svcOf(id)?.ports[0]?.p ?? "";

/** `→ host:port` tag of an upstream service. */
function upstreamTag(id: string): string {
  const s = svcOf(id);
  const h = s ? hostOf(s.host) : undefined;
  return `<span class="port">→ ${esc(h?.name ?? "")}:${firstPort(id)}</span>`;
}

function routeStatus(shadowed: boolean, planned: boolean): { color: string; label: string } {
  if (shadowed) return { color: "var(--_warn)", label: "Shadowed" };
  if (planned) return { color: "var(--_accent)", label: "Planned" };
  return { color: "var(--_ok)", label: "Active" };
}

/** The drag handle an event came from, if any. */
const handleOf = (e: Event): HTMLButtonElement | null =>
  e.target instanceof Element ? e.target.closest<HTMLButtonElement>(".hnd") : null;

const STYLE = `
      :host { container-type: inline-size; }
      .card { padding: 14px 0 0; display: grid; gap: 10px; }
      .hd { padding: 0 14px; justify-content: space-between; flex-wrap: wrap; }
      .r { display: grid; grid-template-columns: 20px 22px minmax(0, 1.2fr) minmax(0, 1fr) auto; gap: 10px; align-items: center; padding: 8px 14px; border-top: 1px solid var(--_bd); font-size: 12.5px; background: var(--_bg); }
      .r.drag { opacity: .4; } .r.over { box-shadow: inset 0 2px 0 var(--_fg); }
      .hnd { width: 20px; height: 26px; border: 0; background: none; color: var(--_muted); cursor: grab; padding: 0; display: grid; place-items: center; } .hnd svg { width: 14px; height: 14px; }
      .idx { font-family: var(--_mono); font-size: 11px; color: var(--_muted); text-align: right; }
      .m { min-width: 0; } .m b { display: block; font-family: var(--_mono); font-size: 12px; font-weight: 500; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; } .m small { font-size: 11px; color: var(--_muted); }
      .up { display: flex; gap: 4px; flex-wrap: wrap; min-width: 0; } .up .port { background: none; }
      .w { grid-column: 3 / -1; font-size: 12px; color: var(--_warn); }
      form { display: grid; grid-template-columns: 1.3fr .8fr 1fr auto; gap: 8px; align-items: end; padding: 10px 14px 12px; border-top: 1px solid var(--_bd); background: var(--_raised); border-radius: 0 0 12px 12px; }
      form .err { grid-column: 1 / -1; min-height: 0; }
      @container (max-width: 480px) { .r { grid-template-columns: 20px 18px minmax(0, 1fr); } .r .up, .r .mw, .r > .pill { grid-column: 3; } .r > .pill { justify-self: start; } form { grid-template-columns: 1fr 1fr; } }
      `;

const UPSTREAM_OPTIONS = UPSTREAM_CHOICES.map(
  (id) => `<option value="${id}">${esc(svcOf(id)?.name ?? "")} :${firstPort(id)}</option>`,
).join("");

const TEMPLATE = `<div class="card"><div class="hd"><div><span class="eb">Reverse proxy</span><div class="ti">Routes</div></div><span class="sub">First match wins · drag or Alt + ↑↓</span></div><div class="lst" role="list"></div>
        <form novalidate><label class="fld">Host<input class="mono" name="host" placeholder="docs.lumesec.local" spellcheck="false"></label><label class="fld">Path<input class="mono" name="path" value="/" spellcheck="false"></label><label class="fld">Upstream<select name="to">${UPSTREAM_OPTIONS}</select></label><button class="btn" type="submit">${icon("plus")}Add route</button><div class="err" aria-live="assertive"></div></form><span class="sr" aria-live="polite"></span></div>`;

/**
 * Reverse-proxy routes in priority order, reordered by drag or Alt and arrow keys. A route that a broader one above
 * always catches is shadowed.
 */
class SvRoutes extends Base {
  /** Routes in priority order. `INFRA` lists the /v1/infer route below its catch-all, so it starts shadowed. */
  private readonly routes: ListedRoute[] = INFRA.routes.map((r) => ({ ...r }));
  /** Index of the route whose handle is dragged, or null. */
  private dragIndex: number | null = null;
  /** Drop position while dragging: the row the pointer is above, or the row count below the last row. */
  private overIndex: number | null = null;

  constructor() {
    super(STYLE, TEMPLATE);
  }

  /** The earlier route that always catches route `k` first: same host, and a shorter path that prefixes its path. */
  private shadowed(k: number): ListedRoute | undefined {
    const r = this.routes[k];
    return this.routes
      .slice(0, k)
      .find((q) => q.host === r.host && r.path.startsWith(q.path) && q.path.length < r.path.length);
  }

  protected override init(): void {
    const list = this.$(".lst");
    list.addEventListener("keydown", (e) => {
      const handle = handleOf(e);
      if (!handle || !e.altKey) return;
      const k = Number(handle.dataset.k);
      const d = MOVE_KEYS[e.key];
      if (!d || k + d < 0 || k + d >= this.routes.length) return;
      e.preventDefault();
      this.move(k, k + d);
      this.$$<HTMLButtonElement>(".hnd")[k + d].focus();
    });
    list.addEventListener("pointerdown", (e) => {
      const handle = handleOf(e);
      if (!handle) return;
      e.preventDefault();
      handle.setPointerCapture(e.pointerId);
      this.dragIndex = Number(handle.dataset.k);
      handle.closest(".r")?.classList.add("drag");
    });
    list.addEventListener("pointermove", (e) => {
      if (this.dragIndex === null) return;
      const rows = this.$$(".r");
      const y = e.clientY;
      let over = rows.findIndex((row) => {
        const box = row.getBoundingClientRect();
        return y < box.top + box.height / 2;
      });
      if (over < 0) over = rows.length;
      this.overIndex = over;
      rows.forEach((row, k) => row.classList.toggle("over", k === over));
    });
    list.addEventListener("pointerup", () => {
      const from = this.dragIndex;
      if (from === null) return;
      const over = this.overIndex;
      // below its own row, the drop position counts the dragged row, which leaves its place
      let to = from;
      if (over !== null) to = over > from ? over - 1 : over;
      this.dragIndex = null;
      this.overIndex = null;
      this.move(from, clamp(to, 0, this.routes.length - 1));
    });
    this.wireForm();
    this.paint();
  }

  /** New-route form: the host must look like a domain, the path start with `/`, and host plus path be free. */
  private wireForm(): void {
    const form = this.$<HTMLFormElement>("form");
    const hostInput = this.$<HTMLInputElement>('input[name="host"]');
    const pathInput = this.$<HTMLInputElement>('input[name="path"]');
    const upstreamSelect = this.$<HTMLSelectElement>('select[name="to"]');
    form.addEventListener("submit", (e) => {
      e.preventDefault();
      const host = hostInput.value.trim().toLowerCase();
      const path = pathInput.value.trim() || "/";
      const err = this.$(".err");
      const bad = (field: HTMLInputElement, message: string): void => {
        field.setAttribute("aria-invalid", "true");
        field.focus();
        err.textContent = message;
      };
      hostInput.removeAttribute("aria-invalid");
      pathInput.removeAttribute("aria-invalid");
      if (!HOST_PATTERN.test(host)) {
        bad(hostInput, "Enter a host such as docs.lumesec.local.");
        return;
      }
      if (!path.startsWith("/")) {
        bad(pathInput, "Paths start with /.");
        return;
      }
      if (this.routes.some((r) => r.host === host && r.path === path)) {
        bad(hostInput, `${host}${path} already has a route.`);
        return;
      }
      this.routes.push({
        id: `r${Date.now()}`,
        host,
        path,
        to: [upstreamSelect.value],
        lb: "Single",
        mw: ["TLS"],
        fresh: true,
      });
      err.textContent = "";
      form.reset();
      pathInput.value = "/";
      this.paint();
      this.emit<SvRoutesChangeDetail>("change", { action: "add-route", host: host + (path === "/" ? "" : path) });
    });
  }

  /** Moves the route at `from` to `to` (0-based), announces it and fires `reorder`; re-renders either way. */
  private move(from: number, to: number): void {
    if (from === to) {
      this.paint();
      return;
    }
    const [r] = this.routes.splice(from, 1);
    this.routes.splice(to, 0, r);
    this.paint();
    this.$(".sr").textContent = `${r.host}${r.path} moved to position ${to + 1}`;
    this.emit<SvRoutesReorderDetail>("reorder", { route: r.host + r.path, position: to + 1 });
  }

  private paint(): void {
    this.$(".lst").innerHTML = this.routes.map((r, k) => this.routeRow(r, k)).join("");
  }

  private routeRow(r: ListedRoute, k: number): string {
    const shadow = this.shadowed(k);
    const status = routeStatus(!!shadow, !!r.fresh);
    const address = `${esc(r.host)}${r.path === "/" ? "" : esc(r.path)}`;
    const upstreams = r.to.map((id) => upstreamTag(id)).join("");
    const warning = shadow ? this.shadowWarning(shadow) : "";
    return (
      `<div class="r" role="listitem"><button class="hnd" type="button" data-k="${k}" ` +
      `aria-label="Move ${esc(r.host + r.path)}. Alt and arrow keys reorder.">${icon("grip")}</button>` +
      `<span class="idx">${k + 1}</span>` +
      `<span class="m"><b>${address}</b><small>${esc(r.mw.join(" · "))}</small></span>` +
      `<span class="up">${upstreams}</span>` +
      `<span class="pill" style="--c:${status.color}">${status.label}</span>${warning}</div>`
    );
  }

  private shadowWarning(shadow: ListedRoute): string {
    const position = this.routes.indexOf(shadow) + 1;
    return (
      `<span class="w">Never matches: route ${position} (${esc(shadow.host)}${esc(shadow.path)}) catches it first. ` +
      `Move it above.</span>`
    );
  }
}

define("sv-routes", SvRoutes);

declare global {
  interface HTMLElementTagNameMap {
    "sv-routes": SvRoutes;
  }
}

export { SvRoutes };
