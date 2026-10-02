/**
 * <sv-changes> · Planned changes
 * LumeSec Elements · Service Map · https://elements.lumesec.ai/components/service-map/changes
 *
 * A framework-free custom element. Importing this module registers the tag.
 * The React wrapper is ./sv-changes.tsx.
 *
 * Demo data: The four planned changes are hard-coded and Apply only simulates the run; nothing can be set. It
 * cannot show your own data yet; use it as a template and replace the invented data before it shows anything
 * real.
 */
import { Base, define, esc, icon, isoTime, pixelBurst, reduced, rollText } from "@/lib/lumesec/service";

/** Detail of `apply`. */
export interface SvChangesApplyDetail {
  /** Number of changes applied. */
  count: number;
}

/** Events fired by `<sv-changes>`. */
export interface SvChangesEventMap {
  /** Every pending change has been applied, with their number. */
  apply: CustomEvent<SvChangesApplyDetail>;
}

/** Kind of change as a diff sign: add, change or remove (U+2212 minus). */
type Sign = "+" | "~" | "−";

/** A step of the demo plan. */
interface PlanStep {
  sign: Sign;
  /** What changes. */
  title: string;
  /** Where, in mono type. */
  detail: string;
  /** Why. */
  reason: string;
}

/** `pending` until it runs (`run`, then `done`) or is discarded (`gone`). Also the class of the row. */
type StepState = "pending" | "run" | "done" | "gone";

interface PlanItem extends PlanStep {
  state: StepState;
}

const PLAN: readonly PlanStep[] = [
  {
    sign: "+",
    title: "Add service",
    detail: "Reports API on app-02:8085",
    reason: "New port · consumes PgBouncer",
  },
  {
    sign: "~",
    title: "Change route",
    detail: "api.lumesec.local /v1/infer → position 1",
    reason: "Fixes a shadowed route",
  },
  {
    sign: "~",
    title: "Change bind",
    detail: "Redis on cache-01 → 10.0.30.20:6379",
    reason: "Removes public listener",
  },
  {
    sign: "−",
    title: "Remove port",
    detail: "app-01:5005 java debug agent",
    reason: "Closes an unexpected port",
  },
];

/** Class and accessible name of each sign. */
const SIGNS: Readonly<Record<Sign, { className: string; label: string }>> = {
  "+": { className: "p", label: "Add" },
  "~": { className: "m", label: "Change" },
  "−": { className: "r", label: "Remove" },
};

/** Waits `ms` between steps (20 ms under reduced motion). */
const pause = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, reduced() ? 20 : ms));

const STYLE = `
      .card { position: relative; padding: 14px; display: grid; gap: 10px; }
      .hd { justify-content: space-between; flex-wrap: wrap; }
      .it { display: grid; grid-template-columns: 22px minmax(0, 1fr) auto; gap: 10px; align-items: center; padding: 9px 10px; border: 1px solid var(--_bd); border-radius: 10px; font-size: 12.5px; transition: opacity .3s, border-color .3s; }
      .sg { width: 22px; height: 22px; border-radius: 6px; display: grid; place-items: center; font-family: var(--_mono); font-size: 13px; font-weight: 600; background: var(--_raised); }
      .sg.p { color: var(--_ok); } .sg.m { color: var(--_warn); } .sg.r { color: var(--_bad); }
      .it b { font-weight: 600; } .it small { display: block; font-family: var(--_mono); font-size: 11px; color: var(--_fg2); } .it small + small { font-family: var(--_sans); color: var(--_muted); }
      .it .st { font-size: 11.5px; color: var(--_muted); min-width: 64px; text-align: right; display: flex; gap: 6px; align-items: center; justify-content: flex-end; }
      .it .st .ic { width: 14px; height: 14px; color: var(--_ok); }
      .it.run { border-color: var(--_fg); } .it.done { opacity: .6; } .it.gone { display: none; }
      .x { border: 0; background: none; color: var(--_muted); font-size: 11.5px; text-decoration: underline; padding: 0; }
      .prog { height: 3px; border-radius: 2px; background: var(--_raised); overflow: hidden; } .prog i { display: block; height: 100%; width: 0; background: var(--_accent); transition: width .4s var(--_ease); }
      .ft { display: flex; gap: 8px; align-items: center; font-size: 12px; color: var(--_muted); } .ft .btn { margin-left: auto; }
      .ft .btn[aria-disabled="true"] { opacity: .5; cursor: default; } .ft .btn[aria-disabled="true"]:active { transform: none; }      `;

const TEMPLATE = `<div class="card"><div class="hd"><div><span class="eb">Operate</span><div class="ti">Planned changes</div></div><span class="sub"><span class="rollslot n tn"></span> pending</span></div>
        <div class="lst" role="list" tabindex="-1" style="display:grid;gap:6px"></div><div class="prog" aria-hidden="true"><i></i></div><div class="ft"><span class="msg" aria-live="polite">Changes are applied host by host. Each step is checked before the next.</span><button class="btn pri" type="button">${icon("play")}Apply plan</button></div><div class="fxl"></div></div>`;

