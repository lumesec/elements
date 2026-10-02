/**
 * <ln-ip-pool> · Address map
 * LumeSec Elements · Network · https://elements.lumesec.ai/components/network/ip-pool
 *
 * A framework-free custom element. Importing this module registers the tag.
 * The React wrapper is ./ln-ip-pool.tsx.
 *
 * Demo data: The three address pools, their leases and the live lease renewals are invented; nothing can be
 * set. It cannot show your own data yet; use it as a template and replace the invented data before it shows
 * anything real.
 */
import { LnBase, clamp, define, esc, fmtDur, hash, icon, isoTime } from "@/lib/lumesec/network";

/** State of one address in the map. */
export type AddressState = "gw" | "static" | "lease" | "res" | "free" | "conflict" | "na";

/** States an address can be given by an action: reserved, free or static. */
export type AddressChangeState = "free" | "res" | "static";

/** Detail of the `change` event. */
export interface AddressChangeDetail {
  /** The address, e.g. `10.0.10.47`. */
  address: string;
  /** The new state: `res` (reserved), `free` or `static`. */
  state: AddressChangeState;
}

/** Events fired by `<ln-ip-pool>`. */
export interface LnIpPoolEventMap {
  /** Fires after an action on the selected address. `state` is the new state: `res` (reserved), `free` or `static`. */
  change: CustomEvent<AddressChangeDetail>;
}

interface Pool {
  name: string;
  /** First three octets of the /24. */
  prefix: string;
  /** DHCP range; empty when `leaseTo` is below `leaseFrom`. */
  leaseFrom: number;
  leaseTo: number;
  /** Share of the DHCP range that is leased. */
  density: number;
  statics: readonly number[];
  reserved: readonly number[];
  /** Host number with an address conflict; -1 for none. */
  conflict: number;
}

interface AddressCell {
  state: AddressState;
  host: string;
  mac: string;
  /** Seconds until the lease expires. */
  expires: number;
}

const POOLS: readonly Pool[] = [
  {
    name: "Staff",
    prefix: "10.0.10",
    leaseFrom: 20,
    leaseTo: 250,
    density: 0.62,
    statics: [2, 3, 4, 5, 6, 8, 10, 12],
    reserved: [14, 15, 16],
    conflict: 47,
  },
  {
    name: "AIOP",
    prefix: "10.0.20",
    leaseFrom: 0,
    leaseTo: -1,
    density: 0,
    statics: [2, 3, 11, 12, 13, 21, 22, 31, 32, 41, 42, 51, 61, 62, 63],
    reserved: [14, 15, 23, 24, 33],
    conflict: -1,
  },
  {
    name: "IoT",
    prefix: "10.0.50",
    leaseFrom: 20,
    leaseTo: 120,
    density: 0.38,
    statics: [2, 3, 4],
    reserved: [10, 11],
    conflict: -1,
  },
];

const HOSTS = ["mk", "js", "ab", "lr", "th", "sv", "pw", "en", "ck", "rh", "ag", "df"];

const KINDS = ["laptop", "phone", "desk", "tablet", "dock"];

const AIOP_HOSTS = ["aiop-01", "aiop-02", "aiop-03", "gpu-01", "gpu-02", "nas-01", "nas-02", "mon-01"];

const ST_LABEL: Record<AddressState, string> = {
  gw: "Gateway",
  static: "Static",
  lease: "Lease",
  res: "Reserved",
  free: "Free",
  conflict: "Conflict",
  na: "Not assignable",
};

/** Legend swatch backgrounds, in legend order. */
const LEGEND: readonly [AddressState, string][] = [
  ["gw", "var(--_fg)"],
  ["static", "var(--_fg2)"],
  ["lease", "color-mix(in srgb, var(--_fg2) 42%, transparent)"],
  ["res", "transparent;box-shadow:inset 0 0 0 1.5px var(--_fg3)"],
  ["free", "var(--_sunk);box-shadow:inset 0 0 0 1px var(--_bd)"],
  ["conflict", "var(--_bad)"],
];

const STATE_COLOR: Record<AddressState, string> = {
  gw: "var(--_fg)",
  static: "var(--_fg2)",
  lease: "var(--_ok)",
  res: "var(--_fg3)",
  free: "var(--_fg3)",
  conflict: "var(--_bad)",
  na: "var(--_fg4)",
};

