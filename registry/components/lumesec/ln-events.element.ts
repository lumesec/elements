/**
 * <ln-events> · Events
 * LumeSec Elements · Network · https://elements.lumesec.ai/components/network/events
 *
 * A framework-free custom element. Importing this module registers the tag.
 * The React wrapper is ./ln-events.tsx.
 *
 * Demo data: Events are picked at random from a built-in pool of demo messages; nothing can be set. It cannot
 * show your own data yet; use it as a template and replace the invented data before it shows anything real.
 */
import { LnBase, define, esc, fmtInt, hash, icon, isoTime, type IconName } from "@/lib/lumesec/network";

/** Severity of a network event. */
export type EventSeverity = "info" | "warn" | "sec";

/** A network event; also the detail of the `event` event. */
export interface NetworkEvent {
  sev: EventSeverity;
  /** Icon name (internal). */
  ic: IconName;
  /** Message. */
  m: string;
  /** Device. */
  d: string;
  /** Time as HH:MM:SS. */
  t: string;
  /** Event ID. */
  id: string;
  /** Not shown yet, so the row slides in (internal). */
  fresh: boolean;
}

/** Events fired by `<ln-events>`. */
export interface LnEventsEventMap {
  /**
   * Fires for each new event, every 2.6 s unless paused. `m` is the message, `d` the device, `t` the time
   * (HH:MM:SS) and `id` the event ID; `ic` and `fresh` are internal.
   */
  event: CustomEvent<NetworkEvent>;
}

/** Which events the list shows. */
type EventFilter = "all" | EventSeverity;

/** Demo events as [severity, icon, message, device]. */
const EV_POOL: readonly (readonly [EventSeverity, IconName, string, string])[] = [
  ["info", "ap", "mk-laptop roamed from AP Lobby to AP Office", "AP Office"],
  ["warn", "ap", "AP Lab stopped answering", "AP Lab"],
  ["sec", "shield", "Dropped 41 connection attempts from 185.220.101.4", "Edge Gateway"],
  ["info", "switch", "Port 14 linked at 2.5 Gb/s", "Core Switch"],
  ["info", "check", "Firmware 7.1.4 signature verified", "Server Switch"],
  ["sec", "lock", "Admin sign-in from 10.0.0.42 over VPN", "Edge Gateway"],
  ["warn", "bolt", "PoE budget at 82%", "Core Switch"],
  ["info", "vm", "AIOP Node 02 renewed its address", "AIOP Node 02"],
  ["sec", "firewall", "Rule “IoT to internet” dropped 12 packets", "Edge Gateway"],
  ["info", "internet", "WAN 1 latency back under 10 ms", "Edge Gateway"],
  ["warn", "internet", "WAN 1 lost 2% of packets for 30 s", "Edge Gateway"],
  ["info", "storage", "Evidence backup finished · 412 GB", "Evidence Store"],
  ["sec", "vpn", "Tunnel to Zurich Partner rejected an expired certificate", "Edge Gateway"],
];

/** Label and colour per severity. */
const SEV: Record<EventSeverity, readonly [label: string, color: string]> = {
  info: ["Info", "var(--_fg3)"],
  warn: ["Warning", "var(--_warn)"],
  sec: ["Security", "var(--_bad)"],
};

/** Events kept in memory. */
const MAX_EVENTS = 40;
/** Events shown at once. */
const VISIBLE = 7;

const toFilter = (value: string | undefined): EventFilter =>
  value === "info" || value === "warn" || value === "sec" ? value : "all";

/** Live network event log with severity filters; Pause holds the list, and selecting an event shows its details. */
class LnEvents extends LnBase {
  /** Newest first. */
  private events: NetworkEvent[] = [];
  private filter: EventFilter = "all";
  private paused = false;
  /** ID of the event whose details are open. */
  private openId: string | null = null;
  /** Sequence number for event IDs. */
  private sequence = 4100;
  /** Events recorded today. */
  private today = 128;

  constructor() {
    super(
      `
      :host { container-type: inline-size; }
      .card { padding: 14px 0 8px; display: grid; gap: 10px; }
      .hd { justify-content: space-between; flex-wrap: wrap; padding: 0 14px; }
      .tools { display: flex; gap: 8px; align-items: center; }
      .list { display: grid; }
      .e { display: grid; grid-template-columns: 62px 22px minmax(0, 1fr) auto; gap: 10px; align-items: center; padding: 8px 14px; border: 0; border-top: 1px solid var(--_bd3); background: none; text-align: left; width: 100%; }
      .e:hover { background: color-mix(in srgb, var(--_sunk) 70%, transparent); }
      .e.new { animation: in .5s var(--_ease); }
      @keyframes in { from { opacity: 0; transform: translateY(-6px); background: var(--_sunk); } }
      .e time { font-family: var(--_mono); font-size: 11px; color: var(--_fg3); font-variant-numeric: tabular-nums; }
      .e .ic { width: 22px; height: 22px; border-radius: 6px; display: grid; place-items: center; background: color-mix(in srgb, var(--c) 12%, transparent); color: var(--c); }
      .e .ic svg { width: 13px; height: 13px; }
      .e .m { font-size: 12.5px; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
      .e .d { font-size: 11.5px; color: var(--_fg3); white-space: nowrap; }
      .x { display: grid; grid-template-columns: auto 1fr; gap: 3px 14px; padding: 2px 14px 10px 106px; font-size: 11.5px; }
      .x dt { color: var(--_fg3); } .x dd { margin: 0; font-family: var(--_mono); font-size: 11px; font-variant-numeric: tabular-nums; }
      .ft { padding: 6px 14px 0; font-size: 11.5px; color: var(--_fg3); border-top: 1px solid var(--_bd3); font-variant-numeric: tabular-nums; display: flex; justify-content: space-between; }
      @container (max-width: 460px) { .e { grid-template-columns: 56px 22px minmax(0, 1fr); } .e .d { display: none; } .x { padding-left: 14px; } }
      `,
      `<div class="card"><div class="hd"><div><span class="eb">Activity</span><div class="ti">Network events</div></div><div class="tools"><div class="seg" role="group" aria-label="Filter"><button type="button" data-f="all" aria-pressed="true">All</button><button type="button" data-f="warn" aria-pressed="false">Warnings</button><button type="button" data-f="sec" aria-pressed="false">Security</button></div><button class="btn" type="button" data-a="pause" aria-pressed="false">Pause</button></div></div>
        <div class="list" role="log" aria-live="off"></div><div class="ft"><span class="cnt"></span><span class="st">Live</span></div></div>`,
    );
  }

