/**
 * <ln-firewall> · Firewall rules
 * LumeSec Elements · Network · https://elements.lumesec.ai/components/network/firewall
 *
 * A framework-free custom element. Importing this module registers the tag.
 * The React wrapper is ./ln-firewall.tsx.
 *
 * Data: set `data` (property, or JSON in the attribute) to your rules, first match first. Without it the list
 * shows six invented demo rules whose hit counters are simulated.
 */
import { finite, isRecord, readJson, rows, text } from "@/lib/lumesec/data";
import { LnBase, clamp, define, esc, fmtInt } from "@/lib/lumesec/network";

/** Detail of `change`: the toggled rule and its new state. */
export interface LnFirewallChangeDetail {
  /** The rule name. */
  rule: string;
  /** The rule's `id` from `data`; `null` when it has none, and for the demo rules. */
  id: string | null;
  enabled: boolean;
}

/** Detail of `reorder`: the moved rule and where it went. */
export interface LnFirewallReorderDetail {
  /** The rule name. */
  rule: string;
  /** The rule's `id` from `data`; `null` when it has none, and for the demo rules. */
  id: string | null;
  /** The new 1-based position. */
  position: number;
  /** The previous 1-based position. */
  from: number;
}

/** Events fired by `<ln-firewall>`. */
export interface LnFirewallEventMap {
  /** A rule's switch was toggled. `rule` is the rule name. */
  change: CustomEvent<LnFirewallChangeDetail>;
  /** A rule moved, by drag or keyboard. `position` is its new 1-based position. */
  reorder: CustomEvent<LnFirewallReorderDetail>;
}

/** One firewall rule for `data`, in evaluation order (the first match wins). */
export type LnFirewallDatum = {
  /** Your identifier, passed back in the event details. */
  id?: string;
  /** Rule name, the row title. */
  name: string;
  /** What a match does. */
  action: "allow" | "block";
  /** Where the traffic comes from: a network, VLAN, zone or address. */
  source?: string;
  /** Where the traffic goes. */
  destination?: string;
  /** Protocol and ports, such as `TCP 443` or `Any`. */
  ports?: string;
  /** Whether the rule is active. Default: true. */
  enabled?: boolean;
  /** Matches counted so far; without it the row shows no counter. */
  hits?: number;
};

/** A rule as the list shows it, with its switch state. */
interface RuleState {
  id: string | null;
  name: string;
  action: "allow" | "block";
  source: string;
  destination: string;
  /** Protocol and ports. */
  ports: string;
  /** Matches counted so far; null when the data has no counter. */
  hits: number | null;
  on: boolean;
}

/** Normalises `data`: records with a name and an action of allow or block; anything else is dropped. */
const parseRules = (value: unknown): RuleState[] | null =>
  rows(value, (entry) => {
    if (!isRecord(entry)) return null;
    const name = text(entry.name).trim();
    const action = text(entry.action).trim().toLowerCase();
    if (!name || (action !== "allow" && action !== "block")) return null;
    const hits = finite(entry.hits, NaN);
    const id = text(entry.id);
    return {
      id: id || null,
      name,
      action,
      source: text(entry.source),
      destination: text(entry.destination),
      ports: text(entry.ports),
      hits: Number.isFinite(hits) ? Math.max(0, Math.round(hits)) : null,
      on: entry.enabled !== false,
    };
  });

/** A rule's key for finding its row again after a re-render: its id, else its name. */
const keyOf = (rule: RuleState): string => rule.id ?? rule.name;

const RULES: readonly Omit<RuleState, "id" | "on">[] = [
  {
    name: "AIOP to model endpoints (EU)",
    action: "allow",
    source: "VLAN 20 · AIOP",
    destination: "Model endpoints · EU",
    ports: "TCP 443",
    hits: 18412,
  },
  {
    name: "Guest Wi-Fi to internal",
    action: "block",
    source: "VLAN 60 · Guest",
    destination: "RFC 1918",
    ports: "Any",
    hits: 2207,
  },
  {
    name: "Admin VPN to management",
    action: "allow",
    source: "VPN · Admin",
    destination: "VLAN 1 · Mgmt",
    ports: "TCP 22, 443",
    hits: 341,
  },
  {
    name: "IoT to internet",
    action: "block",
    source: "VLAN 50 · IoT",
    destination: "Internet",
    ports: "Any except NTP",
    hits: 5120,
  },
  {
    name: "Evidence backup to Frankfurt",
    action: "allow",
    source: "10.0.20.31",
    destination: "Frankfurt DC",
    ports: "TCP 873",
    hits: 96,
  },
  {
    name: "Known malicious hosts",
    action: "block",
    source: "Any",
    destination: "Threat list · 41 k",
    ports: "Any",
    hits: 731,
  },
];