const STATE_ACTIONS: Partial<Record<AddressState, string>> = {
  free: '<button class="btn" type="button" data-a="reserve">Reserve</button>',
  lease:
    '<button class="btn" type="button" data-a="static">Make static</button><button class="btn" type="button" data-a="release">Release lease</button>',
  res: '<button class="btn" type="button" data-a="unreserve">Remove reservation</button>',
  static: '<button class="btn" type="button" data-a="release">Release</button>',
  conflict: '<button class="btn" type="button" data-a="release">Clear conflict</button>',
};

/** A demo MAC address for a host number in a pool. */
const demoMac = (host: number, pool: number): string =>
  Array.from({ length: 6 }, (_, byte) =>
    ((hash(host * 7 + byte * 31 + pool) * 256) | 0).toString(16).padStart(2, "0"),
  ).join(":");

/**
 * Map of all 256 addresses in a /24 where lease renewals flash live; select or search an address to reserve,
 * release or make it static.
 */
class LnIpPool extends LnBase {
  /** Index of the selected pool. */
  private pool = 0;
  /** Selected host number (0 to 255). */
  private current = 1;
  private cells: AddressCell[] = [];

  constructor() {
    super(
      `
      :host { container-type: inline-size; }
      .card { padding: 14px; display: grid; gap: 12px; }
      .hd { justify-content: space-between; flex-wrap: wrap; }
      .body { display: grid; grid-template-columns: minmax(0, 300px) minmax(0, 1fr); gap: 16px; align-items: start; }
      .map { display: grid; grid-template-columns: repeat(16, 1fr); gap: 3px; padding: 6px; border-radius: 10px; border: 1px solid var(--_bd3); background: var(--_bg); cursor: pointer; }
      .map:focus-visible { border-color: var(--_bd2); }
      .map i { aspect-ratio: 1; border-radius: 3px; background: var(--_sunk); box-shadow: inset 0 0 0 1px var(--_bd3); transition: background-color .5s, box-shadow .5s; }
      .map i.gw { background: var(--_fg); box-shadow: none; }
      .map i.static { background: var(--_fg2); box-shadow: none; }
      .map i.lease { background: color-mix(in srgb, var(--_fg2) 42%, transparent); box-shadow: none; }
      .map i.res { background: none; box-shadow: inset 0 0 0 1.5px var(--_fg3); }
      .map i.conflict { background: var(--_bad); box-shadow: none; }
      .map i.na { background: none; box-shadow: none; }
      .map i.fl { background: var(--_e4); box-shadow: none; transition: none; }
      .map i.cur { outline: 2px solid var(--_fg); outline-offset: 1px; }
      .side { display: grid; gap: 12px; min-width: 0; }
      .srch { display: flex; align-items: center; gap: 6px; height: 30px; padding: 0 9px; border: 1px solid var(--_bd); border-radius: 8px; }
      .srch svg { width: 14px; height: 14px; color: var(--_fg3); flex: none; }
      .srch input { border: 0; background: none; outline: none; min-width: 0; flex: 1; font-size: 12.5px; }
      .det { border: 1px solid var(--_bd); border-radius: 10px; padding: 10px 12px; display: grid; gap: 8px; }
      .det .ip { font-family: var(--_mono); font-size: 17px; font-weight: 500; font-variant-numeric: tabular-nums; display: flex; justify-content: space-between; align-items: center; gap: 8px; }
      .det dl { margin: 0; display: grid; grid-template-columns: auto 1fr; gap: 3px 12px; font-size: 12px; }
      .det dt { color: var(--_fg3); } .det dd { margin: 0; font-family: var(--_mono); font-size: 11.5px; text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
      .det .acts { display: flex; gap: 6px; flex-wrap: wrap; min-height: 30px; }
      .lg { display: grid; grid-template-columns: 1fr 1fr; gap: 4px 12px; font-size: 11.5px; color: var(--_fg2); }
      .lg span { display: flex; align-items: center; gap: 7px; } .lg b { margin-left: auto; font-family: var(--_mono); font-weight: 400; color: var(--_fg3); font-variant-numeric: tabular-nums; }
      .lg i { width: 10px; height: 10px; border-radius: 3px; flex: none; }
      .log { font-size: 11.5px; color: var(--_fg3); min-height: 1.4em; font-variant-numeric: tabular-nums; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
      .log b { color: var(--_fg); font-weight: 500; font-family: var(--_mono); }
      @container (max-width: 520px) { .body { grid-template-columns: 1fr; } .map { max-width: 360px; } }
      `,
      `<div class="card"><div class="hd"><div><span class="eb">Addressing</span><div class="ti">Address map</div></div><div class="seg" role="group" aria-label="Network">${POOLS.map((pool, index) => `<button type="button" data-k="${index}" aria-pressed="${!index}">${pool.name}</button>`).join("")}</div></div>
        <div class="body"><div class="map" tabindex="0" role="application" aria-label="Address map. Arrow keys move between addresses."></div>
        <div class="side"><label class="srch">${icon("search")}<input type="search" placeholder="Find an address or host" aria-label="Find an address or host"></label><div class="det" aria-live="polite"></div><div class="lg"></div></div></div>
        <div class="log" aria-hidden="true"></div><div class="sr" aria-live="polite"></div></div>`,
    );
  }

