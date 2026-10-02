/**
 * <sv-blast> · What breaks if…
 * LumeSec Elements · Service Map · https://elements.lumesec.ai/components/service-map/blast
 *
 * A framework-free custom element. Importing this module registers the tag.
 * The React wrapper is ./sv-blast.tsx.
 *
 * Demo data: The services in the menu and the dependencies and routes the cascade follows are the demo
 * inventory; nothing can be set. It cannot show your own data yet; use it as a template and replace the
 * invented data before it shows anything real.
 */
import { Base, INFRA, define, esc, hostOf, icon, rollText, svcOf, type Service } from "@/lib/lumesec/service";

/** Detail of `simulate`. */
export interface SvBlastSimulateDetail {
  /** Id of the stopped service. */
  service: string;
  /** Ids of every affected service. */
  affected: string[];
}

/** Events fired by `<sv-blast>`. */
export interface SvBlastEventMap {
  /** A simulation finished, with the stopped service id and the ids of every affected service. */
  simulate: CustomEvent<SvBlastSimulateDetail>;
}

/** Services offered in the menu; PgBouncer is the default. */
const STOP_CHOICES: readonly string[] = ["pgb", "redis", "idp", "api-1", "infer", "ldap", "s3"];

/** The two AIOP API instances behind the proxy. */
const TWINS: readonly string[] = ["api-1", "api-2"];

/** Seconds between the fade-ins of consecutive result chips. */
const STAGGER = 0.12;

/** `Name · host` markup of a demo service. */
const serviceLabel = (s: Service): string => `${esc(s.name)} · ${hostOf(s.host)?.name ?? ""}`;

/**
 * Walks the demo edges breadth first from the stopped provider to its consumers, proxy routes included. Returns the
 * hops to every affected service, the stopped one at 0. Monitoring scrapes and Internet clients are left out.
 */
function cascade(root: string): Map<string, number> {
  const down = new Map<string, number>([[root, 0]]);
  const queue = [root];
  for (let i = 0; i < queue.length; i++) {
    const provider = queue[i];
    const hops = (down.get(provider) ?? 0) + 1;
    for (const [consumer, to, , kind] of INFRA.edges) {
      if (to !== provider || kind === "scrape") continue;
      if (down.has(consumer) || consumer === "clients") continue;
      down.set(consumer, hops);
      queue.push(consumer);
    }
  }
  return down;
}

const tierLabel = (hops: number): string => {
  if (hops === 0) return "Stopped";
  if (hops === 1) return "Direct consumers";
  return `${hops} hops away`;
};

const STYLE = `
      .card { position: relative; padding: 14px; display: grid; gap: 12px; }
      .hd { justify-content: space-between; flex-wrap: wrap; }
      .ctl { display: flex; gap: 8px; flex-wrap: wrap; } .ctl select { height: 30px; border-radius: 8px; border: 1px solid var(--_bd); background: var(--_bg); color: var(--_fg); padding: 0 8px; font-size: 12.5px; }
      .score { display: flex; align-items: baseline; gap: 8px; } .score b { font-family: var(--_mono); font-size: 26px; font-weight: 500; font-variant-numeric: tabular-nums; } .score span { font-size: 12px; color: var(--_muted); }
      .tier { display: grid; gap: 6px; } .tier h4 { margin: 0; font-size: 11px; font-weight: 500; color: var(--_muted); }
      .chips { display: flex; gap: 6px; flex-wrap: wrap; }
      .x { display: inline-flex; align-items: center; gap: 6px; height: 26px; padding: 0 9px; border-radius: 13px; border: 1px solid var(--_bd); font-size: 12px; animation: in .4s var(--_ease) both; }
      .x .ic { width: 13px; height: 13px; } .x.down { border-color: color-mix(in srgb, var(--_bad) 55%, var(--_bd)); color: var(--_bad); } .x.down .ic { color: var(--_bad); } .x.deg { border-color: color-mix(in srgb, var(--_warn) 55%, var(--_bd)); color: var(--_warn); } .x.deg .ic { color: var(--_warn); }
      @keyframes in { from { opacity: 0; transform: translateY(4px); } }
      .note { font-size: 12px; color: var(--_muted); margin: 0; } .res { display: grid; gap: 14px; }
      `;

