/**
 * <sv-health> · Health checks
 * LumeSec Elements · Service Map · https://elements.lumesec.ai/components/service-map/health
 *
 * A framework-free custom element. Importing this module registers the tag.
 * The React wrapper is ./sv-health.tsx.
 *
 * Demo data: The seven checks, their results and latencies are simulated, including random failures; nothing
 * can be set. It cannot show your own data yet; use it as a template and replace the invented data before it
 * shows anything real.
 */
import { Base, define, esc, hostOf, icon, svcOf, walk, type Service } from "@/lib/lumesec/service";

/** Detail of `check`. */
export interface SvHealthCheckDetail {
  /** Display name of the service, so both AIOP API rows report `AIOP API`. */
  service: string;
}

/** Events fired by `<sv-health>`. */
export interface SvHealthEventMap {
  /** A Run check button was pressed. `service` is the display name. */
  check: CustomEvent<SvHealthCheckDetail>;
}

/** A configured health check. */
interface HealthCheck {
  /** Service id. */
  svc: string;
  /** Probe, for example `GET /healthz`. */
  probe: string;
  /** Interval in seconds. */
  interval: number;
  /** Typical latency in ms. */
  latency: number;
}

/** Outcome of one probe. */
type CheckResult = "pass" | "warn" | "fail";

/** A check and its live state. */
interface CheckRow {
  s: Service;
  probe: string;
  /** Interval in seconds. */
  interval: number;
  /** Typical latency in ms; the simulated latency walks around it. */
  base: number;
  /** Latest latency in ms. */
  lat: number;
  /** The last 30 results, oldest first. */
  hist: CheckResult[];
  /** The newest result arrived this second and animates in. */
  fresh: boolean;
}

const CHECKS: readonly HealthCheck[] = [
  { svc: "api-1", probe: "GET /healthz", interval: 10, latency: 14 },
  { svc: "api-2", probe: "GET /healthz", interval: 10, latency: 15 },
  { svc: "pg", probe: "TCP 5432", interval: 15, latency: 2 },
  { svc: "redis", probe: "PING", interval: 10, latency: 1 },
  { svc: "idp", probe: "GET /health/ready", interval: 15, latency: 42 },
  { svc: "infer", probe: "GET /v1/models", interval: 30, latency: 1750 },
  { svc: "loki", probe: "GET /ready", interval: 15, latency: 9 },
];

/** Results kept per check. */
const HISTORY = 30;

const RESULT_CLASS: Readonly<Record<CheckResult, string>> = { pass: "", warn: "w", fail: "b" };

/** Seeded history: Inference degraded for its last five probes, Loki failed once. */
function initialResult(id: string, j: number): CheckResult {
  if (id === "infer" && j > 24) return "warn";
  if (id === "loki" && j === 12) return "fail";
  return "pass";
}

function createRow(check: HealthCheck, s: Service): CheckRow {
  return {
    s,
    probe: check.probe,
    interval: check.interval,
    base: check.latency,
    lat: check.latency,
    hist: Array.from({ length: HISTORY }, (_, j) => initialResult(check.svc, j)),
    fresh: false,
  };
}

/** Inference degrades when its latency passes 1.5 s; the other checks fail at random about 1.5 % of the time. */
function resultOf(row: CheckRow): CheckResult {
  if (row.s.id === "infer") return row.lat > 1500 ? "warn" : "pass";
  return Math.random() < 0.015 ? "fail" : "pass";
}

const fmtLatency = (ms: number): string => (ms >= 1000 ? `${(ms / 1000).toFixed(1)} s` : `${Math.round(ms)} ms`);

function checkRow(r: CheckRow, k: number): string {
  const passed = r.hist.filter((x) => x === "pass").length;
  const cells = r.hist
    .map((x, j) => `<i class="${RESULT_CLASS[x]}${j === HISTORY - 1 && r.fresh ? " n" : ""}"></i>`)
    .join("");
  const name =
    `<span class="nm"><b>${esc(r.s.name)}</b> <span class="sub">${esc(hostOf(r.s.host)?.name ?? "")}</span>` +
    `<small>${esc(r.probe)} · every ${r.interval} s</small></span>`;
  const strip = `<span class="strip" role="img" aria-label="Last 30 results: ${passed} passed">${cells}</span>`;
  const latency = `<span class="lat">${fmtLatency(r.lat)}</span>`;
  const run =
    `<button class="run" type="button" data-k="${k}" aria-label="Run ${esc(r.s.name)} check now">` +
    `${icon("play")}</button>`;
  return `<div class="r" role="listitem">${name}${strip}${latency}${run}</div>`;
}