const GRIP_ICON = `<svg width="10" height="14" viewBox="0 0 10 14" aria-hidden="true"><g fill="currentColor"><circle cx="2.5" cy="3" r="1.2"/><circle cx="7.5" cy="3" r="1.2"/><circle cx="2.5" cy="7" r="1.2"/><circle cx="7.5" cy="7" r="1.2"/><circle cx="2.5" cy="11" r="1.2"/><circle cx="7.5" cy="11" r="1.2"/></g></svg>`;

/** Ordered firewall rules with hit counters (live in the demo); the first match wins, and rows reorder by dragging or with Alt and the arrow keys. */
class LnFirewall extends LnBase {
  static observedAttributes = ["data"];

  private rules: RuleState[] = [];
  /** True while the rules come from `data`; false for the demo rules. */
  private real = false;

  constructor() {
    super(`
      :host { container-type: inline-size; }
      .card { overflow: hidden; }
      .hd { padding: 12px 14px; border-bottom: 1px solid var(--_bd); justify-content: space-between; flex-wrap: wrap; }
      ol { list-style: none; margin: 0; padding: 4px; }
      li { display: grid; grid-template-columns: 18px 22px minmax(0, 1fr) auto 64px 30px; gap: 10px; align-items: center; padding: 8px 8px; border-radius: 9px; background: var(--_bg); transition: background-color .15s, opacity .2s; }
      li:hover { background: var(--_sunk); }
      li.drag { box-shadow: var(--_shm); position: relative; z-index: 2; }
      li.off { opacity: .5; }
      .hnd { width: 18px; height: 24px; border: 0; background: none; color: var(--_fg4); cursor: grab; padding: 0; touch-action: none; display: grid; place-items: center; }
      .hnd:hover { color: var(--_fg2); }
      .n { font-family: var(--_mono); font-size: 11px; color: var(--_fg3); text-align: right; }
      .nm b { display: block; font-size: 12.5px; font-weight: 600; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
      .nm small { display: block; font-family: var(--_mono); font-size: 10.5px; color: var(--_fg3); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
      .hits { text-align: right; font-family: var(--_mono); font-size: 11.5px; font-variant-numeric: tabular-nums; color: var(--_fg2); transition: color .4s; }
      .hits.hit { color: var(--_fgb); transition: none; }
      li.empty { display: block; padding: 18px 8px; text-align: center; color: var(--_fg3); font-size: 12.5px; }
      li.empty:hover { background: none; }
      @container (max-width: 470px) { li { grid-template-columns: 18px minmax(0, 1fr) auto 30px; } .n, .hits { display: none; } }
      `, `<div class="card"><div class="hd"><div><span class="eb">Firewall</span><div class="ti">Traffic rules</div></div><span class="sub">First match wins · drag or Alt + ↑↓ to reorder</span></div><ol></ol><span class="sr" aria-live="polite"></span></div>`);
  }

  attributeChangedCallback(name: string): void {
    if (name === "data") this.load(parseRules(readJson(this)));
  }

  /**
   * Your rules in their current order and switch state (moves and toggles included); `null` while the list
   * shows the demo rules. Setting it redraws the list.
   */
  get data(): LnFirewallDatum[] | null {
    if (!this.real) return null;
    return this.rules.map((rule) => ({
      ...(rule.id === null ? {} : { id: rule.id }),
      name: rule.name,
      action: rule.action,
      source: rule.source,
      destination: rule.destination,
      ports: rule.ports,
      enabled: rule.on,
      ...(rule.hits === null ? {} : { hits: rule.hits }),
    }));
  }

  set data(value: readonly LnFirewallDatum[] | null) {
    this.load(parseRules(value));
  }

  /** Show your rules, or the demo rules for `null`. */
  private load(rules: RuleState[] | null): void {
    this.real = rules !== null;
    this.rules = rules ?? RULES.map((rule) => ({ ...rule, id: null, on: true }));
    if (this._inited) this.paint();
  }

  protected override init(): void {
    if (this.real) this.paint();
    else this.load(null);
    // demo only: a random enabled rule matches some traffic; the first rule sees the most
    this.every(700, () => {
      if (this.real) return;
      const k = Math.floor(Math.random() * this.rules.length);
      const rule = this.rules[k];
      if (!rule.on || rule.hits === null) return;
      rule.hits += Math.ceil(Math.random() * (k === 0 ? 12 : 3));
      const counter = this.$$(".hits")[k];
      if (!counter) return;
      counter.textContent = fmtInt(rule.hits);
      // flash the counter in the accent, then fade back
      counter.classList.add("hit");
      setTimeout(() => counter.classList.remove("hit"), 60);
    });
  }

