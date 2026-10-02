/**
 * <sv-conflicts> · Conflicts before apply
 * LumeSec Elements · Service Map · https://elements.lumesec.ai/components/service-map/conflicts
 *
 * A framework-free custom element. Importing this module registers the tag.
 * The React wrapper is ./sv-conflicts.tsx.
 *
 * Demo data: The four conflicts and their fixes are hard-coded; nothing can be set. It cannot show your own
 * data yet; use it as a template and replace the invented data before it shows anything real.
 */
import { Base, define, esc, icon, pixelBurst, reduced, rollText, type IconName } from "@/lib/lumesec/service";

/**
 * Detail of `change`: the change a fix plans. `sv-shell` queues these. The `bind` shape is the same as the
 * `change` event of `sv-bindings`.
 */
export type SvConflictsChangeDetail =
  | { action: "move-port"; service: string; port: number }
  | { action: "bind"; service: string; port: number; bind: string }
  | { action: "add-route"; host: string }
  | { action: "add-dependency"; from: string; to: string; port: number };

/** Events fired by `<sv-conflicts>`. */
export interface SvConflictsEventMap {
  /**
   * A fix was applied, with the change it plans: `move-port` (`service`, `port`), `bind` (`service`, `port`,
   * `bind`), `add-route` (`host`) or `add-dependency` (`from`, `to`, `port`).
   */
  change: CustomEvent<SvConflictsChangeDetail>;
}

type ConflictKind = "port" | "route" | "bind" | "dep";

/** A conflict in the planned change set and its one-click fix. */
interface Conflict {
  kind: ConflictKind;
  title: string;
  description: string;
  /** Label of the fix button. */
  fix: string;
  /** Change the fix plans. */
  change: SvConflictsChangeDetail;
}

interface ConflictItem extends Conflict {
  done: boolean;
}

const CONFLICTS: readonly Conflict[] = [
  {
    kind: "port",
    title: "Port conflict on app-01",
    description: "Admin UI 2 wants :3000, which Admin UI already uses.",
    fix: "Use :3002",
    change: { action: "move-port", service: "Admin UI 2", port: 3002 },
  },
  {
    kind: "route",
    title: "Route never matches",
    description: "api.lumesec.local /v1/infer sits below the catch-all / route.",
    fix: "Move above /",
    change: { action: "add-route", host: "api.lumesec.local/v1/infer" },
  },
  {
    kind: "bind",
    title: "Redis listens publicly",
    description: "cache-01 binds :6379 to 0.0.0.0 without authentication.",
    fix: "Bind to 10.0.30.20",
    change: { action: "bind", service: "Redis", port: 6379, bind: "10.0.30.20" },
  },
  {
    kind: "dep",
    title: "Missing dependency",
    description: "Job worker consumes Object store, but no firewall rule allows app-02 → store-01 :9000.",
    fix: "Add rule",
    change: { action: "add-dependency", from: "worker", to: "s3", port: 9000 },
  },
];

const KIND_ICONS: Readonly<Record<ConflictKind, IconName>> = {
  port: "port",
  route: "route",
  bind: "shield",
  dep: "arrow",
};

const STYLE = `
      :host { container-type: inline-size; }
      .card { position: relative; padding: 14px; display: grid; gap: 10px; }
      .hd { justify-content: space-between; }
      .n { font-family: var(--_mono); font-size: 22px; font-weight: 500; font-variant-numeric: tabular-nums; }
      .c { display: grid; grid-template-columns: 30px minmax(0, 1fr) auto; gap: 10px; align-items: center; padding: 10px; border: 1px solid var(--_bd); border-radius: 10px; transition: opacity .35s, transform .35s var(--_ease); }
      .c.out { opacity: 0; transform: translateX(10px); }
      .c .ibx { color: var(--_warn); } .c b { display: block; font-size: 12.5px; font-weight: 600; } .c small { display: block; font-size: 12px; color: var(--_muted); }
      .c .btn[aria-disabled="true"] { opacity: .5; cursor: default; } .c .btn[aria-disabled="true"]:active { transform: none; }
      .clear { display: flex; gap: 10px; align-items: center; padding: 14px; border-radius: 10px; background: color-mix(in srgb, var(--_ok) 9%, transparent); font-size: 12.5px; } .clear .ic { color: var(--_ok); }
      /* narrow: the fix button moves under its explanation */
      @container (max-width: 440px) { .c { grid-template-columns: 30px minmax(0, 1fr); align-items: start; } .c > .btn { grid-column: 2; justify-self: start; } }
      `;