const STYLE = `
      :host { container-type: inline-size; }
      .card { padding: 14px 0 6px; display: grid; gap: 10px; }
      .hd { padding: 0 14px; justify-content: space-between; flex-wrap: wrap; }
      .r { display: grid; grid-template-columns: minmax(0, 1fr) minmax(120px, 1.1fr) 62px 28px; gap: 12px; align-items: center; padding: 8px 14px; border-top: 1px solid var(--_bd); font-size: 12.5px; }
      .nm { min-width: 0; } .nm b { font-weight: 600; } .nm small { display: block; font-family: var(--_mono); font-size: 10.5px; color: var(--_muted); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
      .strip { display: grid; grid-template-columns: repeat(30, 1fr); gap: 2px; height: 16px; }
      .strip i { border-radius: 1px; background: var(--_ok); opacity: .62; } .strip i.w { background: var(--_warn); } .strip i.b { background: var(--_bad); } .strip i.n { opacity: 1; animation: in .6s var(--_ease); }
      @keyframes in { from { background: var(--_accent); transform: scaleY(1.4); } }
      .lat { font-family: var(--_mono); font-size: 11px; text-align: right; color: var(--_fg2); font-variant-numeric: tabular-nums; }
      .run { width: 28px; height: 28px; border-radius: 7px; border: 1px solid var(--_bd); background: var(--_bg); display: grid; place-items: center; padding: 0; color: var(--_muted); } .run svg { width: 13px; height: 13px; } .run:hover { color: var(--_fg); }
      .sum { font-size: 12px; color: var(--_muted); } .sum b { color: var(--_fg); font-weight: 600; }
      @container (max-width: 440px) { .r { grid-template-columns: minmax(0, 1fr) 54px 28px; } .strip { grid-column: 1 / -1; grid-row: 2; } }
      `;

const TEMPLATE = `<div class="card"><div class="hd"><div><span class="eb">Services</span><div class="ti">Health checks</div></div><span class="sum" aria-live="polite"></span></div><div class="lst" role="list"></div></div>`;

/**
 * Health checks of demo services with probe, interval, latency and the last 30 results. New results slide in
 * from the right.
 */
class SvHealth extends Base {
  /** The checks; one whose service id is not in the demo inventory is left out. */
  private readonly rows: CheckRow[] = CHECKS.flatMap((check) => {
    const s = svcOf(check.svc);
    return s ? [createRow(check, s)] : [];
  });

  constructor() {
    super(STYLE, TEMPLATE);
  }

  protected override init(): void {
    this.$(".lst").addEventListener("click", (e) => {
      const button = e.target instanceof Element ? e.target.closest<HTMLButtonElement>(".run") : null;
      if (!button) return;
      const row = this.rows[Number(button.dataset.k)];
      this.probe(row);
      this.keepFocus(() => this.paint());
      this.emit<SvHealthCheckDetail>("check", { service: row.s.name });
    });
    this.paint();
    let tick = 0;
    this.every(1000, () => {
      tick++;
      this.rows.forEach((row, k) => {
        row.fresh = false;
        // longer intervals probe less often; the rows are staggered over three seconds
        if (tick % Math.max(1, Math.round(row.interval / 5)) === k % 3) this.probe(row);
      });
      // the list is rebuilt every second: a focused Run button gets focus back
      this.keepFocus(() => this.paint());
    });
  }

  /** Runs a check: walks its latency and appends the result. */
  private probe(row: CheckRow): void {
    row.lat = walk(row.lat, row.base, 0.3);
    const result = resultOf(row);
    row.hist.shift();
    row.hist.push(result);
    row.fresh = true;
  }

  private paint(): void {
    const bad = this.rows.filter((r) => r.hist.at(-1) !== "pass").length;
    this.$(".sum").innerHTML = `<b>${this.rows.length - bad}</b> passing · <b>${bad}</b> degraded`;
    this.$(".lst").innerHTML = this.rows.map(checkRow).join("");
  }
}

define("sv-health", SvHealth);

declare global {
  interface HTMLElementTagNameMap {
    "sv-health": SvHealth;
  }
}

export { SvHealth };