/**
 * Planned changes as a diff. Apply runs them one at a time with progress, and each one can be discarded before
 * the run.
 */
class SvChanges extends Base {
  private readonly items: PlanItem[] = PLAN.map((step): PlanItem => ({ ...step, state: "pending" }));
  /** A run is in progress. */
  private busy = false;

  constructor() {
    super(STYLE, TEMPLATE);
  }

  protected override init(): void {
    rollText(this.$(".n"), String(this.items.length), 1, false);
    this.paint();
    this.$(".lst").addEventListener("click", (e) => {
      const button = e.target instanceof Element ? e.target.closest<HTMLButtonElement>(".x") : null;
      if (!button || this.busy) return;
      const k = Number(button.dataset.k);
      const hadFocus = this.root.activeElement === button;
      this.items[k].state = "gone";
      rollText(this.$(".n"), String(this.pendingCount()), -1);
      this.paint();
      if (hadFocus) this.focusAfterDiscard(k);
    });
    this.$(".ft .btn").addEventListener("click", () => {
      void this.apply();
    });
  }

  private pendingCount(): number {
    return this.items.filter((item) => item.state === "pending").length;
  }

  /** The discarded row is gone: focus the next Discard, else the previous one, else the list. */
  private focusAfterDiscard(k: number): void {
    const discards = this.$$<HTMLButtonElement>(".x");
    const next = discards.find((b) => Number(b.dataset.k) > k) ?? discards.at(-1);
    (next ?? this.$<HTMLElement>(".lst")).focus();
  }

  /**
   * Redraws the list and the Apply button: `aria-disabled` during a run, so a focused button keeps the focus
   * (`apply()` ignores presses meanwhile), and `disabled` when nothing is pending.
   */
  private paint(): void {
    this.$(".lst").innerHTML = this.items.map((item, k) => this.itemHtml(item, k)).join("");
    const button = this.$<HTMLButtonElement>(".ft .btn");
    button.disabled = !this.busy && !this.pendingCount();
    if (this.busy) button.setAttribute("aria-disabled", "true");
    else button.removeAttribute("aria-disabled");
  }

  private itemHtml(item: PlanItem, k: number): string {
    const sign = SIGNS[item.sign];
    return (
      `<div class="it ${item.state}" role="listitem">` +
      `<span class="sg ${sign.className}" aria-label="${sign.label}">${item.sign}</span>` +
      `<span><b>${esc(item.title)}</b><small>${esc(item.detail)}</small><small>${esc(item.reason)}</small></span>` +
      `<span class="st">${this.statusHtml(item, k)}</span></div>`
    );
  }

  /** Applied, Applying…, Queued during a run, or a Discard link. */
  private statusHtml(item: PlanItem, k: number): string {
    if (item.state === "done") return `<span class="ic">${icon("check")}</span>Applied`;
    if (item.state === "run") return "Applying…";
    if (this.busy) return "Queued";
    return `<button class="x" type="button" data-k="${k}">Discard</button>`;
  }

  /** Applies the pending changes in order and resolves when done. Does nothing when none are pending. */
  async apply(): Promise<void> {
    const todo = this.items.filter((item) => item.state === "pending");
    if (!todo.length || this.busy) return;
    this.busy = true;
    // the run replaces the Discard buttons with Queued: keep a focus that was on one inside the list
    const focusInList = this.$(".lst").contains(this.root.activeElement);
    const bar = this.$(".prog i");
    const n = todo.length;
    for (const [k, item] of todo.entries()) {
      item.state = "run";
      this.paint();
      if (focusInList && !k) this.$(".lst").focus();
      this.$(".msg").textContent = `${k + 1} of ${n}: ${item.title}`;
      await pause(850);
      item.state = "done";
      bar.style.width = `${((k + 1) / n) * 100}%`;
      rollText(this.$(".n"), String(n - k - 1), -1);
      this.paint();
    }
    this.busy = false;
    const button = this.$<HTMLButtonElement>(".ft .btn");
    const hadFocus = this.root.activeElement === button;
    this.paint();
    // nothing is left to apply, so Apply is disabled now: move its focus to the applied list
    if (hadFocus && button.disabled) this.$(".lst").focus();
    this.$(".msg").textContent = `Applied ${n} change${n > 1 ? "s" : ""} · ${isoTime()}`;
    pixelBurst(this, this.$(".fxl"), this.$(".ft .btn"), { count: 54, speed: [70, 280] });
    this.emit<SvChangesApplyDetail>("apply", { count: n });
  }
}

define("sv-changes", SvChanges);

declare global {
  interface HTMLElementTagNameMap {
    "sv-changes": SvChanges;
  }
}

export { SvChanges };
