/**
 * <sv-conn> · Connection
 * LumeSec Elements · Service Map · https://elements.lumesec.ai/components/service-map/conn
 *
 * A framework-free custom element. Importing this module registers the tag.
 * The React wrapper is ./sv-conn.tsx.
 *
 * Demo data: Connections, protocol, authentication and the connection string come from the demo inventory,
 * rate, pool use and latency are simulated and the secret is a placeholder; only `from` and `to` (demo service
 * ids) choose which demo connection is shown. It cannot show your own data yet; use it as a template and
 * replace the invented data before it shows anything real.
 */
import {
  Base,
  INFRA,
  Stream,
  clamp,
  define,
  esc,
  flowOf,
  fmtRps,
  hostOf,
  icon,
  reduced,
  rel,
  rollText,
  samplePath,
  strokePath,
  svcOf,
  walk,
  type FxCanvas,
  type Host,
  type Service,
  type ServiceType,
} from "@/lib/lumesec/service";

/** Detail of `copy`. */
export interface SvConnCopyDetail {
  /** The connection string as displayed: masked unless Reveal is on. */
  connection: string;
}

/** Events fired by `<sv-conn>`. */
export interface SvConnEventMap {
  /** Copy was pressed. `connection` is the string as displayed: masked unless Reveal is on. */
  copy: CustomEvent<SvConnCopyDetail>;
}

/** A direct dependency with both services and their hosts resolved. */
interface Connection {
  consumer: Service;
  consumerHost: Host;
  provider: Service;
  providerHost: Host;
  port: number;
  /** Base rate in req/s the live rate walks around. */
  rps: number;
}

const PROTOCOLS: Readonly<Partial<Record<ServiceType, string>>> = {
  db: "PostgreSQL wire",
  pool: "PostgreSQL wire",
  cache: "RESP 3",
  auth: "HTTPS · OIDC",
  store: "S3 over HTTPS",
  infer: "HTTP/2 · OpenAI-compatible",
  api: "HTTP/1.1",
  web: "HTTP/1.1",
  metrics: "HTTP",
  logs: "HTTP",
};

const AUTHENTICATION: Readonly<Partial<Record<ServiceType, string>>> = {
  db: "SCRAM-SHA-256",
  pool: "SCRAM-SHA-256",
  cache: "ACL user + password",
  auth: "mTLS client cert",
  store: "Access key",
  infer: "Bearer token",
  api: "Service token",
  web: "Session",
  metrics: "None",
  logs: "None",
};

/** Typical p95 latency in ms per provider type (10 ms otherwise); the live value walks around it. */
const P95_MS: Readonly<Partial<Record<ServiceType, number>>> = {
  db: 6,
  pool: 4,
  cache: 1,
  auth: 28,
  store: 40,
  infer: 1400,
  api: 18,
};

/** Providers reached in plain text on the internal network. Everything else uses TLS, Redis included (`rediss://`). */
const PLAIN_TYPES: readonly ServiceType[] = ["api", "metrics", "logs"];

/** Providers with a connection pool. */
const POOLED_TYPES: readonly ServiceType[] = ["db", "pool", "cache"];

/** Size of the simulated connection pool. */
const POOL_SIZE = 20;

/** Fixed placeholder secret, shown only while Reveal is on. */
const SECRET = "s3cr3t-Rot8ed";

const MASK = "••••••••";

/** Every direct (`dep`) dependency in the demo data whose services and hosts exist, in menu order. */
function dependencies(): Connection[] {
  return INFRA.edges
    .filter((e) => e[3] === "dep")
    .flatMap(([from, to, port, , rps]): Connection[] => {
      const consumer = svcOf(from);
      const provider = svcOf(to);
      const consumerHost = consumer && hostOf(consumer.host);
      const providerHost = provider && hostOf(provider.host);
      if (!consumer || !provider || !consumerHost || !providerHost) return [];
      return [{ consumer, consumerHost, provider, providerHost, port, rps }];
    });
}

/** Menu label: `Consumer (host) → Provider :port`. */
const optionLabel = (c: Connection): string =>
  `${esc(c.consumer.name)} (${c.consumerHost.name}) → ${esc(c.provider.name)} :${c.port}`;

/** Latency in ms, or in seconds from 1 s up. */
const fmtLatency = (ms: number): string => (ms >= 1000 ? `${(ms / 1000).toFixed(2)} s` : `${Math.round(ms)} ms`);

