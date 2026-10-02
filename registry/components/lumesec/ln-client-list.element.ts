/**
 * <ln-client-list> · Clients
 * LumeSec Elements · Network · https://elements.lumesec.ai/components/network/client-list
 *
 * A framework-free custom element. Importing this module registers the tag.
 * The React wrapper is ./ln-client-list.tsx.
 *
 * Demo data: The eight clients and their simulated rates are invented; nothing can be set. It cannot show your
 * own data yet; use it as a template and replace the invented data before it shows anything real.
 */
import { LnBase, define, esc, fmtRate, icon, signalSvg, walk, type IconName } from "@/lib/lumesec/network";

/** Events fired by `<ln-client-list>`. */
export interface LnClientListEventMap {
  /** Block or Unblock was pressed. `client` is the client name; `blocked` is the new state. */
  block: CustomEvent<{ client: string; blocked: boolean }>;
}

/** A connected client of the demo site. */
interface DemoClient {
  name: string;
  /** Icon of the device kind. */
  type: IconName;
  /** Access point or switch port the client connects through. */
  via: string;
  /** Signal bars, 1 to 4; 0 for a wired client. */
  signal: number;
  /** Radio band, or "Wired". */
  band: string;
  ip: string;
  /** Typical download rate in Mb/s. */
  down: number;
  /** Typical upload rate in Mb/s. */
  up: number;
}

/** A client with its live rates. */
interface ClientState extends DemoClient {
  rateDown: number;
  rateUp: number;
}

/** List order: busiest first, or alphabetical. */
type ClientSort = "use" | "name";

const CLIENTS: readonly DemoClient[] = [
  { name: "Anna’s MacBook Pro", type: "laptop", via: "AP Office", signal: 4, band: "6 GHz", ip: "10.0.10.104", down: 48, up: 6 },
  { name: "Lukas · ThinkPad X1", type: "laptop", via: "AP Office", signal: 3, band: "5 GHz", ip: "10.0.10.117", down: 22, up: 3.1 },
  { name: "Build agent 03", type: "desktop", via: "Core · Port 14", signal: 0, band: "Wired", ip: "10.0.40.23", down: 160, up: 41 },
  { name: "Meeting Room Display", type: "tv", via: "AP Lobby", signal: 4, band: "5 GHz", ip: "10.0.10.131", down: 12, up: 0.4 },
  { name: "Marcus · iPhone", type: "phone", via: "AP Lobby", signal: 2, band: "6 GHz", ip: "10.0.10.142", down: 3.4, up: 0.6 },
  { name: "Office Printer", type: "printer", via: "Core · Port 21", signal: 0, band: "Wired", ip: "10.0.40.61", down: 0.1, up: 0.05 },
  { name: "Door sensor · Lab", type: "iot", via: "AP Lobby", signal: 1, band: "2.4 GHz", ip: "10.0.50.17", down: 0.02, up: 0.01 },
  { name: "Reception PC", type: "desktop", via: "Core · Port 12", signal: 0, band: "Wired", ip: "10.0.40.19", down: 8, up: 1.2 },
];

/** Connected clients with signal, band, access point and live rates, sorted by usage or name, with Block and Unblock per client. */
class LnClientList extends LnBase {
  private sortBy: ClientSort = "use";
  /** Names of the blocked clients. */
  private readonly blocked = new Set<string>();
  private clients: ClientState[] = [];

  constructor() {
    super(`
      :host { container-type: inline-size; }
      .card { overflow: hidden; }
      .hd { padding: 12px 14px; border-bottom: 1px solid var(--_bd); justify-content: space-between; flex-wrap: wrap; }
      ul { list-style: none; margin: 0; padding: 4px; }
      li { display: grid; grid-template-columns: 32px minmax(0, 1fr) auto auto auto; gap: 12px; align-items: center; padding: 8px 10px; border-radius: 9px; }
      li:hover { background: var(--_sunk); }
      .ibx { width: 32px; height: 32px; border-radius: 50%; background: var(--_sunk); display: grid; place-items: center; color: var(--_fg2); }
      li:hover .ibx { background: var(--_bg); }
      .ibx svg { width: 16px; height: 16px; }
      .nm { min-width: 0; } .nm b { display: block; font-weight: 600; font-size: 12.5px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
      .nm small { display: flex; gap: 6px; align-items: center; font-size: 11px; color: var(--_fg3); white-space: nowrap; overflow: hidden; }
      .nm small .via { min-width: 0; overflow: hidden; text-overflow: ellipsis; }
      .sg { display: flex; align-items: center; gap: 6px; font-size: 11px; color: var(--_fg3); min-width: 74px; }
      .sg svg { color: var(--c); }
      .rt { text-align: right; font-family: var(--_mono); font-size: 11.5px; font-variant-numeric: tabular-nums; min-width: 78px; color: var(--_fg2); }
      .rt i { font-style: normal; color: var(--_fg4); }
      .blk { border: 0; background: none; font-size: 11.5px; color: var(--_fg3); padding: 4px 6px; border-radius: 6px; }
      .blk:hover { color: var(--_bad); background: color-mix(in srgb, var(--_bad) 10%, transparent); }
      li.off .nm b { text-decoration: line-through; color: var(--_fg3); }
      li.off .rt { opacity: .4; }
      /* narrow: the signal column and the address go, so names and the access point keep their room */
      @container (max-width: 470px) { li { grid-template-columns: 32px minmax(0, 1fr) auto auto; gap: 10px; } .sg, .nm .ip { display: none; } }
      `, `<div class="card"><div class="hd"><div><span class="eb">Clients</span><div class="ti tn"></div></div><div class="seg" role="group" aria-label="Sort"><button type="button" data-s="use" aria-pressed="true">By usage</button><button type="button" data-s="name" aria-pressed="false">By name</button></div></div><ul></ul></div>`);
  }

