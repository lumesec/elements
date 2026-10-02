/**
 * <ln-firewall> · Firewall rules
 * LumeSec Elements · Network · https://elements.lumesec.ai/components/network/firewall
 *
 * A framework-free custom element. Importing this module registers the tag.
 * The React wrapper is ./ln-firewall.tsx.
 */
import { LnBase, clamp, define, esc, fmtInt } from "@/lib/lumesec/network";

/** Events fired by `<ln-firewall>`. */
export interface LnFirewallEventMap {
  /** A rule's switch was toggled. `rule` is the rule name. */
  change: CustomEvent<{ rule: string; enabled: boolean }>;
  /** A rule moved, by drag or keyboard. `position` is its new 1-based position. */
  reorder: CustomEvent<{ rule: string; position: number }>;
}

/** A firewall rule of the demo site. */
interface FirewallRule {
  name: string;
  action: "allow" | "block";
  source: string;
  destination: string;
  /** Protocol and ports. */
  ports: string;
  /** Matches counted so far. */
  hits: number;
}

/** A rule with its switch state. */
interface RuleState extends FirewallRule {
  on: boolean;
}

const RULES: readonly FirewallRule[] = [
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

/** Ordered firewall rules with live hit counters; the first match wins, and rows reorder by dragging or with Alt and the arrow keys. */
class LnFirewall extends LnBase {
  private rules: RuleState[] = [];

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
      @container (max-width: 470px) { li { grid-template-columns: 18px minmax(0, 1fr) auto 30px; } .n, .hits { display: none; } }
      `, `<div class="card"><div class="hd"><div><span class="eb">Firewall</span><div class="ti">Traffic rules</div></div><span class="sub">First match wins · drag or Alt + ↑↓ to reorder</span></div><ol></ol><span class="sr" aria-live="polite"></span></div>`);
  }

  protected override init(): void {
    this.rules = RULES.map((rule) => ({ ...rule, on: true }));
    this.paint();
    // a random enabled rule matches some traffic; the first rule sees the most
    this.every(700, () => {
      const k = Math.floor(Math.random() * this.rules.length);
      const rule = this.rules[k];
      if (!rule.on) return;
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
      `<li class="${rule.on ? "" : "off"}" data-k="${k}"><button class="hnd" type="button" aria-label="Move rule ${k + 1}">${GRIP_ICON}</button>` +
      `<span class="n">${k + 1}</span><span class="nm"><b>${name}</b><small>${esc(rule.source)} → ${esc(rule.destination)} · ${esc(rule.ports)}</small></span>` +
      `<span class="pill" style="--c:${allow ? "var(--_ok)" : "var(--_bad)"}">${allow ? "Allow" : "Block"}</span>` +
      `<span class="hits">${fmtInt(rule.hits)}</span><button class="sw" type="button" role="switch" aria-checked="${rule.on}" aria-label="Enable ${name}"></button></li>`
    );
  }

  /** Render the list; `focusIndex` moves focus to that rule's handle afterwards. */
  private paint(focusIndex?: number): void {
    this.$("ol").innerHTML = this.rules.map((rule, k) => this.ruleMarkup(rule, k)).join("");
    const switches = this.$$<HTMLButtonElement>(".sw");
    const handles = this.$$<HTMLButtonElement>(".hnd");
    this.$$("li").forEach((item, k) => {
      const rule = this.rules[k];
      switches[k].addEventListener("click", () => {
        rule.on = !rule.on;
        this.paint();
        this.$$(".sw")[k].focus();
        this.emit<{ rule: string; enabled: boolean }>("change", { rule: rule.name, enabled: rule.on });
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
    this.emit<{ rule: string; position: number }>("reorder", { rule: rule.name, position: to + 1 });
  }
}

define("ln-firewall", LnFirewall);

declare global {
  interface HTMLElementTagNameMap {
    "ln-firewall": LnFirewall;
  }
}

export { LnFirewall };