const OPTIONS = STOP_CHOICES.map((id) => {
  const s = svcOf(id);
  return `<option value="${id}">${s ? serviceLabel(s) : id}</option>`;
}).join("");

const TEMPLATE = `<div class="card"><div class="hd"><div><span class="eb">Impact</span><div class="ti">What breaks if…</div></div><div class="ctl"><select aria-label="Service to stop">${OPTIONS}</select><button class="btn pri" type="button">Simulate stop</button></div></div>
        <div class="score"><b class="rollslot n"></b><span class="lab">services affected</span></div><div class="res" aria-live="polite"></div></div>`;

/**
 * Simulates stopping one demo service and lists what depends on it hop by hop, plus the proxy routes that go down
 * or lose an upstream.
 */
class SvBlast extends Base {
  constructor() {
    super(STYLE, TEMPLATE);
  }

  protected override init(): void {
    rollText(this.$(".n"), "0", 1, false);
    this.$(".btn").addEventListener("click", () => this.run());
    this.$("select").addEventListener("change", () => {
      this.$(".res").innerHTML = "";
      rollText(this.$(".n"), "0", -1);
    });
  }

  /** Simulates stopping the service selected in the menu, as Simulate stop does. */
  run(): void {
    const root = this.$<HTMLSelectElement>("select").value;
    const down = cascade(root);
    // a service with a redundant twin behind the proxy is degraded, not down
    const isDegraded = (id: string): boolean => TWINS.includes(id) && !TWINS.every((twin) => down.has(twin));
    const tiers = [...new Set(down.values())].sort((a, b) => a - b);
    const routes = INFRA.routes.map((r) => ({ r, hit: r.to.filter((t) => down.has(t)).length })).filter((x) => x.hit);
    const chip = (id: string, k: number): string => {
      const s = svcOf(id);
      if (!s) return "";
      const degraded = isDegraded(id);
      return (
        `<span class="x ${degraded ? "deg" : "down"}" style="animation-delay:${k * STAGGER}s">` +
        `<span class="ic">${icon(s.type)}</span>${serviceLabel(s)}${degraded ? " · degraded" : ""}</span>`
      );
    };
    const tierHtml = tiers
      .map((t) => {
        const chips = [...down]
          .filter(([, hops]) => hops === t)
          .map(([id], k) => chip(id, t * 2 + k))
          .join("");
        return `<div class="tier"><h4>${tierLabel(t)}</h4><div class="chips">${chips}</div></div>`;
      })
      .join("");
    const routeChips = routes
      .map(({ r, hit }, k) => {
        const allDown = hit === r.to.length;
        const path = r.path === "/" ? "" : esc(r.path);
        const left = allDown ? "" : " · one upstream left";
        return (
          `<span class="x ${allDown ? "down" : "deg"}" style="animation-delay:${(tiers.length * 2 + k) * STAGGER}s">` +
          `<span class="ic">${icon("route")}</span>${esc(r.host)}${path}${left}</span>`
        );
      })
      .join("");
    const routeHtml = routes.length
      ? `<div class="tier"><h4>Routes affected</h4><div class="chips">${routeChips}</div></div>`
      : "";
    const note =
      down.size === 1
        ? "Nothing else depends on it."
        : "Cascade follows direct dependencies. Proxy routes with a second healthy upstream stay up.";
    this.$(".res").innerHTML = `${tierHtml}${routeHtml}<p class="note">${note}</p>`;
    rollText(this.$(".n"), String(down.size - 1), 1);
    this.emit<SvBlastSimulateDetail>("simulate", {
      service: root,
      affected: [...down.keys()].filter((k) => k !== root),
    });
  }
}

define("sv-blast", SvBlast);

declare global {
  interface HTMLElementTagNameMap {
    "sv-blast": SvBlast;
  }
}

export { SvBlast };