  protected override init(): void {
    this.clients = CLIENTS.map((client) => ({ ...client, rateDown: client.down, rateUp: client.up }));
    const sortButtons = this.$$<HTMLButtonElement>(".seg button");
    for (const button of sortButtons) {
      button.addEventListener("click", () => {
        this.sortBy = button.dataset.s === "name" ? "name" : "use";
        for (const other of sortButtons) other.setAttribute("aria-pressed", String(other === button));
        this.paint();
      });
    }
    this.paint();
    this.every(1200, () => {
      for (const client of this.clients) {
        client.rateDown = walk(client.rateDown, client.down, 0.3);
        client.rateUp = walk(client.rateUp, client.up, 0.3);
      }
      this.paint();
    });
  }

  private itemMarkup(client: ClientState): string {
    const blocked = this.blocked.has(client.name);
    const bars = client.signal;
    const barColor = bars >= 3 ? "var(--_ok)" : bars === 2 ? "var(--_warn)" : "var(--_bad)";
    const link = bars
      ? `${signalSvg(bars)}${client.band}`
      : `${icon("link").replace("<svg", '<svg width="14" height="14"')}Wired`;
    const rates = blocked
      ? "Blocked"
      : `<i>↓</i> ${fmtRate(client.rateDown, true)} <i>↑</i> ${fmtRate(client.rateUp, true)}`;
    const action = blocked ? "Unblock" : "Block";
    const name = esc(client.name);
    return (
      `<li class="${blocked ? "off" : ""}"><span class="ibx">${icon(client.type)}</span>` +
      `<span class="nm"><b>${name}</b><small><span class="via">${esc(client.via)}</span><span class="ip">·</span><span class="num ip">${client.ip}</span></small></span>` +
      `<span class="sg" style="--c:${bars ? barColor : "var(--_fg3)"}">${link}</span><span class="rt">${rates}</span>` +
      `<button class="blk" type="button" data-n="${name}" aria-label="${action} ${name}">${action}</button></li>`
    );
  }

  private paint(): void {
    const list = [...this.clients].sort((a, b) =>
      this.sortBy === "use" ? b.rateDown + b.rateUp - a.rateDown - a.rateUp : a.name.localeCompare(b.name),
    );
    const connected = list.filter((client) => !this.blocked.has(client.name)).length;
    // the list is re-rendered every 1.2 s; remember which Block button had focus
    const focusedName = this.root.activeElement?.closest<HTMLElement>(".blk")?.dataset.n;
    this.$(".ti").textContent = `${connected} connected`;
    this.$("ul").innerHTML = list.map((client) => this.itemMarkup(client)).join("");
    this.$$<HTMLButtonElement>(".blk").forEach((button, index) => {
      const name = list[index].name;
      button.addEventListener("click", () => {
        if (this.blocked.has(name)) this.blocked.delete(name);
        else this.blocked.add(name);
        this.emit<{ client: string; blocked: boolean }>("block", { client: name, blocked: this.blocked.has(name) });
        this.paint();
        this.blockButton(name)?.focus();
      });
    });
    if (focusedName != null) this.blockButton(focusedName)?.focus({ preventScroll: true });
  }

  private blockButton(name: string): HTMLButtonElement | null {
    return this.root.querySelector<HTMLButtonElement>(`.blk[data-n="${CSS.escape(name)}"]`);
  }
}

define("ln-client-list", LnClientList);

declare global {
  interface HTMLElementTagNameMap {
    "ln-client-list": LnClientList;
  }
}

export { LnClientList };