  /** Fill the 256 cells of a pool with deterministic demo data. */
  private build(poolIndex: number): void {
    const pool = POOLS[poolIndex];
    this.cells = [];
    for (let i = 0; i < 256; i++) {
      const h = hash(poolIndex * 977 + i * 13.1);
      let state: AddressState = "free";
      let host = "";
      let mac = "";
      let expires = 0;
      if (i === 0 || i === 255) state = "na";
      else if (i === 1) {
        state = "gw";
        host = "edge-gateway";
      } else if (i === pool.conflict) state = "conflict";
      else if (pool.statics.includes(i)) state = "static";
      else if (pool.reserved.includes(i)) state = "res";
      else if (i >= pool.leaseFrom && i <= pool.leaseTo && h < pool.density) state = "lease";
      const assigned = state !== "free" && state !== "na";
      if (assigned && !host) {
        host =
          state === "static" && pool.name === "AIOP"
            ? AIOP_HOSTS[i % 8]
            : `${HOSTS[((h * 997) | 0) % HOSTS.length]}-${KINDS[((h * 131) | 0) % KINDS.length]}`;
      }
      if (assigned && state !== "res") mac = demoMac(i, poolIndex);
      if (state === "lease") expires = 3600 * (2 + h * 20);
      this.cells.push({ state, host, mac, expires });
    }
  }