const STYLE = `
      :host { container-type: inline-size; }
      .card { padding: 14px; display: grid; gap: 12px; }
      .card > * { min-width: 0; }
      .hd { justify-content: space-between; flex-wrap: wrap; } .hd select { height: 30px; border-radius: 8px; border: 1px solid var(--_bd); background: var(--_bg); color: var(--_fg); padding: 0 8px; font-size: 12.5px; width: min(100%, 300px); }
      .lane { position: relative; height: 50px; display: grid; grid-template-columns: auto 1fr auto; align-items: center; }
      .lane canvas.fx { position: absolute; inset: 0; width: 100%; height: 100%; }
      .lane .a, .lane .b { position: relative; display: flex; align-items: center; gap: 7px; padding: 6px 10px; border: 1px solid var(--_bd); border-radius: 8px; background: var(--_bg); font-size: 12px; font-weight: 600; white-space: nowrap; }
      .lane .ic { width: 14px; height: 14px; } .lane small { font-family: var(--_mono); font-weight: 400; font-size: 10.5px; color: var(--_muted); }
      .kv { display: grid; grid-template-columns: auto 1fr; gap: 6px 14px; font-size: 12.5px; } .kv dt { color: var(--_muted); } .kv dd { margin: 0; text-align: right; font-family: var(--_mono); font-size: 12px; font-variant-numeric: tabular-nums; }
      .pool { display: grid; grid-template-columns: 1fr auto; gap: 8px; align-items: center; }
      .cs { display: flex; gap: 6px; align-items: center; } .cs code { flex: 1; min-width: 0; overflow-x: auto; white-space: nowrap; font-family: var(--_mono); font-size: 11.5px; padding: 7px 9px; border: 1px solid var(--_bd); border-radius: 8px; background: var(--_raised); }
      .cs .btn { flex: none; }
      @container (max-width: 440px) { .lane small { display: none; } }
      `;

const TEMPLATE = `<div class="card"><div class="hd"><div><span class="eb">Dependencies</span><div class="ti">Connection</div></div><select aria-label="Connection"></select></div>
        <div class="lane"><canvas class="fx" aria-hidden="true"></canvas><span class="a"></span><span></span><span class="b"></span></div>
        <dl class="kv"></dl><div class="cs"><code tabindex="0"></code><button class="btn" type="button" data-a="reveal" aria-pressed="false">Reveal</button><button class="btn" type="button" data-a="copy">${icon("copy")}<span class="rollslot cl"></span></button></div><span class="sr" aria-live="polite"></span></div>`;

/**
 * One demo connection from consumer to provider with protocol, encryption, authentication, pool use, live traffic
 * and a masked connection string.
 */
class SvConn extends Base {
  /** Every direct dependency in the demo data, in menu order. */
  private readonly list: readonly Connection[] = dependencies();
  /** Index of the shown connection in `list`. */
  private index = 0;
  /** Request particles on the lane. */
  private readonly stream = new Stream();
  /** Reveal is on: the connection string shows the secret. */
  private revealed = false;
  /** Live rate in req/s. */
  private rate = 0;
  /** Pool connections in use. */
  private inUse = 0;
  /** Live p95 latency in ms. */
  private p95 = 0;
  /** Typical p95 latency in ms of the shown provider. */
  private baseP95 = 0;

  constructor() {
    super(STYLE, TEMPLATE);
  }

  /**
   * Consumer service id (default `api-1`). Together with `to` it selects a direct dependency from the demo data, for
   * example `from="api-1" to="redis"`. Read once on first connect.
   */
  get from(): string {
    return this.getAttribute("from") ?? "";
  }
  set from(value: string) {
    this.setAttribute("from", value);
  }

  /**
   * Provider service id (default `pgb`). If the pair is not a direct dependency, the first one (AIOP API on app-01
   * to PgBouncer) is shown. Read once on first connect.
   */
  get to(): string {
    return this.getAttribute("to") ?? "";
  }
  set to(value: string) {
    this.setAttribute("to", value);
  }

  private get connection(): Connection {
    return this.list[this.index];
  }

  protected override init(): void {
    const menu = this.$<HTMLSelectElement>("select");
    menu.innerHTML = this.list.map((c, k) => `<option value="${k}">${optionLabel(c)}</option>`).join("");
    const from = this.getAttribute("from") || "api-1";
    const to = this.getAttribute("to") || "pgb";
    const wanted = this.list.findIndex((c) => c.consumer.id === from && c.provider.id === to);
    this.index = Math.max(0, wanted);
    menu.value = String(this.index);
    menu.addEventListener("change", () => {
      this.index = +menu.value;
      this.stream.ps = [];
      this.paint();
    });
    rollText(this.$(".cl"), "Copy", 1, false);
    const reveal = this.$('[data-a="reveal"]');
    reveal.addEventListener("click", () => {
      this.revealed = !this.revealed;
      reveal.setAttribute("aria-pressed", String(this.revealed));
      reveal.textContent = this.revealed ? "Hide" : "Reveal";
      this.paintConnectionString();
    });
    this.$('[data-a="copy"]').addEventListener("click", () => void this.copyConnection());
    this.paint();
    this.every(1000, () => this.updateLive());
  }