  private ruleMarkup(rule: RuleState, k: number): string {
    const name = esc(rule.name);
    const allow = rule.action === "allow";
    return (
      `<li class="${rule.on ? "" : "off"}" data-k="${k}" data-key="${esc(keyOf(rule))}"><button class="hnd" type="button" aria-label="Move rule ${k + 1}">${GRIP_ICON}</button>` +
      `<span class="n">${k + 1}</span><span class="nm"><b>${name}</b><small>${esc(this.route(rule))}</small></span>` +
      `<span class="pill" style="--c:${allow ? "var(--_ok)" : "var(--_bad)"}">${allow ? "Allow" : "Block"}</span>` +
      `<span class="hits">${rule.hits === null ? "" : fmtInt(rule.hits)}</span><button class="sw" type="button" role="switch" aria-checked="${rule.on}" aria-label="Enable ${name}"></button></li>`
    );
  }

  /** The second line of a row, `source → destination · ports`, leaving out what the rule does not give. */
  private route(rule: RuleState): string {
    const path = rule.source || rule.destination ? `${rule.source || "Any"} → ${rule.destination || "Any"}` : "";
    return [path, rule.ports].filter(Boolean).join(" · ");
  }

  /**
   * Render the list; `focusIndex` moves focus to that rule's handle afterwards. Without it, a switch or handle
   * that had focus gets it back when its rule is still listed (after `data` changed).
   */
  private paint(focusIndex?: number): void {
    const active = this.root.activeElement;
    const kept = active?.closest("li")?.dataset.key;
    const control = active?.classList.contains("sw") ? ".sw" : active?.classList.contains("hnd") ? ".hnd" : null;
    this.$("ol").innerHTML = this.rules.length
      ? this.rules.map((rule, k) => this.ruleMarkup(rule, k)).join("")
      : `<li class="empty">No rules</li>`;
    const switches = this.$$<HTMLButtonElement>(".sw");
    const handles = this.$$<HTMLButtonElement>(".hnd");
    this.$$("li[data-k]").forEach((item, k) => {
      const rule = this.rules[k];
      switches[k].addEventListener("click", () => {
        rule.on = !rule.on;
        this.paint();
        this.$$(".sw")[k].focus();
        this.emit<LnFirewallChangeDetail>("change", { rule: rule.name, id: rule.id, enabled: rule.on });
      });
      const handle = handles[k];
      handle.addEventListener("keydown", (event) => {
        if (!event.altKey || (event.key !== "ArrowUp" && event.key !== "ArrowDown")) return;
        event.preventDefault();
        const target = clamp(k + (event.key === "ArrowUp" ? -1 : 1), 0, this.rules.length - 1);
        if (target === k) return;
        this.move(k, target);
      });
      handle.addEventListener("pointerdown", (event) => this.startDrag(event, item, handle, k));
    });
    if (focusIndex !== undefined) this.$$(".hnd")[focusIndex]?.focus();
    else if (control && kept !== undefined) {
      this.$$("li[data-k]").find((item) => item.dataset.key === kept)?.querySelector<HTMLElement>(control)?.focus();
    }
  }

  /** Drag a rule by its handle; the rows in between make room while it moves. */
  private startDrag(event: PointerEvent, item: HTMLElement, handle: HTMLElement, from: number): void {
    handle.setPointerCapture(event.pointerId);
    const startY = event.clientY;
    const rowHeight = item.offsetHeight;
    item.classList.add("drag");
    let to = from;
    const onMove = (moveEvent: PointerEvent): void => {
      const dy = moveEvent.clientY - startY;
      item.style.transform = `translateY(${dy}px)`;
      to = clamp(from + Math.round(dy / rowHeight), 0, this.rules.length - 1);
      this.$$("li").forEach((other, i) => {
        if (other === item) return;
        const shift = from < to && i > from && i <= to ? -rowHeight : from > to && i < from && i >= to ? rowHeight : 0;
        other.style.transform = shift ? `translateY(${shift}px)` : "";
        other.style.transition = "transform .15s";
      });
    };
    const onEnd = (): void => {
      handle.removeEventListener("pointermove", onMove);
      handle.removeEventListener("pointerup", onEnd);
      handle.removeEventListener("pointercancel", onEnd);
      if (to !== from) {
        this.move(from, to);
        return;
      }
      item.style.transform = "";
      item.classList.remove("drag");
      for (const other of this.$$("li")) other.style.transform = "";
    };
    handle.addEventListener("pointermove", onMove);
    handle.addEventListener("pointerup", onEnd);
    handle.addEventListener("pointercancel", onEnd);
  }

  private move(from: number, to: number): void {
    const [rule] = this.rules.splice(from, 1);
    this.rules.splice(to, 0, rule);
    this.paint(to);
    this.$(".sr").textContent = `${rule.name} moved to position ${to + 1}`;
    this.emit<LnFirewallReorderDetail>("reorder", { rule: rule.name, id: rule.id, position: to + 1, from: from + 1 });
  }
}

define("ln-firewall", LnFirewall);

declare global {
  interface HTMLElementTagNameMap {
    "ln-firewall": LnFirewall;
  }
}

export { LnFirewall };