  protected override init(): void {
    const map = this.$(".map");
    map.innerHTML = Array.from({ length: 256 }, (_, i) => `<i data-i="${i}"></i>`).join("");

    this.$(".seg").addEventListener("click", (event) => {
      const button = event.target instanceof Element ? event.target.closest<HTMLButtonElement>("button") : null;
      if (!button) return;
      this.pool = Number(button.dataset.k);
      for (const other of this.$$(".seg button")) other.setAttribute("aria-pressed", String(other === button));
      this.build(this.pool);
      this.paint();
    });

    map.addEventListener("click", (event) => {
      const cell = event.target instanceof Element ? event.target.closest<HTMLElement>("i") : null;
      if (!cell) return;
      this.current = Number(cell.dataset.i);
      this.paint();
    });

    map.addEventListener("keydown", (event) => {
      const step = this.keyStep(event.key);
      if (step === undefined) return;
      event.preventDefault();
      this.current = clamp(this.current + step, 0, 255);
      this.paint();
    });

    this.$(".det").addEventListener("click", (event) => {
      const button = event.target instanceof Element ? event.target.closest<HTMLButtonElement>("[data-a]") : null;
      if (!button) return;
      const cell = this.cells[this.current];
      let next: AddressChangeState;
      switch (button.dataset.a) {
        case "reserve":
          next = "res";
          cell.host = "reserved";
          break;
        case "release":
          next = "free";
          cell.host = "";
          cell.mac = "";
          cell.expires = 0;
          break;
        case "static":
          next = "static";
          cell.expires = 0;
          break;
        case "unreserve":
          next = "free";
          cell.host = "";
          break;
        default:
          return;
      }
      cell.state = next;
      this.paint();
      this.emit<AddressChangeDetail>("change", { address: this.ip(this.current), state: next });
    });

    const search = this.$<HTMLInputElement>(".srch input");
    search.addEventListener("keydown", (event) => {
      if (event.key !== "Enter") return;
      const query = search.value.trim().toLowerCase();
      if (!query) return;
      // search by address uses only the last octet
      const lastOctet = parseInt(query.split(".").pop() ?? "", 10);
      const byIp = /^[\d.]+$/.test(query) && lastOctet >= 0 && lastOctet <= 255 ? lastOctet : -1;
      const index = byIp >= 0 ? byIp : this.cells.findIndex((cell) => cell.host.includes(query));
      if (index >= 0) {
        this.current = index;
        this.paint();
      } else {
        const message = `No address or host matches “${query}”`;
        this.$(".log").textContent = message;
        // the log is aria-hidden, so the miss is announced separately
        this.$(".sr").textContent = message;
      }
    });

    this.build(0);
    this.paint();

    this.every(900, () => {
      const leases = this.cells.map((cell, i) => (cell.state === "lease" ? i : -1)).filter((i) => i >= 0);
      if (!leases.length) return;
      const i = leases[(Math.random() * leases.length) | 0];
      const element = this.$(`.map i[data-i="${i}"]`);
      this.cells[i].expires = 3600 * 24;
      element.classList.add("fl");
      setTimeout(() => element.classList.remove("fl"), 380);
      this.$(".log").innerHTML = `<b>${this.ip(i)}</b> renewed by ${esc(this.cells[i].host)} · ${isoTime()}`;
      if (i === this.current) this.paintDetail();
    });
  }

  /** Map movement for a key, or undefined for keys the map does not handle. */
  private keyStep(key: string): number | undefined {
    switch (key) {
      case "ArrowLeft":
        return -1;
      case "ArrowRight":
        return 1;
      case "ArrowUp":
        return -16;
      case "ArrowDown":
        return 16;
      case "Home":
        return -this.current;
      case "End":
        return 255 - this.current;
      default:
        return undefined;
    }
  }

  private ip(hostNumber: number): string {
    return `${POOLS[this.pool].prefix}.${hostNumber}`;
  }

  private paint(): void {
    this.$$(".map i").forEach((element, i) => {
      element.className = this.cells[i].state + (i === this.current ? " cur" : "");
    });
    const counts: Partial<Record<AddressState, number>> = {};
    for (const cell of this.cells) counts[cell.state] = (counts[cell.state] || 0) + 1;
    this.$(".lg").innerHTML = LEGEND.filter(([state]) => state !== "conflict" || counts.conflict)
      .map(
        ([state, swatch]) =>
          `<span><i style="background:${swatch}"></i>${ST_LABEL[state]}<b>${counts[state] || 0}</b></span>`,
      )
      .join("");
    this.paintDetail();
  }

  private paintDetail(): void {
    const cell = this.cells[this.current];
    const { state } = cell;
    let lease = "—";
    if (state === "lease") lease = `expires in ${fmtDur(cell.expires)}`;
    else if (state === "static" || state === "gw") lease = "Fixed";
    const mac = state === "conflict" ? "two devices answer" : cell.mac || "—";
    this.$(".det").innerHTML = `<div class="ip">${this.ip(this.current)}<span class="pill" style="--c:${STATE_COLOR[state]}">${ST_LABEL[state]}</span></div>
        <dl><dt>Host</dt><dd>${cell.host ? esc(cell.host) : "—"}</dd><dt>MAC</dt><dd>${mac}</dd><dt>Lease</dt><dd>${lease}</dd></dl><div class="acts">${STATE_ACTIONS[state] || ""}</div>`;
    for (const element of this.$$(".map i.cur")) element.classList.remove("cur");
    this.$(`.map i[data-i="${this.current}"]`).classList.add("cur");
  }
}

define("ln-ip-pool", LnIpPool);

declare global {
  interface HTMLElementTagNameMap {
    "ln-ip-pool": LnIpPool;
  }
}

export { LnIpPool };