  /** Live demo data: walks the rate, pool use and latency, then refreshes the details. */
  private updateLive(): void {
    const base = this.connection.rps;
    this.rate = walk(this.rate, base, 0.12);
    this.inUse = clamp(Math.round(walk(this.inUse, base / 50 + 3, 0.15)), 1, POOL_SIZE);
    this.p95 = walk(this.p95, this.baseP95, 0.1);
    this.paintDetails();
  }

  /** Copies the string as displayed and confirms it in the button and the live region. */
  private async copyConnection(): Promise<void> {
    const text = this.connectionString(false);
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      // clipboard access can be refused (permission, insecure context); the demo confirms the copy anyway
    }
    rollText(this.$(".cl"), "Copied", 1);
    this.$(".sr").textContent =
      text === this.connectionString(true)
        ? "Connection string copied"
        : "Connection string copied with the secret masked";
    setTimeout(() => rollText(this.$(".cl"), "Copy", -1), 1600);
    this.emit<SvConnCopyDetail>("copy", { connection: this.connectionString(false) });
  }

  /** Connection string of the shown dependency; the secret is masked unless `real` is set or Reveal is on. */
  private connectionString(real: boolean): string {
    const c = this.connection;
    const secret = real || this.revealed ? SECRET : MASK;
    const user = c.consumer.id.replace(/-\d$/, "");
    const target = `${c.providerHost.ip}:${c.port}`;
    switch (c.provider.type) {
      case "db":
      case "pool":
        return `postgresql://${user}:${secret}@${target}/aiop?sslmode=verify-full`;
      case "cache":
        return `rediss://${user}:${secret}@${target}/0`;
      case "auth":
        return `https://${target}/realms/lumesec`;
      case "store":
        return `https://${target} · key ${user} · secret ${secret}`;
      case "infer":
        return `http://${target}/v1 · token ${secret}`;
      case "api":
        return `http://${target}`;
      default:
        return target;
    }
  }

  /** Resets the live values to the shown dependency and renders the lane ends, the details and the string. */
  private paint(): void {
    const c = this.connection;
    this.rate = c.rps;
    this.inUse = Math.round(c.rps / 50 + 3);
    this.baseP95 = P95_MS[c.provider.type] || 10;
    this.p95 = this.baseP95;
    this.$(".lane .a").innerHTML =
      `<span class="ic">${icon(c.consumer.type)}</span>${esc(c.consumer.name)} <small>${c.consumerHost.name}</small>`;
    this.$(".lane .b").innerHTML =
      `<span class="ic">${icon(c.provider.type)}</span>${esc(c.provider.name)} <small>:${c.port}</small>`;
    this.paintDetails();
    this.paintConnectionString();
    this.kick();
  }

  private paintDetails(): void {
    const c = this.connection;
    const type = c.provider.type;
    const tls = !PLAIN_TYPES.includes(type);
    const encryption =
      `<span class="pill" style="--c:${tls ? "var(--_ok)" : "var(--_warn)"}">` +
      `${tls ? "TLS 1.3" : "Plain · internal network"}</span>`;
    const bar = `<span class="bar"><i style="width:${(this.inUse / POOL_SIZE) * 100}%"></i></span>`;
    const pool = POOLED_TYPES.includes(type)
      ? `<dt>Pool</dt><dd class="pool">${bar}${this.inUse} / ${POOL_SIZE} in use</dd>`
      : "";
    this.$(".kv").innerHTML =
      `<dt>Protocol</dt><dd>${PROTOCOLS[type] || "TCP"}</dd><dt>Target</dt><dd>${c.providerHost.ip}:${c.port}</dd>` +
      `<dt>Encryption</dt><dd>${encryption}</dd><dt>Authentication</dt><dd>${AUTHENTICATION[type] || "—"}</dd>` +
      `<dt>Rate</dt><dd>${fmtRps(this.rate)}</dd><dt>p95 latency</dt><dd>${fmtLatency(this.p95)}</dd>${pool}`;
  }

  private paintConnectionString(): void {
    this.$(".cs code").textContent = this.connectionString(false);
  }

  protected override frame(_t: number, dt: number): boolean {
    const canvas = this.$<FxCanvas>("canvas.fx");
    const g = canvas._g;
    if (!g) return false;
    const palette = this.P;
    const a = rel(this.$(".lane .a"), canvas);
    const b = rel(this.$(".lane .b"), canvas);
    const y = (canvas._h ?? 0) / 2;
    const path = samplePath([[a.r, y], [b.l, y]], 2);
    g.clearRect(0, 0, canvas._w ?? 0, canvas._h ?? 0);
    strokePath(g, path, palette.bd2, 1.5);
    const flow = flowOf(this.rate || 0);
    this.stream.step(dt, path, flow, flow * 0.8, 66);
    this.stream.draw(g, palette, path, this.dpr, 1, 2.2);
    return !reduced();
  }
}

define("sv-conn", SvConn);

declare global {
  interface HTMLElementTagNameMap {
    "sv-conn": SvConn;
  }
}

export { SvConn };