  /** Add a random event; `silent` backfills the initial history at 47 s intervals without counting it as new. */
  private add(silent: boolean): void {
    // never the same message twice in a row, which reads as a duplicate rather than a new event
    let pick = (Math.random() * EV_POOL.length) | 0;
    if (EV_POOL[pick][2] === this.events[0]?.m) pick = (pick + 1) % EV_POOL.length;
    const [sev, ic, m, d] = EV_POOL[pick];
    const time = new Date(Date.now() - (silent ? (12 - this.events.length) * 47000 : 0));
    this.sequence++;
    const suffix = ((hash(this.sequence) * 65535) | 0).toString(16).padStart(4, "0");
    this.events.unshift({
      sev,
      ic,
      m,
      d,
      t: isoTime(time),
      id: `evt_${this.sequence.toString(16)}${suffix}`,
      fresh: !silent,
    });
    this.events = this.events.slice(0, MAX_EVENTS);
    if (!silent) this.today++;
  }

  protected override init(): void {
    for (let k = 0; k < 12; k++) this.add(true);

    this.$(".seg").addEventListener("click", (event) => {
      const button = event.target instanceof Element ? event.target.closest<HTMLButtonElement>("button") : null;
      if (!button) return;
      this.filter = toFilter(button.dataset.f);
      for (const other of this.$$(".seg button")) other.setAttribute("aria-pressed", String(other === button));
      this.openId = null;
      this.paint();
    });

    const pause = this.$<HTMLButtonElement>('[data-a="pause"]');
    pause.addEventListener("click", () => {
      this.paused = !this.paused;
      pause.setAttribute("aria-pressed", String(this.paused));
      pause.textContent = this.paused ? "Resume" : "Pause";
      this.$(".st").textContent = this.paused ? "Paused" : "Live";
    });

    this.$(".list").addEventListener("click", (event) => {
      const row = event.target instanceof Element ? event.target.closest<HTMLElement>(".e") : null;
      if (!row) return;
      const id = row.dataset.id ?? null;
      this.openId = this.openId === id ? null : id;
      this.paint();
    });

    this.paint();

    this.every(2600, () => {
      if (this.paused) return;
      this.add(false);
      this.paint();
      this.emit<NetworkEvent>("event", this.events[0]);
    });
  }

  private paint(): void {
    const shown = this.events.filter((e) => this.filter === "all" || e.sev === this.filter).slice(0, VISIBLE);
    // the list is rebuilt, so remember which event had focus
    const focusedId = this.root.activeElement?.closest<HTMLElement>(".e")?.dataset.id;
    const rows = shown.map((e) => this.rowHtml(e)).join("");
    this.$(".list").innerHTML =
      rows || '<div class="e"><span></span><span></span><span class="m sub">No events match this filter.</span></div>';
    for (const e of this.events) e.fresh = false;
    if (focusedId) this.root.querySelector<HTMLElement>(`.e[data-id="${focusedId}"]`)?.focus({ preventScroll: true });
    this.$(".cnt").textContent = `${fmtInt(this.today)} events today`;
  }

  private rowHtml(e: NetworkEvent): string {
    const [label, color] = SEV[e.sev];
    const open = this.openId === e.id;
    const row = `<button class="e${e.fresh ? " new" : ""}" type="button" data-id="${e.id}" aria-expanded="${open}" style="--c:${color}"><time>${e.t}</time><span class="ic" title="${label}">${icon(e.ic)}</span><span class="m">${esc(e.m)}</span><span class="d">${esc(e.d)}</span></button>`;
    if (!open) return row;
    const date = new Date().toISOString().slice(0, 10);
    return `${row}<dl class="x"><dt>Severity</dt><dd>${label}</dd><dt>Device</dt><dd>${esc(e.d)}</dd><dt>Event ID</dt><dd>${e.id}</dd><dt>Recorded</dt><dd>${date} ${e.t}</dd></dl>`;
  }
}

define("ln-events", LnEvents);

declare global {
  interface HTMLElementTagNameMap {
    "ln-events": LnEvents;
  }
}

export { LnEvents };