const ALL_CLEAR = `<div class="clear" role="status"><span class="ic">${icon("check")}</span>No conflicts. The plan can be applied.</div>`;

const TEMPLATE = `<div class="card"><div class="hd"><div><span class="eb">Plan</span><div class="ti">Conflicts before apply</div></div><span class="rollslot n"></span></div><div class="lst" role="list" tabindex="-1" style="display:grid;gap:8px"></div><div class="fxl"></div><span class="sr" aria-live="polite"></span></div>`;

/** Conflicts in a planned change set (taken ports, shadowed routes, public listeners), each with a one-click fix. */
class SvConflicts extends Base {
  /** The demo conflicts; resolved ones are marked done. */
  private readonly items: ConflictItem[] = CONFLICTS.map((c) => ({ ...c, done: false }));
  /** Conflicts whose fix was pressed and whose row is sliding out. */
  private readonly resolving = new Set<ConflictItem>();

  constructor() {
    super(STYLE, TEMPLATE);
  }

  protected override init(): void {
    rollText(this.$(".n"), String(this.items.length), 1, false);
    this.paint();
    this.$(".lst").addEventListener("click", (e) => {
      const button = e.target instanceof Element ? e.target.closest<HTMLButtonElement>("button") : null;
      if (!button) return;
      const row = button.closest<HTMLElement>(".c");
      const item: ConflictItem | undefined = this.items[Number(row?.dataset.k)];
      if (!row || !item || this.resolving.has(item)) return;
      // aria-disabled rather than disabled, so the focused button keeps the focus until the row is gone
      this.resolving.add(item);
      button.setAttribute("aria-disabled", "true");
      row.classList.add("out");
      // let the row slide out before the list is redrawn without it
      setTimeout(() => this.resolve(item), reduced() ? 0 : 330);
    });
  }

  private resolve(item: ConflictItem): void {
    if (item.done) return;
    const k = this.items.indexOf(item);
    const hadFocus = !!this.root.activeElement?.closest(`.c[data-k="${k}"]`);
    item.done = true;
    this.resolving.delete(item);
    const left = this.items.filter((x) => !x.done).length;
    rollText(this.$(".n"), String(left), -1);
    // focus on another row's fix survives the rebuild; focus on the removed row moves on explicitly
    this.keepFocus(() => this.paint());
    if (hadFocus) this.focusAfterResolve(k);
    this.$(".sr").textContent = `${item.title} resolved. ${left} left.`;
    this.emit<SvConflictsChangeDetail>("change", item.change);
    if (!left) pixelBurst(this, this.$(".fxl"), this.$(".n"), { count: 50, speed: [70, 260] });
  }

  /** The fixed row is gone: focus the next fix, else the previous one, else the list with the all-clear note. */
  private focusAfterResolve(k: number): void {
    const rows = this.$$(".c:not(.out)");
    const next = rows.find((r) => Number(r.dataset.k) > k) ?? rows.at(-1);
    (next?.querySelector<HTMLElement>(".btn") ?? this.$<HTMLElement>(".lst")).focus();
  }

  private paint(): void {
    const open = this.items.filter((x) => !x.done);
    this.$(".lst").innerHTML = open.length ? open.map((c) => this.conflict(c)).join("") : ALL_CLEAR;
  }

  /** A conflict row; the button repeats the row's `data-k`, so keepFocus finds it again after a rebuild. */
  private conflict(c: ConflictItem): string {
    const k = this.items.indexOf(c);
    const out = this.resolving.has(c);
    return (
      `<div class="c${out ? " out" : ""}" role="listitem" data-k="${k}">` +
      `<span class="ibx">${icon(KIND_ICONS[c.kind])}</span>` +
      `<span><b>${esc(c.title)}</b><small>${esc(c.description)}</small></span>` +
      `<button class="btn" type="button" data-k="${k}"${out ? ' aria-disabled="true"' : ""}>${esc(c.fix)}</button></div>`
    );
  }
}

define("sv-conflicts", SvConflicts);

declare global {
  interface HTMLElementTagNameMap {
    "sv-conflicts": SvConflicts;
  }
}

export { SvConflicts };
